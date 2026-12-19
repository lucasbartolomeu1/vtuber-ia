import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { TTSSettings } from '../types/settings';
import {
  createStreamingSpeechSession,
  resolveGeminiSpeaker,
  speakResponseWithFallback,
  type VoicePlaybackStatus,
} from './speechPipeline';

const geminiFetchMock = vi.fn();
const kokoroFetchMock = vi.fn();

vi.mock('@aituber-onair/core', () => {
  return {
    GeminiTtsEngine: class {
      setModel() {}
      setLanguageCode() {}
      setPrompt() {}
      fetchAudio = geminiFetchMock;
    },
    OpenAiCompatibleEngine: class {
      setApiEndpoint() {}
      setModel() {}
      setSpeed() {}
      fetchAudio = kokoroFetchMock;
    },
    VoiceEngineAdapter: class {
      speak = vi.fn().mockResolvedValue(undefined);
    },
    resolveOpenAICompatibleSpeechEndpoint: (url: string) => ({
      speechUrl: `${url.replace(/\/+$/, '')}/audio/speech`,
    }),
  };
});

function makeTtsSettings(overrides?: Partial<TTSSettings>): TTSSettings {
  return {
    engine: 'geminiTts',
    speaker: 'Zephyr',
    geminiTtsEnabled: true,
    geminiTtsCustomVoiceId: '',
    geminiTtsModel: 'gemini-3.8-flash-lite-tts',
    geminiTtsLanguageCode: 'pt-BR',
    geminiTtsPrompt: '',
    speechChunkMode: 'sentence',
    kokoroFallback: {
      enabled: true,
      apiUrl: 'http://localhost:8880/v1',
      model: 'kokoro',
      voice: 'pf_dora',
      speed: '1.0',
      apiKey: '',
    },
    ...overrides,
  };
}

describe('speechPipeline', () => {
  beforeEach(() => {
    geminiFetchMock.mockReset();
    kokoroFetchMock.mockReset();
  });

  it('uses custom voice_... ID when provided', () => {
    expect(
      resolveGeminiSpeaker(
        makeTtsSettings({
          speaker: 'Zephyr',
          geminiTtsCustomVoiceId: 'voice_abc123',
        }),
      ),
    ).toBe('voice_abc123');
    expect(resolveGeminiSpeaker(makeTtsSettings({ speaker: 'Aoede' }))).toBe(
      'Aoede',
    );
  });

  it('splits into sentences and plays them in order', async () => {
    const played: number[] = [];
    geminiFetchMock
      .mockResolvedValueOnce(new Uint8Array([1]).buffer)
      .mockResolvedValueOnce(new Uint8Array([2]).buffer);

    await speakResponseWithFallback({
      text: 'Primeira frase! Segunda frase.',
      tts: makeTtsSettings({ speechChunkMode: 'sentence' }),
      geminiApiKey: 'test-key',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      onAudioPlay: async (buf) => {
        played.push(new Uint8Array(buf)[0]);
      },
    });

    expect(geminiFetchMock).toHaveBeenCalledTimes(2);
    expect(played).toEqual([1, 2]);
  });

  it('switches immediately to Kokoro when Gemini TTS is disabled', async () => {
    const statuses: VoicePlaybackStatus[] = [];
    kokoroFetchMock.mockResolvedValue(new Uint8Array([9]).buffer);

    await speakResponseWithFallback({
      text: 'Teste de reserva.',
      tts: makeTtsSettings({ geminiTtsEnabled: false }),
      geminiApiKey: 'test-key',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      onAudioPlay: async () => {},
      onStatusChange: (s) => statuses.push(s),
    });

    expect(geminiFetchMock).not.toHaveBeenCalled();
    expect(kokoroFetchMock).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)?.activeSource).toBe('kokoro');
  });

  it('falls back to Kokoro on Gemini TTS 429 error without retrying Gemini', async () => {
    geminiFetchMock.mockRejectedValueOnce(new Error('HTTP 429 quota exceeded'));
    kokoroFetchMock
      .mockResolvedValueOnce(new Uint8Array([10]).buffer)
      .mockResolvedValueOnce(new Uint8Array([20]).buffer);

    const played: number[] = [];
    await speakResponseWithFallback({
      text: 'Frase um. Frase dois.',
      tts: makeTtsSettings({ speechChunkMode: 'sentence' }),
      geminiApiKey: 'test-key',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      onAudioPlay: async (buf) => {
        played.push(new Uint8Array(buf)[0]);
      },
    });

    expect(geminiFetchMock).toHaveBeenCalledTimes(1);
    expect(kokoroFetchMock).toHaveBeenCalledTimes(2);
    expect(played).toEqual([10, 20]);
  });

  it('falls back to default Kokoro voice (pf_dora) with warning when configured Kokoro voice fails', async () => {
    const statuses: VoicePlaybackStatus[] = [];
    kokoroFetchMock
      .mockRejectedValueOnce(new Error('Voice not found'))
      .mockResolvedValueOnce(new Uint8Array([42]).buffer);

    const played: number[] = [];
    await speakResponseWithFallback({
      text: 'Testando fallback de voz Kokoro.',
      tts: makeTtsSettings({
        geminiTtsEnabled: false,
        kokoroFallback: {
          enabled: true,
          apiUrl: 'http://localhost:8880/v1',
          model: 'kokoro',
          voice: 'voz_inexistente',
          speed: '1.0',
          apiKey: '',
        },
      }),
      geminiApiKey: '',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      onAudioPlay: async (buf) => {
        played.push(new Uint8Array(buf)[0]);
      },
      onStatusChange: (s) => statuses.push(s),
    });

    expect(kokoroFetchMock).toHaveBeenCalledTimes(2);
    expect(kokoroFetchMock.mock.calls[0][1]).toBe('voz_inexistente');
    expect(kokoroFetchMock.mock.calls[1][1]).toBe('pf_dora');
    expect(played).toEqual([42]);
    expect(statuses.at(-1)?.fallbackReason).toContain('pf_dora');
  });
});

