import { migrateSavedLlmModel } from '../lib/llmModels';
import { getOpenAiSpeakers } from '../lib/ttsModels';
import {
  AITuberOnAirCore,
  type OpenRouterTtsModel,
  type XaiReasoningEffort,
  getDefaultXaiReasoningEffort,
} from '@aituber-onair/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_AVATAR_ID } from '../lib/avatarStorage';
import {
  stripEmotionInstructionFromUserText,
  type FixedEmotion,
} from '../lib/emotionParser';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  normalizeAvatarMotionSettings,
  type AvatarMotionSettings,
} from '../lib/avatarMotion';
import {
  createDefaultAvatarEmotionExpressionMap,
  normalizeEmotionExpressionEntry,
  normalizeEmotionExpressionMapsByAvatar,
  type EmotionExpressionMappingEntry,
} from '../lib/emotionMapping';
import { DEFAULT_PERSONALITY_ID } from '../personalities';
import type {
  KokoroFallbackSettings,
  SpeechChunkMode,
} from '../types/settings';
import {
  type EmotionEffectAnchor,
  normalizeEmotionEffectAnchor,
  normalizeEmotionEffectAnchors,
} from '../lib/emotionEffectAnchor';
import {
  DEFAULT_LOCAL_WHISPER_URL,
  type LocalVoiceInputSettings,
  type SttProvider,
  normalizeLocalVoiceInputSettings,
  type VoiceInputMode,
  type VoiceInputService,
  isSttProvider,
  isVoiceInputMode,
  isVoiceInputService,
} from '../lib/voiceInput';
import {
  DEFAULT_COGNITIVE_SETTINGS,
  normalizeCognitiveSettings,
  type CognitiveSettings,
} from '../lib/cognitiveEngine';
import {
  applyBudgetPresetToProviders,
  type BudgetPresetId,
} from '../lib/budgetPresets';
import {
  DEFAULT_VRM_EMOTION_EFFECT_MAP,
  type VrmEmotionEffect,
  type VrmReactionControlMode,
  type VrmReactionEmotion,
  isVrmReactionControlMode,
  normalizeVrmEmotionEffectMap,
} from '../lib/vrmReactions';
import { useOpenRouterCatalog } from '../openrouterCatalog';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  normalizeTwitchRolePriority,
  type TwitchChatRole,
} from '../lib/twitchRoles';
import {
  DEFAULT_ARBITRATOR_SETTINGS,
  normalizeArbitratorSettings,
  type ArbitratorMode,
  type ArbitratorSettings,
} from '../lib/arbitrator';
import {
  DEFAULT_BLOCKED_TERMS,
  DEFAULT_SAFETY_SETTINGS,
  normalizeSafetySettings,
  type SafetySettings,
} from '../lib/safety';
import {
  DEFAULT_STAGE_SETTINGS,
  normalizeStageSettings,
  type StageSettings,
} from '../lib/stageMode';
import {
  DEFAULT_SYSTEM_SETTINGS,
  normalizeSystemSettings,
  type HardwareRecommendation,
  type SystemSettings,
} from '../lib/hardwareProfile';
import {
  DEFAULT_SCREEN_VISION_SETTINGS,
  normalizeScreenVisionSettings,
  type ScreenVisionSettings,
} from '../lib/screenVision';
import {
  DEFAULT_SOUNDBOARD_SETTINGS,
  normalizeSoundboardSettings,
  type SoundboardSettings,
} from '../lib/soundboard';
import {
  DEFAULT_OBS_WEBSOCKET_SETTINGS,
  normalizeObsWebsocketSettings,
  type ObsWebsocketSettings,
} from '../lib/obsWebsocket';
import {
  createDefaultLlmFallbackProviders,
  createDefaultTtsFallbackProviders,
  normalizeLlmFallbackProviders,
  normalizeTtsFallbackProviders,
  type LlmFallbackProviderConfig,
  type TtsFallbackProviderConfig,
} from '../lib/providerFallback';
import type {
  AppSettings,
  ChatProviderOption,
  StreamingPlatformOption,
  TTSEngineOption,
} from '../types/settings';

type ApiKeyProvider = Exclude<ChatProviderOption, 'gemini-nano'>;

const STORAGE_KEY = 'react-vrm-app-settings';
const DEFAULT_AIVIS_CLOUD_MODEL_UUID = '22e8ed77-94fe-4ef2-871f-a86f94e9a579';
const DEFAULT_GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';
const DEFAULT_GEMINI_TTS_LANGUAGE_CODE = 'ja-JP';
const DEFAULT_OPENAI_COMPATIBLE_MODEL = 'local-model';
const DEFAULT_OPENAI_COMPATIBLE_ENDPOINT =
  'http://localhost:11434/v1/chat/completions';
const DEFAULT_OPENAI_COMPATIBLE_TTS_ENDPOINT =
  'http://localhost:8880/v1/audio/speech';
const DEFAULT_UNREAL_SPEECH_TTS_ENDPOINT =
  'https://api.v8.unrealspeech.com/stream';
const DEFAULT_ELEVENLABS_TTS_ENDPOINT =
  'https://api.elevenlabs.io/v1/text-to-speech';
const DEFAULT_ELEVENLABS_MODEL = 'eleven_flash_v2_5';
const DEFAULT_ELEVENLABS_OUTPUT_FORMAT = 'mp3_44100_128';
const DEFAULT_FISH_AUDIO_TTS_ENDPOINT = '/api/fish-audio/v1/tts';
const DEFAULT_FISH_AUDIO_VOICE_LIST_ENDPOINT = '/api/fish-audio/model';
const DEFAULT_FISH_AUDIO_MODEL = 's2-pro';
const DEFAULT_CARTESIA_TTS_ENDPOINT = 'https://api.cartesia.ai/tts/bytes';
const DEFAULT_CARTESIA_VOICE_LIST_ENDPOINT = 'https://api.cartesia.ai/voices';
const DEFAULT_CARTESIA_MODEL = 'sonic-3.6';
const DEFAULT_INWORLD_TTS_ENDPOINT = 'https://api.inworld.ai/tts/v1/voice';
const DEFAULT_INWORLD_MODEL = 'inworld-tts-2';
const DEFAULT_INWORLD_AUDIO_ENCODING = 'MP3';
const DEFAULT_INWORLD_SAMPLE_RATE_HERTZ = '48000';
const DEFAULT_INWORLD_LANGUAGE = 'ja-JP';
const DEFAULT_GRADIUM_TTS_ENDPOINT =
  'https://api.gradium.ai/api/post/speech/tts';
const DEFAULT_GRADIUM_OUTPUT_FORMAT = 'wav';
const DEFAULT_OPENROUTER_TTS_ENDPOINT =
  'https://openrouter.ai/api/v1/audio/speech';
const DEFAULT_PIPER_PLUS_BASE_PATH = `${import.meta.env.BASE_URL}piper/`;
const DEFAULT_PIPER_PLUS_MODEL_CONFIG_FILE = 'tsukuyomi-config.json';
const DEFAULT_PIPER_PLUS_MODEL_FILE = 'tsukuyomi-wavlm-300epoch.onnx';
const DEFAULT_PIPER_PLUS_VOICE_FILE = 'mei_normal.htsvoice';
const DEFAULT_OPENROUTER_MAX_CANDIDATES = 1;

function getOrderedModels(provider: ChatProviderOption): string[] {
  const models = AITuberOnAirCore.getSupportedModels(provider);
  if (provider === 'claude') {
    return [...models].reverse();
  }
  return models;
}

