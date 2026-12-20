import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CARTESIA_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_OPENAI_COMPATIBLE_ENDPOINT,
  DEFAULT_OPENAI_COMPATIBLE_MODEL,
  DEFAULT_TTS_SPEAKER_BY_ENGINE,
  SETTINGS_SCHEMA_VERSION,
  buildNextLlmProviderPatch,
  buildNextTtsEnginePatch,
  getDefaultSettings,
  migrateRawSettings,
  normalizeAppSettings,
  normalizeTtsSettings,
  parseStoredSettings,
  serializeSettings,
} from './settingsSchema';

describe('settingsSchema', () => {
  it('returns valid defaults with schemaVersion 2 for null or invalid JSON', () => {
    const fromNull = parseStoredSettings(null);
    const fromInvalid = parseStoredSettings('{not-valid-json');

    expect(fromNull.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
    expect(fromNull.schemaVersion).toBe(2);
    expect(fromInvalid).toEqual(getDefaultSettings());
  });

  it('migrates v0 settings to v2 while preserving keys, stripping emotion instructions, seeding fallbacks, and removing kizuna/manneri', () => {
    const legacyV0 = {
      llm: {
        provider: 'openai',
        model: 'gpt-5-nano',
        systemPrompt:
          'Você é uma VTuber simpática.\nComece cada resposta com uma etiqueta de emoção como [happy], [sad], [angry], [surprised] ou [neutral].',
        apiKeys: {
          openai: 'sk-openai-test',
          gemini: 'gm-key-test',
          openrouter: 'or-key-test',
        },
      },
      tts: {
        engine: 'openai',
        speaker: 'nova',
        geminiTtsEnabled: true,
        kokoroFallback: {
          enabled: true,
          apiUrl: 'http://localhost:8880/v1',
          model: 'kokoro',
          voice: 'pf_dora',
          speed: '1.1',
          apiKey: 'kokoro-secret',
        },
      },
      stream: {
        platform: 'twitch',
        twitchChannel: 'my_channel',
      },
      manneri: {
        enabled: true,
        similarityThreshold: 0.8,
      },
      kizuna: {
        enabled: true,
      },
    };

    const migration = migrateRawSettings(legacyV0);
    expect(migration.fromVersion).toBe(0);
    expect(migration.toVersion).toBe(2);
    expect(migration.didMigrate).toBe(true);
    expect('manneri' in migration.migrated).toBe(false);
    expect('kizuna' in migration.migrated).toBe(false);

    const parsed = parseStoredSettings(JSON.stringify(legacyV0));
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.llm.apiKeys.openai).toBe('sk-openai-test');
    expect(parsed.llm.apiKeys.gemini).toBe('gm-key-test');
    expect(parsed.llm.apiKeys.openrouter).toBe('or-key-test');
    expect(parsed.llm.systemPrompt).toContain('Você é uma VTuber simpática.');
    expect(parsed.llm.systemPrompt).not.toContain('[happy]');
    expect(parsed.llm.fallbackProviders?.some((p) => p.id === 'gemini' && p.apiKey === 'gm-key-test')).toBe(true);
    expect(parsed.tts.fallbackProviders?.some((p) => p.id === 'kokoro' && p.apiKey === 'kokoro-secret')).toBe(true);
    expect(parsed.stream.platform).toBe('twitch');
    expect(parsed.stream.twitchChannel).toBe('my_channel');
    expect('manneri' in (parsed as unknown as Record<string, unknown>)).toBe(false);
    expect('kizuna' in (parsed as unknown as Record<string, unknown>)).toBe(false);
  });

  it('is idempotent when running migrateRawSettings twice or on v2 settings', () => {
    const legacyV0 = {
      llm: {
        provider: 'openai',
        model: 'gpt-5.6-luna',
        apiKeys: { openai: 'sk-123' },
      },
      kizuna: { enabled: true },
      manneri: { enabled: false },
    };

    const first = migrateRawSettings(legacyV0);
    const second = migrateRawSettings(first.migrated);

    expect(first.didMigrate).toBe(true);
    expect(second.fromVersion).toBe(2);
    expect(second.toVersion).toBe(2);
    expect(second.didMigrate).toBe(false);
    expect(second.migrated).toEqual(first.migrated);
  });

  it('serializes settings with schemaVersion 2', () => {
    const defaults = getDefaultSettings();
    const serialized = serializeSettings({ ...defaults, schemaVersion: undefined });
    const parsed = JSON.parse(serialized) as { schemaVersion?: number };
    expect(parsed.schemaVersion).toBe(SETTINGS_SCHEMA_VERSION);
  });

  it('clamps lipSyncGain and expressionIntensity in normalizeAppSettings', () => {
    const high = normalizeAppSettings({
      schemaVersion: 2,
      visual: {
        lipSyncGain: 10,
        expressionIntensity: 5,
      },
    });
    expect(high.visual.lipSyncGain).toBe(2.0);
    expect(high.visual.expressionIntensity).toBe(1.0);

    const low = normalizeAppSettings({
      schemaVersion: 2,
      visual: {
        lipSyncGain: -3,
        expressionIntensity: -1,
      },
    });
    expect(low.visual.lipSyncGain).toBe(0.2);
    expect(low.visual.expressionIntensity).toBe(0);
  });

  it('normalizes TTS settings defaults and invalid OpenAI speaker', () => {
    const defaults = getDefaultSettings();
    const normalized = normalizeTtsSettings({
      ...defaults.tts,
      engine: 'openai',
      openAiModel: '   ',
      geminiTtsModel: '',
      cartesiaModel: '',
      speaker: 'non-existent-speaker',
    });

    expect(normalized.openAiModel).toBe('tts-1');
    expect(normalized.geminiTtsModel).toBe(DEFAULT_GEMINI_TTS_MODEL);
    expect(normalized.cartesiaModel).toBe(DEFAULT_CARTESIA_MODEL);
    expect(normalized.speaker).toBe('alloy');
  });

  it('builds next LLM provider patch with provider-specific defaults', () => {
    const prev = getDefaultSettings().llm;

    const openAiCompat = buildNextLlmProviderPatch(
      { ...prev, endpoint: '' },
      'openai-compatible',
    );
    expect(openAiCompat.provider).toBe('openai-compatible');
    expect(openAiCompat.model).toBe(DEFAULT_OPENAI_COMPATIBLE_MODEL);
    expect(openAiCompat.endpoint).toBe(DEFAULT_OPENAI_COMPATIBLE_ENDPOINT);

    const kimi = buildNextLlmProviderPatch(prev, 'kimi');
    expect(kimi.provider).toBe('kimi');
    expect(kimi.model).toBe('kimi-k3.1-pro');
  });

  it('builds next TTS engine patch with engine speaker and fallback fields', () => {
    const prev = {
      ...getDefaultSettings().tts,
      geminiTtsModel: '',
      geminiTtsLanguageCode: '',
      gradiumModel: 'gradium-tts-beta' as const,
    };

    const geminiPatch = buildNextTtsEnginePatch(prev, 'geminiTts');
    expect(geminiPatch.engine).toBe('geminiTts');
    expect(geminiPatch.speaker).toBe(DEFAULT_TTS_SPEAKER_BY_ENGINE.geminiTts);
    expect(geminiPatch.geminiTtsModel).toBe(DEFAULT_GEMINI_TTS_MODEL);
    expect(geminiPatch.geminiTtsLanguageCode).toBe('ja-JP');

    const gradiumPatch = buildNextTtsEnginePatch(prev, 'gradium');
    expect(gradiumPatch.engine).toBe('gradium');
    expect(gradiumPatch.speaker).toBe(DEFAULT_TTS_SPEAKER_BY_ENGINE.gradium);
    expect(gradiumPatch.gradiumModel).toBe('default');
  });
});
