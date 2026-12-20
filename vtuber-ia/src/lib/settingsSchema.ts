import {
  AITuberOnAirCore,
  getDefaultXaiReasoningEffort,
} from '@aituber-onair/core';
import { DEFAULT_AVATAR_ID } from './avatarStorage';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  normalizeAvatarMotionSettings,
} from './avatarMotion';
import {
  DEFAULT_ARBITRATOR_SETTINGS,
  normalizeArbitratorSettings,
} from './arbitrator';
import {
  DEFAULT_COGNITIVE_SETTINGS,
  normalizeCognitiveSettings,
} from './cognitiveEngine';
import { normalizeEmotionEffectAnchors } from './emotionEffectAnchor';
import { normalizeEmotionExpressionMapsByAvatar } from './emotionMapping';
import { stripEmotionInstructionFromUserText } from './emotionParser';
import {
  DEFAULT_SYSTEM_SETTINGS,
  normalizeSystemSettings,
} from './hardwareProfile';
import { migrateSavedLlmModel } from './llmModels';
import {
  DEFAULT_OBS_WEBSOCKET_SETTINGS,
  normalizeObsWebsocketSettings,
} from './obsWebsocket';
import {
  createDefaultLlmFallbackProviders,
  createDefaultTtsFallbackProviders,
  normalizeLlmFallbackProviders,
  normalizeTtsFallbackProviders,
} from './providerFallback';
import {
  DEFAULT_BLOCKED_TERMS,
  DEFAULT_SAFETY_SETTINGS,
  normalizeSafetySettings,
} from './safety';
import {
  DEFAULT_SCREEN_VISION_SETTINGS,
  normalizeScreenVisionSettings,
} from './screenVision';
import {
  DEFAULT_SOUNDBOARD_SETTINGS,
  normalizeSoundboardSettings,
} from './soundboard';
import { DEFAULT_STAGE_SETTINGS, normalizeStageSettings } from './stageMode';
import { getOpenAiSpeakers } from './ttsModels';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  normalizeTwitchRolePriority,
} from './twitchRoles';
import {
  DEFAULT_LOCAL_WHISPER_URL,
  isSttProvider,
  isVoiceInputMode,
  isVoiceInputService,
  normalizeLocalVoiceInputSettings,
} from './voiceInput';
import {
  DEFAULT_VRM_EMOTION_EFFECT_MAP,
  isVrmReactionControlMode,
  normalizeVrmEmotionEffectMap,
} from './vrmReactions';
import { DEFAULT_PERSONALITY_ID } from '../personalities';
import type {
  AppSettings,
  ChatProviderOption,
  TTSEngineOption,
} from '../types/settings';

export type ApiKeyProvider = Exclude<ChatProviderOption, 'gemini-nano'>;

export const SETTINGS_STORAGE_KEY = 'react-vrm-app-settings';
export const SETTINGS_SCHEMA_VERSION = 2;

export const DEFAULT_AIVIS_CLOUD_MODEL_UUID =
  '22e8ed77-94fe-4ef2-871f-a86f94e9a579';
export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
export const DEFAULT_GEMINI_TTS_LANGUAGE_CODE = 'ja-JP';
export const DEFAULT_OPENAI_COMPATIBLE_MODEL = 'local-model';
export const DEFAULT_OPENAI_COMPATIBLE_ENDPOINT =
  'http://localhost:11434/v1/chat/completions';
export const DEFAULT_OPENAI_COMPATIBLE_TTS_ENDPOINT =
  'http://localhost:8880/v1/audio/speech';
export const DEFAULT_UNREAL_SPEECH_TTS_ENDPOINT =
  'https://api.v8.unrealspeech.com/stream';
export const DEFAULT_ELEVENLABS_TTS_ENDPOINT =
  'https://api.elevenlabs.io/v1/text-to-speech';
export const DEFAULT_ELEVENLABS_MODEL = 'eleven_flash_v2_5';
export const DEFAULT_ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128';
export const DEFAULT_FISH_AUDIO_TTS_ENDPOINT = '/api/fish-audio/v1/tts';
export const DEFAULT_FISH_AUDIO_VOICE_LIST_ENDPOINT = '/api/fish-audio/model';
export const DEFAULT_FISH_AUDIO_MODEL = 's2-pro';
export const DEFAULT_CARTESIA_TTS_ENDPOINT = 'https://api.cartesia.ai/tts/bytes';
export const DEFAULT_CARTESIA_VOICE_LIST_ENDPOINT =
  'https://api.cartesia.ai/voices';
export const DEFAULT_CARTESIA_MODEL = 'sonic-3.6';
export const DEFAULT_INWORLD_TTS_ENDPOINT =
  'https://api.inworld.ai/tts/v1/voice';
export const DEFAULT_INWORLD_MODEL = 'inworld-tts-2';
export const DEFAULT_INWORLD_AUDIO_ENCODING = 'MP3';
export const DEFAULT_INWORLD_SAMPLE_RATE_HERTZ = '48000';
export const DEFAULT_INWORLD_LANGUAGE = 'ja-JP';
export const DEFAULT_GRADIUM_TTS_ENDPOINT =
  'https://api.gradium.ai/api/post/speech/tts';