function normalizePositiveInteger(
  value: number | undefined,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

function normalizeModelIds(modelIds: string[]): string[] {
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

function normalizeOpenRouterDynamicFreeModels(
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

function getDefaultSettings(): AppSettings {
  return {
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
    manneri: {
      enabled: true,
      similarityThreshold: 0.75,
      lookbackWindow: 10,
      interventionCooldownMs: 5 * 60 * 1000,
      minMessageLength: 10,
    },
    kizuna: {
      enabled: false,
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

function normalizeTtsSettings(tts: AppSettings['tts']): AppSettings['tts'] {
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

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AppSettings>;
      const defaults = getDefaultSettings();
      return {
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
        manneri: { ...defaults.manneri, ...saved.manneri },
        kizuna: { ...defaults.kizuna, ...saved.kizuna },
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
  } catch {
    // ignore parse errors
  }
  return getDefaultSettings();
}

function saveSettings(settings: AppSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const catalog = useOpenRouterCatalog(settings.llm.provider === 'openrouter');
  const availableModels = useMemo(() => {
    if (settings.llm.provider === 'openrouter') {
      return catalog.models.map((model) => model.id);
    }
    const models = getOrderedModels(settings.llm.provider);
    if (settings.llm.provider !== 'openai-compatible') {
      return settings.llm.model && !models.includes(settings.llm.model)
        ? [...models, settings.llm.model]
        : models;
    }
    return [settings.llm.model || DEFAULT_OPENAI_COMPATIBLE_MODEL];
  }, [settings.llm.provider, settings.llm.model, catalog.models]);

  // Persist settings on change
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const updateLLMProvider = useCallback((provider: ChatProviderOption) => {
    const models = getOrderedModels(provider);
    const nextModel =
      provider === 'openai-compatible'
        ? DEFAULT_OPENAI_COMPATIBLE_MODEL
        : provider === 'openai'
          ? 'gpt-5.6-luna'
          : provider === 'kimi'
            ? 'kimi-k3.1-pro'
            : models[0] || '';
    setSettings((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        provider,
        model: nextModel,
        xaiReasoningEffort:
          provider === 'xai'
            ? getDefaultXaiReasoningEffort(nextModel) || 'none'
            : prev.llm.xaiReasoningEffort,
        endpoint:
          provider === 'openai-compatible'
            ? prev.llm.endpoint || DEFAULT_OPENAI_COMPATIBLE_ENDPOINT
            : prev.llm.endpoint,
      },
    }));
  }, []);

  const updateLLMModel = useCallback((model: string) => {
    setSettings((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        model,
        xaiReasoningEffort:
          prev.llm.provider === 'xai'
            ? getDefaultXaiReasoningEffort(model) || 'none'
            : prev.llm.xaiReasoningEffort,
      },
    }));
  }, []);

  const updateLLMSystemPrompt = useCallback((systemPrompt: string) => {
    setSettings((prev) => ({
      ...prev,
      llm: { ...prev.llm, systemPrompt },
    }));
  }, []);

  const updateXaiReasoningEffort = useCallback(
    (xaiReasoningEffort: XaiReasoningEffort) => {
      setSettings((prev) => ({
        ...prev,
        llm: { ...prev.llm, xaiReasoningEffort },
      }));
    },
    [],
  );

  const updateLLMApiKey = useCallback(
    (provider: ChatProviderOption, key: string) => {
      if (provider === 'gemini-nano') {
        return;
      }
      setSettings((prev) => ({
        ...prev,
        llm: {
          ...prev.llm,
          apiKeys: {
            ...prev.llm.apiKeys,
            [provider as ApiKeyProvider]: key,
          },
          fallbackProviders: prev.llm.fallbackProviders?.map((entry) =>
            entry.id === provider ? { ...entry, apiKey: key } : entry,
          ),
        },
      }));
    },
    [],
  );

  const updateLLMEndpoint = useCallback((endpoint: string) => {
    setSettings((prev) => ({
      ...prev,
      llm: { ...prev.llm, endpoint },
    }));
  }, []);

  const updateLLMPersonalityId = useCallback((personalityId: string) => {
    setSettings((prev) => ({
      ...prev,
      llm: { ...prev.llm, personalityId },
    }));
  }, []);

  const updateVisualAvatarId = useCallback((avatarId: string) => {
    setSettings((prev) => ({
      ...prev,
      visual: {
        ...prev.visual,
        avatarId: avatarId.trim() || DEFAULT_AVATAR_ID,
      },
    }));
  }, []);

  const applyPersonalityRuntimeSettings = useCallback(
    (patch: {
      personalityId: string;
      speaker: string;
      geminiTtsCustomVoiceId: string;
      geminiTtsPrompt: string;
      kokoroVoice: string;
      avatarId: string;
    }) => {
      setSettings((prev) => ({
        ...prev,
        llm: {
          ...prev.llm,
          personalityId: patch.personalityId,
        },
        tts: {
          ...prev.tts,
          speaker: patch.speaker,
          geminiTtsCustomVoiceId: patch.geminiTtsCustomVoiceId,
          geminiTtsPrompt: patch.geminiTtsPrompt,
          kokoroFallback: {
            ...prev.tts.kokoroFallback,
            voice: patch.kokoroVoice,
          },
          fallbackProviders: prev.tts.fallbackProviders?.map((entry) => {
            if (entry.id === 'geminiTts') {
              return {
                ...entry,
                voice: patch.geminiTtsCustomVoiceId.trim() || patch.speaker,
              };
            }
            if (entry.id === 'kokoro') {
              return { ...entry, voice: patch.kokoroVoice };
            }
            return entry;
          }),
        },
        visual: {
          ...prev.visual,
          avatarId: patch.avatarId || DEFAULT_AVATAR_ID,
        },
      }));
    },
    [],
  );

  const updateGeminiTtsEnabled = useCallback((geminiTtsEnabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      tts: {
        ...prev.tts,
        geminiTtsEnabled,
        fallbackProviders: prev.tts.fallbackProviders?.map((entry) =>
          entry.id === 'geminiTts'
            ? { ...entry, enabled: geminiTtsEnabled }
            : entry,
        ),
      },
    }));
  }, []);

  const updateGeminiTtsCustomVoiceId = useCallback(
    (geminiTtsCustomVoiceId: string) => {
      setSettings((prev) => ({
        ...prev,
        tts: { ...prev.tts, geminiTtsCustomVoiceId },
      }));
    },
    [],
  );

  const updateSpeechChunkMode = useCallback((speechChunkMode: SpeechChunkMode) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, speechChunkMode },
    }));
  }, []);

  const updateKokoroFallback = useCallback(
    (patch: Partial<KokoroFallbackSettings>) => {
      setSettings((prev) => ({
        ...prev,
        tts: {
          ...prev.tts,
          kokoroFallback: { ...prev.tts.kokoroFallback, ...patch },
          fallbackProviders: prev.tts.fallbackProviders?.map((entry) =>
            entry.id === 'kokoro'
              ? {
                  ...entry,
                  ...(typeof patch.enabled === 'boolean'
                    ? { enabled: patch.enabled }
                    : {}),
                  ...(typeof patch.apiUrl === 'string'
                    ? { endpoint: patch.apiUrl }
                    : {}),
                  ...(typeof patch.model === 'string'
                    ? { model: patch.model }
                    : {}),
                  ...(typeof patch.voice === 'string'
                    ? { voice: patch.voice }
                    : {}),
                  ...(typeof patch.apiKey === 'string'
                    ? { apiKey: patch.apiKey }
                    : {}),
                }
              : entry,
          ),
        },
      }));
    },
    [],
  );

  const updateTTSEngine = useCallback((engine: TTSEngineOption) => {
    const defaultSpeaker: Record<string, string> = {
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
    setSettings((prev) => ({
      ...prev,
      tts: {
        ...prev.tts,
        engine,
        speaker: defaultSpeaker[engine] ?? '',
        openAiCompatibleApiUrl:
          engine === 'openaiCompatible'
            ? prev.tts.openAiCompatibleApiUrl ||
              DEFAULT_OPENAI_COMPATIBLE_TTS_ENDPOINT
            : prev.tts.openAiCompatibleApiUrl,
        openAiCompatibleModel:
          engine === 'openaiCompatible'
            ? prev.tts.openAiCompatibleModel || DEFAULT_OPENAI_COMPATIBLE_MODEL
            : prev.tts.openAiCompatibleModel,
        openAiCompatibleSpeed:
          engine === 'openaiCompatible'
            ? prev.tts.openAiCompatibleSpeed || ''
            : prev.tts.openAiCompatibleSpeed,
        geminiTtsModel:
          engine === 'geminiTts'
            ? prev.tts.geminiTtsModel || DEFAULT_GEMINI_TTS_MODEL
            : prev.tts.geminiTtsModel,
        geminiTtsLanguageCode:
          engine === 'geminiTts'
            ? prev.tts.geminiTtsLanguageCode || DEFAULT_GEMINI_TTS_LANGUAGE_CODE
            : prev.tts.geminiTtsLanguageCode,
        geminiTtsPrompt:
          engine === 'geminiTts'
            ? prev.tts.geminiTtsPrompt || ''
            : prev.tts.geminiTtsPrompt,
        aivisCloudModelUuid:
          engine === 'aivisCloud'
            ? prev.tts.aivisCloudModelUuid || DEFAULT_AIVIS_CLOUD_MODEL_UUID
            : prev.tts.aivisCloudModelUuid,
        aivisCloudSpeakerUuid:
          engine === 'aivisCloud'
            ? prev.tts.aivisCloudSpeakerUuid || ''
            : prev.tts.aivisCloudSpeakerUuid,
        aivisCloudStyleId:
          engine === 'aivisCloud'
            ? prev.tts.aivisCloudStyleId || ''
            : prev.tts.aivisCloudStyleId,
        xaiLanguage:
          engine === 'xai'
            ? prev.tts.xaiLanguage || 'auto'
            : prev.tts.xaiLanguage,
        xaiCodec:
          engine === 'xai' ? prev.tts.xaiCodec || 'mp3' : prev.tts.xaiCodec,
        xaiSampleRate:
          engine === 'xai'
            ? prev.tts.xaiSampleRate || 24000
            : prev.tts.xaiSampleRate,
        xaiBitRate:
          engine === 'xai'
            ? prev.tts.xaiBitRate || 128000
            : prev.tts.xaiBitRate,
        unrealSpeechApiUrl:
          engine === 'unrealSpeech'
            ? prev.tts.unrealSpeechApiUrl || DEFAULT_UNREAL_SPEECH_TTS_ENDPOINT
            : prev.tts.unrealSpeechApiUrl,
        unrealSpeechBitrate:
          engine === 'unrealSpeech'
            ? prev.tts.unrealSpeechBitrate || '192k'
            : prev.tts.unrealSpeechBitrate,
        unrealSpeechCodec:
          engine === 'unrealSpeech'
            ? prev.tts.unrealSpeechCodec || 'libmp3lame'
            : prev.tts.unrealSpeechCodec,
        elevenLabsApiUrl:
          engine === 'elevenLabs'
            ? prev.tts.elevenLabsApiUrl || DEFAULT_ELEVENLABS_TTS_ENDPOINT
            : prev.tts.elevenLabsApiUrl,
        elevenLabsModel:
          engine === 'elevenLabs'
            ? prev.tts.elevenLabsModel || DEFAULT_ELEVENLABS_MODEL
            : prev.tts.elevenLabsModel,
        elevenLabsOutputFormat:
          engine === 'elevenLabs'
            ? prev.tts.elevenLabsOutputFormat ||
              DEFAULT_ELEVENLABS_OUTPUT_FORMAT
            : prev.tts.elevenLabsOutputFormat,
        elevenLabsUseSpeakerBoost:
          engine === 'elevenLabs'
            ? prev.tts.elevenLabsUseSpeakerBoost || 'default'
            : prev.tts.elevenLabsUseSpeakerBoost,
        elevenLabsApplyTextNormalization:
          engine === 'elevenLabs'
            ? prev.tts.elevenLabsApplyTextNormalization || 'default'
            : prev.tts.elevenLabsApplyTextNormalization,
        fishAudioApiUrl:
          engine === 'fishAudio'
            ? prev.tts.fishAudioApiUrl || DEFAULT_FISH_AUDIO_TTS_ENDPOINT
            : prev.tts.fishAudioApiUrl,
        fishAudioVoiceListApiUrl:
          engine === 'fishAudio'
            ? prev.tts.fishAudioVoiceListApiUrl ||
              DEFAULT_FISH_AUDIO_VOICE_LIST_ENDPOINT
            : prev.tts.fishAudioVoiceListApiUrl,
        fishAudioModel:
          engine === 'fishAudio'
            ? prev.tts.fishAudioModel || DEFAULT_FISH_AUDIO_MODEL
            : prev.tts.fishAudioModel,
        fishAudioFormat:
          engine === 'fishAudio'
            ? prev.tts.fishAudioFormat || 'mp3'
            : prev.tts.fishAudioFormat,
        fishAudioSampleRate:
          engine === 'fishAudio'
            ? prev.tts.fishAudioSampleRate || '44100'
            : prev.tts.fishAudioSampleRate,
        fishAudioMp3Bitrate:
          engine === 'fishAudio'
            ? prev.tts.fishAudioMp3Bitrate || '128'
            : prev.tts.fishAudioMp3Bitrate,
        fishAudioLatency:
          engine === 'fishAudio'
            ? prev.tts.fishAudioLatency || 'normal'
            : prev.tts.fishAudioLatency,
        cartesiaApiUrl:
          engine === 'cartesia'
            ? prev.tts.cartesiaApiUrl || DEFAULT_CARTESIA_TTS_ENDPOINT
            : prev.tts.cartesiaApiUrl,
        cartesiaVoiceListApiUrl:
          engine === 'cartesia'
            ? prev.tts.cartesiaVoiceListApiUrl ||
              DEFAULT_CARTESIA_VOICE_LIST_ENDPOINT
            : prev.tts.cartesiaVoiceListApiUrl,
        cartesiaModel:
          engine === 'cartesia'
            ? prev.tts.cartesiaModel || DEFAULT_CARTESIA_MODEL
            : prev.tts.cartesiaModel,
        cartesiaLanguage:
          engine === 'cartesia'
            ? prev.tts.cartesiaLanguage || 'ja'
            : prev.tts.cartesiaLanguage,
        cartesiaOutputContainer:
          engine === 'cartesia'
            ? prev.tts.cartesiaOutputContainer || 'wav'
            : prev.tts.cartesiaOutputContainer,
        cartesiaSampleRate:
          engine === 'cartesia'
            ? prev.tts.cartesiaSampleRate || '44100'
            : prev.tts.cartesiaSampleRate,
        cartesiaMp3Bitrate:
          engine === 'cartesia'
            ? prev.tts.cartesiaMp3Bitrate || '128000'
            : prev.tts.cartesiaMp3Bitrate,
        inworldApiUrl:
          engine === 'inworld'
            ? prev.tts.inworldApiUrl || DEFAULT_INWORLD_TTS_ENDPOINT
            : prev.tts.inworldApiUrl,
        inworldModel:
          engine === 'inworld'
            ? prev.tts.inworldModel || DEFAULT_INWORLD_MODEL
            : prev.tts.inworldModel,
        inworldAudioEncoding:
          engine === 'inworld'
            ? prev.tts.inworldAudioEncoding || DEFAULT_INWORLD_AUDIO_ENCODING
            : prev.tts.inworldAudioEncoding,
        inworldSampleRateHertz:
          engine === 'inworld'
            ? prev.tts.inworldSampleRateHertz ||
              DEFAULT_INWORLD_SAMPLE_RATE_HERTZ
            : prev.tts.inworldSampleRateHertz,
        inworldLanguage:
          engine === 'inworld'
            ? prev.tts.inworldLanguage || DEFAULT_INWORLD_LANGUAGE
            : prev.tts.inworldLanguage,
        inworldDeliveryMode:
          engine === 'inworld'
            ? prev.tts.inworldDeliveryMode || 'default'
            : prev.tts.inworldDeliveryMode,
        deepgramApiUrl: prev.tts.deepgramApiUrl || '/api/deepgram/v2/speak',
        deepgramVoiceListApiUrl:
          prev.tts.deepgramVoiceListApiUrl || '/api/deepgram/v2/models',
        deepgramSpeed: prev.tts.deepgramSpeed || '',
        gradiumModel: engine === 'gradium' ? 'default' : prev.tts.gradiumModel,
        gradiumApiUrl:
          engine === 'gradium'
            ? prev.tts.gradiumApiUrl || DEFAULT_GRADIUM_TTS_ENDPOINT
            : prev.tts.gradiumApiUrl,
        gradiumOutputFormat:
          engine === 'gradium'
            ? prev.tts.gradiumOutputFormat || DEFAULT_GRADIUM_OUTPUT_FORMAT
            : prev.tts.gradiumOutputFormat,
        gradiumTemperature:
          engine === 'gradium'
            ? prev.tts.gradiumTemperature || ''
            : prev.tts.gradiumTemperature,
        gradiumVoiceSimilarity:
          engine === 'gradium'
            ? prev.tts.gradiumVoiceSimilarity || ''
            : prev.tts.gradiumVoiceSimilarity,
        gradiumPaddingBonus:
          engine === 'gradium'
            ? prev.tts.gradiumPaddingBonus || ''
            : prev.tts.gradiumPaddingBonus,
        gradiumRewriteRules:
          engine === 'gradium'
            ? prev.tts.gradiumRewriteRules || ''
            : prev.tts.gradiumRewriteRules,
        openRouterApiUrl:
          engine === 'openRouter'
            ? prev.tts.openRouterApiUrl || DEFAULT_OPENROUTER_TTS_ENDPOINT
            : prev.tts.openRouterApiUrl,
        piperPlusBasePath:
          engine === 'piperPlus'
            ? prev.tts.piperPlusBasePath || DEFAULT_PIPER_PLUS_BASE_PATH
            : prev.tts.piperPlusBasePath,
        piperPlusModelConfigFile:
          engine === 'piperPlus'
            ? prev.tts.piperPlusModelConfigFile ||
              DEFAULT_PIPER_PLUS_MODEL_CONFIG_FILE
            : prev.tts.piperPlusModelConfigFile,
        piperPlusModelFile:
          engine === 'piperPlus'
            ? prev.tts.piperPlusModelFile || DEFAULT_PIPER_PLUS_MODEL_FILE
            : prev.tts.piperPlusModelFile,
        piperPlusVoiceFile:
          engine === 'piperPlus'
            ? prev.tts.piperPlusVoiceFile || DEFAULT_PIPER_PLUS_VOICE_FILE
            : prev.tts.piperPlusVoiceFile,
        piperPlusSpeed:
          engine === 'piperPlus'
            ? prev.tts.piperPlusSpeed || ''
            : prev.tts.piperPlusSpeed,
        piperPlusNoiseScale:
          engine === 'piperPlus'
            ? prev.tts.piperPlusNoiseScale || ''
            : prev.tts.piperPlusNoiseScale,
      },
    }));
  }, []);

  const updateTTSSpeaker = useCallback((speaker: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, speaker },
    }));
  }, []);

  const updateOpenAiCompatibleApiKey = useCallback((key: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, openAiCompatibleApiKey: key },
    }));
  }, []);

  const updateOpenAiCompatibleApiUrl = useCallback((url: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, openAiCompatibleApiUrl: url },
    }));
  }, []);

  const updateOpenAiCompatibleModel = useCallback((model: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, openAiCompatibleModel: model },
    }));
  }, []);

  const updateOpenAiCompatibleSpeed = useCallback((speed: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, openAiCompatibleSpeed: speed },
    }));
  }, []);

  const updateOpenAiCompatibleInstructions = useCallback(
    (instructions: string) => {
      setSettings((prev) => ({
        ...prev,
        tts: { ...prev.tts, openAiCompatibleInstructions: instructions },
      }));
    },
    [],
  );

  const updateGeminiTtsModel = useCallback((model: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, geminiTtsModel: model },
    }));
  }, []);

  const updateGeminiTtsLanguageCode = useCallback((languageCode: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, geminiTtsLanguageCode: languageCode },
    }));
  }, []);

  const updateGeminiTtsPrompt = useCallback((prompt: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, geminiTtsPrompt: prompt },
    }));
  }, []);

  const updateVoicevoxApiUrl = useCallback((url: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, voicevoxApiUrl: url },
    }));
  }, []);

  const updateVoicepeakApiUrl = useCallback((url: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, voicepeakApiUrl: url },
    }));
  }, []);

  const updateAivisSpeechApiUrl = useCallback((url: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, aivisSpeechApiUrl: url },
    }));
  }, []);

  const updateAivisCloudApiKey = useCallback((key: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, aivisCloudApiKey: key },
    }));
  }, []);

  const updateAivisCloudModelUuid = useCallback((modelUuid: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, aivisCloudModelUuid: modelUuid },
    }));
  }, []);

  const updateAivisCloudSpeakerUuid = useCallback((speakerUuid: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, aivisCloudSpeakerUuid: speakerUuid },
    }));
  }, []);

  const updateAivisCloudStyleId = useCallback((styleId: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, aivisCloudStyleId: styleId },
    }));
  }, []);

  const updateMinimaxApiKey = useCallback((key: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, minimaxApiKey: key },
    }));
  }, []);

  const updateMinimaxGroupId = useCallback((groupId: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, minimaxGroupId: groupId },
    }));
  }, []);

  const updateXaiLanguage = useCallback((language: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, xaiLanguage: language },
    }));
  }, []);

  const updateXaiCodec = useCallback((codec: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, xaiCodec: codec },
    }));
  }, []);

  const updateXaiSampleRate = useCallback((sampleRate: number) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, xaiSampleRate: sampleRate },
    }));
  }, []);

  const updateXaiBitRate = useCallback((bitRate: number) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, xaiBitRate: bitRate },
    }));
  }, []);

  // A voice belongs to one preview model, so a model change clears it.
  const updateOpenRouterTtsModel = useCallback(
    (model: '' | OpenRouterTtsModel) => {
      setSettings((prev) => ({
        ...prev,
        tts: { ...prev.tts, openRouterModel: model, speaker: '' },
      }));
    },
    [],
  );

  const updateTtsField = useCallback(
    <TKey extends keyof AppSettings['tts']>(
      key: TKey,
      value: AppSettings['tts'][TKey],
    ) => {
      setSettings((prev) => ({
        ...prev,
        tts: normalizeTtsSettings({ ...prev.tts, [key]: value }),
      }));
    },
    [],
  );

  const updatePiperPlusBasePath = useCallback((basePath: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, piperPlusBasePath: basePath },
    }));
  }, []);

  const updatePiperPlusModelConfigFile = useCallback(
    (modelConfigFile: string) => {
      setSettings((prev) => ({
        ...prev,
        tts: { ...prev.tts, piperPlusModelConfigFile: modelConfigFile },
      }));
    },
    [],
  );

  const updatePiperPlusModelFile = useCallback((modelFile: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, piperPlusModelFile: modelFile },
    }));
  }, []);

  const updatePiperPlusVoiceFile = useCallback((voiceFile: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, piperPlusVoiceFile: voiceFile },
    }));
  }, []);

  const updatePiperPlusSpeed = useCallback((speed: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, piperPlusSpeed: speed },
    }));
  }, []);

  const updatePiperPlusNoiseScale = useCallback((noiseScale: string) => {
    setSettings((prev) => ({
      ...prev,
      tts: { ...prev.tts, piperPlusNoiseScale: noiseScale },
    }));
  }, []);

  const updateVisualBackgroundMode = useCallback(
    (backgroundMode: AppSettings['visual']['backgroundMode']) => {
      setSettings((prev) => ({
        ...prev,
        visual: { ...prev.visual, backgroundMode },
      }));
    },
    [],
  );

  const updateVisualLayoutMode = useCallback(
    (layoutMode: AppSettings['visual']['layoutMode']) => {
      setSettings((prev) => ({
        ...prev,
        visual: { ...prev.visual, layoutMode },
      }));
    },
    [],
  );

  const updateVisualShowInputInBroadcast = useCallback(
    (showInputInBroadcast: boolean) => {
      setSettings((prev) => ({
        ...prev,
        visual: { ...prev.visual, showInputInBroadcast },
      }));
    },
    [],
  );

  const updateVisualLipSyncGain = useCallback((lipSyncGain: number) => {
    const clamped = Number.isFinite(lipSyncGain)
      ? Math.min(Math.max(Math.round(lipSyncGain * 100) / 100, 0.2), 2.0)
      : 1.0;
    setSettings((prev) => ({
      ...prev,
      visual: { ...prev.visual, lipSyncGain: clamped },
    }));
  }, []);

  const updateVisualExpressionIntensity = useCallback(
    (expressionIntensity: number) => {
      const clamped = Number.isFinite(expressionIntensity)
        ? Math.min(Math.max(Math.round(expressionIntensity * 100) / 100, 0), 1)
        : 0.8;
      setSettings((prev) => ({
        ...prev,
        visual: { ...prev.visual, expressionIntensity: clamped },
      }));
    },
    [],
  );

  const updateVisualVrmReactionControlMode = useCallback(
    (vrmReactionControlMode: VrmReactionControlMode) => {
      setSettings((prev) => ({
        ...prev,
        visual: { ...prev.visual, vrmReactionControlMode },
      }));
    },
    [],
  );

  const updateVisualVrmEmotionEffect = useCallback(
    (emotion: VrmReactionEmotion, effect: VrmEmotionEffect | null) => {
      setSettings((prev) => ({
        ...prev,
        visual: {
          ...prev.visual,
          vrmEmotionEffectMap: {
            ...prev.visual.vrmEmotionEffectMap,
            [emotion]: effect,
          },
        },
      }));
    },
    [],
  );

  const resetVisualVrmEmotionEffectMap = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      visual: {
        ...prev.visual,
        vrmEmotionEffectMap: { ...DEFAULT_VRM_EMOTION_EFFECT_MAP },
      },
    }));
  }, []);

  const updateVisualVrmEmotionEffectAnchor = useCallback(
    (profileId: string, anchor: EmotionEffectAnchor) => {
      if (!profileId) return;
      const normalized = normalizeEmotionEffectAnchor(anchor);
      setSettings((prev) => ({
        ...prev,
        visual: {
          ...prev.visual,
          vrmEmotionEffectAnchors: Object.fromEntries(
            Object.entries({
              ...prev.visual.vrmEmotionEffectAnchors,
              [profileId]: normalized,
            }).slice(-24),
          ),
        },
      }));
    },
    [],
  );

  const resetVisualVrmEmotionEffectAnchor = useCallback((profileId: string) => {
    if (!profileId) return;
    setSettings((prev) => {
      const remaining = { ...prev.visual.vrmEmotionEffectAnchors };
      delete remaining[profileId];
      return {
        ...prev,
        visual: { ...prev.visual, vrmEmotionEffectAnchors: remaining },
      };
    });
  }, []);

  const updateVisualEmotionExpressionMapping = useCallback(
    (
      avatarId: string,
      emotion: FixedEmotion,
      patch: Partial<EmotionExpressionMappingEntry>,
    ) => {
      const key = avatarId.trim() || DEFAULT_AVATAR_ID;
      setSettings((prev) => {
        const currentMap =
          prev.visual.vrmEmotionExpressionMaps[key] ??
          createDefaultAvatarEmotionExpressionMap();
        const nextEntry = normalizeEmotionExpressionEntry(
          { ...currentMap[emotion], ...patch },
          currentMap[emotion],
        );
        return {
          ...prev,
          visual: {
            ...prev.visual,
            vrmEmotionExpressionMaps: {
              ...prev.visual.vrmEmotionExpressionMaps,
              [key]: {
                ...currentMap,
                [emotion]: nextEntry,
              },
            },
          },
        };
      });
    },
    [],
  );

  const resetVisualEmotionExpressionMapping = useCallback(
    (avatarId: string) => {
      const key = avatarId.trim() || DEFAULT_AVATAR_ID;
      setSettings((prev) => {
        const remaining = { ...prev.visual.vrmEmotionExpressionMaps };
        delete remaining[key];
        return {
          ...prev,
          visual: {
            ...prev.visual,
            vrmEmotionExpressionMaps: remaining,
          },
        };
      });
    },
    [],
  );

  const updateVisualMotionSettings = useCallback(
    (patch: Partial<AvatarMotionSettings>) => {
      setSettings((prev) => ({
        ...prev,
        visual: {
          ...prev.visual,
          motion: normalizeAvatarMotionSettings({
            ...prev.visual.motion,
            ...patch,
          }),
        },
      }));
    },
    [],
  );

  const updateScreenVisionDeviceId = useCallback((deviceId: string) => {
    setSettings((prev) => ({
      ...prev,
      screenVision: { ...prev.screenVision, deviceId },
    }));
  }, []);

  const updateScreenVisionPrompt = useCallback((prompt: string) => {
    setSettings((prev) => ({
      ...prev,
      screenVision: { ...prev.screenVision, prompt },
    }));
  }, []);

  const updateScreenVisionAutoIntervalMs = useCallback(
    (autoIntervalMs: number) => {
      const intervalSeconds =
        autoIntervalMs > 0
          ? Math.min(Math.max(Math.round(autoIntervalMs / 1000), 15), 300)
          : DEFAULT_SCREEN_VISION_SETTINGS.intervalSeconds;
      setSettings((prev) => ({
        ...prev,
        screenVision: { ...prev.screenVision, intervalSeconds },
      }));
    },
    [],
  );

  const updateScreenVisionSettings = useCallback(
    (patch: Partial<ScreenVisionSettings>) => {
      setSettings((prev) => ({
        ...prev,
        screenVision: {
          ...prev.screenVision,
          ...patch,
          ...(patch.localVlmTwoStage
            ? {
                localVlmTwoStage: {
                  ...prev.screenVision.localVlmTwoStage,
                  ...patch.localVlmTwoStage,
                },
              }
            : {}),
        },
      }));
    },
    [],
  );

  const updateScreenVisionEnabled = useCallback((enabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      screenVision: { ...prev.screenVision, enabled },
    }));
  }, []);

  const updateStreamPlatform = useCallback(
    (platform: StreamingPlatformOption) => {
      setSettings((prev) => ({
        ...prev,
        stream: { ...prev.stream, platform },
      }));
    },
    [],
  );

  const updateYoutubeApiKey = useCallback((youtubeApiKey: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, youtubeApiKey },
    }));
  }, []);

  const updateYoutubeLiveId = useCallback((youtubeLiveId: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, youtubeLiveId },
    }));
  }, []);

  const updateYoutubeEnabled = useCallback((youtubeEnabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, youtubeEnabled },
    }));
  }, []);

  const updateYoutubeCommentIntervalMs = useCallback(
    (youtubeCommentIntervalMs: number) => {
      setSettings((prev) => ({
        ...prev,
        stream: { ...prev.stream, youtubeCommentIntervalMs },
      }));
    },
    [],
  );

  const updateTwitchClientId = useCallback((twitchClientId: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, twitchClientId },
    }));
  }, []);

  const updateTwitchAccessToken = useCallback((twitchAccessToken: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, twitchAccessToken },
    }));
  }, []);

  const updateTwitchChannel = useCallback((twitchChannel: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, twitchChannel },
    }));
  }, []);

  const updateTwitchEnabled = useCallback((twitchEnabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, twitchEnabled },
    }));
  }, []);

  const updateTwitchCommentIntervalMs = useCallback(
    (twitchCommentIntervalMs: number) => {
      setSettings((prev) => ({
        ...prev,
        stream: { ...prev.stream, twitchCommentIntervalMs },
      }));
    },
    [],
  );

  const updateTwitchMaxQueueSize = useCallback((twitchMaxQueueSize: number) => {
    setSettings((prev) => ({
      ...prev,
      stream: {
        ...prev.stream,
        twitchMaxQueueSize: Math.min(Math.max(Math.floor(twitchMaxQueueSize) || 30, 5), 200),
      },
    }));
  }, []);

  const updateTwitchMaxMessageAgeSec = useCallback(
    (twitchMaxMessageAgeSec: number) => {
      setSettings((prev) => ({
        ...prev,
        stream: {
          ...prev.stream,
          twitchMaxMessageAgeSec: Math.min(
            Math.max(Math.floor(twitchMaxMessageAgeSec) || 60, 10),
            600,
          ),
        },
      }));
    },
    [],
  );

  const updateTwitchIgnoredUsers = useCallback((twitchIgnoredUsers: string) => {
    setSettings((prev) => ({
      ...prev,
      stream: { ...prev.stream, twitchIgnoredUsers },
    }));
  }, []);

  const updateTwitchRolePriority = useCallback(
    (twitchRolePriority: TwitchChatRole[]) => {
      setSettings((prev) => ({
        ...prev,
        stream: {
          ...prev.stream,
          twitchRolePriority: normalizeTwitchRolePriority(twitchRolePriority),
        },
      }));
    },
    [],
  );

  const updateCommentIntelligenceEnabled = useCallback((enabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      commentIntelligence: { ...prev.commentIntelligence, enabled },
    }));
  }, []);

  const updateCommentIntelligenceMode = useCallback(
    (mode: AppSettings['commentIntelligence']['mode']) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: { ...prev.commentIntelligence, mode },
      }));
    },
    [],
  );

  const updateCommentIntelligenceJev = useCallback(
    (
      patch: Partial<
        Pick<
          AppSettings['commentIntelligence'],
          'analysisEngine' | 'jevTransport' | 'typesafeApiKey'
        >
      >,
    ) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: { ...prev.commentIntelligence, ...patch },
      }));
    },
    [],
  );

  const updateCommentIntelligenceStreamTopic = useCallback(
    (streamTopic: string) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: { ...prev.commentIntelligence, streamTopic },
      }));
    },
    [],
  );

  const updateCommentIntelligenceStreamTitle = useCallback(
    (streamTitle: string) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: { ...prev.commentIntelligence, streamTitle },
      }));
    },
    [],
  );

  const updateCommentIntelligenceTopicFilter = useCallback(
    (topicFilter: AppSettings['commentIntelligence']['topicFilter']) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: { ...prev.commentIntelligence, topicFilter },
      }));
    },
    [],
  );

  const updateCommentIntelligenceAnalysisIntervalMs = useCallback(
    (analysisIntervalMs: number) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: {
          ...prev.commentIntelligence,
          analysisIntervalMs: normalizePositiveInteger(
            analysisIntervalMs,
            getDefaultSettings().commentIntelligence.analysisIntervalMs,
          ),
        },
      }));
    },
    [],
  );

  const updateCommentIntelligenceMaxCommentsPerBatch = useCallback(
    (maxCommentsPerBatch: number) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: {
          ...prev.commentIntelligence,
          maxCommentsPerBatch: normalizePositiveInteger(
            maxCommentsPerBatch,
            getDefaultSettings().commentIntelligence.maxCommentsPerBatch,
          ),
        },
      }));
    },
    [],
  );

  const updateCommentIntelligenceMinCommentsForLLMAnalysis = useCallback(
    (minCommentsForLLMAnalysis: number) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: {
          ...prev.commentIntelligence,
          minCommentsForLLMAnalysis: normalizePositiveInteger(
            minCommentsForLLMAnalysis,
            getDefaultSettings().commentIntelligence.minCommentsForLLMAnalysis,
          ),
        },
      }));
    },
    [],
  );

  const updateCommentIntelligenceBlockHighRiskViewers = useCallback(
    (blockHighRiskViewers: boolean) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: {
          ...prev.commentIntelligence,
          blockHighRiskViewers,
        },
      }));
    },
    [],
  );

  const updateCommentIntelligenceViewerBlockDurationMs = useCallback(
    (viewerBlockDurationMs: number) => {
      setSettings((prev) => ({
        ...prev,
        commentIntelligence: {
          ...prev.commentIntelligence,
          viewerBlockDurationMs: normalizePositiveInteger(
            viewerBlockDurationMs,
            getDefaultSettings().commentIntelligence.viewerBlockDurationMs,
          ),
        },
      }));
    },
    [],
  );

  const updateManneriEnabled = useCallback((enabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      manneri: { ...prev.manneri, enabled },
    }));
  }, []);

  const updateKizunaEnabled = useCallback((enabled: boolean) => {
    setSettings((prev) => ({
      ...prev,
      kizuna: { ...prev.kizuna, enabled },
    }));
  }, []);

  const updateManneriSimilarityThreshold = useCallback(
    (similarityThreshold: number) => {
      setSettings((prev) => ({
        ...prev,
        manneri: {
          ...prev.manneri,
          similarityThreshold: Math.min(1, Math.max(0.1, similarityThreshold)),
        },
      }));
    },
    [],
  );

  const updateManneriLookbackWindow = useCallback((lookbackWindow: number) => {
    setSettings((prev) => ({
      ...prev,
      manneri: {
        ...prev.manneri,
        lookbackWindow: normalizePositiveInteger(
          lookbackWindow,
          getDefaultSettings().manneri.lookbackWindow,
        ),
      },
    }));
  }, []);

  const updateManneriInterventionCooldownMs = useCallback(
    (interventionCooldownMs: number) => {
      setSettings((prev) => ({
        ...prev,
        manneri: {
          ...prev.manneri,
          interventionCooldownMs: normalizePositiveInteger(
            interventionCooldownMs,
            getDefaultSettings().manneri.interventionCooldownMs,
          ),
        },
      }));
    },
    [],
  );

  const updateManneriMinMessageLength = useCallback(
    (minMessageLength: number) => {
      setSettings((prev) => ({
        ...prev,
        manneri: {
          ...prev.manneri,
          minMessageLength: normalizePositiveInteger(
            minMessageLength,
            getDefaultSettings().manneri.minMessageLength,
          ),
        },
      }));
    },
    [],
  );

  const updateLocalVoiceInput = useCallback(
    (local: LocalVoiceInputSettings) => {
      setSettings((prev) => ({
        ...prev,
        voiceInput: { ...prev.voiceInput, local: { ...local } },
      }));
    },
    [],
  );

  const updateVoiceInputMode = useCallback((mode: VoiceInputMode) => {
    setSettings((prev) => ({
      ...prev,
      voiceInput: { ...prev.voiceInput, mode },
    }));
  }, []);

  const updateVoiceInputService = useCallback((service: VoiceInputService) => {
    setSettings((prev) => ({
      ...prev,
      voiceInput: { ...prev.voiceInput, service },
    }));
  }, []);

  const updateArbitratorMode = useCallback((mode: ArbitratorMode) => {
    setSettings((prev) => ({
      ...prev,
      arbitrator: { ...prev.arbitrator, mode },
    }));
  }, []);

  const updateArbitratorMuted = useCallback((muted: boolean) => {
    setSettings((prev) => ({
      ...prev,
      arbitrator: { ...prev.arbitrator, muted },
    }));
  }, []);

  const updateArbitratorIdlePromptEnabled = useCallback(
    (idlePromptEnabled: boolean) => {
      setSettings((prev) => ({
        ...prev,
        arbitrator: { ...prev.arbitrator, idlePromptEnabled },
      }));
    },
    [],
  );

  const updateArbitratorIdlePromptDelaySec = useCallback(
    (idlePromptDelaySec: number) => {
      setSettings((prev) => ({
        ...prev,
        arbitrator: normalizeArbitratorSettings({
          ...prev.arbitrator,
          idlePromptDelaySec,
        }),
      }));
    },
    [],
  );

  const updateArbitrator = useCallback((patch: Partial<ArbitratorSettings>) => {
    setSettings((prev) => ({
      ...prev,
      arbitrator: normalizeArbitratorSettings({
        ...prev.arbitrator,
        ...patch,
      }),
    }));
  }, []);

  const updateSafety = useCallback((patch: Partial<SafetySettings>) => {
    setSettings((prev) => ({
      ...prev,
      safety: normalizeSafetySettings({
        ...prev.safety,
        ...patch,
      }),
    }));
  }, []);

  const resetSafetyBlockedTerms = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      safety: {
        ...prev.safety,
        blockedTerms: [...DEFAULT_BLOCKED_TERMS],
      },
    }));
  }, []);

  const updateStage = useCallback((patch: Partial<StageSettings>) => {
    setSettings((prev) => ({
      ...prev,
      stage: normalizeStageSettings({
        ...prev.stage,
        ...patch,
      }),
    }));
  }, []);

  const resetStage = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      stage: { ...DEFAULT_STAGE_SETTINGS },
    }));
  }, []);

  const updateLlmFallbackProviders = useCallback(
    (nextList: LlmFallbackProviderConfig[]) => {
      setSettings((prev) => {
        const normalized = normalizeLlmFallbackProviders(nextList);
        const geminiEntry = normalized.find((p) => p.id === 'gemini');
        const mistralEntry = normalized.find((p) => p.id === 'mistral');
        const openrouterEntry = normalized.find((p) => p.id === 'openrouter');
        const openAiCompEntry = normalized.find(
          (p) => p.id === 'openai-compatible',
        );
        return {
          ...prev,
          llm: {
            ...prev.llm,
            fallbackProviders: normalized,
            apiKeys: {
              ...prev.llm.apiKeys,
              ...(geminiEntry ? { gemini: geminiEntry.apiKey } : {}),
              ...(mistralEntry ? { mistral: mistralEntry.apiKey } : {}),
              ...(openrouterEntry ? { openrouter: openrouterEntry.apiKey } : {}),
              ...(openAiCompEntry
                ? { 'openai-compatible': openAiCompEntry.apiKey }
                : {}),
            },
          },
        };
      });
    },
    [],
  );

  const updateTtsFallbackProviders = useCallback(
    (nextList: TtsFallbackProviderConfig[]) => {
      setSettings((prev) => {
        const normalized = normalizeTtsFallbackProviders(nextList);
        const geminiEntry = normalized.find((p) => p.id === 'geminiTts');
        const kokoroEntry = normalized.find((p) => p.id === 'kokoro');
        return {
          ...prev,
          tts: {
            ...prev.tts,
            fallbackProviders: normalized,
            geminiTtsEnabled: geminiEntry
              ? geminiEntry.enabled
              : prev.tts.geminiTtsEnabled,
            kokoroFallback: {
              ...prev.tts.kokoroFallback,
              enabled: kokoroEntry
                ? kokoroEntry.enabled
                : prev.tts.kokoroFallback.enabled,
              apiUrl:
                kokoroEntry?.endpoint?.trim() || prev.tts.kokoroFallback.apiUrl,
              model:
                kokoroEntry?.model?.trim() || prev.tts.kokoroFallback.model,
              voice:
                kokoroEntry?.voice?.trim() || prev.tts.kokoroFallback.voice,
              apiKey: kokoroEntry?.apiKey ?? prev.tts.kokoroFallback.apiKey,
            },
          },
        };
      });
    },
    [],
  );

  const getApiKeyForProvider = useCallback(
    (provider: ChatProviderOption): string => {
      if (provider === 'gemini-nano') {
        return '';
      }
      return settings.llm.apiKeys[provider as ApiKeyProvider] || '';
    },
    [settings.llm.apiKeys],
  );

  const updateSystemSettings = useCallback(
    (patch: Partial<SystemSettings>) => {
      setSettings((prev) => ({
        ...prev,
        system: normalizeSystemSettings({
          ...prev.system,
          ...patch,
        }),
      }));
    },
    [],
  );

  const applyRecommendedSystemProfile = useCallback(
    (recommendation: HardwareRecommendation) => {
      setSettings((prev) => ({
        ...prev,
        tts: {
          ...prev.tts,
          kokoroFallback: {
            ...prev.tts.kokoroFallback,
            enabled: recommendation.preferLocalKokoro,
          },
          fallbackProviders: prev.tts.fallbackProviders?.map((entry) =>
            entry.id === 'kokoro'
              ? { ...entry, enabled: recommendation.preferLocalKokoro }
              : entry,
          ),
        },
        llm: {
          ...prev.llm,
          fallbackProviders: prev.llm.fallbackProviders?.map((entry) =>
            entry.id === 'openai-compatible'
              ? { ...entry, enabled: recommendation.preferLocalLlm }
              : entry,
          ),
        },
        system: normalizeSystemSettings({
          ...prev.system,
          profileMode: 'recommended',
          onboardingDismissed: true,
          vrmFpsCap: recommendation.vrmFpsCap,
          vrmPixelRatioScale: recommendation.vrmPixelRatioScale,
        }),
      }));
    },
    [],
  );

  const updateCognitive = useCallback((patch: Partial<CognitiveSettings>) => {
    setSettings((prev) => ({
      ...prev,
      cognitive: normalizeCognitiveSettings({
        ...prev.cognitive,
        ...patch,
      }),
    }));
  }, []);

  const updateVoiceInputSttProvider = useCallback((sttProvider: SttProvider) => {
    setSettings((prev) => ({
      ...prev,
      voiceInput: {
        ...prev.voiceInput,
        sttProvider,
      },
    }));
  }, []);

  const updateVoiceInputSttApiKey = useCallback((sttApiKey: string) => {
    setSettings((prev) => ({
      ...prev,
      voiceInput: {
        ...prev.voiceInput,
        sttApiKey,
      },
    }));
  }, []);

  const updateVoiceInputLocalWhisperUrl = useCallback(
    (localWhisperUrl: string) => {
      setSettings((prev) => ({
        ...prev,
        voiceInput: {
          ...prev.voiceInput,
          localWhisperUrl,
        },
      }));
    },
    [],
  );

  const updateVoiceInputBargeInEnabled = useCallback(
    (bargeInEnabled: boolean) => {
      setSettings((prev) => ({
        ...prev,
        voiceInput: {
          ...prev.voiceInput,
          bargeInEnabled,
        },
      }));
    },
    [],
  );

  const applyBudgetPreset = useCallback((presetId: BudgetPresetId) => {
    setSettings((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        budgetPreset: presetId,
        fallbackProviders: applyBudgetPresetToProviders(
          presetId,
          prev.llm.fallbackProviders ?? createDefaultLlmFallbackProviders(),
        ),
      },
    }));
  }, []);

  return {
    settings,
    updateCognitive,
    updateVoiceInputSttProvider,
    updateVoiceInputSttApiKey,
    updateVoiceInputLocalWhisperUrl,
    updateVoiceInputBargeInEnabled,
    applyBudgetPreset,
    updateSystemSettings,
    applyRecommendedSystemProfile,
    availableModels,
    catalog,
    updateLocalVoiceInput,
    updateVoiceInputMode,
    updateVoiceInputService,
    updateArbitratorMode,
    updateArbitratorMuted,
    updateArbitratorIdlePromptEnabled,
    updateArbitratorIdlePromptDelaySec,
    updateArbitrator,
    updateSafety,
    resetSafetyBlockedTerms,
    updateStage,
    resetStage,
    updateSoundboard: useCallback((patch: Partial<SoundboardSettings>) => {
      setSettings((prev) => ({
        ...prev,
        soundboard: normalizeSoundboardSettings({
          ...prev.soundboard,
          ...patch,
        }),
      }));
    }, []),
    updateObsWebsocket: useCallback((patch: Partial<ObsWebsocketSettings>) => {
      setSettings((prev) => ({
        ...prev,
        obsWebsocket: normalizeObsWebsocketSettings({
          ...prev.obsWebsocket,
          ...patch,
        }),
      }));
    }, []),
    updateLlmFallbackProviders,
    updateTtsFallbackProviders,
    updateLLMProvider,
    updateLLMModel,
    updateLLMPersonalityId,
    applyPersonalityRuntimeSettings,
    updateLLMSystemPrompt,
    updateLLMApiKey,
    updateLLMEndpoint,
    updateXaiReasoningEffort,
    updateTTSEngine,
    updateTTSSpeaker,
    updateOpenAiCompatibleApiKey,
    updateOpenAiCompatibleApiUrl,
    updateOpenAiCompatibleModel,
    updateOpenAiCompatibleSpeed,
    updateOpenAiCompatibleInstructions,
    updateGeminiTtsEnabled,
    updateGeminiTtsCustomVoiceId,
    updateGeminiTtsModel,
    updateGeminiTtsLanguageCode,
    updateGeminiTtsPrompt,
    updateSpeechChunkMode,
    updateKokoroFallback,
    updateVoicevoxApiUrl,
    updateVoicepeakApiUrl,
    updateAivisSpeechApiUrl,
    updateAivisCloudApiKey,
    updateAivisCloudModelUuid,
    updateAivisCloudSpeakerUuid,
    updateAivisCloudStyleId,
    updateMinimaxApiKey,
    updateMinimaxGroupId,
    updateXaiLanguage,
    updateXaiCodec,
    updateXaiSampleRate,
    updateXaiBitRate,
    updateTtsField,
    updateOpenRouterTtsModel,
    updatePiperPlusBasePath,
    updatePiperPlusModelConfigFile,
    updatePiperPlusModelFile,
    updatePiperPlusVoiceFile,
    updatePiperPlusSpeed,
    updatePiperPlusNoiseScale,
    updateVisualAvatarId,
    updateVisualBackgroundMode,
    updateVisualLayoutMode,
    updateVisualShowInputInBroadcast,
    updateVisualLipSyncGain,
    updateVisualExpressionIntensity,
    updateVisualVrmReactionControlMode,
    updateVisualVrmEmotionEffect,
    resetVisualVrmEmotionEffectMap,
    updateVisualVrmEmotionEffectAnchor,
    resetVisualVrmEmotionEffectAnchor,
    updateVisualEmotionExpressionMapping,
    resetVisualEmotionExpressionMapping,
    updateVisualMotionSettings,
    updateScreenVisionDeviceId,
    updateScreenVisionPrompt,
    updateScreenVisionAutoIntervalMs,
    updateScreenVisionSettings,
    updateScreenVisionEnabled,
    updateStreamPlatform,
    updateYoutubeApiKey,
    updateYoutubeLiveId,
    updateYoutubeEnabled,
    updateYoutubeCommentIntervalMs,
    updateTwitchClientId,
    updateTwitchAccessToken,
    updateTwitchChannel,
    updateTwitchEnabled,
    updateTwitchCommentIntervalMs,
    updateTwitchMaxQueueSize,
    updateTwitchMaxMessageAgeSec,
    updateTwitchIgnoredUsers,
    updateTwitchRolePriority,
    updateCommentIntelligenceEnabled,
    updateCommentIntelligenceMode,
    updateCommentIntelligenceJev,
    updateCommentIntelligenceStreamTopic,
    updateCommentIntelligenceStreamTitle,
    updateCommentIntelligenceTopicFilter,
    updateCommentIntelligenceAnalysisIntervalMs,
    updateCommentIntelligenceMaxCommentsPerBatch,
    updateCommentIntelligenceMinCommentsForLLMAnalysis,
    updateCommentIntelligenceBlockHighRiskViewers,
    updateCommentIntelligenceViewerBlockDurationMs,
    updateManneriEnabled,
    updateManneriSimilarityThreshold,
    updateManneriLookbackWindow,
    updateManneriInterventionCooldownMs,
    updateManneriMinMessageLength,
    updateKizunaEnabled,
    getApiKeyForProvider,
  };
}
