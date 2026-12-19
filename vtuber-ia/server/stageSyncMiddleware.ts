import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isAllowedLocalOrigin } from './localOrigin';

export function createStageSyncPlugin(): Plugin {
  const clients = new Set<ServerResponse>();
  const MAX_SSE_CLIENTS = 20;
  const MAX_BODY_BYTES = 128 * 1024;
  let latestSnapshot: Record<string, unknown> | null = null;

  const attachMiddleware = (middlewares: {
    use: (
      route: string,
      fn: (req: IncomingMessage, res: ServerResponse) => void,
    ) => void;
  }) => {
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
        if (clients.size >= MAX_SSE_CLIENTS) {
          res.writeHead(503);
          res.end('Too many stage sync clients');
          return;
        }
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
        let payloadTooLarge = false;
        req.on('data', (chunk: Buffer) => {
          if (payloadTooLarge) return;
          totalBytes += chunk.length;
          if (totalBytes > MAX_BODY_BYTES) {
            payloadTooLarge = true;
            if (!res.headersSent) {
              res.writeHead(413);
              res.end();
            }
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (payloadTooLarge) {
            return;
          }
          try {
            const raw = Buffer.concat(chunks).toString('utf-8');
            const parsedJson: unknown = JSON.parse(raw);
            if (
              !parsedJson ||
              typeof parsedJson !== 'object' ||
              Array.isArray(parsedJson)
            ) {
              res.writeHead(400);
              res.end();
              return;
            }
            const parsed = parsedJson as Record<string, unknown>;
            const merged = latestSnapshot
              ? { ...latestSnapshot, ...parsed }
              : parsed;
            latestSnapshot =
              Buffer.byteLength(JSON.stringify(merged), 'utf-8') <= MAX_BODY_BYTES
                ? merged
                : parsed;
            const serialized = `data: ${JSON.stringify(parsed)}\n\n`;
            for (const client of clients) {
              try {
                client.write(serialized);
              } catch {
                clients.delete(client);
              }
            }
            const postHeaders: Record<string, string> = {
              'Content-Type': 'application/json; charset=utf-8',
            };
            if (origin) {
              postHeaders['Access-Control-Allow-Origin'] = origin;
              postHeaders.Vary = 'Origin';
            }
            res.writeHead(200, postHeaders);
            res.end(JSON.stringify({ ok: true, clients: clients.size }));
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