export const DEFAULT_GRADIUM_OUTPUT_FORMAT = 'wav';
export const DEFAULT_OPENROUTER_TTS_ENDPOINT =
  'https://openrouter.ai/api/v1/audio/speech';
export const DEFAULT_PIPER_PLUS_BASE_PATH = `${import.meta.env.BASE_URL}piper/`;
export const DEFAULT_PIPER_PLUS_MODEL_CONFIG_FILE = 'tsukuyomi-config.json';
export const DEFAULT_PIPER_PLUS_MODEL_FILE = 'tsukuyomi-wavlm-300epoch.onnx';
export const DEFAULT_PIPER_PLUS_VOICE_FILE = 'mei_normal.htsvoice';
export const DEFAULT_OPENROUTER_MAX_CANDIDATES = 1;

export const DEFAULT_TTS_SPEAKER_BY_ENGINE: Record<TTSEngineOption, string> = {
  openai: 'alloy',
  geminiTts: 'Zephyr',
  openaiCompatible: '',
  voicepeak: 'f1',
  voicevox: '',
  aivisSpeech: '',
  aivisCloud: DEFAULT_AIVIS_CLOUD_MODEL_UUID,
  minimax: 'Japanese_IntellectualSenior',
  xai: 'eve',
  unrealSpeech: 'af_bella',
  elevenLabs: '',
  fishAudio: '',
  cartesia: '',
  inworld: '',
  deepgram: 'flux-haley-en',
  gradium: 'YTpq7expH9539ERJ',
  // Preview voices are model-specific and must be chosen explicitly.
  openRouter: '',
  piperPlus: 'default',
  webSpeech: '',
  none: '',
};

export function getOrderedModels(provider: ChatProviderOption): string[] {
  const models = AITuberOnAirCore.getSupportedModels(provider);
  if (provider === 'claude') {
    return [...models].reverse();
  }
  return models;
}

