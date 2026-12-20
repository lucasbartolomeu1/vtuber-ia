import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { BondToastStack } from './components/BondToastStack';
import type { ChatVoiceInputProps } from './components/ChatInput';
import { ChatPanel } from './components/ChatPanel';
import { SettingsPanel, type SettingsTab } from './components/SettingsPanel';
import { ShortcutHelpDialog } from './components/ShortcutHelpDialog';
import { StageView } from './components/StageView';
import { IconCpu, IconSettings, IconX } from './components/StudioIcons';
import { useAudioLipsync } from './hooks/useAudioLipsync';
import { useHardwareProfile } from './hooks/useHardwareProfile';
import { buildHardwareRecommendation } from './lib/hardwareProfile';
import {
  collectConfiguredSecrets,
  useAituberCore,
} from './hooks/useAituberCore';
import { useArbitrator } from './hooks/useArbitrator';
import { useAvatarLibrary } from './hooks/useAvatarLibrary';
import { useLiveCommentIntelligence } from './hooks/useLiveCommentIntelligence';
import { useMemoryManager } from './hooks/useMemoryManager';
import { usePersonalities } from './hooks/usePersonalities';
import { useScreenVisionController } from './hooks/useScreenVisionController';
import { useObsWebsocket } from './hooks/useObsWebsocket';
import { useSettings } from './hooks/useSettings';
import { useTwitchComments } from './hooks/useTwitchComments';
import { useYoutubeComments } from './hooks/useYoutubeComments';
import { DEFAULT_AVATAR_ID } from './lib/avatarStorage';
import {
  createDefaultLlmFallbackProviders,
  isLlmProviderReady,
} from './lib/providerFallback';
import type { ArbitratorMode } from './lib/arbitrator';
import {
  moderateInput,
  type SafetyLogEntry,
} from './lib/safety';
import { shouldAttachVisionToText } from './lib/screenVision';
import { isForgetMeRequest, normalizeViewerLogin } from './lib/memorySafety';
import type { SessionTranscriptTurn } from './lib/memoryStorage';
import { matchKeyboardShortcut } from './lib/keyboardShortcuts';
import {
  buildStageModeUrl,
  isStageModeSearch,
  sanitizeStageSubtitle,
} from './lib/stageMode';
import {
  createStageBroadcaster,
  type StageBroadcaster,
  type StageSubtitleState,
} from './lib/stageSync';
import { CUSTOM_PERSONALITY_ID } from './personalities';
import { clampDialogDragDelta, type DialogDragPoint } from './lib/dialogDrag';
import { getEmotionEffectAnchor } from './lib/emotionEffectAnchor';
import { createBondIdentity } from './lib/kizunaBond';
import {
  withMotionReactionId,
  type AvatarLookAtMode,
  type PlayableGesture,
  type VrmMotionReaction,
} from './lib/avatarMotion';
import {
  isSoundEffectAllowedByCooldown,
  playSoundEffect,
  type SoundEffectId,
} from './lib/soundboard';
import type { VrmaTestRequest } from './lib/vrmaLoader';
import { getAvatarEmotionExpressionMap } from './lib/emotionMapping';
import {
  buildPreviewEmotionReaction,
  buildSpeechEmotionReaction,
  createLinkedVrmEmotionEffectReaction,
  withReactionId,
  withVrmEmotionEffectReactionId,
} from './lib/vrmReactions';
import type { FixedEmotion } from './lib/emotionParser';
import type {
  ScreenplayLike,
  VrmAvatarReaction,
  VrmAvatarReactionDraft,
  VrmEmotionEffectReaction,
  VrmEmotionEffectReactionDraft,
} from './lib/vrmReactions';
import type { TwitchChatMessage } from './services/twitch/twitchService';
import type { YouTubeChatMessage } from './services/youtube/youtubeService';
import './styles/app.css';
import './styles/localLlmSetup.css';
import './styles/localTtsSetup.css';

const DEFAULT_SETTINGS_DIALOG_OFFSET: DialogDragPoint = { x: 0, y: 0 };
const VRM_EFFECT_ANCHOR_PROFILE_ID = 'avatar/miko.vrm';

interface SettingsDialogDragState {
  pointerId: number;
  pointerStart: DialogDragPoint;
  offsetStart: DialogDragPoint;
  rect: DOMRect;
}

export default function App() {
  const isStageMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return isStageModeSearch(window.location.search);
  }, []);

  if (isStageMode) {
    return <StageView />;
  }

  return <ControlPanelApp />;
}

