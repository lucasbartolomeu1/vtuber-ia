/**
 * Cliente leve para OBS WebSocket v5 (protocolo oficial do OBS Studio 28+).
 *
 * SEGURANÇA ESTRITA:
 * - Aceita exclusivamente URLs locais (`ws://127.0.0.1:<porta>` ou `ws://localhost:<porta>`).
 * - Nunca inclui a senha do OBS em mensagens de erro ou logs.
 * - Ações de controle (`SetCurrentProgramScene`, `SetSourceFilterEnabled`) exigem
 *   habilitação explícita e allowlist configurada pelo usuário.
 */

export interface ObsWebsocketSettings {
  enabled: boolean;
  url: string;
  password: string;
  visionSourceName: string;
  allowSceneSwitch: boolean;
  allowedScenes: string[];
  allowFilterToggle: boolean;
  allowedFilters: string[];
}

export const DEFAULT_OBS_WEBSOCKET_SETTINGS: Readonly<ObsWebsocketSettings> =
  Object.freeze({
    enabled: false,
    url: 'ws://127.0.0.1:4455',
    password: '',
    visionSourceName: '',
    allowSceneSwitch: false,
    allowedScenes: [],
    allowFilterToggle: false,
    allowedFilters: [],
  });

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function normalizeObsWebsocketSettings(
  value: unknown,
): ObsWebsocketSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      ...DEFAULT_OBS_WEBSOCKET_SETTINGS,
      allowedScenes: [],
      allowedFilters: [],
    };
  }
  const candidate = value as Partial<ObsWebsocketSettings>;
  const rawUrl =
    typeof candidate.url === 'string' && candidate.url.trim()
      ? candidate.url.trim()
      : DEFAULT_OBS_WEBSOCKET_SETTINGS.url;

  return {
    enabled:
      typeof candidate.enabled === 'boolean'
        ? candidate.enabled
        : DEFAULT_OBS_WEBSOCKET_SETTINGS.enabled,
    url: rawUrl,
    password: typeof candidate.password === 'string' ? candidate.password : '',
    visionSourceName:
      typeof candidate.visionSourceName === 'string'
        ? candidate.visionSourceName.trim()
        : '',
    allowSceneSwitch:
      typeof candidate.allowSceneSwitch === 'boolean'
        ? candidate.allowSceneSwitch
        : false,
    allowedScenes: normalizeStringList(candidate.allowedScenes),
    allowFilterToggle:
      typeof candidate.allowFilterToggle === 'boolean'
        ? candidate.allowFilterToggle
        : false,
    allowedFilters: normalizeStringList(candidate.allowedFilters),
  };
}

/**
 * Valida que a URL do OBS WebSocket é estritamente local (`ws://127.0.0.1:<porta>` ou `ws://localhost:<porta>`).
 */
export function validateLocalObsWebsocketUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: 'Informe o endereço local do OBS WebSocket (ex.: ws://127.0.0.1:4455).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      reason: 'Endereço do OBS WebSocket inválido. Use ws://127.0.0.1:4455.',
    };
  }

  if (parsed.protocol !== 'ws:') {
    return {
      valid: false,
      reason: 'Apenas conexões locais ws:// são permitidas para o OBS WebSocket.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'Não coloque senha na URL do OBS WebSocket; use o campo de senha.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost') {
    return {
      valid: false,
      reason:
        'Por segurança, o OBS WebSocket aceita apenas host local (127.0.0.1 ou localhost).',
    };
  }

  const port = parsed.port || '4455';
  const portNum = Number.parseInt(port, 10);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return {
      valid: false,
      reason: 'Porta do OBS WebSocket inválida.',
    };
  }

  return {
    valid: true,
    normalizedUrl: `ws://${host}:${portNum}`,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

async function sha256Base64(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return bytesToBase64(new Uint8Array(digest));
}

/**
 * Calcula a string de autenticação do OBS WebSocket v5:
 * base64(SHA-256(base64(SHA-256(password + salt)) + challenge))
 */
export async function computeObsWebSocketAuth(
  password: string,
  salt: string,
  challenge: string,
): Promise<string> {
  const secret = await sha256Base64(`${password}${salt}`);
  return sha256Base64(`${secret}${challenge}`);
}

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

interface PendingRequest {
  resolve: (data: Record<string, unknown>) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class ObsWebsocketClient {
  private ws: WebSocketLike | null = null;
  private connected = false;
  private requestCounter = 0;
  private readonly pending = new Map<string, PendingRequest>();
  private readonly wsFactory: WebSocketFactory;
  private onDisconnectCallback?: (reason: string) => void;

  constructor(
    wsFactory: WebSocketFactory = (url) =>
      new WebSocket(url) as unknown as WebSocketLike,
  ) {
    this.wsFactory = wsFactory;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  async connect(
    url: string,
    password = '',
    options?: { timeoutMs?: number; onDisconnect?: (reason: string) => void },
  ): Promise<void> {
    const validation = validateLocalObsWebsocketUrl(url);
    if (!validation.valid || !validation.normalizedUrl) {
      throw new Error(
        validation.reason || 'Endereço local do OBS WebSocket inválido.',
      );
    }

    this.disconnect();
    this.onDisconnectCallback = options?.onDisconnect;
    const timeoutMs = options?.timeoutMs ?? 6000;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finishResolve = () => {
        if (settled) return;
        settled = true;
        clearTimeout(handshakeTimer);
        this.connected = true;
        resolve();
      };
      const finishReject = (message: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(handshakeTimer);
        this.disconnect();
        reject(new Error(message));
      };

      const handshakeTimer = setTimeout(() => {
        finishReject(
          'Tempo esgotado ao conectar no OBS WebSocket. Verifique se o OBS está aberto e o servidor WebSocket está ativado.',
        );
      }, timeoutMs);

      let ws: WebSocketLike;
      try {
        ws = this.wsFactory(validation.normalizedUrl!);
      } catch {
        finishReject('Não foi possível abrir conexão com o OBS WebSocket local.');
        return;
      }
      this.ws = ws;

      let errorFallbackTimer: ReturnType<typeof setTimeout> | null = null;
      const clearErrorFallback = () => {
        if (errorFallbackTimer !== null) {
          clearTimeout(errorFallbackTimer);
          errorFallbackTimer = null;
        }
      };

      ws.onerror = () => {
        if (settled) return;
        // Let onclose fire first when available so code 4009 (auth failure) is not masked
        clearErrorFallback();
        errorFallbackTimer = setTimeout(() => {
          finishReject(
            'Falha de conexão com o OBS WebSocket local. Verifique a porta e se o OBS está aberto.',
          );
        }, 120);
      };

      ws.onclose = (event) => {
        clearErrorFallback();
        const wasConnected = this.connected;
        this.connected = false;
        this.rejectAllPending('Conexão com o OBS WebSocket encerrada.');
        if (!settled) {
          const authFailed = event?.code === 4009;
          finishReject(
            authFailed
              ? 'Falha na autenticação do OBS WebSocket. Verifique a senha configurada.'
              : 'Conexão com o OBS WebSocket fechada durante o handshake.',
          );
        } else if (wasConnected) {
          this.onDisconnectCallback?.('Conexão com o OBS WebSocket encerrada.');
        }
      };

      ws.onmessage = (event) => {
        let parsed: { op?: number; d?: Record<string, unknown> };
        try {
          parsed = JSON.parse(String(event.data)) as {
            op?: number;
            d?: Record<string, unknown>;
          };
        } catch {
          return;
        }

        const op = parsed.op;
        const d = parsed.d ?? {};

        // op:0 Hello
        if (op === 0) {
          const auth = d.authentication as
            | { challenge?: string; salt?: string }
            | undefined;
          const sendIdentify = async () => {
            const identifyData: Record<string, unknown> = {
              rpcVersion: 1,
            };
            if (auth?.challenge && auth?.salt) {
              identifyData.authentication = await computeObsWebSocketAuth(
                password,
                auth.salt,
                auth.challenge,
              );
            }
            ws.send(JSON.stringify({ op: 1, d: identifyData }));
          };
          void sendIdentify().catch(() => {
            finishReject('Erro interno ao calcular autenticação do OBS WebSocket.');
          });
          return;
        }

        // op:2 Identified
        if (op === 2) {
          finishResolve();
          return;
        }

        // op:7 RequestResponse
        if (op === 7) {
          const requestId = typeof d.requestId === 'string' ? d.requestId : '';
          const entry = this.pending.get(requestId);
          if (!entry) return;
          this.pending.delete(requestId);
          clearTimeout(entry.timer);
          const status = d.requestStatus as
            | { result?: boolean; comment?: string; code?: number }
            | undefined;
          if (status?.result) {
            entry.resolve(
              (d.responseData as Record<string, unknown> | undefined) ?? {},
            );
          } else {
            entry.reject(
              new Error(
                status?.comment ||
                  `Comando OBS recusado (código ${status?.code ?? 'desconhecido'}).`,
              ),
            );
          }
        }
      };
    });
  }

  disconnect(): void {
    this.connected = false;
    this.rejectAllPending('Desconectado do OBS WebSocket.');
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close(1000, 'Desconectado pelo usuário');
      } catch {
        // ignore close errors
      }
      this.ws = null;
    }
  }

  async request<T extends Record<string, unknown> = Record<string, unknown>>(
    requestType: string,
    requestData?: Record<string, unknown>,
    timeoutMs = 5000,
  ): Promise<T> {
    if (!this.connected || !this.ws) {
      throw new Error('OBS WebSocket não está conectado.');
    }

    this.requestCounter += 1;
    const requestId = `vtuber-${this.requestCounter}`;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Tempo esgotado aguardando resposta de ${requestType}.`));
      }, timeoutMs);

      this.pending.set(requestId, {
        resolve: (data) => resolve(data as T),
        reject,
        timer,
      });

      try {
        this.ws!.send(
          JSON.stringify({
            op: 6,
            d: {
              requestType,
              requestId,
              ...(requestData ? { requestData } : {}),
            },
          }),
        );
      } catch {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(new Error('Falha ao enviar comando ao OBS WebSocket.'));
      }
    });
  }

  async getSceneList(): Promise<string[]> {
    const data = await this.request<{ scenes?: Array<{ sceneName?: string }> }>(
      'GetSceneList',
    );
    const scenes = Array.isArray(data.scenes) ? data.scenes : [];
    return scenes
      .map((s) => (typeof s.sceneName === 'string' ? s.sceneName.trim() : ''))
      .filter(Boolean);
  }

  async getInputList(): Promise<string[]> {
    const data = await this.request<{ inputs?: Array<{ inputName?: string }> }>(
      'GetInputList',
    );
    const inputs = Array.isArray(data.inputs) ? data.inputs : [];
    return inputs
      .map((i) => (typeof i.inputName === 'string' ? i.inputName.trim() : ''))
      .filter(Boolean);
  }

  async getSourceScreenshot(
    sourceName: string,
    maxDimension = 768,
    jpegQuality = 0.72,
  ): Promise<string> {
    const cleanName = sourceName.trim();
    if (!cleanName) {
      throw new Error('Selecione uma fonte do OBS para capturar.');
    }
    const width = Math.min(Math.max(Math.round(maxDimension), 128), 1280);
    const quality = Math.min(Math.max(Math.round(jpegQuality * 100), 20), 100);
    const data = await this.request<{ imageData?: string }>(
      'GetSourceScreenshot',
      {
        sourceName: cleanName,
        imageFormat: 'jpeg',
        imageWidth: width,
        imageCompressionQuality: quality,
      },
    );
    const imageData = typeof data.imageData === 'string' ? data.imageData : '';
    if (!imageData) {
      throw new Error('O OBS não retornou imagem para a fonte selecionada.');
    }
    return imageData.startsWith('data:image/')
      ? imageData
      : `data:image/jpeg;base64,${imageData}`;
  }

  async setCurrentProgramScene(
    sceneName: string,
    allowedScenes: readonly string[],
    allowSceneSwitch: boolean,
  ): Promise<void> {
    if (!allowSceneSwitch) {
      throw new Error('Troca de cena pelo OBS WebSocket está desativada.');
    }
    const cleanScene = sceneName.trim();
    if (!cleanScene || !allowedScenes.includes(cleanScene)) {
      throw new Error(
        `A cena "${cleanScene}" não está na lista permitida (allowlist).`,
      );
    }
    await this.request('SetCurrentProgramScene', { sceneName: cleanScene });
  }

  async setSourceFilterEnabled(
    sourceName: string,
    filterName: string,
    filterEnabled: boolean,
    allowedFilters: readonly string[],
    allowFilterToggle: boolean,
  ): Promise<void> {
    if (!allowFilterToggle) {
      throw new Error('Controle de filtros pelo OBS WebSocket está desativado.');
    }
    const cleanSource = sourceName.trim();
    const cleanFilter = filterName.trim();
    if (!cleanSource || !cleanFilter || !allowedFilters.includes(cleanFilter)) {
      throw new Error(
        `O filtro "${cleanFilter}" não está na lista permitida (allowlist).`,
      );
    }
    await this.request('SetSourceFilterEnabled', {
      sourceName: cleanSource,
      filterName: cleanFilter,
      filterEnabled,
    });
  }

  private rejectAllPending(reason: string): void {
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }
}