export function normalizePositiveInteger(
  value: number | undefined,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

export function normalizeModelIds(modelIds: string[]): string[] {
  const normalized: string[] = [];
  const seen = new Set<string>();

  for (const modelId of modelIds) {
    const trimmed = modelId.trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    normalized.push(trimmed);
  }

  return normalized;
}

export function normalizeOpenRouterDynamicFreeModels(
  value: AppSettings['llm']['openRouterDynamicFreeModels'] | undefined,
): NonNullable<AppSettings['llm']['openRouterDynamicFreeModels']> {
  return {
    // Legacy probe results are IDs only, never current availability or pricing.
    models: normalizeModelIds(
      Array.isArray(value?.models)
        ? value.models.filter((id): id is string => typeof id === 'string')
        : [],
    ),
    fetchedAt:
      typeof value?.fetchedAt === 'number' && Number.isFinite(value.fetchedAt)
        ? value.fetchedAt
        : 0,
    maxCandidates: normalizePositiveInteger(
      value?.maxCandidates,
      DEFAULT_OPENROUTER_MAX_CANDIDATES,
    ),
  };
}

export function getDefaultSettings(): AppSettings {
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    llm: {
      provider: 'openai',
      model: 'gpt-5.6-luna',
      personalityId: DEFAULT_PERSONALITY_ID,
      systemPrompt: '',
      endpoint: DEFAULT_OPENAI_COMPATIBLE_ENDPOINT,
      xaiReasoningEffort: 'none',
      apiKeys: {
        openai: '',
        'openai-compatible': '',
        openrouter: '',
        gemini: '',
        claude: '',
        zai: '',
        kimi: '',
        xai: '',
        deepseek: '',
        mistral: '',
        sakana: '',
        sarashina: '',
        plamo: '',
      },
      budgetPreset: 'free',
      fallbackProviders: createDefaultLlmFallbackProviders(),
      openRouterDynamicFreeModels: {
        models: [],
        fetchedAt: 0,
        maxCandidates: DEFAULT_OPENROUTER_MAX_CANDIDATES,
      },
    },
    tts: {
      engine: 'openai' as TTSEngineOption,
      speaker: 'alloy',
      openAiModel: 'tts-1',
      openAiCompatibleApiKey: '',
      openAiCompatibleApiUrl: DEFAULT_OPENAI_COMPATIBLE_TTS_ENDPOINT,
      openAiCompatibleModel: DEFAULT_OPENAI_COMPATIBLE_MODEL,
      openAiCompatibleSpeed: '',
      openAiCompatibleInstructions: '',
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
      fallbackProviders: createDefaultTtsFallbackProviders(),
      aivisCloudApiKey: '',
      aivisCloudModelUuid: DEFAULT_AIVIS_CLOUD_MODEL_UUID,
      aivisCloudSpeakerUuid: '',
      aivisCloudStyleId: '',
      minimaxApiKey: '',
      minimaxGroupId: '',
      xaiLanguage: 'auto',
      xaiCodec: 'mp3',
      xaiSampleRate: 24000,
      xaiBitRate: 128000,
      unrealSpeechApiKey: '',
      unrealSpeechApiUrl: DEFAULT_UNREAL_SPEECH_TTS_ENDPOINT,
      unrealSpeechBitrate: '192k',
      unrealSpeechSpeed: '',
      unrealSpeechPitch: '',
      unrealSpeechCodec: 'libmp3lame',
      unrealSpeechTemperature: '',
      elevenLabsApiKey: '',
      elevenLabsApiUrl: DEFAULT_ELEVENLABS_TTS_ENDPOINT,
      elevenLabsModel: DEFAULT_ELEVENLABS_MODEL,
      elevenLabsOutputFormat: DEFAULT_ELEVENLABS_OUTPUT_FORMAT,
      elevenLabsLanguageCode: '',
      elevenLabsStability: '',
      elevenLabsSimilarityBoost: '',
      elevenLabsStyle: '',
      elevenLabsUseSpeakerBoost: 'default',
      elevenLabsSpeed: '',
      elevenLabsSeed: '',
      elevenLabsApplyTextNormalization: 'default',
      fishAudioApiKey: '',
      fishAudioApiUrl: DEFAULT_FISH_AUDIO_TTS_ENDPOINT,
      fishAudioVoiceListApiUrl: DEFAULT_FISH_AUDIO_VOICE_LIST_ENDPOINT,
      fishAudioModel: DEFAULT_FISH_AUDIO_MODEL,
      fishAudioFormat: 'mp3',
      fishAudioSampleRate: '44100',
      fishAudioMp3Bitrate: '128',
      fishAudioLatency: 'normal',
      fishAudioSpeed: '',
      cartesiaApiKey: '',
      cartesiaApiUrl: DEFAULT_CARTESIA_TTS_ENDPOINT,
      cartesiaVoiceListApiUrl: DEFAULT_CARTESIA_VOICE_LIST_ENDPOINT,
      cartesiaModel: DEFAULT_CARTESIA_MODEL,
      cartesiaLanguage: 'ja',
      cartesiaOutputContainer: 'wav',
      cartesiaSampleRate: '44100',
      cartesiaMp3Bitrate: '128000',
      inworldApiKey: '',
      inworldApiUrl: DEFAULT_INWORLD_TTS_ENDPOINT,
      inworldModel: DEFAULT_INWORLD_MODEL,
      inworldAudioEncoding: DEFAULT_INWORLD_AUDIO_ENCODING,
      inworldSampleRateHertz: DEFAULT_INWORLD_SAMPLE_RATE_HERTZ,
      inworldBitRate: '',
      inworldSpeakingRate: '',
      inworldLanguage: DEFAULT_INWORLD_LANGUAGE,
      inworldDeliveryMode: 'default',
      inworldTemperature: '',
      deepgramApiKey: '',
      deepgramApiUrl: '/api/deepgram/v2/speak',
      deepgramVoiceListApiUrl: '/api/deepgram/v2/models',
      deepgramSpeed: '',
      gradiumModel: 'default',
      gradiumApiKey: '',
      gradiumApiUrl: DEFAULT_GRADIUM_TTS_ENDPOINT,
      gradiumOutputFormat: DEFAULT_GRADIUM_OUTPUT_FORMAT,
      gradiumTemperature: '',
      gradiumVoiceSimilarity: '',
      gradiumPaddingBonus: '',
      gradiumRewriteRules: '',
      openRouterModel: '',
      openRouterApiUrl: DEFAULT_OPENROUTER_TTS_ENDPOINT,
      piperPlusBasePath: DEFAULT_PIPER_PLUS_BASE_PATH,
      piperPlusModelConfigFile: DEFAULT_PIPER_PLUS_MODEL_CONFIG_FILE,
      piperPlusModelFile: DEFAULT_PIPER_PLUS_MODEL_FILE,
      piperPlusVoiceFile: DEFAULT_PIPER_PLUS_VOICE_FILE,
      piperPlusSpeed: '',
      piperPlusNoiseScale: '',
      webSpeechRate: '1',
      webSpeechPitch: '1',
      webSpeechVolume: '1',
      webSpeechLanguage: 'ja-JP',
    },
    visual: {
      avatarId: DEFAULT_AVATAR_ID,
      backgroundMode: 'default',
      layoutMode: 'chat',
      showInputInBroadcast: false,
      lipSyncGain: 1.0,
      expressionIntensity: 0.8,
      vrmEmotionEffectAnchors: {},
      vrmReactionControlMode: 'none',
      vrmEmotionEffectMap: { ...DEFAULT_VRM_EMOTION_EFFECT_MAP },
      vrmEmotionExpressionMaps: {},
      motion: { ...DEFAULT_AVATAR_MOTION_SETTINGS },
    },
    screenVision: {
      ...DEFAULT_SCREEN_VISION_SETTINGS,
      privacyMasks: [],
      localVlmTwoStage: { ...DEFAULT_SCREEN_VISION_SETTINGS.localVlmTwoStage },
    },
    stream: {
      platform: 'none',
      youtubeApiKey: '',
      youtubeLiveId: '',
      youtubeEnabled: false,
      youtubeCommentIntervalMs: 20_000,
      twitchClientId: '',
      twitchAccessToken: '',
      twitchChannel: '',
      twitchEnabled: false,
      twitchCommentIntervalMs: 20_000,
      twitchMaxQueueSize: 30,
      twitchMaxMessageAgeSec: 60,
      twitchIgnoredUsers: '',
      twitchRolePriority: [...DEFAULT_TWITCH_ROLE_PRIORITY],
    },
    commentIntelligence: {
      enabled: true,
      mode: 'rules',
      useSameLLMSettings: true,
      streamTopic: '',
      streamTitle: '',
      topicFilter: 'prefer',
      maxCommentsPerBatch: 50,
      analysisIntervalMs: 1000,
      minCommentsForLLMAnalysis: 8,
      blockHighRiskViewers: true,
      viewerBlockDurationMs: 10 * 60 * 1000,
      analysisEngine: 'llm',
      jevTransport: 'openrouter',
      typesafeApiKey: '',
    },
    cognitive: { ...DEFAULT_COGNITIVE_SETTINGS },
    voiceInput: {
      local: normalizeLocalVoiceInputSettings(undefined),
      mode: 'continuous',
      service: 'browser',
      sttProvider: 'browser',
      sttApiKey: '',
      localWhisperUrl: DEFAULT_LOCAL_WHISPER_URL,
      bargeInEnabled: false,
    },
    arbitrator: { ...DEFAULT_ARBITRATOR_SETTINGS },
    safety: {
      ...DEFAULT_SAFETY_SETTINGS,
      blockedTerms: [...DEFAULT_BLOCKED_TERMS],
    },
    stage: { ...DEFAULT_STAGE_SETTINGS },
    system: { ...DEFAULT_SYSTEM_SETTINGS },
    soundboard: { ...DEFAULT_SOUNDBOARD_SETTINGS },
    obsWebsocket: {
      ...DEFAULT_OBS_WEBSOCKET_SETTINGS,
      allowedScenes: [],
      allowedFilters: [],
    },
  };
}

