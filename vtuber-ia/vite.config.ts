import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import { isAllowedLocalOrigin } from './server/localOrigin';
import { createStageSyncPlugin } from './server/stageSyncMiddleware';
import { createSystemProfilePlugin } from './server/systemProfileMiddleware';
import { createAnthropicProxyPlugin } from './server/anthropicProxyMiddleware';

function stripBrowserHeadersOnProxy(proxy: {
  on: (
    event: 'proxyReq',
    listener: (request: { removeHeader: (name: string) => void }) => void,
  ) => void;
}) {
  proxy.on('proxyReq', (request) => {
    request.removeHeader('origin');
    request.removeHeader('cookie');
  });
}

/**
 * Rejects any cross-site request to local `/api/*` proxies whose `Origin` is not localhost/127.0.0.1.
 */
function createLocalApiOriginGuardPlugin(): Plugin {
  const attach = (middlewares: {
    use: (
      handler: (
        req: { url?: string; headers: Record<string, string | string[] | undefined> },
        res: { writeHead: (status: number) => void; end: (body?: string) => void },
        next: () => void,
      ) => void,
    ) => void;
  }) => {
    middlewares.use((req, res, next) => {
      if (req.url && req.url.startsWith('/api/')) {
        const rawOrigin = req.headers.origin;
        const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
        if (!isAllowedLocalOrigin(origin)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
      }
      next();
    });
  };
  return {
    name: 'vtuber-api-origin-guard',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

const fishAudioProxy: ProxyOptions = {
  target: 'https://api.fish.audio',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/fish-audio/, ''),
  configure: stripBrowserHeadersOnProxy,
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
  configure: stripBrowserHeadersOnProxy,
};

const deepgramProxy: ProxyOptions = {
  target: 'https://api.deepgram.com',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/deepgram/, ''),
  configure: stripBrowserHeadersOnProxy,
};

const inworldProxy: ProxyOptions = {
  target: 'https://api.inworld.ai',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/inworld/, ''),
  configure: stripBrowserHeadersOnProxy,
};

const cartesiaProxy: ProxyOptions = {
  target: 'https://api.cartesia.ai',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/cartesia/, ''),
  configure: stripBrowserHeadersOnProxy,
};

const elevenLabsProxy: ProxyOptions = {
  target: 'https://api.elevenlabs.io',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api\/elevenlabs/, ''),
  configure: stripBrowserHeadersOnProxy,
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
  plugins: [
    react(),
    createLocalApiOriginGuardPlugin(),
    createStageSyncPlugin(),
    createSystemProfilePlugin(),
    createAnthropicProxyPlugin(),
  ],
});
