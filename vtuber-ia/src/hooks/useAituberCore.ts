import {
  getOpenRouterRuntimeBlockReason,
  installOpenRouterRuntimeGuard,
} from '../lib/openRouterRuntime';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AITuberOnAirCore, AITuberOnAirCoreEvent } from '@aituber-onair/core';
import type { ScreenplayLike } from '../lib/vrmReactions';
import type { ChatMessage, ChatMessageSource } from '../types/chat';
import type { TwitchChatRole } from '../lib/twitchRoles';
import type { AppSettings, ChatProviderOption } from '../types/settings';
import type { PersonalityItem } from '../lib/personalityStorage';
import {
  createStreamingSpeechSession,
  speakResponseWithFallback,
  type SpeechChunkMeta,
  type StreamingSpeechSession,
  type VoicePlaybackStatus,
} from '../lib/speechPipeline';
import { createStreamingSentenceBuffer } from '../lib/streamingSentenceBuffer';
import {
  incrementDailyUsage,
  incrementProviderUsage,
  loadDailyUsage,
  type DailyUsageCounts,
} from '../lib/usageCounter';
import {
  AllLlmProvidersExhaustedError,
  runLlmWithFallback,
} from '../lib/llmFallbackRunner';
import {
  createDefaultLlmFallbackProviders,
  isLlmProviderReady,
  isProviderOnCooldown,
  type LlmFallbackProviderId,
  type ProviderCooldownMap,
  type ProviderRuntimeStatus,
} from '../lib/providerFallback';
import type { SessionTranscriptTurn } from '../lib/memoryStorage';
import { formatErrorInPortuguese } from '../lib/errorMessages';
import {
  resolveSpeechEmotionAndGesture,
  stripEmotionTags,
} from '../lib/emotionParser';
import { buildSafeVisionPrompt } from '../lib/safety';
import { describeImageWithLocalVlm } from '../lib/screenVision';
import {
  buildMoodPromptBlock,
  buildRollingSummaryPrompt,
  decayMoodTowardBaseline,
  detectRepetitionAndBuildNegativeList,
  getPersonalityMoodBaseline,
  updateMoodFromEvent,
  validateMemoryText,
  type MoodEventType,
  type MoodState,
} from '../lib/cognitiveEngine';
import {
  createSerialTaskQueue,
  type SerialTaskQueue,
} from '../lib/serialTaskQueue';
import {
  appendAssistantHistory,
  buildBaseEffectiveSystemPrompt,
  buildHistoryMessages,
  buildLocalVlmAugmentedInput,
  buildRequestSystemPrompt,
  buildVoiceOptions,
  collectConfiguredSecrets,
  computeSilentHoldDurationMs,
  DEFAULT_VISION_PROMPT,
  evaluateOutputSafety,
  extractLegacyAssistantPayload,
  filterMessagesByForgottenViewer,
  getTtsApiKey,
  GPT5_SAMPLE_CHAT_OPTIONS,
  mergeLegacyPartialChunk,
  preparePartialForSentenceBuffer,
  resolveCoreLlmConfig,
  resolveMoodEventType,
  selectRecentAssistantReplies,
  shouldTriggerRollingSummary,
  shouldUpgradeStreamingReaction,
  type SafetyBlockEvent,
} from '../lib/chatPipeline';

export { collectConfiguredSecrets, type SafetyBlockEvent };

interface UseAituberCoreOptions {
  onAudioPlay: (
    arrayBuffer: ArrayBuffer,
    meta?: SpeechChunkMeta,
  ) => Promise<void>;
  onAudioPreload?: (arrayBuffer: ArrayBuffer) => void;
  onSpeechStart?: (screenplay: ScreenplayLike) => void;
  onSpeechEnd?: () => void;
  onSafetyBlocked?: (event: SafetyBlockEvent) => void;
  getMemoryPromptForTurn?: (
    currentText: string,
    currentViewerLogin?: string,
  ) => string;
  onSessionTurn?: (turn: SessionTranscriptTurn) => void;
  emergencyStopped?: boolean;
  settings: AppSettings;
  activePersonality?: PersonalityItem;
  getApiKeyForProvider: (provider: ChatProviderOption) => string;
}

type ProcessChatOptions = {
  displayText?: string;
  imageDataUrl?: string;
  messageMeta?: {
    source?: ChatMessageSource;
    authorName?: string;
    authorLogin?: string;
    authorRole?: TwitchChatRole;
    authorIsFounder?: boolean;
  };
};