export function normalizeTtsSettings(
  tts: AppSettings['tts'],
): AppSettings['tts'] {
  const openAiModel = tts.openAiModel?.trim() || 'tts-1';
  return {
    ...tts,
    openAiModel,
    geminiTtsModel: tts.geminiTtsModel?.trim() || DEFAULT_GEMINI_TTS_MODEL,
    cartesiaModel: tts.cartesiaModel?.trim() || DEFAULT_CARTESIA_MODEL,
    speaker:
      tts.engine === 'openai' &&
      !getOpenAiSpeakers(openAiModel).includes(tts.speaker)
        ? 'alloy'
        : tts.speaker,
  };
}

type RawSettingsRecord = Record<string, unknown>;

function isPlainRecord(value: unknown): value is RawSettingsRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function migrateV0ToV1(raw: RawSettingsRecord): RawSettingsRecord {
  const defaults = getDefaultSettings();
  const copy: RawSettingsRecord = { ...raw };

  if (isPlainRecord(raw.llm)) {
    const llm = raw.llm as Partial<AppSettings['llm']>;
    const provider = llm.provider ?? defaults.llm.provider;
    const rawModel = llm.model ?? defaults.llm.model;
    const migratedModel = migrateSavedLlmModel(provider, rawModel);
    copy.llm = {
      ...llm,
      model: migratedModel,
      ...(typeof llm.systemPrompt === 'string'
        ? {
            systemPrompt: stripEmotionInstructionFromUserText(llm.systemPrompt),
          }
        : {}),
      fallbackProviders: normalizeLlmFallbackProviders(llm.fallbackProviders, {
        geminiApiKey: llm.apiKeys?.gemini,
        geminiModel: llm.provider === 'gemini' ? migratedModel : undefined,
        mistralApiKey: llm.apiKeys?.mistral,
        openrouterApiKey: llm.apiKeys?.openrouter,
        openAiCompatibleApiKey: llm.apiKeys?.['openai-compatible'],
        openAiCompatibleEndpoint: llm.endpoint,
        openAiCompatibleModel:
          llm.provider === 'openai-compatible' ? migratedModel : undefined,
      }),
    };
  }

  if (isPlainRecord(raw.tts)) {
    const tts = raw.tts as Partial<AppSettings['tts']>;
    copy.tts = {
      ...tts,
      fallbackProviders: normalizeTtsFallbackProviders(tts.fallbackProviders, {
        geminiTtsEnabled: tts.geminiTtsEnabled,
        geminiTtsModel: tts.geminiTtsModel,
        geminiSpeaker: tts.speaker,
        inworldApiKey: tts.inworldApiKey,
        cartesiaApiKey: tts.cartesiaApiKey,
        elevenLabsApiKey: tts.elevenLabsApiKey,
        kokoroEnabled: tts.kokoroFallback?.enabled,
        kokoroUrl: tts.kokoroFallback?.apiUrl,
        kokoroModel: tts.kokoroFallback?.model,
        kokoroVoice: tts.kokoroFallback?.voice,
        kokoroApiKey: tts.kokoroFallback?.apiKey,
      }),
    };
  }

  copy.schemaVersion = 1;
  return copy;
}

function migrateV1ToV2(raw: RawSettingsRecord): RawSettingsRecord {
  const copy: RawSettingsRecord = { ...raw };
  delete copy.kizuna;
  delete copy.manneri;
  copy.schemaVersion = 2;
  return copy;
}

export const SETTINGS_MIGRATIONS: Record<
  number,
  (raw: RawSettingsRecord) => RawSettingsRecord
> = {
  1: migrateV0ToV1,
  2: migrateV1ToV2,
};

