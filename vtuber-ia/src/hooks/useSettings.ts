import {
  type OpenRouterTtsModel,
  type XaiReasoningEffort,
  getDefaultXaiReasoningEffort,
} from '@aituber-onair/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_AVATAR_ID } from '../lib/avatarStorage';
import type { FixedEmotion } from '../lib/emotionParser';
import {
  normalizeAvatarMotionSettings,
  type AvatarMotionSettings,
} from '../lib/avatarMotion';
import {
  createDefaultAvatarEmotionExpressionMap,
  normalizeEmotionExpressionEntry,
  type EmotionExpressionMappingEntry,
} from '../lib/emotionMapping';
import type {
  KokoroFallbackSettings,
  SpeechChunkMode,
} from '../types/settings';
import {
  type EmotionEffectAnchor,
  normalizeEmotionEffectAnchor,
} from '../lib/emotionEffectAnchor';
import type {
  LocalVoiceInputSettings,
  SttProvider,
  VoiceInputMode,
  VoiceInputService,
} from '../lib/voiceInput';
import {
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
} from '../lib/vrmReactions';
import { useOpenRouterCatalog } from '../openrouterCatalog';
import {
  normalizeTwitchRolePriority,
  type TwitchChatRole,
} from '../lib/twitchRoles';
import {
  normalizeArbitratorSettings,
  type ArbitratorMode,
  type ArbitratorSettings,
} from '../lib/arbitrator';
import {
  DEFAULT_BLOCKED_TERMS,
  normalizeSafetySettings,
  type SafetySettings,
} from '../lib/safety';
import {
  DEFAULT_STAGE_SETTINGS,
  normalizeStageSettings,
  type StageSettings,
} from '../lib/stageMode';
import {
  normalizeSystemSettings,
  type HardwareRecommendation,
  type SystemSettings,
} from '../lib/hardwareProfile';
import {
  DEFAULT_SCREEN_VISION_SETTINGS,
  type ScreenVisionSettings,
} from '../lib/screenVision';
import {
  normalizeSoundboardSettings,
  type SoundboardSettings,
} from '../lib/soundboard';
import {
  normalizeObsWebsocketSettings,
  type ObsWebsocketSettings,
} from '../lib/obsWebsocket';
import {
  createDefaultLlmFallbackProviders,
  normalizeLlmFallbackProviders,
  normalizeTtsFallbackProviders,
  type LlmFallbackProviderConfig,
  type TtsFallbackProviderConfig,
} from '../lib/providerFallback';
import {
  type ApiKeyProvider,
  DEFAULT_OPENAI_COMPATIBLE_MODEL,
  DEFAULT_OPENROUTER_MAX_CANDIDATES,
  SETTINGS_STORAGE_KEY,
  buildNextLlmProviderPatch,
  buildNextTtsEnginePatch,
  getDefaultSettings,
  getOrderedModels,
  normalizePositiveInteger,
  normalizeTtsSettings,
  parseStoredSettings,
  serializeSettings,
} from '../lib/settingsSchema';
import type {
  AppSettings,
  ChatProviderOption,
  StreamingPlatformOption,
  TTSEngineOption,
} from '../types/settings';

export type { ApiKeyProvider };
export { DEFAULT_OPENROUTER_MAX_CANDIDATES };

function loadSettings(): AppSettings {
  try {
    return parseStoredSettings(localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return getDefaultSettings();
  }
}

function saveSettings(settings: AppSettings) {
  localStorage.setItem(SETTINGS_STORAGE_KEY, serializeSettings(settings));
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
    setSettings((prev) => ({
      ...prev,
      llm: buildNextLlmProviderPatch(prev.llm, provider),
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
    setSettings((prev) => ({
      ...prev,
      tts: buildNextTtsEnginePatch(prev.tts, engine),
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
    getApiKeyForProvider,
  };
}
