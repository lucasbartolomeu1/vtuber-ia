import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isAllowedLocalOrigin } from './localOrigin';

const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB (suporta imagens base64)
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';

function setCorsHeaders(
  headers: Record<string, string>,
  origin: string | undefined,
): void {
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers.Vary = 'Origin';
  }
}

function sendJsonError(
  res: ServerResponse,
  statusCode: number,
  message: string,
  origin: string | undefined,
): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  setCorsHeaders(headers, origin);
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify({ error: { message } }));
}

function readRequestBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export function createAnthropicProxyPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (
      route: string,
      fn: (req: IncomingMessage, res: ServerResponse) => void,
    ) => void;
  }) => {
    middlewares.use('/api/anthropic/v1/messages', (req, res) => {
      const origin =
        typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

      if (origin && !isAllowedLocalOrigin(origin)) {
        res.writeHead(403);
        res.end();
        return;
      }

      if (req.method === 'OPTIONS') {
        const headers: Record<string, string> = {
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers':
            'Content-Type, x-api-key, anthropic-version',
        };
        setCorsHeaders(headers, origin);
        res.writeHead(204, headers);
        res.end();
        return;
      }

      if (req.method !== 'POST') {
        sendJsonError(res, 405, 'Método não permitido.', origin);
        return;
      }

      const apiKey =
        typeof req.headers['x-api-key'] === 'string'
          ? req.headers['x-api-key'].trim()
          : '';
      if (!apiKey) {
        sendJsonError(
          res,
          400,
          'Cabeçalho x-api-key obrigatório para chamar a API da Anthropic.',
          origin,
        );
        return;
      }

      const anthropicVersion =
        typeof req.headers['anthropic-version'] === 'string' &&
        req.headers['anthropic-version'].trim()
          ? req.headers['anthropic-version'].trim()
          : DEFAULT_ANTHROPIC_VERSION;

      void (async () => {
        let bodyBuffer: Buffer;
        try {
          bodyBuffer = await readRequestBody(req, MAX_BODY_BYTES);
        } catch (error) {
          if (error instanceof Error && error.message === 'BODY_TOO_LARGE') {
            sendJsonError(
              res,
              413,
              'Corpo da requisição excede o limite de 4 MB.',
              origin,
            );
            return;
          }
          sendJsonError(
            res,
            400,
            'Falha ao ler o corpo da requisição.',
            origin,
          );
          return;
        }

        const upstreamController = new AbortController();
        const upstreamTimeout = setTimeout(() => {
          upstreamController.abort();
        }, 45_000);
        const onClientClose = () => {
          if (!res.writableEnded) {
            upstreamController.abort();
          }
        };
        res.on('close', onClientClose);

        try {
          const upstream = await fetch(ANTHROPIC_MESSAGES_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': anthropicVersion,
            },
            body: new Uint8Array(bodyBuffer),
            signal: upstreamController.signal,
          });

          const responseHeaders: Record<string, string> = {
            'Content-Type':
              upstream.headers.get('content-type') ||
              'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          };
          setCorsHeaders(responseHeaders, origin);

          res.writeHead(upstream.status, responseHeaders);

          if (!upstream.body) {
            const text = await upstream.text().catch(() => '');
            res.end(text);
            return;
          }

          const reader = upstream.body.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                res.write(Buffer.from(value));
              }
            }
          } finally {
            reader.releaseLock();
            res.end();
          }
        } catch {
          if (!res.headersSent && !res.writableEnded && !req.destroyed) {
            sendJsonError(
              res,
              502,
              'Não foi possível conectar à API da Anthropic.',
              origin,
            );
          } else if (!res.writableEnded) {
            res.end();
          }
        } finally {
          clearTimeout(upstreamTimeout);
          res.off('close', onClientClose);
        }
      })();
    });
  };

  return {
    name: 'vtuber-anthropic-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