export function migrateRawSettings(raw: unknown): {
  migrated: Partial<AppSettings>;
  fromVersion: number;
  toVersion: number;
  didMigrate: boolean;
} {
  if (!isPlainRecord(raw)) {
    return {
      migrated: {},
      fromVersion: 0,
      toVersion: SETTINGS_SCHEMA_VERSION,
      didMigrate: false,
    };
  }

  const rawVersion = raw.schemaVersion;
  const fromVersion =
    typeof rawVersion === 'number' &&
    Number.isInteger(rawVersion) &&
    rawVersion >= 0
      ? rawVersion
      : 0;

  let current: RawSettingsRecord = { ...raw };
  let version = fromVersion;
  let didMigrate = false;

  while (version < SETTINGS_SCHEMA_VERSION) {
    const nextVersion = version + 1;
    const step = SETTINGS_MIGRATIONS[nextVersion];
    if (step) {
      current = step(current);
      didMigrate = true;
    }
    version = nextVersion;
  }

  return {
    migrated: current as Partial<AppSettings>,
    fromVersion,
    toVersion: version,
    didMigrate,
  };
}

export function normalizeAppSettings(raw: unknown): AppSettings {
  const defaults = getDefaultSettings();
  if (!isPlainRecord(raw)) {
    return defaults;
  }

  const { migrated: saved } = migrateRawSettings(raw);

  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    llm: {
      ...defaults.llm,
      ...saved.llm,
      systemPrompt:
        typeof saved.llm?.systemPrompt === 'string'
          ? stripEmotionInstructionFromUserText(saved.llm.systemPrompt)
          : defaults.llm.systemPrompt,
      personalityId:
        typeof saved.llm?.personalityId === 'string' &&
        saved.llm.personalityId.trim()
          ? saved.llm.personalityId
          : defaults.llm.personalityId,
      model: migrateSavedLlmModel(
        saved.llm?.provider ?? defaults.llm.provider,
        saved.llm?.model ?? defaults.llm.model,
      ),
      apiKeys: { ...defaults.llm.apiKeys, ...saved.llm?.apiKeys },
      fallbackProviders: normalizeLlmFallbackProviders(
        saved.llm?.fallbackProviders,
        {
          geminiApiKey: saved.llm?.apiKeys?.gemini,
          geminiModel:
            saved.llm?.provider === 'gemini' ? saved.llm?.model : undefined,
          mistralApiKey: saved.llm?.apiKeys?.mistral,
          openrouterApiKey: saved.llm?.apiKeys?.openrouter,
          openAiCompatibleApiKey: saved.llm?.apiKeys?.['openai-compatible'],
          openAiCompatibleEndpoint: saved.llm?.endpoint,
          openAiCompatibleModel:
            saved.llm?.provider === 'openai-compatible'
              ? saved.llm?.model
              : undefined,
        },
      ),
      openRouterDynamicFreeModels: normalizeOpenRouterDynamicFreeModels(
        saved.llm?.openRouterDynamicFreeModels,
      ),
    },
    tts: normalizeTtsSettings({
      ...defaults.tts,
      ...saved.tts,
      geminiTtsEnabled:
        typeof saved.tts?.geminiTtsEnabled === 'boolean'
          ? saved.tts.geminiTtsEnabled
          : defaults.tts.geminiTtsEnabled,
      geminiTtsCustomVoiceId:
        typeof saved.tts?.geminiTtsCustomVoiceId === 'string'
          ? saved.tts.geminiTtsCustomVoiceId
          : defaults.tts.geminiTtsCustomVoiceId,
      speechChunkMode:
        saved.tts?.speechChunkMode === 'response' ||
        saved.tts?.speechChunkMode === 'sentence'
          ? saved.tts.speechChunkMode
          : defaults.tts.speechChunkMode,
      kokoroFallback: {
        ...defaults.tts.kokoroFallback,
        ...saved.tts?.kokoroFallback,
      },
      fallbackProviders: normalizeTtsFallbackProviders(
        saved.tts?.fallbackProviders,
        {
          geminiTtsEnabled: saved.tts?.geminiTtsEnabled,
          geminiTtsModel: saved.tts?.geminiTtsModel,
          geminiSpeaker: saved.tts?.speaker,
          inworldApiKey: saved.tts?.inworldApiKey,
          cartesiaApiKey: saved.tts?.cartesiaApiKey,
          elevenLabsApiKey: saved.tts?.elevenLabsApiKey,
          kokoroEnabled: saved.tts?.kokoroFallback?.enabled,
          kokoroUrl: saved.tts?.kokoroFallback?.apiUrl,
          kokoroModel: saved.tts?.kokoroFallback?.model,
          kokoroVoice: saved.tts?.kokoroFallback?.voice,
          kokoroApiKey: saved.tts?.kokoroFallback?.apiKey,
        },
      ),
    }),
    visual: {
      ...defaults.visual,
      ...saved.visual,
      avatarId:
        typeof saved.visual?.avatarId === 'string' &&
        saved.visual.avatarId.trim()
          ? saved.visual.avatarId.trim()
          : defaults.visual.avatarId,
      lipSyncGain:
        typeof saved.visual?.lipSyncGain === 'number' &&
        Number.isFinite(saved.visual.lipSyncGain)
          ? Math.min(Math.max(saved.visual.lipSyncGain, 0.2), 2.0)
          : defaults.visual.lipSyncGain,
      expressionIntensity:
        typeof saved.visual?.expressionIntensity === 'number' &&
        Number.isFinite(saved.visual.expressionIntensity)
          ? Math.min(Math.max(saved.visual.expressionIntensity, 0), 1.0)
          : defaults.visual.expressionIntensity,
      vrmEmotionEffectAnchors: normalizeEmotionEffectAnchors(
        saved.visual?.vrmEmotionEffectAnchors,
      ),
      vrmReactionControlMode: isVrmReactionControlMode(
        saved.visual?.vrmReactionControlMode,
      )
        ? saved.visual.vrmReactionControlMode
        : defaults.visual.vrmReactionControlMode,
      vrmEmotionEffectMap: normalizeVrmEmotionEffectMap(
        saved.visual?.vrmEmotionEffectMap,
      ),
      vrmEmotionExpressionMaps: normalizeEmotionExpressionMapsByAvatar(
        saved.visual?.vrmEmotionExpressionMaps,
      ),
      motion: normalizeAvatarMotionSettings(saved.visual?.motion),
    },
    screenVision: normalizeScreenVisionSettings(saved.screenVision),
    stream: {
      ...defaults.stream,
      ...saved.stream,
      twitchRolePriority: normalizeTwitchRolePriority(
        saved.stream?.twitchRolePriority,
      ),
    },
    commentIntelligence: {
      ...defaults.commentIntelligence,
      ...saved.commentIntelligence,
    },
    cognitive: normalizeCognitiveSettings(saved.cognitive),
    voiceInput: {
      local: normalizeLocalVoiceInputSettings(saved.voiceInput?.local),
      mode: isVoiceInputMode(saved.voiceInput?.mode)
        ? saved.voiceInput.mode
        : defaults.voiceInput.mode,
      service: isVoiceInputService(saved.voiceInput?.service)
        ? saved.voiceInput.service
        : defaults.voiceInput.service,
      sttProvider: isSttProvider(saved.voiceInput?.sttProvider)
        ? saved.voiceInput.sttProvider
        : defaults.voiceInput.sttProvider,
      sttApiKey:
        typeof saved.voiceInput?.sttApiKey === 'string'
          ? saved.voiceInput.sttApiKey
          : '',
      localWhisperUrl:
        typeof saved.voiceInput?.localWhisperUrl === 'string' &&
        saved.voiceInput.localWhisperUrl.trim()
          ? saved.voiceInput.localWhisperUrl.trim()
          : DEFAULT_LOCAL_WHISPER_URL,
      bargeInEnabled:
        typeof saved.voiceInput?.bargeInEnabled === 'boolean'
          ? saved.voiceInput.bargeInEnabled
          : false,
    },
    arbitrator: normalizeArbitratorSettings(saved.arbitrator),
    safety: normalizeSafetySettings(saved.safety),
    stage: normalizeStageSettings(saved.stage),
    system: normalizeSystemSettings(saved.system),
    soundboard: normalizeSoundboardSettings(saved.soundboard),
    obsWebsocket: normalizeObsWebsocketSettings(saved.obsWebsocket),
  };
}

