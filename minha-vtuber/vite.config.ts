import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

const LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

function isAllowedLocalOrigin(origin: string | undefined): boolean {
  return !origin || LOCAL_ORIGIN_PATTERN.test(origin);
}

function createStageSyncPlugin(): Plugin {
  const clients = new Set<ServerResponse>();
  let latestSnapshot: Record<string, unknown> | null = null;

  const attachMiddleware = (
    middlewares: {
      use: (
        route: string,
        fn: (req: IncomingMessage, res: ServerResponse) => void,
      ) => void;
    },
  ) => {
    middlewares.use('/api/stage-sync', (req, res) => {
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

      if (req.method === 'GET') {
        const headers: Record<string, string> = {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        };
        if (origin) {
          headers['Access-Control-Allow-Origin'] = origin;
          headers.Vary = 'Origin';
        }
        res.writeHead(200, headers);
        res.write(': connected\n\n');
        if (latestSnapshot) {
          res.write(`data: ${JSON.stringify(latestSnapshot)}\n\n`);
        }
        clients.add(res);
        req.on('close', () => {
          clients.delete(res);
        });
        return;
      }

      if (req.method === 'POST') {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const MAX_BODY_BYTES = 128 * 1024;
        req.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes <= MAX_BODY_BYTES) {
            chunks.push(chunk);
          }
        });
        req.on('end', () => {
          if (totalBytes > MAX_BODY_BYTES) {
            res.writeHead(413);
            res.end();
            return;
          }
          try {
            const raw = Buffer.concat(chunks).toString('utf-8');
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            latestSnapshot = latestSnapshot
              ? { ...latestSnapshot, ...parsed }
              : parsed;
            const serialized = `data: ${JSON.stringify(parsed)}\n\n`;
            for (const client of clients) {
              try {
                client.write(serialized);
              } catch {
                clients.delete(client);
              }
            }
            const postHeaders: Record<string, string> = {};
            if (origin) {
              postHeaders['Access-Control-Allow-Origin'] = origin;
              postHeaders.Vary = 'Origin';
            }
            res.writeHead(204, postHeaders);
            res.end();
          } catch {
            res.writeHead(400);
            res.end();
          }
        });
        return;
      }

      res.writeHead(405);
      res.end();
    });
  };

  return {
    name: 'vtuber-stage-sync-relay',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

const fishAudioProxy = {
  target: 'https://api.fish.audio',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/fish-audio/, ''),
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceThreeRoot = path.resolve(
  __dirname,
  'node_modules/three',
);

// https://vite.dev/config/
// TypeSafe AI rejects browser origins. Local dev/preview only; production
// apps should call Jev from their own authenticated backend.
const typesafeProxy: ProxyOptions = {
  target: 'https://api.typesafe.ai',
  changeOrigin: true,
  rewrite: () => '/v1/systemone',
  configure(proxy) {
    proxy.on('proxyReq', (request) => {
      request.removeHeader('origin');
    });
  },
};

const deepgramProxy = {
  target: 'https://api.deepgram.com',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/deepgram/, ''),
};

const inworldProxy = {
  target: 'https://api.inworld.ai',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/inworld/, ''),
};

const cartesiaProxy = {
  target: 'https://api.cartesia.ai',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/cartesia/, ''),
};

const elevenLabsProxy = {
  target: 'https://api.elevenlabs.io',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/elevenlabs/, ''),
};

export default defineConfig({
  server: {
    host: '127.0.0.1',
    cors: { origin: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ },
    proxy: {
      '^/api/typesafe/systemone$': typesafeProxy,
      '/api/fish-audio': fishAudioProxy,
      '/api/deepgram': deepgramProxy,
      '/api/inworld': inworldProxy,
      '/api/cartesia': cartesiaProxy,
      '/api/elevenlabs': elevenLabsProxy,
    },
  },
  preview: {
    host: '127.0.0.1',
    cors: { origin: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ },
    proxy: {
      '^/api/typesafe/systemone$': typesafeProxy,
      '/api/fish-audio': fishAudioProxy,
      '/api/deepgram': deepgramProxy,
      '/api/inworld': inworldProxy,
      '/api/cartesia': cartesiaProxy,
      '/api/elevenlabs': elevenLabsProxy,
    },
  },
  resolve: {
    alias: [
      {
        find: /^three$/,
        replacement: path.resolve(workspaceThreeRoot, 'build/three.module.js'),
      },
      {
        find: /^three\/examples\/jsm\/(.*)$/,
        replacement: `${path.resolve(workspaceThreeRoot, 'examples/jsm')}/$1`,
      },
    ],
  },
  plugins: [react(), createStageSyncPlugin()],
});