function ControlPanelApp() {
  const settingsHook = useSettings();
  const hardwareProfile = useHardwareProfile();
  const hardwareRecommendation = useMemo(() => {
    if (!hardwareProfile.profile) return null;
    return buildHardwareRecommendation(
      hardwareProfile.profile,
      settingsHook.settings.system.concurrentGaming,
      hardwareProfile.services,
    );
  }, [
    hardwareProfile.profile,
    hardwareProfile.services,
    settingsHook.settings.system.concurrentGaming,
  ]);
  const avatarLibrary = useAvatarLibrary({
    selectedAvatarId: settingsHook.settings.visual.avatarId,
    onSelectAvatarId: settingsHook.updateVisualAvatarId,
  });
  const {
    updateLLMPersonalityId,
    updateArbitratorMuted,
    updateArbitratorMode,
  } = settingsHook;
  const handleSelectCustomPersonality = useCallback(() => {
    updateLLMPersonalityId(CUSTOM_PERSONALITY_ID);
  }, [updateLLMPersonalityId]);
  const personalitiesManager = usePersonalities({
    activePersonalityId: settingsHook.settings.llm.personalityId,
    storedAvatars: avatarLibrary.storedAvatars,
    avatarsLoaded: avatarLibrary.isLoaded,
    onApplyRuntimeSettings: settingsHook.applyPersonalityRuntimeSettings,
    onSelectCustomPersonality: handleSelectCustomPersonality,
  });
  const effectAnchorProfileId =
    avatarLibrary.activeAvatarId === DEFAULT_AVATAR_ID
      ? VRM_EFFECT_ANCHOR_PROFILE_ID
      : `avatar/${avatarLibrary.activeAvatarId}`;
  const combinedWarning =
    avatarLibrary.avatarWarning || personalitiesManager.personalityWarning;
  const { clearAvatarWarning } = avatarLibrary;
  const { clearPersonalityWarning } = personalitiesManager;
  const handleClearCombinedWarning = useCallback(() => {
    clearAvatarWarning();
    clearPersonalityWarning();
  }, [clearAvatarWarning, clearPersonalityWarning]);
  const {
    play,
    preload,
    stop,
    mouthLevelRef,
    subscribeMouthLevel,
    visemesRef,
    subscribeVisemes,
    subscribeBreath,
    isSpeaking,
  } = useAudioLipsync(settingsHook.settings.visual.lipSyncGain);
  const obsWebsocket = useObsWebsocket(settingsHook.settings.obsWebsocket);
  const lastSfxPlayedAtRef = useRef(0);
  const [chatLookAtActive, setChatLookAtActive] = useState(false);
  const chatLookAtTimerRef = useRef<number | null>(null);
  const [vrmaTestRequest, setVrmaTestRequest] =
    useState<VrmaTestRequest | null>(null);
  const vrmaTestIdRef = useRef(0);
  const vrmaObjectUrlRef = useRef<string | null>(null);

  const triggerChatLookAt = useCallback(() => {
    setChatLookAtActive(true);
    if (chatLookAtTimerRef.current !== null) {
      window.clearTimeout(chatLookAtTimerRef.current);
    }
    chatLookAtTimerRef.current = window.setTimeout(() => {
      setChatLookAtActive(false);
      chatLookAtTimerRef.current = null;
    }, 1800);
  }, []);

  const handleTestVrmaFile = useCallback((file: File) => {
    if (vrmaObjectUrlRef.current) {
      URL.revokeObjectURL(vrmaObjectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    vrmaObjectUrlRef.current = url;
    vrmaTestIdRef.current += 1;
    setVrmaTestRequest({
      id: vrmaTestIdRef.current,
      url,
      fileName: file.name,
    });
  }, []);

  const handleTestSoundEffect = useCallback(
    (id: SoundEffectId) => {
      playSoundEffect(id, settingsHook.settings.soundboard.volume);
    },
    [settingsHook.settings.soundboard.volume],
  );

  useEffect(() => {
    return () => {
      if (chatLookAtTimerRef.current !== null) {
        window.clearTimeout(chatLookAtTimerRef.current);
      }
      if (vrmaObjectUrlRef.current) {
        URL.revokeObjectURL(vrmaObjectUrlRef.current);
      }
    };
  }, []);
  const isSpeakingRef = useRef(isSpeaking);
  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);
  const pendingSpeechScreenplayRef = useRef<ScreenplayLike | null>(null);
  const { openai: openAiKey = '', gemini: geminiKey = '' } =
    settingsHook.settings.llm.apiKeys;
  // Voice input shares the API keys entered in the LLM settings.
  const voiceInputApiKeys = useMemo(
    () => ({ openai: openAiKey, gemini: geminiKey }),
    [openAiKey, geminiKey],
  );
  const updateTwitchAccessToken = settingsHook.updateTwitchAccessToken;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsHelpOpen, setShortcutsHelpOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>('ai');
  const stageBroadcasterRef = useRef<StageBroadcaster | null>(null);
  const stageSubtitleIdRef = useRef(0);
  const lastAssistantMessageIdRef = useRef<string | null>(null);
  const [stageSubtitle, setStageSubtitle] = useState<StageSubtitleState>({
    id: 0,
    text: '',
    active: false,
    updatedAt: 0,
  });
  const [settingsDialogOffset, setSettingsDialogOffset] =
    useState<DialogDragPoint>(DEFAULT_SETTINGS_DIALOG_OFFSET);
  const [settingsDialogDragging, setSettingsDialogDragging] = useState(false);
  const [streamErrorMessage, setStreamErrorMessage] = useState('');
  const [isStreamerSpeaking, setIsStreamerSpeaking] = useState(false);
  const [isMicListening, setIsMicListening] = useState(false);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [safetyLogs, setSafetyLogs] = useState<SafetyLogEntry[]>([]);
  const [safetyNotice, setSafetyNotice] = useState<string | null>(null);
  const safetyLogIdRef = useRef(0);
  const viewerLastSeenRef = useRef<Map<string, number>>(new Map());
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(
    null,
  );
  const backgroundObjectUrlRef = useRef<string | null>(null);
  const settingsDialogRef = useRef<HTMLDivElement | null>(null);
  const settingsDialogDragRef = useRef<SettingsDialogDragState | null>(null);
  const avatarReactionIdRef = useRef(0);
  const emotionEffectReactionIdRef = useRef(0);
  const motionReactionIdRef = useRef(0);
  const [avatarReaction, setAvatarReaction] =
    useState<VrmAvatarReaction | null>(null);
  const [motionReaction, setMotionReaction] =
    useState<VrmMotionReaction | null>(null);
  const [availableExpressions, setAvailableExpressions] = useState<string[]>(
    [],
  );
  const availableExpressionsSet = useMemo(
    () => new Set(availableExpressions),
    [availableExpressions],
  );
  const activeAvatarEmotionMap = useMemo(
    () =>
      getAvatarEmotionExpressionMap(
        settingsHook.settings.visual.vrmEmotionExpressionMaps,
        avatarLibrary.activeAvatarId,
      ),
    [
      avatarLibrary.activeAvatarId,
      settingsHook.settings.visual.vrmEmotionExpressionMaps,
    ],
  );
  const [emotionEffectReaction, setEmotionEffectReaction] =
    useState<VrmEmotionEffectReaction | null>(null);

  const emitAvatarReaction = useCallback((draft: VrmAvatarReactionDraft) => {
    avatarReactionIdRef.current += 1;
    setAvatarReaction(withReactionId(draft, avatarReactionIdRef.current));
  }, []);

  const emitMotionReaction = useCallback((gesture: PlayableGesture) => {
    motionReactionIdRef.current += 1;
    setMotionReaction(
      withMotionReactionId(gesture, motionReactionIdRef.current),
    );
  }, []);

  const emitEmotionEffectReaction = useCallback(
    (draft: VrmEmotionEffectReactionDraft) => {
      emotionEffectReactionIdRef.current += 1;
      setEmotionEffectReaction(
        withVrmEmotionEffectReactionId(
          draft,
          emotionEffectReactionIdRef.current,
        ),
      );
    },
    [],
  );

  const handleSettingsDialogPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      if ((event.target as Element).closest('button')) return;
      const dialog = settingsDialogRef.current;
      if (!dialog) return;

      settingsDialogDragRef.current = {
        pointerId: event.pointerId,
        pointerStart: { x: event.clientX, y: event.clientY },
        offsetStart: settingsDialogOffset,
        rect: dialog.getBoundingClientRect(),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      setSettingsDialogDragging(true);
      event.preventDefault();
    },
    [settingsDialogOffset],
  );

  const handleSettingsDialogPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = settingsDialogDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = clampDialogDragDelta(
        {
          x: event.clientX - drag.pointerStart.x,
          y: event.clientY - drag.pointerStart.y,
        },
        drag.rect,
        { width: window.innerWidth, height: window.innerHeight },
      );
      setSettingsDialogOffset({
        x: drag.offsetStart.x + delta.x,
        y: drag.offsetStart.y + delta.y,
      });
    },
    [],
  );

  const finishSettingsDialogDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = settingsDialogDragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      settingsDialogDragRef.current = null;
      setSettingsDialogDragging(false);
    },
    [],
  );

  const resetSettingsDialogPosition = useCallback(() => {
    settingsDialogDragRef.current = null;
    setSettingsDialogDragging(false);
    setSettingsDialogOffset(DEFAULT_SETTINGS_DIALOG_OFFSET);
  }, []);

  const closeSettingsDialog = useCallback(() => {
    resetSettingsDialogPosition();
    setSettingsOpen(false);
  }, [resetSettingsDialogPosition]);

  const toggleSettingsDialog = useCallback(() => {
    resetSettingsDialogPosition();
    setSettingsInitialTab('ai');
    setSettingsOpen((open) => !open);
  }, [resetSettingsDialogPosition]);

  const openSettingsTab = useCallback(
    (tab: SettingsTab) => {
      resetSettingsDialogPosition();
      setSettingsInitialTab(tab);
      setSettingsOpen(true);
    },
    [resetSettingsDialogPosition],
  );

  const openTwitchSettings = useCallback(() => {
    openSettingsTab('twitch');
  }, [openSettingsTab]);

  const openSafetySettings = useCallback(() => {
    openSettingsTab('safety');
  }, [openSettingsTab]);

  const openMemorySettings = useCallback(() => {
    openSettingsTab('memory');
  }, [openSettingsTab]);

  const recordSafetyLog = useCallback(
    (entry: Omit<SafetyLogEntry, 'id' | 'timestamp'>) => {
      safetyLogIdRef.current += 1;
      const fullEntry: SafetyLogEntry = {
        ...entry,
        id: `safety-${Date.now()}-${safetyLogIdRef.current}`,
        timestamp: Date.now(),
      };
      setSafetyLogs((prev) => [fullEntry, ...prev].slice(0, 100));
      if (entry.direction === 'output') {
        stop();
        setStageSubtitle((prev) => ({
          id: prev.id + 1,
          text: '',
          active: false,
          updatedAt: Date.now(),
        }));
        setSafetyNotice(entry.reason);
      }
    },
    [stop],
  );

  const clearSafetyLogs = useCallback(() => {
    setSafetyLogs([]);
    setSafetyNotice(null);
  }, []);

  const clearSafetyNotice = useCallback(() => {
    setSafetyNotice(null);
  }, []);

  const applySpeechReaction = useCallback(
    (screenplay: ScreenplayLike) => {
      const speechReaction = buildSpeechEmotionReaction(
        screenplay.emotion,
        settingsHook.settings.visual.expressionIntensity,
        availableExpressions.length > 0 ? availableExpressionsSet : undefined,
        activeAvatarEmotionMap,
      );
      emitAvatarReaction(speechReaction);

      if (
        settingsHook.settings.visual.motion.gesturesEnabled &&
        screenplay.gesture &&
        screenplay.gesture !== 'none'
      ) {
        emitMotionReaction(screenplay.gesture);
      }

      if (
        screenplay.sfx &&
        settingsHook.settings.soundboard.enabled &&
        !settingsHook.settings.arbitrator.muted &&
        !emergencyStopped &&
        isSoundEffectAllowedByCooldown(
          lastSfxPlayedAtRef.current,
          settingsHook.settings.soundboard.cooldownSeconds,
        )
      ) {
        const played = playSoundEffect(
          screenplay.sfx,
          settingsHook.settings.soundboard.volume,
        );
        if (played) {
          lastSfxPlayedAtRef.current = Date.now();
        }
      }

      const emotionEffectReaction = createLinkedVrmEmotionEffectReaction(
        settingsHook.settings.visual.vrmReactionControlMode,
        screenplay,
        settingsHook.settings.visual.vrmEmotionEffectMap,
      );
      if (emotionEffectReaction) {
        emitEmotionEffectReaction(emotionEffectReaction);
      } else {
        setEmotionEffectReaction(null);
      }
    },
    [
      activeAvatarEmotionMap,
      availableExpressions.length,
      availableExpressionsSet,
      emitAvatarReaction,
      emitEmotionEffectReaction,
      emitMotionReaction,
      emergencyStopped,
      settingsHook.settings.arbitrator.muted,
      settingsHook.settings.soundboard.cooldownSeconds,
      settingsHook.settings.soundboard.enabled,
      settingsHook.settings.soundboard.volume,
      settingsHook.settings.visual.expressionIntensity,
      settingsHook.settings.visual.motion.gesturesEnabled,
      settingsHook.settings.visual.vrmEmotionEffectMap,
      settingsHook.settings.visual.vrmReactionControlMode,
    ],
  );

  const handleTestEmotion = useCallback(
    (emotion: FixedEmotion) => {
      const preview = buildPreviewEmotionReaction(
        emotion,
        settingsHook.settings.visual.expressionIntensity,
        availableExpressions.length > 0 ? availableExpressionsSet : undefined,
        activeAvatarEmotionMap,
      );
      emitAvatarReaction(preview);
    },
    [
      activeAvatarEmotionMap,
      availableExpressions.length,
      availableExpressionsSet,
      emitAvatarReaction,
      settingsHook.settings.visual.expressionIntensity,
    ],
  );

  const handleTestGesture = useCallback(
    (gesture: PlayableGesture) => {
      emitMotionReaction(gesture);
    },
    [emitMotionReaction],
  );

  const handleAudioPlay = useCallback(
    async (
      arrayBuffer: ArrayBuffer,
      meta?: { text?: string; sentenceIndex?: number; hasMore?: boolean },
    ) => {
      await play(arrayBuffer, {
        text: meta?.text,
        sentenceIndex: meta?.sentenceIndex,
        hasMore: meta?.hasMore,
        onStart: () => {
          const pending = pendingSpeechScreenplayRef.current;
          if (pending) {
            pendingSpeechScreenplayRef.current = null;
            applySpeechReaction(pending);
          }
        },
      });
    },
    [applySpeechReaction, play],
  );

  const handleSpeechStart = useCallback(
    (screenplay: ScreenplayLike) => {
      if (screenplay.immediate) {
        pendingSpeechScreenplayRef.current = null;
        applySpeechReaction(screenplay);
        return;
      }
      if (screenplay.updateActive) {
        if (pendingSpeechScreenplayRef.current) {
          // Audio hasn't started yet; upgrade the pending screenplay before onStart fires
          pendingSpeechScreenplayRef.current = {
            ...pendingSpeechScreenplayRef.current,
            ...screenplay,
            updateActive: undefined,
          };
        } else {
          // Audio already started with neutral/none; apply the upgraded expression/gesture live
          applySpeechReaction(screenplay);
        }
        return;
      }
      // Defer reaction until audio actually starts playing at the speakers
      pendingSpeechScreenplayRef.current = screenplay;
    },
    [applySpeechReaction],
  );

  const handleSpeechEnd = useCallback(() => {
    pendingSpeechScreenplayRef.current = null;
    emitAvatarReaction({ type: 'reset', fadeMs: 360 });
    setEmotionEffectReaction(null);
  }, [emitAvatarReaction]);

  const getMemoryPromptBridgeRef = useRef<
    (currentText: string, currentViewerLogin?: string) => string
  >(() => '');
  const recordSessionTurnBridgeRef = useRef<
    (turn: SessionTranscriptTurn) => void
  >(() => undefined);

  const handleGetMemoryPromptForTurn = useCallback(
    (currentText: string, currentViewerLogin?: string) =>
      getMemoryPromptBridgeRef.current(currentText, currentViewerLogin),
    [],
  );
  const handleRecordSessionTurn = useCallback(
    (turn: SessionTranscriptTurn) => {
      recordSessionTurnBridgeRef.current(turn);
    },
    [],
  );

  const {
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
    bondToasts,
    dismissBondToast,
    recordBondMessage,
    resetKizunaData,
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
  } = useAituberCore({
    onAudioPlay: handleAudioPlay,
    onAudioPreload: preload,
    onSpeechStart: handleSpeechStart,
    onSpeechEnd: handleSpeechEnd,
    onSafetyBlocked: recordSafetyLog,
    getMemoryPromptForTurn: handleGetMemoryPromptForTurn,
    onSessionTurn: handleRecordSessionTurn,
    emergencyStopped,
    settings: settingsHook.settings,
    activePersonality: personalitiesManager.activePersonality,
    getApiKeyForProvider: settingsHook.getApiKeyForProvider,
  });

  const handleClearChat = useCallback(() => {
    clearMessages();
    lastAssistantMessageIdRef.current = null;
    setStageSubtitle((prev) => ({
      id: prev.id + 1,
      text: '',
      active: false,
      updatedAt: Date.now(),
    }));
  }, [clearMessages]);

  const activePersonalityIdForMemory =
    personalitiesManager.activePersonality?.id ||
    settingsHook.settings.llm.personalityId ||
    'default';
  const activePersonalityNameForMemory =
    personalitiesManager.activePersonality?.name || 'Personalidade atual';
  const knownSecrets = useMemo(
    () => collectConfiguredSecrets(settingsHook.settings),
    [settingsHook.settings],
  );

  const memoryManager = useMemoryManager({
    personalityId: activePersonalityIdForMemory,
    personalityName: activePersonalityNameForMemory,
    llmFallbackProviders: settingsHook.settings.llm.fallbackProviders,
    llmCooldowns,
    onLlmCooldownsChange: updateLlmCooldowns,
    onLlmProviderCall: recordExternalLlmCall,
    safetySettings: settingsHook.settings.safety,
    knownSecrets,
  });

  useEffect(() => {
    getMemoryPromptBridgeRef.current = memoryManager.buildMemoryPromptForTurn;
    recordSessionTurnBridgeRef.current = memoryManager.recordSessionTurn;
  }, [memoryManager.buildMemoryPromptForTurn, memoryManager.recordSessionTurn]);

  const handleEndSession = useCallback(() => {
    void memoryManager.endSession();
  }, [memoryManager]);
  const enqueueScreenVisionBridgeRef = useRef<
    (imageDataUrl: string, prompt: string) => void
  >(() => undefined);

  const handleProactiveVisionCapture = useCallback(
    (imageDataUrl: string, prompt: string) => {
      enqueueScreenVisionBridgeRef.current(imageDataUrl, prompt);
    },
    [],
  );

  const obsVisionBridge = useMemo(
    () => ({
      isConnected: obsWebsocket.isConnected,
      sourceName: settingsHook.settings.obsWebsocket.visionSourceName,
      captureScreenshot: obsWebsocket.captureSourceScreenshot,
    }),
    [
      obsWebsocket.captureSourceScreenshot,
      obsWebsocket.isConnected,
      settingsHook.settings.obsWebsocket.visionSourceName,
    ],
  );

  const screenVisionController = useScreenVisionController({
    settings: settingsHook.settings.screenVision,
    visionCallsToday: dailyUsage.visionCalls,
    disabled: emergencyStopped,
    obsVision: obsVisionBridge,
    onCapture: handleProactiveVisionCapture,
    onEnabledChange: settingsHook.updateScreenVisionEnabled,
    onDeviceIdChange: settingsHook.updateScreenVisionDeviceId,
  });

  const handleSkipSpeech = useCallback(() => {
    stop();
    cancelSpeech();
    emitAvatarReaction({ type: 'reset', fadeMs: 160 });
    setEmotionEffectReaction(null);
    setStageSubtitle((prev) => ({
      id: prev.id + 1,
      text: '',
      active: false,
      updatedAt: Date.now(),
    }));
  }, [cancelSpeech, emitAvatarReaction, stop]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !settingsHook.settings.arbitrator.muted;
    if (nextMuted) {
      handleSkipSpeech();
    }
    updateArbitratorMuted(nextMuted);
  }, [
    handleSkipSpeech,
    settingsHook.settings.arbitrator.muted,
    updateArbitratorMuted,
  ]);

  const handleArbitratorModeChange = useCallback(
    (nextMode: ArbitratorMode) => {
      updateArbitratorMode(nextMode);
    },
    [updateArbitratorMode],
  );

  const arbitrator = useArbitrator({
    mode: settingsHook.settings.arbitrator.mode,
    isPaused: emergencyStopped,
    idlePromptEnabled: settingsHook.settings.arbitrator.idlePromptEnabled,
    idlePromptDelaySec: settingsHook.settings.arbitrator.idlePromptDelaySec,
    streamTopic: settingsHook.settings.commentIntelligence.streamTopic,
    aiName: personalitiesManager.activePersonality?.name ?? 'Miko',
    twitchRolePriority: settingsHook.settings.stream.twitchRolePriority,
    isProcessing,
    isSpeaking,
    isStreamerSpeaking,
    processChat,
    processVisionChat,
  });

  useEffect(() => {
    enqueueScreenVisionBridgeRef.current = arbitrator.enqueueScreenVision;
  }, [arbitrator.enqueueScreenVision]);

  const handleSend = useCallback(
    (text: string) => {
      if (emergencyStopped) {
        setSafetyNotice(
          'Parada de emergência ativa. Desative o botão de emergência para voltar a enviar mensagens.',
        );
        return;
      }
      const inputCheck = moderateInput({
        text,
        source: 'manual',
        authorName: 'Você',
        settings: settingsHook.settings.safety,
      });
      if (!inputCheck.allowed) {
        recordSafetyLog({
          direction: 'input',
          category: inputCheck.category ?? 'blocked_term',
          reason:
            inputCheck.reason ?? 'Mensagem bloqueada pelo filtro de segurança.',
          source: 'Chat local',
          authorName: 'Você',
          preview: inputCheck.sanitizedPreview,
        });
        setSafetyNotice(
          inputCheck.reason ?? 'Mensagem bloqueada pelo filtro de segurança.',
        );
        return;
      }
      // Stop previous audio and cancel queued streaming sentences if speech is currently playing
      arbitrator.markActivity();
      stop();
      cancelSpeech();
      emitAvatarReaction({ type: 'reset', fadeMs: 160 });
      setEmotionEffectReaction(null);
      const shouldAttachPassiveFrame =
        screenVisionController.isCapturing &&
        dailyUsage.visionCalls < settingsHook.settings.screenVision.dailyLimit &&
        shouldAttachVisionToText(text);
      const dispatchChat = (passiveFrame?: string) => {
        processChat(text, {
          imageDataUrl: passiveFrame,
          bondIdentity: createBondIdentity('form', 'Você'),
          bondMessage: text,
          messageMeta: { source: 'manual' },
        });
      };
      if (
        shouldAttachPassiveFrame &&
        settingsHook.settings.screenVision.source === 'obs_source'
      ) {
        void screenVisionController
          .captureCurrentFrameAsync()
          .then((frame) => dispatchChat(frame ?? undefined));
        return;
      }
      const passiveFrame = shouldAttachPassiveFrame
        ? (screenVisionController.captureCurrentFrame() ?? undefined)
        : undefined;
      dispatchChat(passiveFrame);
    },
    [
      arbitrator,
      cancelSpeech,
      dailyUsage.visionCalls,
      emergencyStopped,
      emitAvatarReaction,
      processChat,
      recordSafetyLog,
      screenVisionController,
      settingsHook.settings.safety,
      settingsHook.settings.screenVision.dailyLimit,
      settingsHook.settings.screenVision.source,
      stop,
    ],
  );

  const {
    enqueueYouTubeComments,
    enqueueTwitchComments,
    clearQueue: clearLiveCommentQueue,
    queuedCount: liveQueuedCount,
    droppedCount: liveDroppedCount,
    answeredCount: liveAnsweredCount,
  } = useLiveCommentIntelligence({
    messages,
    isProcessing,
    isSpeaking,
    processChat,
    onSelectedComment: arbitrator.enqueueChatComment,
    streamPlatform: settingsHook.settings.stream.twitchEnabled
      ? 'twitch'
      : settingsHook.settings.stream.platform,
    llmSettings: settingsHook.settings.llm,
    getApiKeyForProvider: settingsHook.getApiKeyForProvider,
    enabled:
      !emergencyStopped &&
      settingsHook.settings.commentIntelligence.enabled &&
      settingsHook.settings.arbitrator.mode !== 'streamer-only',
    mode: settingsHook.settings.commentIntelligence.mode,
    analysisEngine: settingsHook.settings.commentIntelligence.analysisEngine,
    jevTransport: settingsHook.settings.commentIntelligence.jevTransport,
    jevApiKey:
      settingsHook.settings.commentIntelligence.jevTransport === 'typesafe'
        ? settingsHook.settings.commentIntelligence.typesafeApiKey
        : (settingsHook.settings.llm.apiKeys.openrouter ?? ''),
    analysisIntervalMs:
      settingsHook.settings.commentIntelligence.analysisIntervalMs,
    maxCommentsPerBatch:
      settingsHook.settings.commentIntelligence.maxCommentsPerBatch,
    minCommentsForLLMAnalysis:
      settingsHook.settings.commentIntelligence.minCommentsForLLMAnalysis,
    blockHighRiskViewers:
      settingsHook.settings.commentIntelligence.blockHighRiskViewers,
    viewerBlockDurationMs:
      settingsHook.settings.commentIntelligence.viewerBlockDurationMs,
    streamTopic: settingsHook.settings.commentIntelligence.streamTopic,
    streamTitle: settingsHook.settings.commentIntelligence.streamTitle,
    topicFilter: settingsHook.settings.commentIntelligence.topicFilter,
    maxQueueSize: settingsHook.settings.stream.twitchMaxQueueSize,
    maxMessageAgeMs: settingsHook.settings.stream.twitchMaxMessageAgeSec * 1000,
    minResponseIntervalMs:
      settingsHook.settings.stream.twitchCommentIntervalMs,
    twitchRolePriority: settingsHook.settings.stream.twitchRolePriority,
    onSafetyAlert: recordSafetyLog,
  });

  const handleEmergencyStop = useCallback(() => {
    setEmergencyStopped(true);
    screenVisionController.stopCapture();
    stop();
    cancelSpeech();
    emitAvatarReaction({ type: 'reset', fadeMs: 120 });
    setEmotionEffectReaction(null);
    setStageSubtitle((prev) => ({
      id: prev.id + 1,
      text: '',
      active: false,
      updatedAt: Date.now(),
    }));
    arbitrator.clearQueue();
    clearLiveCommentQueue();
  }, [
    arbitrator,
    cancelSpeech,
    clearLiveCommentQueue,
    emitAvatarReaction,
    screenVisionController,
    stop,
  ]);

  const handleResumeFromEmergency = useCallback(() => {
    setEmergencyStopped(false);
    setSafetyNotice(null);
    arbitrator.markActivity();
  }, [arbitrator]);

  const handleYoutubeComment = useCallback(
    (comment: YouTubeChatMessage) => {
      if (emergencyStopped) return;
      const inputCheck = moderateInput({
        text: comment.userComment,
        source: 'youtube',
        authorKey: `youtube:${comment.userName}`,
        authorName: comment.userName,
        settings: settingsHook.settings.safety,
        viewerLastSeenMap: viewerLastSeenRef.current,
      });
      if (!inputCheck.allowed) {
        recordSafetyLog({
          direction: 'input',
          category: inputCheck.category ?? 'blocked_term',
          reason:
            inputCheck.reason ??
            'Mensagem do YouTube bloqueada pelo filtro de segurança.',
          source: 'YouTube',
          authorName: comment.userName,
          preview: inputCheck.sanitizedPreview,
        });
        return;
      }
      const timestamp = new Date(comment.publishedAt).getTime();
      void recordBondMessage(
        createBondIdentity('youtube', comment.userName),
        comment.userComment,
        Number.isFinite(timestamp) ? timestamp : Date.now(),
      ).catch((error) => {
        console.error('Failed to record YouTube Kizuna interaction:', error);
      });
      enqueueYouTubeComments([comment]);
    },
    [
      emergencyStopped,
      enqueueYouTubeComments,
      recordBondMessage,
      recordSafetyLog,
      settingsHook.settings.safety,
    ],
  );

  const handleTwitchComment = useCallback(
    (comment: TwitchChatMessage) => {
      if (emergencyStopped) return;

      // Viewer privacy opt-out: "esquece de mim" erases all saved memories, context, and logs of this Twitch username
      if (isForgetMeRequest(comment.userComment)) {
        const viewerLogin = comment.userLogin || comment.userName;
        const normalizedViewer = normalizeViewerLogin(viewerLogin);
        const normalizedDisplay = normalizeViewerLogin(comment.userName);
        void memoryManager.forgetViewerFromChat(viewerLogin);
        forgetViewerContext(viewerLogin);
        setSafetyLogs((prev) =>
          prev.filter((entry) => {
            const entryAuthor = normalizeViewerLogin(entry.authorName);
            return (
              !entryAuthor ||
              (entryAuthor !== normalizedViewer &&
                entryAuthor !== normalizedDisplay)
            );
          }),
        );
        return;
      }

      const inputCheck = moderateInput({
        text: comment.userComment,
        source: 'twitch',
        authorKey: `twitch:${comment.userLogin || comment.userName}`,
        authorName: comment.userName,
        authorRole: comment.role,
        settings: settingsHook.settings.safety,
        viewerLastSeenMap: viewerLastSeenRef.current,
      });
      if (!inputCheck.allowed) {
        recordSafetyLog({
          direction: 'input',
          category: inputCheck.category ?? 'blocked_term',
          reason:
            inputCheck.reason ??
            'Mensagem da Twitch bloqueada pelo filtro de segurança.',
          source: 'Twitch',
          authorName: comment.userName,
          preview: inputCheck.sanitizedPreview,
        });
        return;
      }
      triggerChatLookAt();
      void recordBondMessage(
        createBondIdentity('twitch', comment.userName),
        comment.userComment,
      ).catch((error) => {
        console.error('Failed to record Twitch Kizuna interaction:', error);
      });
      enqueueTwitchComments([comment]);
    },
    [
      emergencyStopped,
      enqueueTwitchComments,
      forgetViewerContext,
      memoryManager,
      recordBondMessage,
      recordSafetyLog,
      settingsHook.settings.safety,
      triggerChatLookAt,
    ],
  );

  const handleBackgroundImageChange = useCallback((file: File | null) => {
    if (backgroundObjectUrlRef.current) {
      URL.revokeObjectURL(backgroundObjectUrlRef.current);
      backgroundObjectUrlRef.current = null;
    }

    if (!file) {
      setBackgroundImageUrl(null);
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    backgroundObjectUrlRef.current = nextUrl;
    setBackgroundImageUrl(nextUrl);
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes('access_token')) return;

    const params = new URLSearchParams(hash.slice(1));
    const token = params.get('access_token');
    const state = params.get('state');
    const savedState = sessionStorage.getItem('twitchOauthState');

    if (token && state && state === savedState) {
      updateTwitchAccessToken(token);
      queueMicrotask(() => setStreamErrorMessage(''));
      sessionStorage.removeItem('twitchOauthState');
    }

    history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search,
    );
  }, [updateTwitchAccessToken]);

  useYoutubeComments({
    youtubeLiveId: settingsHook.settings.stream.youtubeLiveId,
    youtubeApiKey: settingsHook.settings.stream.youtubeApiKey,
    isEnabled:
      settingsHook.settings.stream.platform === 'youtube' &&
      settingsHook.settings.stream.youtubeEnabled,
    intervalMs: settingsHook.settings.stream.youtubeCommentIntervalMs,
    onComment: handleYoutubeComment,
  });

  const twitchConnection = useTwitchComments({
    twitchChannel: settingsHook.settings.stream.twitchChannel,
    isEnabled: settingsHook.settings.stream.twitchEnabled,
    extraIgnoredUsers: settingsHook.settings.stream.twitchIgnoredUsers,
    onComment: handleTwitchComment,
    onError: (message) => {
      setStreamErrorMessage(message);
      if (message) {
        console.warn(message);
      }
    },
  });

  const handleOpenStage = useCallback(() => {
    if (typeof window === 'undefined') return;
    const url = buildStageModeUrl(window.location);
    window.open(
      url,
      'vtuber-ia-palco',
      'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no',
    );
  }, []);

  const handlePreviewStageSubtitle = useCallback(
    (rawText: string) => {
      const clean = sanitizeStageSubtitle(
        rawText,
        settingsHook.settings.safety,
        knownSecrets,
      );
      if (!clean) return;
      stageSubtitleIdRef.current += 1;
      setStageSubtitle({
        id: stageSubtitleIdRef.current,
        text: clean,
        active: true,
        updatedAt: Date.now(),
      });
    },
    [knownSecrets, settingsHook.settings.safety],
  );

  // Initialize broadcaster for syncing Control Panel -> Stage Mode (?palco=1)
  useEffect(() => {
    const broadcaster = createStageBroadcaster();
    stageBroadcasterRef.current = broadcaster;
    broadcaster.publishFull({
      stageSettings: settingsHook.settings.stage,
      avatarId: avatarLibrary.activeAvatarId,
      mouthLevel: 0,
      isSpeaking: false,
      reaction: null,
      emotionEffectReaction: null,
      motionReaction: null,
      motionSettings: settingsHook.settings.visual.motion,
      subtitle: { id: 0, text: '', active: false, updatedAt: 0 },
    });
    return () => {
      broadcaster.close();
      stageBroadcasterRef.current = null;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derive clean, safety-filtered subtitle from streaming partial or finalized assistant message
  useEffect(() => {
    if (emergencyStopped) return;

    if (partialResponse.trim()) {
      const clean = sanitizeStageSubtitle(
        partialResponse,
        settingsHook.settings.safety,
        knownSecrets,
      );
      if (clean) {
        stageSubtitleIdRef.current += 1;
        setStageSubtitle({
          id: stageSubtitleIdRef.current,
          text: clean,
          active: true,
          updatedAt: Date.now(),
        });
      }
      return;
    }

    const latestAssistant = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant');
    if (
      latestAssistant &&
      latestAssistant.id !== lastAssistantMessageIdRef.current
    ) {
      lastAssistantMessageIdRef.current = latestAssistant.id;
      const clean = sanitizeStageSubtitle(
        latestAssistant.content,
        settingsHook.settings.safety,
        knownSecrets,
      );
      stageSubtitleIdRef.current += 1;
      setStageSubtitle({
        id: stageSubtitleIdRef.current,
        text: clean,
        active: Boolean(clean),
        updatedAt: Date.now(),
      });
    }
  }, [
    emergencyStopped,
    knownSecrets,
    messages,
    partialResponse,
    settingsHook.settings.safety,
  ]);

  // Broadcast stage settings & avatar changes
  useEffect(() => {
    stageBroadcasterRef.current?.publish(
      {
        stageSettings: settingsHook.settings.stage,
        avatarId: avatarLibrary.activeAvatarId,
      },
      { immediateHttp: true },
    );
  }, [avatarLibrary.activeAvatarId, settingsHook.settings.stage]);

  const isThinking = isProcessing && !isSpeaking;
  const lookAtMode: AvatarLookAtMode = isThinking
    ? 'thinking'
    : chatLookAtActive
      ? 'chat'
      : 'camera';

  // Broadcast speaking, thinking & lookAt state transitions immediately
  useEffect(() => {
    stageBroadcasterRef.current?.publish(
      {
        mouthLevel: isSpeaking ? mouthLevelRef.current : 0,
        visemes: isSpeaking ? visemesRef.current : undefined,
        isSpeaking,
        isThinking,
        lookAtMode,
      },
      { immediateHttp: true },
    );
  }, [isSpeaking, isThinking, lookAtMode, mouthLevelRef, visemesRef]);

  // Subscribe to mouth level & viseme updates without causing React re-renders in ControlPanelApp
  useEffect(() => {
    const unsubMouth = subscribeMouthLevel((level) => {
      stageBroadcasterRef.current?.publish({
        mouthLevel: level,
        visemes: visemesRef.current,
        isSpeaking: isSpeakingRef.current,
      });
    });
    const unsubVisemes = subscribeVisemes((visemes) => {
      stageBroadcasterRef.current?.publish({
        mouthLevel: mouthLevelRef.current,
        visemes,
        isSpeaking: isSpeakingRef.current,
      });
    });
    return () => {
      unsubMouth();
      unsubVisemes();
    };
  }, [mouthLevelRef, subscribeMouthLevel, subscribeVisemes, visemesRef]);

  // Broadcast facial reactions, motion reactions & emotion effects
  useEffect(() => {
    stageBroadcasterRef.current?.publish(
      {
        reaction: avatarReaction,
        emotionEffectReaction,
        motionReaction,
      },
      { immediateHttp: true },
    );
  }, [avatarReaction, emotionEffectReaction, motionReaction]);

  // Broadcast avatar motion settings (breathing, sway, intensity)
  useEffect(() => {
    stageBroadcasterRef.current?.publish(
      { motionSettings: settingsHook.settings.visual.motion },
      { immediateHttp: true },
    );
  }, [settingsHook.settings.visual.motion]);

  // Broadcast clean subtitle updates
  useEffect(() => {
    stageBroadcasterRef.current?.publish(
      { subtitle: stageSubtitle },
      { immediateHttp: true },
    );
  }, [stageSubtitle]);

  // Global keyboard shortcuts (Mute, Skip speech, Emergency stop, Open Stage, Help)
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      const action = matchKeyboardShortcut(event);
      if (!action) return;

      event.preventDefault();
      if (action === 'toggle-mute') {
        handleToggleMute();
      } else if (action === 'skip-speech') {
        handleSkipSpeech();
      } else if (action === 'toggle-emergency') {
        if (emergencyStopped) {
          handleResumeFromEmergency();
        } else {
          handleEmergencyStop();
        }
      } else if (action === 'open-stage') {
        handleOpenStage();
      } else if (action === 'toggle-help') {
        setShortcutsHelpOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    emergencyStopped,
    handleEmergencyStop,
    handleOpenStage,
    handleResumeFromEmergency,
    handleSkipSpeech,
    handleToggleMute,
  ]);

  // Close the dialog with the Escape key
  useEffect(() => {
    if (!settingsOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSettingsDialog();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closeSettingsDialog, settingsOpen]);

  useEffect(() => {
    if (!settingsOpen) return;

    const handleResize = () => resetSettingsDialogPosition();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [resetSettingsDialogPosition, settingsOpen]);

  useEffect(() => {
    const backgroundObjectUrl = backgroundObjectUrlRef;

    return () => {
      if (backgroundObjectUrl.current) {
        URL.revokeObjectURL(backgroundObjectUrl.current);
      }
    };
  }, []);

  const interruptedByBargeInAtRef = useRef<number | null>(null);
  const BARGE_IN_CONTEXT_WINDOW_MS = 10_000;

  const handleBargeIn = useCallback(() => {
    interruptedByBargeInAtRef.current = Date.now();
    handleSkipSpeech();
  }, [handleSkipSpeech]);

  const handleVoiceTranscript = useCallback(
    (spokenText: string) => {
      if (emergencyStopped) return;
      const inputCheck = moderateInput({
        text: spokenText,
        source: 'mic',
        authorName: 'Streamer',
        settings: settingsHook.settings.safety,
      });
      if (!inputCheck.allowed) {
        recordSafetyLog({
          direction: 'input',
          category: inputCheck.category ?? 'prompt_injection',
          reason:
            inputCheck.reason ??
            'Fala no microfone bloqueada pelo filtro de segurança.',
          source: 'Microfone',
          authorName: 'Streamer',
          preview: inputCheck.sanitizedPreview,
        });
        setSafetyNotice(
          inputCheck.reason ??
            'Fala no microfone bloqueada pelo filtro de segurança.',
        );
        return;
      }
      const interruptedAt = interruptedByBargeInAtRef.current;
      interruptedByBargeInAtRef.current = null;
      const wasInterrupted =
        interruptedAt !== null &&
        Date.now() - interruptedAt <= BARGE_IN_CONTEXT_WINDOW_MS;
      const finalSpokenText = wasInterrupted
        ? `[a IA foi interrompida pelo streamer] ${spokenText}`
        : spokenText;
      const shouldAttachPassiveVoiceFrame =
        screenVisionController.isCapturing &&
        settingsHook.settings.screenVision.attachToStreamerVoice &&
        dailyUsage.visionCalls < settingsHook.settings.screenVision.dailyLimit &&
        shouldAttachVisionToText(spokenText);
      if (
        shouldAttachPassiveVoiceFrame &&
        settingsHook.settings.screenVision.source === 'obs_source'
      ) {
        void screenVisionController
          .captureCurrentFrameAsync()
          .then((frame) => {
            arbitrator.enqueueStreamerVoice(finalSpokenText, frame ?? undefined);
          });
        return;
      }
      const passiveVoiceFrame = shouldAttachPassiveVoiceFrame
        ? (screenVisionController.captureCurrentFrame() ?? undefined)
        : undefined;
      arbitrator.enqueueStreamerVoice(finalSpokenText, passiveVoiceFrame);
    },
    [
      arbitrator,
      dailyUsage.visionCalls,
      emergencyStopped,
      recordSafetyLog,
      screenVisionController,
      settingsHook.settings.safety,
      settingsHook.settings.screenVision.attachToStreamerVoice,
      settingsHook.settings.screenVision.dailyLimit,
      settingsHook.settings.screenVision.source,
    ],
  );

  const effectiveSttApiKey =
    settingsHook.settings.voiceInput.sttApiKey?.trim() ||
    (settingsHook.settings.voiceInput.sttProvider === 'groq_whisper'
      ? settingsHook.settings.llm.fallbackProviders
          ?.find((p) => p.id === 'groq')
          ?.apiKey.trim() || ''
      : '');

  const voiceInput: ChatVoiceInputProps = {
    local: settingsHook.settings.voiceInput.local,
    onLocalChange: settingsHook.updateLocalVoiceInput,
    mode: settingsHook.settings.voiceInput.mode,
    service: settingsHook.settings.voiceInput.service,
    onModeChange: settingsHook.updateVoiceInputMode,
    onServiceChange: settingsHook.updateVoiceInputService,
    sttProvider: settingsHook.settings.voiceInput.sttProvider,
    sttApiKey: effectiveSttApiKey,
    localWhisperUrl: settingsHook.settings.voiceInput.localWhisperUrl,
    bargeInEnabled: settingsHook.settings.voiceInput.bargeInEnabled,
    onBargeIn: handleBargeIn,
    apiKeys: voiceInputApiKeys,
    onApiKeyChange: settingsHook.updateLLMApiKey,
    isSpeaking,
    disabledByMode:
      emergencyStopped ||
      settingsHook.settings.arbitrator.mode === 'chat-only',
    onVoiceTranscript: handleVoiceTranscript,
    onUserSpeakingChange: setIsStreamerSpeaking,
    onListeningChange: setIsMicListening,
  };

  const assistantStatus:
    | 'ready'
    | 'listening'
    | 'thinking'
    | 'speaking'
    | 'paused'
    | 'error' = emergencyStopped
    ? 'paused'
    : isProcessing
      ? 'thinking'
      : isSpeaking
        ? 'speaking'
        : isMicListening
          ? 'listening'
          : lastError
            ? 'error'
            : 'ready';

  return (
    <div className="app">
      <ChatPanel
        messages={messages}
        partialResponse={partialResponse}
        isProcessing={isProcessing}
        assistantStatus={assistantStatus}
        statusError={lastError}
        onClearError={clearError}
        warningMessage={combinedWarning}
        onClearWarning={handleClearCombinedWarning}
        voiceStatus={voiceStatus}
        llmStatus={llmStatus}
        configuredLlmLabel={(() => {
          const list =
            settingsHook.settings.llm.fallbackProviders ??
            createDefaultLlmFallbackProviders();
          const firstReady = list.find(isLlmProviderReady);
          return firstReady ? firstReady.label : 'Sem chave de IA';
        })()}
        configuredVoiceLabel={
          settingsHook.settings.tts.engine === 'geminiTts'
            ? settingsHook.settings.tts.geminiTtsEnabled
              ? 'Gemini TTS'
              : 'Kokoro local (reserva)'
            : settingsHook.settings.tts.engine === 'none'
              ? 'Sem voz'
              : settingsHook.settings.tts.engine
        }
        twitchStatus={twitchConnection.status}
        twitchChannel={twitchConnection.connectedChannel}
        onOpenTwitchSettings={openTwitchSettings}
        onOpenSettingsTab={openSettingsTab}
        arbitratorMode={settingsHook.settings.arbitrator.mode}
        onArbitratorModeChange={handleArbitratorModeChange}
        isMuted={settingsHook.settings.arbitrator.muted}
        onToggleMute={handleToggleMute}
        isVisionActive={screenVisionController.isCapturing}
        onToggleVision={screenVisionController.toggleCapture}
        onSkipSpeech={handleSkipSpeech}
        emergencyStopped={emergencyStopped}
        onEmergencyStop={handleEmergencyStop}
        onResumeFromEmergency={handleResumeFromEmergency}
        safetyLogCount={safetyLogs.length}
        safetyNotice={safetyNotice}
        onClearSafetyNotice={clearSafetyNotice}
        onOpenSafetySettings={openSafetySettings}
        onEndSession={handleEndSession}
        onOpenStage={handleOpenStage}
        onOpenShortcutsHelp={() => setShortcutsHelpOpen(true)}
        isSummarizingSession={memoryManager.isSummarizing}
        sessionTurnCount={memoryManager.sessionTurnCount}
        pendingSummariesCount={memoryManager.pendingSummaries.length}
        memoryStatusMessage={memoryManager.memoryStatusMessage}
        onClearMemoryStatus={memoryManager.clearMemoryStatusMessage}
        onOpenMemorySettings={openMemorySettings}
        arbitratorQueueCount={arbitrator.queuedCount}
        onClearChat={handleClearChat}
        onSend={handleSend}
        avatarUrl={avatarLibrary.activeAvatarUrl}
        onAvatarLoadError={avatarLibrary.handleAvatarLoadError}
        mouthLevelRef={mouthLevelRef}
        visemesRef={visemesRef}
        subscribeBreath={subscribeBreath}
        isSpeaking={isSpeaking}
        isThinking={isThinking}
        lookAtMode={lookAtMode}
        vrmaTestRequest={vrmaTestRequest}
        avatarReaction={avatarReaction}
        emotionEffectReaction={emotionEffectReaction}
        motionReaction={motionReaction}
        vrmFpsCap={settingsHook.settings.system.vrmFpsCap}
        vrmPixelRatioScale={settingsHook.settings.system.vrmPixelRatioScale}
        motionSettings={settingsHook.settings.visual.motion}
        reactionControlMode={
          settingsHook.settings.visual.vrmReactionControlMode
        }
        emotionEffectMap={settingsHook.settings.visual.vrmEmotionEffectMap}
        effectAnchor={getEmotionEffectAnchor(
          settingsHook.settings.visual.vrmEmotionEffectAnchors,
          effectAnchorProfileId,
        )}
        onEffectAnchorChange={(anchor) =>
          settingsHook.updateVisualVrmEmotionEffectAnchor(
            effectAnchorProfileId,
            anchor,
          )
        }
        onEffectAnchorReset={() =>
          settingsHook.resetVisualVrmEmotionEffectAnchor(
            effectAnchorProfileId,
          )
        }
        onAvailableExpressionsChange={setAvailableExpressions}
        backgroundImageUrl={backgroundImageUrl}
        visual={settingsHook.settings.visual}
        voiceInput={voiceInput}
        onToggleSettings={toggleSettingsDialog}
      />

      <BondToastStack toasts={bondToasts} onDismiss={dismissBondToast} />

      <ShortcutHelpDialog
        isOpen={shortcutsHelpOpen}
        onClose={() => setShortcutsHelpOpen(false)}
      />

      {!settingsHook.settings.system.onboardingDismissed &&
        hardwareRecommendation && (
          <div
            role="status"
            aria-label="Perfil de hardware detectado"
            style={{
              position: 'fixed',
              left: 16,
              bottom: 16,
              zIndex: 45,
              maxWidth: 420,
              background: '#18191d',
              color: '#f3f4f6',
              border: '1px solid rgba(31, 181, 163, 0.4)',
              borderRadius: 12,
              padding: '12px 14px',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconCpu size={15} style={{ color: '#1fb5a3' }} />
                <strong style={{ fontSize: 13 }}>
                  Perfil detectado: {hardwareRecommendation.label}
                </strong>
              </div>
              <button
                type="button"
                aria-label="Fechar aviso de hardware"
                onClick={() =>
                  settingsHook.updateSystemSettings({ onboardingDismissed: true })
                }
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#9ba1ad',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'inline-flex',
                }}
              >
                <IconX size={14} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#cbd5e1', lineHeight: 1.4 }}>
              {hardwareRecommendation.summary}
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() =>
                  settingsHook.applyRecommendedSystemProfile(hardwareRecommendation)
                }
                style={{
                  background: '#1fb5a3',
                  color: '#111214',
                  border: 'none',
                  borderRadius: 8,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Aplicar recomendado
              </button>
              <button
                type="button"
                onClick={() => {
                  settingsHook.updateSystemSettings({ onboardingDismissed: true });
                  openSettingsTab('system');
                }}
                style={{
                  background: '#202228',
                  color: '#e5e7eb',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: 8,
                  padding: '6px 10px',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                Ver detalhes
              </button>
            </div>
          </div>
        )}

      {settingsOpen && (
        <div
          className={`settings-dialog-overlay${settingsDialogDragging ? ' is-dragging' : ''}`}
          onClick={closeSettingsDialog}
        >
          <div
            ref={settingsDialogRef}
            className={`settings-dialog${settingsDialogDragging ? ' is-dragging' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-dialog-title"
            style={{
              transform: `translate3d(${settingsDialogOffset.x}px, ${settingsDialogOffset.y}px, 0)`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`settings-dialog-header${settingsDialogDragging ? ' is-dragging' : ''}`}
              onPointerDown={handleSettingsDialogPointerDown}
              onPointerMove={handleSettingsDialogPointerMove}
              onPointerUp={finishSettingsDialogDrag}
              onPointerCancel={finishSettingsDialogDrag}
              onLostPointerCapture={finishSettingsDialogDrag}
            >
              <div className="studio-dialog-title-group">
                <IconSettings size={16} className="studio-dialog-title-icon" />
                <h2 id="settings-dialog-title">Configurações</h2>
              </div>
              <button
                type="button"
                className="settings-dialog-close"
                onClick={closeSettingsDialog}
                aria-label="Fechar configurações"
                title="Fechar (Esc)"
              >
                <IconX size={16} />
              </button>
            </div>
            <SettingsPanel
              {...settingsHook}
              initialTab={settingsInitialTab}
              isProcessing={isProcessing}
              backgroundImageUrl={backgroundImageUrl}
              streamErrorMessage={streamErrorMessage}
              twitchStatus={twitchConnection.status}
              twitchConnectedChannel={twitchConnection.connectedChannel}
              twitchStats={{
                queuedCount: liveQueuedCount,
                ignoredCount: twitchConnection.ignoredCount + liveDroppedCount,
                answeredCount: liveAnsweredCount,
              }}
              onClearTwitchQueue={clearLiveCommentQueue}
              safetyLogs={safetyLogs}
              onClearSafetyLogs={clearSafetyLogs}
              screenVisionController={screenVisionController}
              voiceStatus={voiceStatus}
              llmStatus={llmStatus}
              llmCooldowns={llmCooldowns}
              ttsCooldowns={ttsCooldowns}
              onResetProviderCooldowns={resetProviderCooldowns}
              dailyUsage={dailyUsage}
              moodState={moodState}
              onResetMood={resetMood}
              availableExpressions={availableExpressions}
              avatarLibrary={avatarLibrary}
              personalitiesManager={personalitiesManager}
              memoryManager={memoryManager}
              activePersonalityName={activePersonalityNameForMemory}
              onTestEmotion={handleTestEmotion}
              onTestGesture={handleTestGesture}
              onTestVrmaFile={handleTestVrmaFile}
              onTestSoundEffect={handleTestSoundEffect}
              obsWebsocket={obsWebsocket}
              onTestAudioPlay={handleAudioPlay}
              onOpenStage={handleOpenStage}
              onPreviewStageSubtitle={handlePreviewStageSubtitle}
              hardwareProfile={hardwareProfile}
              onBackgroundImageChange={handleBackgroundImageChange}
              onResetKizunaData={resetKizunaData}
            />
          </div>
        </div>
      )}
    </div>
  );
}