export function parseStoredSettings(rawJson: string | null): AppSettings {
  if (!rawJson) {
    return getDefaultSettings();
  }
  try {
    const parsed: unknown = JSON.parse(rawJson);
    return normalizeAppSettings(parsed);
  } catch {
    return getDefaultSettings();
  }
}

export function serializeSettings(settings: AppSettings): string {
  return JSON.stringify({
    ...settings,
    schemaVersion: SETTINGS_SCHEMA_VERSION,
  });
}

export function buildNextLlmProviderPatch(
  prevLlm: AppSettings['llm'],
  provider: ChatProviderOption,
): AppSettings['llm'] {
  const models = getOrderedModels(provider);
  const nextModel =
    provider === 'openai-compatible'
      ? DEFAULT_OPENAI_COMPATIBLE_MODEL
      : provider === 'openai'
        ? 'gpt-5.6-luna'
        : provider === 'kimi'
          ? 'kimi-k3.1-pro'
          : models[0] || '';

  return {
    ...prevLlm,
    provider,
    model: nextModel,
    xaiReasoningEffort:
      provider === 'xai'
        ? getDefaultXaiReasoningEffort(nextModel) || 'none'
        : prevLlm.xaiReasoningEffort,
    endpoint:
      provider === 'openai-compatible'
        ? prevLlm.endpoint || DEFAULT_OPENAI_COMPATIBLE_ENDPOINT
        : prevLlm.endpoint,
  };
}