describe('createStreamingSpeechSession', () => {
  it('synthesizes with prefetch and plays sentences strictly in order', async () => {
    const synthesized: string[] = [];
    const played: number[] = [];

    const session = createStreamingSpeechSession({
      tts: makeTtsSettings(),
      geminiApiKey: 'test-key',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      synthesizeProvider: async ({ text }) => {
        synthesized.push(text);
        return new Uint8Array([synthesized.length]).buffer;
      },
      onAudioPlay: async (buf) => {
        played.push(new Uint8Array(buf)[0]);
      },
    });

    session.enqueueSentence('Primeira frase.');
    session.enqueueSentence('Segunda frase.');
    session.enqueueSentence('Terceira frase.');
    await session.finish();

    expect(synthesized).toEqual([
      'Primeira frase.',
      'Segunda frase.',
      'Terceira frase.',
    ]);
    expect(played).toEqual([1, 2, 3]);
  });

  it('cancels immediately on safety block and stops playing remaining sentences', async () => {
    const played: number[] = [];
    let releaseFirstPlay!: () => void;
    const firstPlayStarted = new Promise<void>((resolve) => {
      releaseFirstPlay = resolve;
    });

    let resumeFirstPlay!: () => void;
    const firstPlayGate = new Promise<void>((resolve) => {
      resumeFirstPlay = resolve;
    });

    const session = createStreamingSpeechSession({
      tts: makeTtsSettings(),
      geminiApiKey: 'test-key',
      fallbackVoiceOptions: { engineType: 'geminiTts', speaker: 'Zephyr' },
      synthesizeProvider: async ({ text }) => {
        return new Uint8Array([text.length]).buffer;
      },
      onAudioPlay: async (buf) => {
        played.push(new Uint8Array(buf)[0]);
        if (played.length === 1) {
          releaseFirstPlay();
          await firstPlayGate;
        }
      },
    });

    session.enqueueSentence('Frase segura.');
    session.enqueueSentence('Segunda frase que deve ser cancelada.');

    await firstPlayStarted;
    session.cancel();
    resumeFirstPlay();
    await session.finish();

    expect(played).toHaveLength(1);
  });
});
