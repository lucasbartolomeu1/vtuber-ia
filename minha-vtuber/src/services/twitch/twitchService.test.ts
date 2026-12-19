import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connectTwitchChat,
  disconnectTwitchChat,
  type TwitchChatMessage,
  type TwitchConnectionStatus,
} from './twitchService';

class MockWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.();
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  emitMessage(data: string) {
    this.onmessage?.({ data } as MessageEvent);
  }
}

describe('twitchService (anonymous read-only WebSocket)', () => {
  const originalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    MockWebSocket.instances = [];
    globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    disconnectTwitchChat();
    globalThis.WebSocket = originalWebSocket;
    vi.restoreAllMocks();
  });

  it('connects anonymously, responds to PING, filters bots/commands, and delivers viewer messages', () => {
    const statuses: Array<{ status: TwitchConnectionStatus; channel: string }> = [];
    const comments: TwitchChatMessage[] = [];
    const ignored: string[] = [];

    connectTwitchChat({
      channelLogin: 'https://twitch.tv/Meu_Canal',
      onComment: (msg) => comments.push(msg),
      onIgnoredComment: (reason) => ignored.push(reason),
      onStatusChange: (status, channel) => statuses.push({ status, channel }),
    });

    expect(MockWebSocket.instances).toHaveLength(1);
    const socket = MockWebSocket.instances[0];
    expect(socket.url).toBe('wss://irc-ws.chat.twitch.tv:443');

    socket.emitOpen();
    expect(socket.sent[0]).toBe('CAP REQ :twitch.tv/tags twitch.tv/commands');
    expect(socket.sent[1]).toMatch(/^NICK justinfan\d{5}$/);
    expect(socket.sent[2]).toBe('JOIN #meu_canal');

    socket.emitMessage(
      ':justinfan12345!justinfan12345@justinfan12345.tmi.twitch.tv JOIN #meu_canal\r\n',
    );
    expect(statuses.at(-1)).toEqual({ status: 'connected', channel: 'meu_canal' });

    socket.emitMessage('PING :tmi.twitch.tv\r\n');
    expect(socket.sent).toContain('PONG :tmi.twitch.tv');

    socket.emitMessage(
      [
        '@display-name=Nightbot;id=bot-1 :nightbot!nightbot@nightbot.tmi.twitch.tv PRIVMSG #meu_canal :Siga nas redes!',
        '@display-name=Viewer1;id=cmd-1 :viewer1!viewer1@viewer1.tmi.twitch.tv PRIVMSG #meu_canal :!discord',
        '@display-name=Alex;id=ok-1 :alex!alex@alex.tmi.twitch.tv PRIVMSG #meu_canal :Salve chat!',
        '@display-name=Alex;id=ok-1 :alex!alex@alex.tmi.twitch.tv PRIVMSG #meu_canal :Salve chat!',
      ].join('\r\n') + '\r\n',
    );

    expect(ignored).toEqual(['bot', 'command', 'duplicate']);
    expect(comments).toHaveLength(1);
    expect(comments[0]).toMatchObject({
      id: 'ok-1',
      userName: 'Alex',
      userLogin: 'alex',
      userComment: 'Salve chat!',
      channel: 'meu_canal',
    });
  });

  it('reports an error when channel name is invalid', () => {
    const errors: string[] = [];
    const statuses: TwitchConnectionStatus[] = [];

    connectTwitchChat({
      channelLogin: 'canal inválido!!!',
      onComment: () => {},
      onStatusChange: (status) => statuses.push(status),
      onError: (message) => errors.push(message),
    });

    expect(MockWebSocket.instances).toHaveLength(0);
    expect(statuses).toContain('error');
    expect(errors[0]).toContain('inválido');
  });
});
