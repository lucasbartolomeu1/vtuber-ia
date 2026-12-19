import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { isAllowedLocalOrigin } from './localOrigin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const PROFILE_FILE = path.join(PROJECT_ROOT, '.vtuber-system-profile.json');
const WINDOWS_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'detect_hardware.ps1');
const LINUX_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'detect_hardware.sh');

const PROBE_TIMEOUT_MS = 400;
const REFRESH_TIMEOUT_MS = 6000;

interface LocalServicesProbe {
  kokoro: boolean;
  ollama: boolean;
  lmStudio: boolean;
  whisper: boolean;
}

function buildFallbackProfile() {
  const cpus = os.cpus();
  const threads = cpus.length || 1;
  const totalGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const availableGb = Math.round((os.freemem() / 1024 ** 3) * 10) / 10;
  const platform =
    process.platform === 'win32'
      ? 'windows'
      : process.platform === 'darwin'
        ? 'macos'
        : 'linux';

  return {
    os: platform,
    detectedAt: new Date().toISOString(),
    cpu: {
      model: cpus[0]?.model?.trim() || 'Desconhecido',
      cores: Math.max(1, Math.floor(threads / 2)),
      threads,
    },
    ram: {
      totalGb,
      availableGb,
    },
    diskFreeGb: 0,
    gpus: [],
    installedModules: {
      kokoro: false,
      whisper: false,
      chatterbox: false,
    },
  };
}

async function readSystemProfile(): Promise<Record<string, unknown>> {
  try {
    const raw = await fs.readFile(PROFILE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  } catch {
    // Fallback seguro via node:os se o arquivo ainda nao existir
  }
  return buildFallbackProfile();
}

async function probeLocalEndpoint(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function probeLocalServices(): Promise<LocalServicesProbe> {
  const [kokoro, ollama, lmStudio, whisper] = await Promise.all([
    probeLocalEndpoint('http://127.0.0.1:8880/v1/audio/voices'),
    probeLocalEndpoint('http://127.0.0.1:11434/api/tags'),
    probeLocalEndpoint('http://127.0.0.1:1234/v1/models'),
    probeLocalEndpoint('http://127.0.0.1:8881/health'),
  ]);
  return { kokoro, ollama, lmStudio, whisper };
}

let activeRefreshPromise: Promise<void> | null = null;
let lastRefreshCompletedAt = 0;
const REFRESH_COOLDOWN_MS = 5_000;

function runFixedHardwareCollector(): Promise<void> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }
  if (
    lastRefreshCompletedAt > 0 &&
    Date.now() - lastRefreshCompletedAt < REFRESH_COOLDOWN_MS
  ) {
    return Promise.resolve();
  }
  activeRefreshPromise = new Promise<void>((resolve) => {
    const isWindows = process.platform === 'win32';
    const command = isWindows ? 'powershell.exe' : 'bash';
    const args = isWindows
      ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', WINDOWS_SCRIPT]
      : [LINUX_SCRIPT];

    execFile(
      command,
      args,
      {
        cwd: PROJECT_ROOT,
        timeout: REFRESH_TIMEOUT_MS,
        windowsHide: true,
      },
      () => {
        resolve();
      },
    );
  }).finally(() => {
    lastRefreshCompletedAt = Date.now();
    activeRefreshPromise = null;
  });
  return activeRefreshPromise;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  origin: string | undefined,
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(body));
}

export function createSystemProfilePlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (
      route: string,
      fn: (req: IncomingMessage, res: ServerResponse) => void,
    ) => void;
  }) => {
    middlewares.use('/api/system-profile', (req, res) => {
      const origin =
        typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (origin && !isAllowedLocalOrigin(origin)) {
        res.writeHead(403);
        res.end();
        return;
      }

      if (req.method === 'OPTIONS') {
        const headers: Record<string, string> = {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        };
        if (origin) {
          headers['Access-Control-Allow-Origin'] = origin;
          headers.Vary = 'Origin';
        }
        res.writeHead(204, headers);
        res.end();
        return;
      }

      const subPath = (req.url || '/').split('?')[0];

      if (req.method === 'GET' && (subPath === '/' || subPath === '')) {
        void (async () => {
          const [profile, services] = await Promise.all([
            readSystemProfile(),
            probeLocalServices(),
          ]);
          sendJson(res, 200, { profile, services }, origin);
        })();
        return;
      }

      if (req.method === 'POST' && subPath === '/refresh') {
        void (async () => {
          await runFixedHardwareCollector();
          const [profile, services] = await Promise.all([
            readSystemProfile(),
            probeLocalServices(),
          ]);
          sendJson(res, 200, { profile, services }, origin);
        })();
        return;
      }

      res.writeHead(405);
      res.end();
    });
  };

  return {
    name: 'vtuber-system-profile',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
