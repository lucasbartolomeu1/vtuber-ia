/**
 * Anonymous, read-only Twitch chat reader over Twitch IRC WebSocket
 * (wss://irc-ws.chat.twitch.tv:443). No OAuth token or Client ID required.
 */

import {
  normalizeTwitchChannel,
  parseTwitchIrcLine,
  shouldIgnoreTwitchChatMessage,
  type TwitchChatMessage,
  type TwitchIgnoreReason,
} from '../../lib/twitchChatFilter';

export type { TwitchChatMessage, TwitchIgnoreReason };

export type TwitchConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface ConnectTwitchChatOptions {
  channelLogin: string;
  onComment: (message: TwitchChatMessage) => void;
  onIgnoredComment?: (reason: TwitchIgnoreReason, message: TwitchChatMessage) => void;
  onStatusChange?: (status: TwitchConnectionStatus, channel: string) => void;
  onError?: (message: string) => void;
  extraIgnoredUsers?: Iterable<string>;
  wsUrl?: string;
}

const DEFAULT_TWITCH_IRC_WS_URL = 'wss://irc-ws.chat.twitch.tv:443';
const INITIAL_RECONNECT_DELAY_MS = 2_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempt = 0;
let manualDisconnect = false;
let activeSessionId = 0;
let activeChannel = '';
const seenMessageIds = new Set<string>();

function createAnonymousNick(): string {
  const randomDigits = Math.floor(10_000 + Math.random() * 89_999);
  return `justinfan${randomDigits}`;
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

export function connectTwitchChat(options: ConnectTwitchChatOptions): void {
  const normalizedChannel = normalizeTwitchChannel(options.channelLogin);
  if (!normalizedChannel) {
    disconnectTwitchChat();
    options.onStatusChange?.('error', '');
    options.onError?.(
      'Nome do canal da Twitch inválido. Use apenas letras, números e underline (ex.: meu_canal).',
    );
    return;
  }

  // Close any previous connection before opening a new one.
  disconnectTwitchChat();

  manualDisconnect = false;
  reconnectAttempt = 0;
  activeChannel = normalizedChannel;
  const sessionId = ++activeSessionId;
  const wsUrl = options.wsUrl || DEFAULT_TWITCH_IRC_WS_URL;

  const openSocket = (isReconnect: boolean) => {
    if (manualDisconnect || sessionId !== activeSessionId) {
      return;
    }

    options.onStatusChange?.(
      isReconnect ? 'reconnecting' : 'connecting',
      normalizedChannel,
    );

    let socket: WebSocket;
    try {
      socket = new WebSocket(wsUrl);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      options.onStatusChange?.('error', normalizedChannel);
      options.onError?.(
        `Não foi possível abrir a conexão com o chat da Twitch (${detail}).`,
      );
      scheduleReconnect();
      return;
    }

    ws = socket;

    socket.onopen = () => {
      if (manualDisconnect || sessionId !== activeSessionId || ws !== socket) {
        socket.close();
        return;
      }

      const nick = createAnonymousNick();
      socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      socket.send(`NICK ${nick}`);
      socket.send(`JOIN #${normalizedChannel}`);
    };

    socket.onmessage = (event) => {
      if (manualDisconnect || sessionId !== activeSessionId || ws !== socket) {
        return;
      }

      const payload = typeof event.data === 'string' ? event.data : '';
      if (!payload) return;

      const lines = payload.split('\r\n');
      for (const rawLine of lines) {
        if (!rawLine.trim()) continue;

        const parsed = parseTwitchIrcLine(rawLine);
        if (!parsed) continue;

        if (parsed.type === 'ping') {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(`PONG ${parsed.payload}`);
          }
          continue;
        }

        if (parsed.type === 'join') {
          if (parsed.channel === normalizedChannel) {
            reconnectAttempt = 0;
            options.onError?.('');
            options.onStatusChange?.('connected', normalizedChannel);
          }
          continue;
        }

        if (parsed.type === 'reconnect') {
          socket.close();
          return;
        }

        if (parsed.type === 'notice') {
          const lower = parsed.message.toLowerCase();
          if (
            lower.includes('login authentication failed') ||
            lower.includes('suspended') ||
            lower.includes('does not exist')
          ) {
            options.onError?.(`Aviso da Twitch: ${parsed.message}`);
          }
          continue;
        }

        if (parsed.type === 'privmsg') {
          const decision = shouldIgnoreTwitchChatMessage(parsed.message, {
            extraIgnoredUsers: options.extraIgnoredUsers,
            seenMessageIds,
          });
          if (decision.ignore && decision.reason) {
            options.onIgnoredComment?.(decision.reason, parsed.message);
            continue;
          }
          options.onComment(parsed.message);
        }
      }
    };

    socket.onerror = () => {
      if (manualDisconnect || sessionId !== activeSessionId) {
        return;
      }
      options.onError?.(
        `Falha na conexão com o chat da Twitch (#${normalizedChannel}). Tentando reconectar...`,
      );
    };

    socket.onclose = () => {
      if (ws === socket) {
        ws = null;
      }
      if (manualDisconnect || sessionId !== activeSessionId) {
        return;
      }
      scheduleReconnect();
    };
  };

  const scheduleReconnect = () => {
    if (manualDisconnect || sessionId !== activeSessionId) {
      return;
    }
    clearReconnectTimer();
    const delay = Math.min(
      INITIAL_RECONNECT_DELAY_MS * 2 ** reconnectAttempt,
      MAX_RECONNECT_DELAY_MS,
    );
    reconnectAttempt += 1;
    options.onStatusChange?.('reconnecting', normalizedChannel);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      openSocket(true);
    }, delay);
  };

  openSocket(false);
}

export function disconnectTwitchChat(): void {
  manualDisconnect = true;
  activeSessionId += 1;
  activeChannel = '';
  clearReconnectTimer();
  reconnectAttempt = 0;

  if (ws) {
    const socketToClose = ws;
    ws = null;
    socketToClose.onopen = null;
    socketToClose.onmessage = null;
    socketToClose.onerror = null;
    socketToClose.onclose = null;
    try {
      socketToClose.close();
    } catch {
      // ignore close errors
    }
  }

  seenMessageIds.clear();
}

export function getActiveTwitchChannel(): string {
  return activeChannel;
}