export function useAituberCore({
  onAudioPlay,
  onAudioPreload,
  onSpeechStart,
  onSpeechEnd,
  onSafetyBlocked,
  getMemoryPromptForTurn,
  onSessionTurn,
  emergencyStopped = false,
  settings,
  activePersonality,
  getApiKeyForProvider,
}: UseAituberCoreOptions) {
  const coreRef = useRef<AITuberOnAirCore | null>(null);
  const generationErrorRef = useRef('');
  const [enqueueCoreRequest] = useState<SerialTaskQueue>(() =>
    createSerialTaskQueue(),
  );
  const chatHistoryRef = useRef<ReturnType<AITuberOnAirCore['getChatHistory']>>(
    [],
  );
  const messagesRef = useRef<ChatMessage[]>([]);
  const messageIdSequenceRef = useRef(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [partialResponse, setPartialResponse] = useState('');
  const [lastError, setLastError] = useState<string | null>(null);
  const clearError = useCallback(() => setLastError(null), []);
  const [voiceStatus, setVoiceStatus] = useState<VoicePlaybackStatus>({
    activeSource: 'none',
    fallbackReason: null,
  });
  const [llmStatus, setLlmStatus] = useState<ProviderRuntimeStatus>({
    activeProviderId: null,
    activeProviderLabel: '',
    lastSwitchReason: null,
    allExhausted: false,
    nextRetryAt: null,
  });
  const [llmCooldowns, setLlmCooldowns] = useState<ProviderCooldownMap>({});
  const [ttsCooldowns, setTtsCooldowns] = useState<ProviderCooldownMap>({});
  const llmCooldownsRef = useRef<ProviderCooldownMap>({});
  const ttsCooldownsRef = useRef<ProviderCooldownMap>({});
  const [dailyUsage, setDailyUsage] = useState<DailyUsageCounts>(() =>
    loadDailyUsage(),
  );
  const resetProviderCooldowns = useCallback(() => {
    llmCooldownsRef.current = {};
    ttsCooldownsRef.current = {};
    setLlmCooldowns({});
    setTtsCooldowns({});
    setLlmStatus((prev) => ({
      ...prev,
      lastSwitchReason: null,
      allExhausted: false,
      nextRetryAt: null,
    }));
    setLastError(null);
  }, []);
  const updateLlmCooldowns = useCallback((next: ProviderCooldownMap) => {
    llmCooldownsRef.current = next;
    setLlmCooldowns(next);
  }, []);
  const recordExternalLlmCall = useCallback(
    (providerId: LlmFallbackProviderId) => {
      setDailyUsage(incrementProviderUsage('llm', providerId));
    },
    [],
  );
  const [trackedPersonalityId, setTrackedPersonalityId] = useState(
    settings.llm.personalityId,
  );
  const [moodState, setMoodState] = useState<MoodState>(() =>
    getPersonalityMoodBaseline(settings.llm.personalityId),
  );
  const moodStateRef = useRef<MoodState>(moodState);
  const lastMoodUpdateAtRef = useRef<number>(0);
  const [rollingSummary, setRollingSummary] = useState('');
  const rollingSummaryRef = useRef('');
  const lastRollingSummaryAtRef = useRef<number>(0);
  const rollingSummaryInFlightRef = useRef(false);
  const speechGenerationRef = useRef(0);
  const legacyPartialAccumRef = useRef('');
  const settingsRef = useRef(settings);
  const getApiKeyForProviderRef = useRef(getApiKeyForProvider);

  if (trackedPersonalityId !== settings.llm.personalityId) {
    setTrackedPersonalityId(settings.llm.personalityId);
    setMoodState(getPersonalityMoodBaseline(settings.llm.personalityId));
    setRollingSummary('');
  }

  useEffect(() => {
    llmCooldownsRef.current = llmCooldowns;
  }, [llmCooldowns]);

  useEffect(() => {
    ttsCooldownsRef.current = ttsCooldowns;
  }, [ttsCooldowns]);

  useEffect(() => {
    moodStateRef.current = moodState;
  }, [moodState]);

  useEffect(() => {
    rollingSummaryRef.current = rollingSummary;
  }, [rollingSummary]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    getApiKeyForProviderRef.current = getApiKeyForProvider;
  }, [getApiKeyForProvider]);

  const resetMood = useCallback(() => {
    const baseline = getPersonalityMoodBaseline(
      settingsRef.current.llm.personalityId,
    );
    lastMoodUpdateAtRef.current = Date.now();
    moodStateRef.current = baseline;
    setMoodState(baseline);
  }, []);

  const notifyMoodEvent = useCallback((eventType: MoodEventType) => {
    const now = Date.now();
    const baseline = getPersonalityMoodBaseline(
      settingsRef.current.llm.personalityId,
    );
    const elapsedMs =
      lastMoodUpdateAtRef.current > 0 ? now - lastMoodUpdateAtRef.current : 0;
    const decayed = settingsRef.current.cognitive?.moodDecayEnabled
      ? decayMoodTowardBaseline(moodStateRef.current, baseline, elapsedMs)
      : moodStateRef.current;
    const next = updateMoodFromEvent(decayed, eventType);
    lastMoodUpdateAtRef.current = now;
    moodStateRef.current = next;
    setMoodState(next);
  }, []);

  // Reset mood refs when personality changes
  useEffect(() => {
    const baseline = getPersonalityMoodBaseline(settings.llm.personalityId);
    lastMoodUpdateAtRef.current = Date.now();
    moodStateRef.current = baseline;
    rollingSummaryRef.current = '';
  }, [settings.llm.personalityId]);

  // Keep the latest callbacks in refs
  const onAudioPlayRef = useRef(onAudioPlay);
  const onAudioPreloadRef = useRef(onAudioPreload);
  const onSpeechStartRef = useRef(onSpeechStart);
  const onSpeechEndRef = useRef(onSpeechEnd);
  const onSafetyBlockedRef = useRef(onSafetyBlocked);
  const getMemoryPromptForTurnRef = useRef(getMemoryPromptForTurn);
  const onSessionTurnRef = useRef(onSessionTurn);
  const emergencyStoppedRef = useRef(emergencyStopped);

  useEffect(() => {
    onAudioPlayRef.current = onAudioPlay;
    onAudioPreloadRef.current = onAudioPreload;
    onSpeechStartRef.current = onSpeechStart;
    onSpeechEndRef.current = onSpeechEnd;
    onSafetyBlockedRef.current = onSafetyBlocked;
    getMemoryPromptForTurnRef.current = getMemoryPromptForTurn;
    onSessionTurnRef.current = onSessionTurn;
    emergencyStoppedRef.current = emergencyStopped;
  }, [
    onAudioPlay,
    onAudioPreload,
    onSpeechStart,
    onSpeechEnd,
    onSafetyBlocked,
    getMemoryPromptForTurn,
    onSessionTurn,
    emergencyStopped,
  ]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const effectiveSystemPrompt = buildBaseEffectiveSystemPrompt({
    settings,
    activePersonality,
  });
  const effectiveSystemPromptRef = useRef(effectiveSystemPrompt);
  const llmApiKey = getApiKeyForProvider(settings.llm.provider);
  const ttsApiKey = getTtsApiKey(settings, getApiKeyForProvider);
  const ttsApiKeyRef = useRef(ttsApiKey);

  useEffect(() => {
    effectiveSystemPromptRef.current = effectiveSystemPrompt;
    ttsApiKeyRef.current = ttsApiKey;
  }, [effectiveSystemPrompt, ttsApiKey]);

  const createMessageId = useCallback(() => {
    messageIdSequenceRef.current += 1;
    return `${Date.now()}-${messageIdSequenceRef.current}`;
  }, []);

  const llmProvider = settings.llm.provider;
  const llmModel = settings.llm.model;
  const llmEndpoint = settings.llm.endpoint;
  const llmXaiReasoningEffort = settings.llm.xaiReasoningEffort;

  // Effect 1: Recreate core when LLM settings change
  useEffect(() => {
    const llmConfig = resolveCoreLlmConfig(
      {
        llm: {
          provider: llmProvider,
          model: llmModel,
          endpoint: llmEndpoint,
          xaiReasoningEffort: llmXaiReasoningEffort,
        },
      },
      llmApiKey,
    );

    if (!llmConfig.canCreateCore) {
      coreRef.current?.offAll();
      coreRef.current = null;
      return;
    }

    installOpenRouterRuntimeGuard();
    const core = new AITuberOnAirCore({
      apiKey: llmApiKey.trim(),
      chatProvider: llmProvider,
      model: llmConfig.resolvedModel,
      providerOptions: llmConfig.providerOptions,
      chatOptions: {
        systemPrompt: effectiveSystemPrompt,
        ...(llmConfig.isOpenAIGPT5Model ? GPT5_SAMPLE_CHAT_OPTIONS : {}),
      },
      debug: false,
    } as ConstructorParameters<typeof AITuberOnAirCore>[0]);

    if (chatHistoryRef.current.length > 0) {
      core.setChatHistory(chatHistoryRef.current);
    }

    // Subscribe to core events
    core.on(AITuberOnAirCoreEvent.PROCESSING_START, () => {
      generationErrorRef.current = '';
      legacyPartialAccumRef.current = '';
      setLastError(null);
      setIsProcessing(true);
      setPartialResponse('');
    });

    core.on(AITuberOnAirCoreEvent.PROCESSING_END, () => {
      legacyPartialAccumRef.current = '';
      setIsProcessing(false);
      setPartialResponse('');
    });

    core.on(AITuberOnAirCoreEvent.ASSISTANT_PARTIAL, (data: unknown) => {
      if (emergencyStoppedRef.current) {
        legacyPartialAccumRef.current = '';
        setPartialResponse('');
        return;
      }
      const merged = mergeLegacyPartialChunk(
        legacyPartialAccumRef.current,
        data,
      );
      if (!merged.chunk) return;
      legacyPartialAccumRef.current = merged.accumulated;
      const cleanPartial = stripEmotionTags(legacyPartialAccumRef.current);
      const currentSettings = settingsRef.current;
      const partialCheck = evaluateOutputSafety({
        text: cleanPartial,
        settings: currentSettings.safety,
        knownSecrets: collectConfiguredSecrets(currentSettings),
        systemPrompt: effectiveSystemPromptRef.current,
        fallbackReason:
          'Resposta descartada durante o streaming pelo filtro de segurança.',
      });
      if (!partialCheck.allowed) {
        setPartialResponse('');
        return;
      }
      setPartialResponse(cleanPartial);
    });

    core.on(AITuberOnAirCoreEvent.ASSISTANT_RESPONSE, (data: unknown) => {
      legacyPartialAccumRef.current = '';
      if (emergencyStoppedRef.current) {
        setPartialResponse('');
        speechGenerationRef.current += 1;
        onSpeechEndRef.current?.();
        return;
      }
      const { rawContent, rawEmotion } = extractLegacyAssistantPayload(data);
      const {
        emotion: responseEmotion,
        gesture: responseGesture,
        sfx: responseSfx,
        cleanText: content,
      } = resolveSpeechEmotionAndGesture(rawContent, rawEmotion);

      if (!content) {
        setPartialResponse('');
        speechGenerationRef.current += 1;
        onSpeechEndRef.current?.();
        return;
      }

      const currentSettings = settingsRef.current;
      const outputCheck = evaluateOutputSafety({
        text: content,
        settings: currentSettings.safety,
        knownSecrets: collectConfiguredSecrets(currentSettings),
        systemPrompt: effectiveSystemPromptRef.current,
        fallbackReason:
          'Resposta descartada antes da voz pelo filtro de segurança.',
      });
      if (!outputCheck.allowed) {
        setPartialResponse('');
        speechGenerationRef.current += 1;
        onSpeechEndRef.current?.();
        onSafetyBlockedRef.current?.(outputCheck.event);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: 'assistant',
          content,
          timestamp: Date.now(),
        },
      ]);
      onSessionTurnRef.current?.({
        role: 'assistant',
        content,
        timestamp: Date.now(),
      });
      setPartialResponse('');

      // Speak via our pipeline (sentence splitting + Gemini TTS + Kokoro fallback)
      if (currentSettings.arbitrator?.muted) {
        speechGenerationRef.current += 1;
        onSpeechEndRef.current?.();
        return;
      }

      const speechScreenplay = {
        emotion: responseEmotion,
        gesture: responseGesture,
        sfx: responseSfx,
        text: content,
      };
      const speechGen = speechGenerationRef.current + 1;
      speechGenerationRef.current = speechGen;

      if (currentSettings.tts.engine === 'none') {
        setVoiceStatus({
          activeSource: 'none',
          activeProviderId: 'none',
          activeProviderLabel: 'Desativada',
          fallbackReason: null,
        });
        onSpeechStartRef.current?.({ ...speechScreenplay, immediate: true });
        const holdMs = computeSilentHoldDurationMs(content.length);
        window.setTimeout(() => {
          if (speechGenerationRef.current === speechGen) {
            onSpeechEndRef.current?.();
          }
        }, holdMs);
        return;
      }

      onSpeechStartRef.current?.(speechScreenplay);

      const fallbackVoiceOptions = buildVoiceOptions(
        currentSettings.tts,
        ttsApiKeyRef.current,
        async (audioBuffer: ArrayBuffer) => {
          await onAudioPlayRef.current(audioBuffer);
        },
      );

      void speakResponseWithFallback({
        text: content,
        emotion: responseEmotion,
        tts: currentSettings.tts,
        geminiApiKey: getApiKeyForProviderRef.current('gemini'),
        fallbackVoiceOptions,
        onAudioPlay: async (
          audioBuffer: ArrayBuffer,
          meta?: SpeechChunkMeta,
        ) => {
          await onAudioPlayRef.current(audioBuffer, meta);
        },
        onAudioPreload: (audioBuffer: ArrayBuffer) => {
          onAudioPreloadRef.current?.(audioBuffer);
        },
        onStatusChange: (status) => {
          if (speechGenerationRef.current === speechGen) {
            setVoiceStatus(status);
          }
        },
        onProviderCall: (providerId) => {
          setDailyUsage(incrementProviderUsage('tts', providerId));
        },
        cooldowns: ttsCooldownsRef.current,
        onCooldownsChange: (nextCooldowns) => {
          ttsCooldownsRef.current = nextCooldowns;
          setTtsCooldowns(nextCooldowns);
        },
        isCancelled: () => speechGenerationRef.current !== speechGen,
      })
        .catch((error) => {
          console.error('Erro na síntese de voz:', error);
          const friendlyMessage = formatErrorInPortuguese(error, 'tts');
          setLastError(friendlyMessage);
        })
        .finally(() => {
          if (speechGenerationRef.current === speechGen) {
            onSpeechEndRef.current?.();
          }
        });
    });

    core.on(AITuberOnAirCoreEvent.ERROR, (error: unknown) => {
      legacyPartialAccumRef.current = '';
      console.error('AITuberOnAirCore error:', error);
      const friendlyMessage = formatErrorInPortuguese(error, 'llm');
      generationErrorRef.current = friendlyMessage;
      setLastError(friendlyMessage);
      setPartialResponse('');
      setIsProcessing(false);
      onSpeechEndRef.current?.();
    });

    coreRef.current = core;

    return () => {
      speechGenerationRef.current += 1;
      chatHistoryRef.current = core.getChatHistory();
      core.offAll();
      if (coreRef.current === core) {
        coreRef.current = null;
      }
    };
  }, [
    llmProvider,
    llmModel,
    llmEndpoint,
    llmXaiReasoningEffort,
    effectiveSystemPrompt,
    llmApiKey,
    createMessageId,
  ]);

  // Periodic recovery check when all LLM providers are exhausted (never speaks error aloud)
  useEffect(() => {
    if (!llmStatus.allExhausted) return;
    const now = Date.now();
    const waitMs = llmStatus.nextRetryAt
      ? Math.max(15_000, Math.min(llmStatus.nextRetryAt - now + 1_000, 60_000))
      : 60_000;
    const timer = window.setTimeout(() => {
      const providers =
        settingsRef.current.llm.fallbackProviders ??
        createDefaultLlmFallbackProviders();
      const ready = providers.filter(isLlmProviderReady);
      const checkNow = Date.now();
      const available = ready.find(
        (p) => !isProviderOnCooldown(llmCooldownsRef.current, p.id, checkNow),
      );
      if (available) {
        setLlmStatus((prev) => ({
          ...prev,
          allExhausted: false,
          nextRetryAt: null,
          activeProviderId: available.id,
          activeProviderLabel: available.label,
        }));
        setLastError(null);
      } else {
        setLlmStatus((prev) => ({
          ...prev,
          nextRetryAt: checkNow + 60_000,
        }));
      }
    }, waitMs);
    return () => window.clearTimeout(timer);
  }, [llmStatus.allExhausted, llmStatus.nextRetryAt]);

  const processChat = useCallback(
    (text: string, options?: ProcessChatOptions) =>
      enqueueCoreRequest(async () => {
        if (!text.trim() || emergencyStoppedRef.current) return;

        const currentSettings = settingsRef.current;
        const fallbackProviders =
          currentSettings.llm.fallbackProviders ??
          createDefaultLlmFallbackProviders();
        const readyFallbackProviders =
          fallbackProviders.filter(isLlmProviderReady);
        const core = coreRef.current;

        if (readyFallbackProviders.length === 0 && !core) {
          setLastError(
            'Configure ao menos uma chave de API (ou endpoint OpenAI-compatível) em Configurações → IA antes de enviar uma mensagem.',
          );
          return;
        }

        setLastError(null);

        const coreInput = text.trim();
        const displayText = (options?.displayText ?? text).trim();
        const cognitiveCfg = currentSettings.cognitive;

        const currentViewerLogin =
          options?.messageMeta?.source === 'twitch'
            ? options.messageMeta.authorLogin || options.messageMeta.authorName
            : undefined;
        const memoryPromptBlock = getMemoryPromptForTurnRef.current?.(
          displayText,
          currentViewerLogin,
        );

        let moodPromptBlock: string | undefined;
        if (cognitiveCfg?.moodDecayEnabled) {
          const nowMs = Date.now();
          const baseline = getPersonalityMoodBaseline(
            currentSettings.llm.personalityId,
          );
          const elapsedMs =
            lastMoodUpdateAtRef.current > 0
              ? nowMs - lastMoodUpdateAtRef.current
              : 0;
          const decayed = decayMoodTowardBaseline(
            moodStateRef.current,
            baseline,
            elapsedMs,
          );
          const sourceEvent = resolveMoodEventType({
            hasImage: Boolean(options?.imageDataUrl),
            source: options?.messageMeta?.source,
          });
          const updatedMood = updateMoodFromEvent(decayed, sourceEvent);
          lastMoodUpdateAtRef.current = nowMs;
          moodStateRef.current = updatedMood;
          setMoodState(updatedMood);
          moodPromptBlock = buildMoodPromptBlock(updatedMood);
        }

        let antiRepetitionBlock: string | undefined;
        if (cognitiveCfg?.antiRepetitionEnabled) {
          const recentAiReplies = selectRecentAssistantReplies(
            messagesRef.current,
            10,
          );
          antiRepetitionBlock =
            detectRepetitionAndBuildNegativeList(recentAiReplies) || undefined;
        }

        const requestSystemPrompt = buildRequestSystemPrompt({
          effectiveSystemPrompt: effectiveSystemPromptRef.current,
          rollingSummary: rollingSummaryRef.current,
          rollingSummaryEnabled: cognitiveCfg?.rollingSummaryEnabled,
          memoryPromptBlock,
          moodPromptBlock,
          antiRepetitionBlock,
        });

        // Trigger async System 2 rolling summary if enabled and interval elapsed
        const nowSummaryMs = Date.now();
        if (
          shouldTriggerRollingSummary({
            enabled: Boolean(cognitiveCfg?.rollingSummaryEnabled),
            inFlight: rollingSummaryInFlightRef.current,
            hasReadyProviders: readyFallbackProviders.length > 0,
            messageCount: messagesRef.current.length,
            nowMs: nowSummaryMs,
            lastSummaryAtMs: lastRollingSummaryAtRef.current,
            intervalMinutes: cognitiveCfg?.rollingSummaryIntervalMinutes,
          })
        ) {
          rollingSummaryInFlightRef.current = true;
          lastRollingSummaryAtRef.current = nowSummaryMs;
          const targetPersonalityId = currentSettings.llm.personalityId;
          const turnsForSummary: SessionTranscriptTurn[] = messagesRef.current
            .slice(-20)
            .map((m) => ({
              role: m.role,
              content: m.content,
              timestamp: m.timestamp,
              source: m.source,
              authorName: m.authorName,
            }));
          const { systemPrompt: s2System, userPrompt: s2User } =
            buildRollingSummaryPrompt(
              turnsForSummary,
              rollingSummaryRef.current,
            );
          void runLlmWithFallback({
            providers: fallbackProviders,
            cooldowns: llmCooldownsRef.current,
            systemPrompt: s2System,
            messages: [{ role: 'user', content: s2User }],
            onProviderAttempt: (provider) => {
              setDailyUsage(incrementProviderUsage('llm', provider.id));
            },
          })
            .then((res) => {
              llmCooldownsRef.current = res.cooldowns;
              setLlmCooldowns(res.cooldowns);
              if (
                settingsRef.current.llm.personalityId !== targetPersonalityId
              ) {
                return;
              }
              const latest = settingsRef.current;
              const validated = validateMemoryText(
                res.text,
                latest.safety,
                collectConfiguredSecrets(latest),
              );
              if (validated.allowed) {
                rollingSummaryRef.current = validated.text;
                setRollingSummary(validated.text);
              }
            })
            .catch((err: unknown) => {
              if (err instanceof AllLlmProvidersExhaustedError) {
                llmCooldownsRef.current = err.cooldowns;
                setLlmCooldowns(err.cooldowns);
              }
            })
            .finally(() => {
              rollingSummaryInFlightRef.current = false;
            });
        }

        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: 'user',
            content: displayText,
            timestamp: Date.now(),
            ...(options?.messageMeta ?? {}),
          },
        ]);
        if (options?.messageMeta?.source !== 'idle') {
          onSessionTurnRef.current?.({
            role: 'user',
            content: displayText,
            timestamp: Date.now(),
            source: options?.messageMeta?.source,
            authorName: options?.messageMeta?.authorName,
            authorLogin: options?.messageMeta?.authorLogin,
          });
        }

        // Use ordered LLM fallback list whenever at least one fallback provider is ready
        if (readyFallbackProviders.length > 0) {
          setIsProcessing(true);
          setPartialResponse('');

          let effectiveUserInput = coreInput;
          let attachedImageDataUrl = options?.imageDataUrl;

          if (attachedImageDataUrl) {
            setDailyUsage(incrementDailyUsage('visionCalls'));
            const localVlm = currentSettings.screenVision.localVlmTwoStage;
            if (localVlm.enabled) {
              try {
                const sceneDescription = await describeImageWithLocalVlm({
                  endpoint: localVlm.endpoint,
                  model: localVlm.model,
                  imageDataUrl: attachedImageDataUrl,
                });
                effectiveUserInput = buildLocalVlmAugmentedInput(
                  coreInput,
                  sceneDescription,
                );
                attachedImageDataUrl = undefined;
              } catch (localVlmErr) {
                console.warn(
                  'VLM local em 2 estágios falhou; tentando envio multimodal direto:',
                  localVlmErr,
                );
                effectiveUserInput = buildSafeVisionPrompt(coreInput);
              }
            } else {
              effectiveUserInput = buildSafeVisionPrompt(coreInput);
            }
          }

          const historyMessages = buildHistoryMessages(
            chatHistoryRef.current,
            effectiveUserInput,
          );

          const useStreamingTts =
            currentSettings.tts.speechChunkMode === 'sentence' &&
            currentSettings.tts.engine !== 'none' &&
            !currentSettings.arbitrator?.muted;
          const sentenceBuffer = useStreamingTts
            ? createStreamingSentenceBuffer()
            : null;
          let streamingSession: StreamingSpeechSession | null = null;
          let streamingSpeechGen: number | null = null;
          let streamingSpeechStarted = false;
          let streamingInitialEmotion: string | null = null;
          let streamingInitialGesture: string | null = null;
          let streamingBlockedBySafety = false;
          let providerAttemptCount = 0;

          const ensureStreamingSession = () => {
            if (streamingSession) return streamingSession;
            const latestSettings = settingsRef.current;
            const speechGen = speechGenerationRef.current + 1;
            speechGenerationRef.current = speechGen;
            streamingSpeechGen = speechGen;
            const fallbackVoiceOptions = buildVoiceOptions(
              latestSettings.tts,
              ttsApiKeyRef.current,
              async (audioBuffer: ArrayBuffer) => {
                await onAudioPlayRef.current(audioBuffer);
              },
            );
            streamingSession = createStreamingSpeechSession({
              tts: latestSettings.tts,
              geminiApiKey: getApiKeyForProviderRef.current('gemini'),
              fallbackVoiceOptions,
              onAudioPlay: async (
                audioBuffer: ArrayBuffer,
                meta?: SpeechChunkMeta,
              ) => {
                await onAudioPlayRef.current(audioBuffer, meta);
              },
              onAudioPreload: (audioBuffer: ArrayBuffer) => {
                onAudioPreloadRef.current?.(audioBuffer);
              },
              onStatusChange: (status) => {
                if (speechGenerationRef.current === speechGen) {
                  setVoiceStatus(status);
                }
              },
              onProviderCall: (providerId) => {
                setDailyUsage(incrementProviderUsage('tts', providerId));
              },
              cooldowns: ttsCooldownsRef.current,
              onCooldownsChange: (nextCooldowns) => {
                ttsCooldownsRef.current = nextCooldowns;
                setTtsCooldowns(nextCooldowns);
              },
              isCancelled: () => speechGenerationRef.current !== speechGen,
            });
            return streamingSession;
          };

          const abortStreamingSession = () => {
            streamingSession?.cancel();
            streamingSession = null;
            if (streamingSpeechGen !== null) {
              speechGenerationRef.current += 1;
              streamingSpeechGen = null;
            }
            if (streamingSpeechStarted) {
              streamingSpeechStarted = false;
              onSpeechEndRef.current?.();
            }
          };

          try {
            const result = await runLlmWithFallback({
              providers: fallbackProviders,
              cooldowns: llmCooldownsRef.current,
              messages: historyMessages,
              systemPrompt: requestSystemPrompt,
              imageDataUrl: attachedImageDataUrl,
              onProviderAttempt: (provider) => {
                providerAttemptCount += 1;
                if (providerAttemptCount > 1) {
                  sentenceBuffer?.reset();
                  abortStreamingSession();
                  streamingInitialEmotion = null;
                  streamingInitialGesture = null;
                  streamingBlockedBySafety = false;
                  setPartialResponse('');
                }
                setDailyUsage(incrementProviderUsage('llm', provider.id));
                setLlmStatus((prev) => ({
                  ...prev,
                  activeProviderId: provider.id,
                  activeProviderLabel: provider.label,
                  allExhausted: false,
                }));
              },
              onProviderSwitch: (reason) => {
                sentenceBuffer?.reset();
                abortStreamingSession();
                streamingInitialEmotion = null;
                streamingInitialGesture = null;
                streamingBlockedBySafety = false;
                setPartialResponse('');
                setLlmStatus((prev) => ({
                  ...prev,
                  lastSwitchReason: reason,
                }));
              },
              onPartial: (partialText) => {
                if (emergencyStoppedRef.current || streamingBlockedBySafety) {
                  setPartialResponse('');
                  abortStreamingSession();
                  return;
                }
                const cleanPartial = stripEmotionTags(partialText);
                const latestSettings = settingsRef.current;
                const knownSecrets = collectConfiguredSecrets(latestSettings);
                const partialCheck = evaluateOutputSafety({
                  text: cleanPartial,
                  settings: latestSettings.safety,
                  knownSecrets,
                  systemPrompt: effectiveSystemPromptRef.current,
                  fallbackReason:
                    'Resposta descartada durante o streaming pelo filtro de segurança.',
                });
                if (!partialCheck.allowed) {
                  streamingBlockedBySafety = true;
                  setPartialResponse('');
                  abortStreamingSession();
                  onSafetyBlockedRef.current?.(partialCheck.event);
                  return;
                }
                setPartialResponse(cleanPartial);

                if (
                  sentenceBuffer &&
                  !latestSettings.arbitrator?.muted &&
                  latestSettings.tts.engine !== 'none'
                ) {
                  const partialForBuffer = preparePartialForSentenceBuffer(
                    partialText,
                    cleanPartial,
                  );
                  const readySentences =
                    sentenceBuffer.pushPartial(partialForBuffer);
                  for (const sentence of readySentences) {
                    const sentenceCheck = evaluateOutputSafety({
                      text: sentence,
                      settings: latestSettings.safety,
                      knownSecrets,
                      systemPrompt: effectiveSystemPromptRef.current,
                      fallbackReason:
                        'Frase descartada antes da voz pelo filtro de segurança.',
                    });
                    if (!sentenceCheck.allowed) {
                      streamingBlockedBySafety = true;
                      setPartialResponse('');
                      abortStreamingSession();
                      onSafetyBlockedRef.current?.(sentenceCheck.event);
                      return;
                    }
                    const session = ensureStreamingSession();
                    if (!streamingSpeechStarted) {
                      streamingSpeechStarted = true;
                      const partialMeta =
                        resolveSpeechEmotionAndGesture(partialText);
                      streamingInitialEmotion = partialMeta.emotion;
                      streamingInitialGesture = partialMeta.gesture;
                      onSpeechStartRef.current?.({
                        emotion: partialMeta.emotion,
                        gesture: partialMeta.gesture,
                        sfx: partialMeta.sfx,
                        text: cleanPartial,
                      });
                    }
                    session.enqueueSentence(sentence);
                  }
                }
              },
            });

            llmCooldownsRef.current = result.cooldowns;
            setLlmCooldowns(result.cooldowns);
            setLlmStatus({
              activeProviderId: result.providerId,
              activeProviderLabel: result.providerLabel,
              lastSwitchReason: result.switchedReason,
              allExhausted: false,
              nextRetryAt: null,
            });
            setIsProcessing(false);
            setPartialResponse('');

            if (emergencyStoppedRef.current || streamingBlockedBySafety) {
              abortStreamingSession();
              speechGenerationRef.current += 1;
              onSpeechEndRef.current?.();
              return;
            }

            const {
              emotion: responseEmotion,
              gesture: responseGesture,
              sfx: responseSfx,
              cleanText: content,
            } = resolveSpeechEmotionAndGesture(result.text);

            if (!content) {
              abortStreamingSession();
              speechGenerationRef.current += 1;
              onSpeechEndRef.current?.();
              return;
            }

            const latestSettings = settingsRef.current;
            const knownSecrets = collectConfiguredSecrets(latestSettings);
            const outputCheck = evaluateOutputSafety({
              text: content,
              settings: latestSettings.safety,
              knownSecrets,
              systemPrompt: effectiveSystemPromptRef.current,
              fallbackReason:
                'Resposta descartada antes da voz pelo filtro de segurança.',
            });
            if (!outputCheck.allowed) {
              abortStreamingSession();
              speechGenerationRef.current += 1;
              onSpeechEndRef.current?.();
              onSafetyBlockedRef.current?.(outputCheck.event);
              return;
            }

            chatHistoryRef.current = appendAssistantHistory(
              historyMessages,
              content,
            );

            setMessages((prev) => [
              ...prev,
              {
                id: createMessageId(),
                role: 'assistant',
                content,
                timestamp: Date.now(),
              },
            ]);
            onSessionTurnRef.current?.({
              role: 'assistant',
              content,
              timestamp: Date.now(),
            });

            if (latestSettings.arbitrator?.muted) {
              abortStreamingSession();
              speechGenerationRef.current += 1;
              onSpeechEndRef.current?.();
              return;
            }

            // If streaming TTS was active, flush remaining buffered sentences into the active session
            const activeStreamingSession =
              streamingSession as StreamingSpeechSession | null;
            if (sentenceBuffer && activeStreamingSession) {
              if (
                shouldUpgradeStreamingReaction(
                  streamingInitialEmotion,
                  streamingInitialGesture,
                  responseEmotion,
                  responseGesture,
                )
              ) {
                onSpeechStartRef.current?.({
                  emotion: responseEmotion,
                  gesture: responseGesture,
                  sfx: responseSfx,
                  text: content,
                  updateActive: true,
                });
              }
              const remainingSentences = sentenceBuffer.flush(content);
              for (const sentence of remainingSentences) {
                const sentenceCheck = evaluateOutputSafety({
                  text: sentence,
                  settings: latestSettings.safety,
                  knownSecrets,
                  systemPrompt: effectiveSystemPromptRef.current,
                  fallbackReason:
                    'Frase final descartada antes da voz pelo filtro de segurança.',
                });
                if (!sentenceCheck.allowed) {
                  abortStreamingSession();
                  onSafetyBlockedRef.current?.(sentenceCheck.event);
                  return;
                }
                activeStreamingSession.enqueueSentence(sentence);
              }
              const activeGen = streamingSpeechGen;
              void activeStreamingSession
                .finish()
                .catch((error: unknown) => {
                  console.error('Erro na síntese de voz (streaming):', error);
                  setLastError(formatErrorInPortuguese(error, 'tts'));
                })
                .finally(() => {
                  if (
                    activeGen !== null &&
                    speechGenerationRef.current === activeGen
                  ) {
                    onSpeechEndRef.current?.();
                  }
                });
              return;
            }

            const speechScreenplay = {
              emotion: responseEmotion,
              gesture: responseGesture,
              sfx: responseSfx,
              text: content,
            };
            const speechGen = speechGenerationRef.current + 1;
            speechGenerationRef.current = speechGen;

            if (latestSettings.tts.engine === 'none') {
              setVoiceStatus({
                activeSource: 'none',
                activeProviderId: 'none',
                activeProviderLabel: 'Desativada',
                fallbackReason: null,
              });
              onSpeechStartRef.current?.({
                ...speechScreenplay,
                immediate: true,
              });
              const holdMs = computeSilentHoldDurationMs(content.length);
              window.setTimeout(() => {
                if (speechGenerationRef.current === speechGen) {
                  onSpeechEndRef.current?.();
                }
              }, holdMs);
              return;
            }

            onSpeechStartRef.current?.(speechScreenplay);

            const fallbackVoiceOptions = buildVoiceOptions(
              latestSettings.tts,
              ttsApiKeyRef.current,
              async (audioBuffer: ArrayBuffer) => {
                await onAudioPlayRef.current(audioBuffer);
              },
            );

            void speakResponseWithFallback({
              text: content,
              emotion: responseEmotion,
              tts: latestSettings.tts,
              geminiApiKey: getApiKeyForProviderRef.current('gemini'),
              fallbackVoiceOptions,
              onAudioPlay: async (
                audioBuffer: ArrayBuffer,
                meta?: SpeechChunkMeta,
              ) => {
                await onAudioPlayRef.current(audioBuffer, meta);
              },
              onAudioPreload: (audioBuffer: ArrayBuffer) => {
                onAudioPreloadRef.current?.(audioBuffer);
              },
              onStatusChange: (status) => {
                if (speechGenerationRef.current === speechGen) {
                  setVoiceStatus(status);
                }
              },
              onProviderCall: (providerId) => {
                setDailyUsage(incrementProviderUsage('tts', providerId));
              },
              cooldowns: ttsCooldownsRef.current,
              onCooldownsChange: (nextCooldowns) => {
                ttsCooldownsRef.current = nextCooldowns;
                setTtsCooldowns(nextCooldowns);
              },
              isCancelled: () => speechGenerationRef.current !== speechGen,
            })
              .catch((error) => {
                console.error('Erro na síntese de voz:', error);
                setLastError(formatErrorInPortuguese(error, 'tts'));
              })
              .finally(() => {
                if (speechGenerationRef.current === speechGen) {
                  onSpeechEndRef.current?.();
                }
              });
          } catch (err) {
            abortStreamingSession();
            setIsProcessing(false);
            setPartialResponse('');
            onSpeechEndRef.current?.();

            if (err instanceof AllLlmProvidersExhaustedError) {
              llmCooldownsRef.current = err.cooldowns;
              setLlmCooldowns(err.cooldowns);
              setLlmStatus({
                activeProviderId: null,
                activeProviderLabel: 'Indisponível',
                lastSwitchReason: err.lastReason,
                allExhausted: true,
                nextRetryAt: err.nextRetryAt,
              });
              // Show clear error in Portuguese; never speak error messages aloud
              setLastError(err.message);
            } else {
              console.error('processChat fallback error:', err);
              setLastError(formatErrorInPortuguese(err, 'llm'));
            }
          }
          return;
        }

        // Legacy single-provider path when user explicitly uses a non-fallback provider
        if (!core) return;
        const provider = core.getProviderInfo();
        const blockReason = getOpenRouterRuntimeBlockReason(
          provider.name,
          provider.model || '',
        );
        if (blockReason) {
          setLastError(formatErrorInPortuguese(blockReason, 'llm'));
          return;
        }
        core.updateChatOptions({ systemPrompt: requestSystemPrompt });

        try {
          setDailyUsage(incrementDailyUsage('llmCalls'));
          await core.processChat(coreInput);
        } catch (err) {
          console.error('processChat error:', err);
          setLastError(formatErrorInPortuguese(err, 'llm'));
          setIsProcessing(false);
        }
      }),
    [createMessageId, enqueueCoreRequest],
  );

  const processVisionChat = useCallback(
    async (imageDataUrl: string, prompt = DEFAULT_VISION_PROMPT) => {
      if (emergencyStoppedRef.current) return;
      if (!imageDataUrl) {
        throw new Error('Captura de tela necessária.');
      }
      const trimmedPrompt = prompt.trim() || DEFAULT_VISION_PROMPT;
      await processChat(trimmedPrompt, {
        displayText: 'Comentário sobre a tela',
        imageDataUrl,
      });
    },
    [processChat],
  );

  const cancelSpeech = useCallback(() => {
    speechGenerationRef.current += 1;
    onSpeechEndRef.current?.();
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    messagesRef.current = [];
    setPartialResponse('');
    chatHistoryRef.current = [];
    rollingSummaryRef.current = '';
    setRollingSummary('');
    coreRef.current?.clearChatHistory?.();
  }, []);

  const forgetViewerContext = useCallback((viewerName: string) => {
    messagesRef.current = filterMessagesByForgottenViewer(
      messagesRef.current,
      viewerName,
    );
    setMessages((prev) => filterMessagesByForgottenViewer(prev, viewerName));

    // Clear System 2 rolling summary to guarantee forgotten viewer data is purged
    rollingSummaryRef.current = '';
    setRollingSummary('');
  }, []);

  return {
    messages,
    isProcessing,
    partialResponse,
    lastError,
    clearError,
    clearMessages,
    forgetViewerContext,
    cancelSpeech,
    processChat,
    processVisionChat,
    voiceStatus,
    llmStatus,
    llmCooldowns,
    ttsCooldowns,
    updateLlmCooldowns,
    recordExternalLlmCall,
    resetProviderCooldowns,
    dailyUsage,
    moodState,
    resetMood,
    notifyMoodEvent,
    rollingSummary,
  };
}