export function buildNextTtsEnginePatch(
  prevTts: AppSettings['tts'],
  engine: TTSEngineOption,
): AppSettings['tts'] {
  return {
    ...prevTts,
    engine,
    speaker: DEFAULT_TTS_SPEAKER_BY_ENGINE[engine] ?? '',
    openAiCompatibleApiUrl:
      engine === 'openaiCompatible'
        ? prevTts.openAiCompatibleApiUrl ||
          DEFAULT_OPENAI_COMPATIBLE_TTS_ENDPOINT
        : prevTts.openAiCompatibleApiUrl,
    openAiCompatibleModel:
      engine === 'openaiCompatible'
        ? prevTts.openAiCompatibleModel || DEFAULT_OPENAI_COMPATIBLE_MODEL
        : prevTts.openAiCompatibleModel,
    openAiCompatibleSpeed:
      engine === 'openaiCompatible'
        ? prevTts.openAiCompatibleSpeed || ''
        : prevTts.openAiCompatibleSpeed,
    geminiTtsModel:
      engine === 'geminiTts'
        ? prevTts.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL
        : prevTts.geminiTtsModel,
    geminiTtsLanguageCode:
      engine === 'geminiTts'
        ? prevTts.geminiTtsLanguageCode || DEFAULT_GEMINI_TTS_LANGUAGE_CODE
        : prevTts.geminiTtsLanguageCode,
    geminiTtsPrompt:
      engine === 'geminiTts'
        ? prevTts.geminiTtsPrompt || ''
        : prevTts.geminiTtsPrompt,
    aivisCloudModelUuid:
      engine === 'aivisCloud'
        ? prevTts.aivisCloudModelUuid || DEFAULT_AIVIS_CLOUD_MODEL_UUID
        : prevTts.aivisCloudModelUuid,
    aivisCloudSpeakerUuid:
      engine === 'aivisCloud'
        ? prevTts.aivisCloudSpeakerUuid || ''
        : prevTts.aivisCloudSpeakerUuid,
    aivisCloudStyleId:
      engine === 'aivisCloud'
        ? prevTts.aivisCloudStyleId || ''
        : prevTts.aivisCloudStyleId,
    xaiLanguage:
      engine === 'xai' ? prevTts.xaiLanguage || 'auto' : prevTts.xaiLanguage,
    xaiCodec: engine === 'xai' ? prevTts.xaiCodec || 'mp3' : prevTts.xaiCodec,
    xaiSampleRate:
      engine === 'xai' ? prevTts.xaiSampleRate || 24000 : prevTts.xaiSampleRate,
    xaiBitRate:
      engine === 'xai' ? prevTts.xaiBitRate || 128000 : prevTts.xaiBitRate,
    unrealSpeechApiUrl:
      engine === 'unrealSpeech'
        ? prevTts.unrealSpeechApiUrl || DEFAULT_UNREAL_SPEECH_TTS_ENDPOINT
        : prevTts.unrealSpeechApiUrl,
    unrealSpeechBitrate:
      engine === 'unrealSpeech'
        ? prevTts.unrealSpeechBitrate || '192k'
        : prevTts.unrealSpeechBitrate,
    unrealSpeechCodec:
      engine === 'unrealSpeech'
        ? prevTts.unrealSpeechCodec || 'libmp3lame'
        : prevTts.unrealSpeechCodec,
    elevenLabsApiUrl:
      engine === 'elevenLabs'
        ? prevTts.elevenLabsApiUrl || DEFAULT_ELEVENLABS_TTS_ENDPOINT
        : prevTts.elevenLabsApiUrl,
    elevenLabsModel:
      engine === 'elevenLabs'
        ? prevTts.elevenLabsModel || DEFAULT_ELEVENLABS_MODEL
        : prevTts.elevenLabsModel,
    elevenLabsOutputFormat:
      engine === 'elevenLabs'
        ? prevTts.elevenLabsOutputFormat || DEFAULT_ELEVENLABS_OUTPUT_FORMAT
        : prevTts.elevenLabsOutputFormat,
    elevenLabsUseSpeakerBoost:
      engine === 'elevenLabs'
        ? prevTts.elevenLabsUseSpeakerBoost || 'default'
        : prevTts.elevenLabsUseSpeakerBoost,
    elevenLabsApplyTextNormalization:
      engine === 'elevenLabs'
        ? prevTts.elevenLabsApplyTextNormalization || 'default'
        : prevTts.elevenLabsApplyTextNormalization,
    fishAudioApiUrl:
      engine === 'fishAudio'
        ? prevTts.fishAudioApiUrl || DEFAULT_FISH_AUDIO_TTS_ENDPOINT
        : prevTts.fishAudioApiUrl,
    fishAudioVoiceListApiUrl:
      engine === 'fishAudio'
        ? prevTts.fishAudioVoiceListApiUrl ||
          DEFAULT_FISH_AUDIO_VOICE_LIST_ENDPOINT
        : prevTts.fishAudioVoiceListApiUrl,
    fishAudioModel:
      engine === 'fishAudio'
        ? prevTts.fishAudioModel || DEFAULT_FISH_AUDIO_MODEL
        : prevTts.fishAudioModel,
    fishAudioFormat:
      engine === 'fishAudio'
        ? prevTts.fishAudioFormat || 'mp3'
        : prevTts.fishAudioFormat,
    fishAudioSampleRate:
      engine === 'fishAudio'
        ? prevTts.fishAudioSampleRate || '44100'
        : prevTts.fishAudioSampleRate,
    fishAudioMp3Bitrate:
      engine === 'fishAudio'
        ? prevTts.fishAudioMp3Bitrate || '128'
        : prevTts.fishAudioMp3Bitrate,
    fishAudioLatency:
      engine === 'fishAudio'
        ? prevTts.fishAudioLatency || 'normal'
        : prevTts.fishAudioLatency,
    cartesiaApiUrl:
      engine === 'cartesia'
        ? prevTts.cartesiaApiUrl || DEFAULT_CARTESIA_TTS_ENDPOINT
        : prevTts.cartesiaApiUrl,
    cartesiaVoiceListApiUrl:
      engine === 'cartesia'
        ? prevTts.cartesiaVoiceListApiUrl ||
          DEFAULT_CARTESIA_VOICE_LIST_ENDPOINT
        : prevTts.cartesiaVoiceListApiUrl,
    cartesiaModel:
      engine === 'cartesia'
        ? prevTts.cartesiaModel || DEFAULT_CARTESIA_MODEL
        : prevTts.cartesiaModel,
    cartesiaLanguage:
      engine === 'cartesia'
        ? prevTts.cartesiaLanguage || 'ja'
        : prevTts.cartesiaLanguage,
    cartesiaOutputContainer:
      engine === 'cartesia'
        ? prevTts.cartesiaOutputContainer || 'wav'
        : prevTts.cartesiaOutputContainer,
    cartesiaSampleRate:
      engine === 'cartesia'
        ? prevTts.cartesiaSampleRate || '44100'
        : prevTts.cartesiaSampleRate,
    cartesiaMp3Bitrate:
      engine === 'cartesia'
        ? prevTts.cartesiaMp3Bitrate || '128000'
        : prevTts.cartesiaMp3Bitrate,
    inworldApiUrl:
      engine === 'inworld'
        ? prevTts.inworldApiUrl || DEFAULT_INWORLD_TTS_ENDPOINT
        : prevTts.inworldApiUrl,
    inworldModel:
      engine === 'inworld'
        ? prevTts.inworldModel || DEFAULT_INWORLD_MODEL
        : prevTts.inworldModel,
    inworldAudioEncoding:
      engine === 'inworld'
        ? prevTts.inworldAudioEncoding || DEFAULT_INWORLD_AUDIO_ENCODING
        : prevTts.inworldAudioEncoding,
    inworldSampleRateHertz:
      engine === 'inworld'
        ? prevTts.inworldSampleRateHertz || DEFAULT_INWORLD_SAMPLE_RATE_HERTZ
        : prevTts.inworldSampleRateHertz,
    inworldLanguage:
      engine === 'inworld'
        ? prevTts.inworldLanguage || DEFAULT_INWORLD_LANGUAGE
        : prevTts.inworldLanguage,
    inworldDeliveryMode:
      engine === 'inworld'
        ? prevTts.inworldDeliveryMode || 'default'
        : prevTts.inworldDeliveryMode,
    deepgramApiUrl: prevTts.deepgramApiUrl || '/api/deepgram/v2/speak',
    deepgramVoiceListApiUrl:
      prevTts.deepgramVoiceListApiUrl || '/api/deepgram/v2/models',
    deepgramSpeed: prevTts.deepgramSpeed || '',
    gradiumModel: engine === 'gradium' ? 'default' : prevTts.gradiumModel,
    gradiumApiUrl:
      engine === 'gradium'
        ? prevTts.gradiumApiUrl || DEFAULT_GRADIUM_TTS_ENDPOINT
        : prevTts.gradiumApiUrl,
    gradiumOutputFormat:
      engine === 'gradium'
        ? prevTts.gradiumOutputFormat || DEFAULT_GRADIUM_OUTPUT_FORMAT
        : prevTts.gradiumOutputFormat,
    gradiumTemperature:
      engine === 'gradium'
        ? prevTts.gradiumTemperature || ''
        : prevTts.gradiumTemperature,
    gradiumVoiceSimilarity:
      engine === 'gradium'
        ? prevTts.gradiumVoiceSimilarity || ''
        : prevTts.gradiumVoiceSimilarity,
    gradiumPaddingBonus:
      engine === 'gradium'
        ? prevTts.gradiumPaddingBonus || ''
        : prevTts.gradiumPaddingBonus,
    gradiumRewriteRules:
      engine === 'gradium'
        ? prevTts.gradiumRewriteRules || ''
        : prevTts.gradiumRewriteRules,
    openRouterApiUrl:
      engine === 'openRouter'
        ? prevTts.openRouterApiUrl || DEFAULT_OPENROUTER_TTS_ENDPOINT
        : prevTts.openRouterApiUrl,
    piperPlusBasePath:
      engine === 'piperPlus'
        ? prevTts.piperPlusBasePath || DEFAULT_PIPER_PLUS_BASE_PATH
        : prevTts.piperPlusBasePath,
    piperPlusModelConfigFile:
      engine === 'piperPlus'
        ? prevTts.piperPlusModelConfigFile ||
          DEFAULT_PIPER_PLUS_MODEL_CONFIG_FILE
        : prevTts.piperPlusModelConfigFile,
    piperPlusModelFile:
      engine === 'piperPlus'
        ? prevTts.piperPlusModelFile || DEFAULT_PIPER_PLUS_MODEL_FILE
        : prevTts.piperPlusModelFile,
    piperPlusVoiceFile:
      engine === 'piperPlus'
        ? prevTts.piperPlusVoiceFile || DEFAULT_PIPER_PLUS_VOICE_FILE
        : prevTts.piperPlusVoiceFile,
    piperPlusSpeed:
      engine === 'piperPlus'
        ? prevTts.piperPlusSpeed || ''
        : prevTts.piperPlusSpeed,
    piperPlusNoiseScale:
      engine === 'piperPlus'
        ? prevTts.piperPlusNoiseScale || ''
        : prevTts.piperPlusNoiseScale,
  };
}
