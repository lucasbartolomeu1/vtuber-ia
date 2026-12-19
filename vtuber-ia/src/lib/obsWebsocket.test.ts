import { describe, expect, it } from 'vitest';
import {
  ObsWebsocketClient,
  computeObsWebSocketAuth,
  validateLocalObsWebsocketUrl,
  type WebSocketLike,
} from './obsWebsocket';

class MockWebSocket implements WebSocketLike {
  readyState = 1;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
  sent: Array<{ op: number; d: Record<string, unknown> }> = [];

  send(data: string): void {
    const parsed = JSON.parse(data) as { op: number; d: Record<string, unknown> };
    this.sent.push(parsed);

    if (parsed.op === 1) {
      // Respond with op:2 Identified
      queueMicrotask(() => {
        this.onmessage?.({ data: JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }) });
      });
    } else if (parsed.op === 6) {
      const requestId = parsed.d.requestId as string;
      const requestType = parsed.d.requestType as string;
      let responseData: Record<string, unknown> = {};
      if (requestType === 'GetSceneList') {
        responseData = { scenes: [{ sceneName: 'Jogo' }, { sceneName: 'Conversa' }] };
      } else if (requestType === 'GetInputList') {
        responseData = { inputs: [{ inputName: 'Captura de Jogo' }] };
      } else if (requestType === 'GetSourceScreenshot') {
        responseData = { imageData: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' };
      }
      queueMicrotask(() => {
        this.onmessage?.({
          data: JSON.stringify({
            op: 7,
            d: {
              requestId,
              requestType,
              requestStatus: { result: true, code: 100 },
              responseData,
            },
          }),
        });
      });
    }
  }

  close(): void {
    this.readyState = 3;
  }

  emitHello(withAuth = true): void {
    this.onmessage?.({
      data: JSON.stringify({
        op: 0,
        d: {
          obsWebSocketVersion: '5.4.0',
          rpcVersion: 1,
          ...(withAuth
            ? { authentication: { challenge: 'test-challenge', salt: 'test-salt' } }
            : {}),
        },
      }),
    });
  }
}

describe('obsWebsocket', () => {
  it('aceita apenas URLs estritamente locais (127.0.0.1 ou localhost)', () => {
    expect(validateLocalObsWebsocketUrl('ws://127.0.0.1:4455').valid).toBe(true);
    expect(validateLocalObsWebsocketUrl('ws://localhost:4455').valid).toBe(true);
    expect(validateLocalObsWebsocketUrl('ws://192.168.1.10:4455').valid).toBe(false);
    expect(validateLocalObsWebsocketUrl('ws://evil.example.com:4455').valid).toBe(false);
    expect(validateLocalObsWebsocketUrl('wss://127.0.0.1:4455').valid).toBe(false);
    expect(validateLocalObsWebsocketUrl('ws://user:pass@127.0.0.1:4455').valid).toBe(false);
  });

  it('calcula autenticação SHA-256 base64 corretamente', async () => {
    const auth = await computeObsWebSocketAuth('segredo123', 'sal', 'desafio');
    expect(typeof auth).toBe('string');
    expect(auth.length).toBeGreaterThan(20);
  });

  it('realiza handshake op:0 -> op:1 -> op:2 e executa GetSceneList, GetInputList e GetSourceScreenshot', async () => {
    let mockWs!: MockWebSocket;
    const client = new ObsWebsocketClient(() => {
      mockWs = new MockWebSocket();
      queueMicrotask(() => mockWs.emitHello(true));
      return mockWs;
    });

    await client.connect('ws://127.0.0.1:4455', 'minha-senha-obs');
    expect(client.isConnected).toBe(true);
    expect(mockWs.sent[0]?.op).toBe(1);
    expect(typeof mockWs.sent[0]?.d.authentication).toBe('string');

    const scenes = await client.getSceneList();
    expect(scenes).toEqual(['Jogo', 'Conversa']);

    const inputs = await client.getInputList();
    expect(inputs).toEqual(['Captura de Jogo']);

    const shot = await client.getSourceScreenshot('Captura de Jogo', 768, 0.72);
    expect(shot).toMatch(/^data:image\/jpeg;base64,/);

    client.disconnect();
    expect(client.isConnected).toBe(false);
  });

  it('bloqueia troca de cena e filtro fora da allowlist ou quando desativados', async () => {
    const client = new ObsWebsocketClient(() => {
      const ws = new MockWebSocket();
      queueMicrotask(() => ws.emitHello(false));
      return ws;
    });

    await client.connect('ws://127.0.0.1:4455');

    await expect(
      client.setCurrentProgramScene('Jogo', ['Jogo'], false),
    ).rejects.toThrow(/desativada/i);

    await expect(
      client.setCurrentProgramScene('CenaProibida', ['Jogo'], true),
    ).rejects.toThrow(/allowlist/i);

    await expect(
      client.setCurrentProgramScene('Jogo', ['Jogo'], true),
    ).resolves.toBeUndefined();

    await expect(
      client.setSourceFilterEnabled('Captura de Jogo', 'Blur', true, ['Outro'], true),
    ).rejects.toThrow(/allowlist/i);

    client.disconnect();
  });
});
