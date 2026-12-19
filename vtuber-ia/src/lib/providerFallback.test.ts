import { describe, expect, it, vi } from 'vitest';
import type { TTSSettings } from '../types/settings';
import {
  classifyProviderError,
  computeCooldownUntil,
  createDefaultLlmFallbackProviders,
  createDefaultTtsFallbackProviders,
  getNextMidnightPacificMs,
  moveProviderInList,
  normalizeTtsFallbackProviders,
  type LlmFallbackProviderConfig,
  type ProviderCooldownMap,
} from './providerFallback';
import {
  AllLlmProvidersExhaustedError,
  runLlmWithFallback,
} from './llmFallbackRunner';
import {
  fetchAzureSpeechAudio,
  speakResponseWithFallback,
} from './speechPipeline';
import { buildSecuritySystemPromptBlock } from './safety';
import {
  fetchLlmProviderModels,
  fetchTtsProviderVoices,
  resolveLiveModelOrDefault,
} from './providerCatalog';

function formatPacificHourMinute(ms: number): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

describe('providerFallback (Fase 4.5)', () => {
  it('calculates next midnight in Pacific Time accurately (PST and PDT)', () => {
    const winterNow = Date.UTC(2026, 11, 16, 23, 0, 0); // Dec 16, 2026 15:00 PST
    const winterMidnight = getNextMidnightPacificMs(winterNow);
    expect(winterMidnight).toBeGreaterThan(winterNow);
    expect(formatPacificHourMinute(winterMidnight)).toMatch(/^(00|24):00:00$/);

    const summerNow = Date.UTC(2026, 6, 10, 18, 30, 0); // Jul 10, 2026 11:30 PDT
    const summerMidnight = getNextMidnightPacificMs(summerNow);
    expect(summerMidnight).toBeGreaterThan(summerNow);
    expect(formatPacificHourMinute(summerMidnight)).toMatch(/^(00|24):00:00$/);
  });

  it('uses Pacific midnight cooldown for Gemini 429 and keeps card/billing providers disabled by default', () => {
    const now = Date.UTC(2026, 11, 16, 20, 0, 0);
    const geminiUntil = computeCooldownUntil('gemini', 'quota_429', now);
    expect(geminiUntil).toBe(getNextMidnightPacificMs(now));

    const geminiTtsUntil = computeCooldownUntil('geminiTts', 'quota_429', now);
    expect(geminiTtsUntil).toBe(getNextMidnightPacificMs(now));

    const defaultLlms = createDefaultLlmFallbackProviders();
    const cerebras = defaultLlms.find((p) => p.id === 'cerebras');
    expect(cerebras?.enabled).toBe(false);
    expect(cerebras?.requiresBillingOrCard).toBe(true);

    const defaultTts = createDefaultTtsFallbackProviders();
    const azure = defaultTts.find((p) => p.id === 'azureSpeech');
    expect(azure?.enabled).toBe(false);
    expect(azure?.requiresBillingOrCard).toBe(true);
    expect(defaultTts[defaultTts.length - 1]?.id).toBe('kokoro');
    expect(defaultTts[defaultTts.length - 1]?.lockedLast).toBe(true);
  });

  it('always locks Kokoro as the last TTS provider even after reordering or normalization', () => {
    const normalized = normalizeTtsFallbackProviders([
      { id: 'kokoro', enabled: true },
      { id: 'geminiTts', enabled: true },
    ]);
    expect(normalized[normalized.length - 1]?.id).toBe('kokoro');

    const lastIdx = normalized.length - 1;
    const movedUp = moveProviderInList(normalized, lastIdx, 'up');
    expect(movedUp[movedUp.length - 1]?.id).toBe('kokoro');

    const movedIntoKokoro = moveProviderInList(normalized, lastIdx - 1, 'down');
    expect(movedIntoKokoro[movedIntoKokoro.length - 1]?.id).toBe('kokoro');
  });

  it('switches LLM from Gemini to Groq on 429 without looping and preserves personality + safety prompt', async () => {
    const now = Date.UTC(2026, 11, 16, 22, 0, 0);
    const providers: LlmFallbackProviderConfig[] = [
      {
        id: 'gemini',
        label: 'Gemini',
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        apiKey: 'fake-gemini-key',
      },
      {
        id: 'groq',
        label: 'Groq',
        enabled: true,
        model: 'qwen/qwen3.8-27b',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: 'fake-groq-key',
      },
    ];

    const attempts: string[] = [];
    const seenPrompts: string[] = [];
    const systemPrompt = `Você é a Miko.\n\n${buildSecuritySystemPromptBlock()}`;

    const result = await runLlmWithFallback({
      providers,
      cooldowns: {},
      messages: [{ role: 'user', content: 'Oi!' }],
      systemPrompt,
      nowMs: now,
      executeProvider: async ({ provider, systemPrompt: sp }) => {
        attempts.push(provider.id);
        seenPrompts.push(sp);
        if (provider.id === 'gemini') {
          throw new Error('HTTP 429 RESOURCE_EXHAUSTED');
        }
        return '[happy] Oi! Tudo ótimo por aqui!';
      },
    });

    expect(attempts).toEqual(['gemini', 'groq']);
    expect(result.providerId).toBe('groq');
    expect(result.text).toBe('[happy] Oi! Tudo ótimo por aqui!');
    expect(result.switchedReason).toContain('429');
    expect(result.cooldowns.gemini?.until).toBe(getNextMidnightPacificMs(now));
    // Exact same personality + safety rules passed to fallback provider
    expect(seenPrompts[0]).toBe(systemPrompt);
    expect(seenPrompts[1]).toBe(systemPrompt);

    // Second call while Gemini is on cooldown must skip Gemini completely (no retry loop)
    attempts.length = 0;
    const second = await runLlmWithFallback({
      providers,
      cooldowns: result.cooldowns,
      messages: [{ role: 'user', content: 'Tudo bem?' }],
      systemPrompt,
      nowMs: now + 10_000,
      executeProvider: async ({ provider }) => {
        attempts.push(provider.id);
        return 'Sim!';
      },
    });
    expect(attempts).toEqual(['groq']);
    expect(second.providerId).toBe('groq');
  });

  it('handles network failure, 5xx, and all LLM providers exhausted with clear Portuguese error', async () => {
    const now = Date.UTC(2026, 11, 16, 22, 0, 0);
    const providers: LlmFallbackProviderConfig[] = [
      {
        id: 'gemini',
        label: 'Gemini',
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        apiKey: 'fake-gemini-key',
      },
      {
        id: 'groq',
        label: 'Groq',
        enabled: true,
        model: 'qwen/qwen3.8-27b',
        apiKey: 'fake-groq-key',
      },
      {
        id: 'openrouter',
        label: 'OpenRouter',
        enabled: true,
        model: 'openrouter/free',
        apiKey: 'fake-or-key',
      },
    ];

    const attempts: string[] = [];
    await expect(
      runLlmWithFallback({
        providers,
        cooldowns: {},
        messages: [{ role: 'user', content: 'Teste' }],
        systemPrompt: 'Teste',
        nowMs: now,
        executeProvider: async ({ provider }) => {
          attempts.push(provider.id);
          if (provider.id === 'gemini') throw new Error('Failed to fetch');
          if (provider.id === 'groq') throw new Error('HTTP 503 Service Unavailable');
          throw new Error('HTTP 429 Too Many Requests');
        },
      }),
    ).rejects.toThrow(AllLlmProvidersExhaustedError);

    // Tried each provider exactly once (no loop)
    expect(attempts).toEqual(['gemini', 'groq', 'openrouter']);
    expect(classifyProviderError(new Error('Failed to fetch'))).toBe('network');
    expect(classifyProviderError(new Error('HTTP 503'))).toBe('server_5xx');
  });

  it('falls back through TTS chain (Gemini 429 -> Inworld network error -> Kokoro) without retrying failed providers', async () => {
    const now = Date.UTC(2026, 11, 16, 22, 0, 0);
    const tts: TTSSettings = {
      engine: 'geminiTts',
      speaker: 'Zephyr',
      geminiTtsEnabled: true,
      speechChunkMode: 'sentence',
      kokoroFallback: {
        enabled: true,
        apiUrl: 'http://localhost:8880/v1',
        model: 'kokoro',
        voice: 'pf_dora',
        speed: '1.0',
      },
      fallbackProviders: [
        {
          id: 'geminiTts',
          label: 'Gemini TTS',
          enabled: true,
          apiKey: 'fake-gemini-key',
          voice: 'Zephyr',
        },
        {
          id: 'inworld',
          label: 'Inworld TTS',
          enabled: true,
          apiKey: 'fake-inworld-key',
          voice: 'Davi',
        },
        {
          id: 'kokoro',
          label: 'Kokoro local (reserva final)',
          enabled: true,
          apiKey: '',
          voice: 'pf_dora',
          lockedLast: true,
        },
      ],
    };

    const attempts: string[] = [];
    const played: number[] = [];
    let latestCooldowns: ProviderCooldownMap = {};
    const statuses: string[] = [];

    await speakResponseWithFallback({
      text: 'Primeira frase. Segunda frase.',
      tts,
      geminiApiKey: 'fake-gemini-key',
      fallbackVoiceOptions: { engineType: 'none', speaker: '' },
      nowMs: now,
      onAudioPlay: async (buf) => {
        played.push(buf.byteLength);
      },
      onStatusChange: (status) => {
        if (status.activeProviderId) {
          statuses.push(`${status.activeProviderId}:${status.fallbackReason ?? ''}`);
        }
      },
      onCooldownsChange: (next) => {
        latestCooldowns = next;
      },
      synthesizeProvider: async ({ provider }) => {
        attempts.push(provider.id);
        if (provider.id === 'geminiTts') {
          throw new Error('HTTP 429 quota exceeded');
        }
        if (provider.id === 'inworld') {
          throw new Error('Failed to fetch');
        }
        return new ArrayBuffer(16);
      },
    });

    // Sentence 1 tries geminiTts -> inworld -> kokoro; Sentence 2 goes straight to kokoro!
    expect(attempts).toEqual(['geminiTts', 'inworld', 'kokoro', 'kokoro']);
    expect(played).toEqual([16, 16]);
    expect(latestCooldowns.geminiTts?.until).toBe(getNextMidnightPacificMs(now));
    expect(latestCooldowns.inworld?.errorKind).toBe('network');
    expect(statuses.some((s) => s.startsWith('kokoro:'))).toBe(true);

    // Calling again while cloud providers are on cooldown skips them completely
    attempts.length = 0;
    const onProviderCall = vi.fn();
    await speakResponseWithFallback({
      text: 'Terceira frase.',
      tts,
      geminiApiKey: 'fake-gemini-key',
      fallbackVoiceOptions: { engineType: 'none', speaker: '' },
      cooldowns: latestCooldowns,
      nowMs: now + 5_000,
      onProviderCall,
      onAudioPlay: async () => {},
      synthesizeProvider: async ({ provider }) => {
        attempts.push(provider.id);
        return new ArrayBuffer(8);
      },
    });
    expect(attempts).toEqual(['kokoro']);
    expect(onProviderCall).toHaveBeenCalledWith('kokoro');
  });

  it('enforces reviewed defaults: Groq production model, TTS order, Inworld disabled with one-time trial notice', () => {
    const defaultLlms = createDefaultLlmFallbackProviders();
    const groq = defaultLlms.find((p) => p.id === 'groq');
    expect(groq?.model).toBe('llama-3.1-8b-instant');

    const defaultTts = createDefaultTtsFallbackProviders();
    expect(defaultTts.map((p) => p.id)).toEqual([
      'geminiTts',
      'azureSpeech',
      'cartesia',
      'elevenLabs',
      'inworld',
      'kokoro',
    ]);
    const inworld = defaultTts.find((p) => p.id === 'inworld');
    expect(inworld?.enabled).toBe(false);
    expect(inworld?.notice?.toLowerCase()).toContain('cota única de teste');
    expect(defaultTts.find((p) => p.id === 'azureSpeech')?.enabled).toBe(false);
    expect(defaultTts.find((p) => p.id === 'cartesia')?.enabled).toBe(false);
    expect(defaultTts.find((p) => p.id === 'elevenLabs')?.enabled).toBe(false);
    expect(defaultTts.find((p) => p.id === 'kokoro')?.enabled).toBe(true);
  });

  it('falls back safely to verified default model when a chosen model is removed by the provider', async () => {
    const check = resolveLiveModelOrDefault('llm', 'groq', 'modelo-antigo-removido', [
      { id: 'llama-3.1-8b-instant', label: 'llama-3.1-8b-instant' },
      { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile' },
    ]);
    expect(check.model).toBe('llama-3.1-8b-instant');
    expect(check.warning).toContain('modelo-antigo-removido');

    const seenModels: string[] = [];
    const result = await runLlmWithFallback({
      providers: [
        {
          id: 'groq',
          label: 'Groq',
          enabled: true,
          model: 'modelo-removido',
          apiKey: 'fake-groq-key',
        },
      ],
      cooldowns: {},
      messages: [{ role: 'user', content: 'Oi' }],
      systemPrompt: 'Teste',
      executeProvider: async ({ provider }) => {
        seenModels.push(provider.model);
        if (provider.model === 'modelo-removido') {
          throw new Error('HTTP 404 model_not_found: modelo-removido does not exist');
        }
        return 'Resposta com modelo padrão!';
      },
    });

    expect(seenModels).toEqual(['modelo-removido', 'llama-3.1-8b-instant']);
    expect(result.text).toBe('Resposta com modelo padrão!');
    expect(result.switchedReason).toContain('llama-3.1-8b-instant');
  });

  it('sends Gemini API key in x-goog-api-key header and never in query string', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        models: [
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await fetchLlmProviderModels({
        id: 'gemini',
        label: 'Gemini',
        enabled: true,
        model: 'gemini-2.5-flash',
        apiKey: 'AIzaSyFakeKey1234567890abcdef',
      });

      expect(result.source).toBe('live');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
        string,
        RequestInit | undefined,
      ];
      expect(calledUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models');
      expect(calledUrl).not.toContain('?key=');
      expect(calledInit?.headers).toEqual({
        'x-goog-api-key': 'AIzaSyFakeKey1234567890abcdef',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to brazilsouth when Azure Speech region contains invalid characters', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            ShortName: 'pt-BR-FranciscaNeural',
            LocalName: 'Francisca',
            Locale: 'pt-BR',
            Gender: 'Female',
          },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(8),
      });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const catalogResult = await fetchTtsProviderVoices({
        id: 'azureSpeech',
        label: 'Azure Speech',
        enabled: true,
        voice: 'pt-BR-FranciscaNeural',
        apiKey: 'fake-azure-key',
        region: 'evil.com/path#',
      });

      expect(catalogResult.source).toBe('live');
      expect(fetchMock.mock.calls[0]?.[0]).toBe(
        'https://brazilsouth.tts.speech.microsoft.com/cognitiveservices/voices/list',
      );

      await fetchAzureSpeechAudio({
        text: 'Olá!',
        apiKey: 'fake-azure-key',
        region: 'bad region!@',
        voice: 'pt-BR-FranciscaNeural',
      });

      expect(fetchMock.mock.calls[1]?.[0]).toBe(
        'https://brazilsouth.tts.speech.microsoft.com/cognitiveservices/v1',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('calls Anthropic via local proxy with Prompt Caching and native multimodal image blocks', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        content: [{ type: 'text', text: 'Resposta da Claude com cache!' }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await runLlmWithFallback({
        providers: [
          {
            id: 'anthropic',
            label: 'Anthropic (Claude — BYOK)',
            enabled: true,
            model: 'claude-3-5-haiku-latest',
            endpoint: '/api/anthropic/v1/messages',
            apiKey: 'sk-ant-fake-key-1234567890',
            tier: 'paid',
            supportsPromptCaching: true,
            supportsVision: true,
          },
        ],
        cooldowns: {},
        messages: [{ role: 'user', content: 'Olha a tela!' }],
        systemPrompt: 'Você é Miko.',
        imageDataUrl: 'data:image/jpeg;base64,AAAA',
      });

      expect(result.text).toBe('Resposta da Claude com cache!');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('/api/anthropic/v1/messages');
      const body = JSON.parse(String(init.body)) as {
        system: Array<{ cache_control?: { type: string } }>;
        messages: Array<{ content: Array<{ type: string }> }>;
      };
      expect(body.system[0]?.cache_control?.type).toBe('ephemeral');
      expect(body.messages[0]?.content[1]?.type).toBe('image');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ignores late onPartial emissions from a timed-out/failed provider after switching to fallback', async () => {
    let stalePartialEmitter: ((partial: string) => void) | null = null;
    const seenPartials: string[] = [];

    const result = await runLlmWithFallback({
      providers: [
        {
          id: 'gemini',
          label: 'Gemini',
          enabled: true,
          model: 'gemini-2.5-flash-lite',
          apiKey: 'fake-gemini-key',
        },
        {
          id: 'groq',
          label: 'Groq',
          enabled: true,
          model: 'llama-3.1-8b-instant',
          apiKey: 'fake-groq-key',
        },
      ],
      cooldowns: {},
      messages: [{ role: 'user', content: 'Oi' }],
      systemPrompt: 'Teste',
      onPartial: (text) => {
        seenPartials.push(text);
      },
      executeProvider: async ({ provider, onPartial }) => {
        if (provider.id === 'gemini') {
          stalePartialEmitter = onPartial ?? null;
          onPartial?.('Parcial antigo...');
          throw new Error('HTTP 500 upstream error');
        }
        // Simulate a late chunk arriving from the failed provider while Groq is running
        stalePartialEmitter?.('Lixo tardio do Gemini');
        onPartial?.('Primeira frase do Groq! ');
        return 'Primeira frase do Groq! Segunda frase.';
      },
    });

    expect(result.providerId).toBe('groq');
    expect(seenPartials).toEqual(['Parcial antigo...', 'Primeira frase do Groq! ']);
  });
});
