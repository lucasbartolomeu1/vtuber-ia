import { getLlmModelLabel } from '../lib/llmModels';
import {
  OPENAI_TTS_MODELS,
  getOpenAiSpeakers,
  getTtsModelLabel,
} from '../lib/ttsModels';
import {
  AITuberOnAirCore,
  OPENROUTER_DEPRECATED_MODELS,
  type OpenRouterTtsModel,
  type VoiceEngineVoice,
  type XaiReasoningEffort,
  getDefaultXaiReasoningEffort,
  getVoiceEngineVoiceList,
  getXaiSupportedReasoningEfforts,
  isOpenAIReasoningModel,
  isXaiReasoningEffortModel,
  normalizeXaiReasoningEffort,
} from '@aituber-onair/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SYSTEM_PROMPT } from '../constants/prompts';
import {
  CUSTOM_PERSONALITY_ID,
  PERSONALITIES,
  getPersonalityById,
} from '../personalities';
import {
  DEFAULT_AVATAR_ID,
  DEFAULT_AVATAR_NAME,
  formatAvatarFileSize,
} from '../lib/avatarStorage';
import {
  BUILT_IN_AVATARS,
  getBuiltInAvatarById,
  getBuiltInAvatarSelectLabel,
  isBuiltInAvatarId,
} from '../lib/defaultAvatars';
import { inspectVrmExpressionCapabilities } from '../lib/vrmExpressionController';
import {
  DEFAULT_GEMINI_VOICE,
  DEFAULT_KOKORO_VOICE,
  GEMINI_PREDEFINED_VOICES,
  isCustomGeminiVoiceId,
  isPredefinedGeminiVoice,
  type PersonalityDraft,
  type PersonalityItem,
} from '../lib/personalityStorage';
import type { useAvatarLibrary } from '../hooks/useAvatarLibrary';
import { useKokoroVoices } from '../hooks/useKokoroVoices';
import type { usePersonalities } from '../hooks/usePersonalities';
import type { useMemoryManager } from '../hooks/useMemoryManager';
import { KokoroVoicePicker } from './KokoroVoicePicker';
import { MemoryPanel } from './MemoryPanel';
import {
  createKokoroEngine,
  type VoicePlaybackStatus,
} from '../lib/speechPipeline';
import {
  createDefaultLlmFallbackProviders,
  createDefaultTtsFallbackProviders,
  type ProviderCooldownMap,
  type ProviderRuntimeStatus,
} from '../lib/providerFallback';
import {
  LlmFallbackEditor,
  TtsFallbackEditor,
} from './ProviderFallbackEditor';
import { formatErrorInPortuguese } from '../lib/errorMessages';
import {
  EMOTION_DEFINITIONS,
  FIXED_EMOTIONS,
  type FixedEmotion,
} from '../lib/emotionParser';
import {
  EMOTION_MAPPING_AUTO,
  EMOTION_MAPPING_NONE,
  getAvatarEmotionExpressionMap,
  isCustomEmotionExpressionMap,
} from '../lib/emotionMapping';
import {
  GESTURE_DEFINITIONS,
  PLAYABLE_GESTURES,
  type PlayableGesture,
} from '../lib/avatarMotion';
import type { DailyUsageCounts } from '../lib/usageCounter';
import { normalizeTwitchChannel } from '../lib/twitchChatFilter';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  TWITCH_ROLE_LABELS,
  normalizeTwitchRolePriority,
  type TwitchChatRole,
} from '../lib/twitchRoles';
import {
  ARBITRATOR_MODE_LABELS,
  type ArbitratorMode,
} from '../lib/arbitrator';
import {
  STT_PROVIDERS,
  checkMicrophoneAvailability,
  sttProviderLabel,
  voiceInputNoticeText,
  type SttProvider,
} from '../lib/voiceInput';
import {
  BUDGET_PRESETS,
  estimateMonthlyCostUsd,
  type BudgetPresetId,
} from '../lib/budgetPresets';
import type { MoodState } from '../lib/cognitiveEngine';
import {
  SAFETY_CATEGORY_LABELS,
  formatBlockedTermsText,
  parseBlockedTermsText,
  type SafetyLogEntry,
} from '../lib/safety';
import {
  STAGE_BACKGROUND_LABELS,
  SUBTITLE_FONT_LABELS,
  SUBTITLE_POSITION_LABELS,
  buildStageModeUrl,
  type StageBackgroundMode,
  type SubtitleFontOption,
  type SubtitlePositionOption,
} from '../lib/stageMode';
import type { TwitchConnectionStatus } from '../services/twitch/twitchService';
import type { SpeechChunkMode } from '../types/settings';
import {
  useDeepgramVoices,
  getDeepgramVoiceOptions,
} from '../hooks/useDeepgramVoices';
import { useGeminiNanoStatus } from '../hooks/useGeminiNanoStatus';
import type { useScreenVisionController } from '../hooks/useScreenVisionController';
import type { useSettings } from '../hooks/useSettings';
import type {
  VrmEmotionEffect,
  VrmReactionControlMode,
  VrmReactionEmotion,
} from '../lib/vrmReactions';
import { OpenRouterModelPicker } from '../openrouterCatalog';
import type { ChatProviderOption, TTSEngineOption } from '../types/settings';
import { LocalLlmSetup } from './LocalLlmSetup';
import { LocalTtsSetup } from './LocalTtsSetup';
import { ScreenVisionPanel } from './ScreenVisionPanel';
import { StreamSettings } from './StreamSettings';
import { SystemProfilePanel } from './SystemProfilePanel';
import { buildHardwareRecommendation } from '../lib/hardwareProfile';
import type { UseHardwareProfileResult } from '../hooks/useHardwareProfile';
import type { useObsWebsocket } from '../hooks/useObsWebsocket';
import {
  SOUND_EFFECT_IDS,
  SOUND_EFFECT_LABELS,
  type SoundEffectId,
} from '../lib/soundboard';
import {
  IconAudioLines,
  IconBrain,
  IconCheck,
  IconCopy,
  IconCpu,
  IconEye,
  IconInfo,
  IconMessageSquare,
  IconMic,
  IconPlay,
  IconRadio,
  IconRefresh,
  IconShield,
  IconSparkles,
  IconStage,
  IconUser,
} from './StudioIcons';

type SettingsHook = ReturnType<typeof useSettings>;
type ScreenVisionController = ReturnType<typeof useScreenVisionController>;
type AvatarLibraryController = ReturnType<typeof useAvatarLibrary>;
type PersonalitiesController = ReturnType<typeof usePersonalities>;
type MemoryManagerController = ReturnType<typeof useMemoryManager>;

export type SettingsTab =
  | 'ai'
  | 'voice'
  | 'personality'
  | 'memory'
  | 'system'
  | 'avatar'
  | 'stage'
  | 'vision'
  | 'twitch'
  | 'mic'
  | 'safety';

interface TwitchChatStats {
  queuedCount: number;
  ignoredCount: number;
  answeredCount: number;
}

interface SettingsPanelProps extends SettingsHook {
  initialTab?: SettingsTab;
  isProcessing: boolean;
  backgroundImageUrl: string | null;
  streamErrorMessage?: string;
  twitchStatus?: TwitchConnectionStatus;
  twitchConnectedChannel?: string;
  twitchStats?: TwitchChatStats;
  onClearTwitchQueue?: () => void;
  safetyLogs?: SafetyLogEntry[];
  onClearSafetyLogs?: () => void;
  screenVisionController: ScreenVisionController;
  voiceStatus?: VoicePlaybackStatus;
  llmStatus?: ProviderRuntimeStatus;
  llmCooldowns?: ProviderCooldownMap;
  ttsCooldowns?: ProviderCooldownMap;
  onResetProviderCooldowns?: () => void;
  dailyUsage?: DailyUsageCounts;
  moodState?: MoodState;
  onResetMood?: () => void;
  availableExpressions?: string[];
  avatarLibrary?: AvatarLibraryController;
  personalitiesManager?: PersonalitiesController;
  memoryManager?: MemoryManagerController;
  activePersonalityName?: string;
  onTestEmotion?: (emotion: FixedEmotion) => void;
  onTestGesture?: (gesture: PlayableGesture) => void;
  onTestVrmaFile?: (file: File) => void;
  onTestSoundEffect?: (id: SoundEffectId) => void;
  obsWebsocket?: ReturnType<typeof useObsWebsocket>;
  onTestAudioPlay?: (buffer: ArrayBuffer) => Promise<void>;
  onOpenStage?: () => void;
  onPreviewStageSubtitle?: (text: string) => void;
  hardwareProfile?: UseHardwareProfileResult;
  onBackgroundImageChange: (file: File | null) => void;
  onResetKizunaData: () => Promise<void>;
}

const PROVIDERS: {
  value: ChatProviderOption;
  label: string;
  disabled?: boolean;
}[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'openai-compatible', label: 'OpenAI-Compatible' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'gemini', label: 'Gemini' },
  { value: 'gemini-nano', label: 'Gemini Nano' },
  { value: 'claude', label: 'Claude' },
  { value: 'xai', label: 'xAI' },
  { value: 'zai', label: 'Z.ai' },
  { value: 'kimi', label: 'Kimi' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'mistral', label: 'Mistral' },
  {
    value: 'sarashina',
    label: 'Sarashina (Node/backend only)',
    disabled: true,
  },
  { value: 'sakana', label: 'Sakana AI (Node/backend only)', disabled: true },
  { value: 'plamo', label: 'PLaMo' },
];

const TTS_ENGINES: { value: TTSEngineOption; label: string }[] = [
  { value: 'openai', label: 'OpenAI TTS' },
  { value: 'geminiTts', label: 'Gemini TTS' },
  { value: 'openaiCompatible', label: 'OpenAI-Compatible TTS' },
  { value: 'voicevox', label: 'VOICEVOX' },
  { value: 'voicepeak', label: 'VOICEPEAK' },
  { value: 'aivisSpeech', label: 'AivisSpeech' },
  { value: 'aivisCloud', label: 'Aivis Cloud' },
  { value: 'minimax', label: 'MiniMax' },
  { value: 'xai', label: 'xAI TTS' },
  { value: 'unrealSpeech', label: 'Unreal Speech' },
  { value: 'elevenLabs', label: 'ElevenLabs' },
  { value: 'fishAudio', label: 'Fish Audio' },
  { value: 'cartesia', label: 'Cartesia' },
  { value: 'inworld', label: 'Inworld' },
  { value: 'deepgram', label: 'Deepgram Flux' },
  { value: 'gradium', label: 'Gradium' },
  { value: 'openRouter', label: 'OpenRouter' },
  { value: 'piperPlus', label: 'Piper Plus' },
  { value: 'webSpeech', label: 'Web Speech API' },
  { value: 'none', label: 'None' },
];

const VRM_REACTION_EMOTION_OPTIONS: ReadonlyArray<{
  value: VrmReactionEmotion;
  label: string;
}> = [
  { value: 'happy', label: 'Alegre (happy)' },
  { value: 'surprised', label: 'Surpresa (surprised)' },
  { value: 'sad', label: 'Triste (sad)' },
  { value: 'angry', label: 'Brava (angry)' },
  { value: 'relaxed', label: 'Relaxada (relaxed)' },
  { value: 'thinking', label: 'Pensativa (thinking)' },
  { value: 'neutral', label: 'Neutra (neutral)' },
];

const VRM_EFFECT_OPTIONS: ReadonlyArray<{
  value: VrmEmotionEffect | 'none';
  label: string;
}> = [
  { value: 'none', label: 'Nenhum' },
  { value: 'happy', label: 'Alegre (happy)' },
  { value: 'surprised', label: 'Surpresa (surprised)' },
  { value: 'sad', label: 'Triste (sad)' },
  { value: 'angry', label: 'Brava (angry)' },
  { value: 'relaxed', label: 'Relaxada (relaxed)' },
  { value: 'thinking', label: 'Pensativa (thinking)' },
];

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
] as const;
const GEMINI_TTS_SPEAKERS = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
] as const;
const XAI_SPEAKERS = ['ara', 'eve', 'leo', 'rex', 'sal'];
const XAI_CODECS = ['mp3', 'wav', 'pcm', 'mulaw', 'alaw'] as const;
const XAI_SAMPLE_RATES = [8000, 16000, 22050, 24000, 44100, 48000] as const;
const XAI_BIT_RATES = [32000, 64000, 96000, 128000, 192000] as const;
const UNREAL_SPEECH_SPEAKERS = [
  'af_bella',
  'af_sarah',
  'am_adam',
  'am_michael',
] as const;
const UNREAL_SPEECH_CODECS = ['libmp3lame', 'pcm_mulaw', 'pcm_s16le'] as const;
const ELEVENLABS_MODELS = [
  'eleven_v4',
  'eleven_v3',
  'eleven_flash_v2_5',
  'eleven_multilingual_v2',
] as const;
const ELEVENLABS_OUTPUT_FORMATS = [
  'mp3_44100_128',
  'mp3_22050_32',
  'pcm_16000',
  'ulaw_8000',
] as const;
const FISH_AUDIO_MODELS = [
  's2-pro',
  's2.1-pro-free',
  's2.1-pro',
  's1',
  'drama-3-preview',
  'drama-3',
] as const;
const FISH_AUDIO_FORMATS = ['mp3', 'wav', 'pcm', 'opus'] as const;
const FISH_AUDIO_LATENCIES = ['normal', 'balanced', 'low'] as const;
const CARTESIA_MODELS = [
  'sonic-3.5',
  'sonic-3.6',
  'sonic-3.6-2026-08-27',
] as const;
const CARTESIA_LANGUAGES = [
  'ja',
  'en',
  'zh',
  'ko',
  'fr',
  'de',
  'es',
  'pt',
  'it',
  'hi',
] as const;
const CARTESIA_OUTPUT_CONTAINERS = ['wav', 'mp3'] as const;
const INWORLD_MODELS = ['inworld-tts-2', 'inworld-tts-2-flash'] as const;
const INWORLD_AUDIO_ENCODINGS = [
  'MP3',
  'OGG_OPUS',
  'FLAC',
  'LINEAR16',
  'WAV',
  'PCM',
  'ALAW',
  'MULAW',
] as const;
const INWORLD_DELIVERY_MODES = ['STABLE', 'BALANCED', 'CREATIVE'] as const;
const GRADIUM_VOICES: Record<string, string> = {
  YTpq7expH9539ERJ: 'Emma - English (US, feminine)',
  LFZvm12tW_z0xfGo: 'Kent - English (US, masculine)',
  jtEKaLYNn6iif5PR: 'Sydney - English (US, feminine)',
  KWJiFWu2O9nMPYcR: 'John - English (US, masculine)',
  ubuXFxVQwVYnZQhy: 'Eva - English (GB, feminine)',
  m86j6D7UZpGzHsNu: 'Jack - English (GB, masculine)',
  b35yykvVppLXyw_l: 'Elise - French (FR, feminine)',
  axlOaUiFyOZhy4nv: 'Leo - French (FR, masculine)',
  '-uP9MuGtBqAvEyxI': 'Mia - German (DE, feminine)',
  '0y1VZjPabOBU3rWy': 'Maximilian - German (DE, masculine)',
  B36pbz5_UoWn4BDl: 'Valentina - Spanish (MX, feminine)',
  xu7iJ_fn2ElcWp2s: 'Sergio - Spanish (ES, masculine)',
  pYcGZz9VOo4n2ynh: 'Alice - Portuguese (BR, feminine)',
  'M-FvVo9c-jGR4PgP': 'Davi - Portuguese (BR, masculine)',
};
const GRADIUM_OUTPUT_FORMATS = [
  'wav',
  'pcm',
  'opus',
  'ulaw_8000',
  'mulaw_8000',
  'alaw_8000',
  'pcm_8000',
  'pcm_16000',
  'pcm_22050',
  'pcm_24000',
  'pcm_44100',
  'pcm_48000',
] as const;

const VOICEPEAK_SPEAKERS = [
  { id: 'f1', name: '日本人女性 1' },
  { id: 'f2', name: '日本人女性 2' },
  { id: 'f3', name: '日本人女性 3' },
  { id: 'm1', name: '日本人男性 1' },
  { id: 'm2', name: '日本人男性 2' },
  { id: 'm3', name: '日本人男性 3' },
  { id: 'c', name: '女の子' },
];

const AIVIS_CLOUD_PRESETS = [
  {
    id: 'kohaku',
    label: 'コハク',
    modelUuid: '22e8ed77-94fe-4ef2-871f-a86f94e9a579',
    speakerUuid: '',
    styleId: '',
  },
  {
    id: 'mao',
    label: 'まお',
    modelUuid: 'a59cb814-0083-4369-8542-f51a29e72af7',
    speakerUuid: '',
    styleId: '',
  },
] as const;

interface VoiceSpeaker {
  name: string;
  speaker_uuid: string;
  styles: { name: string; id: number }[];
}

interface MinimaxVoice {
  voice_id: string;
  voice_name: string;
}

const MINIMAX_VOICES: MinimaxVoice[] = [
  {
    voice_id: 'Japanese_IntellectualSenior',
    voice_name: 'Japanese - Intellectual Senior',
  },
  {
    voice_id: 'Japanese_DecisivePrincess',
    voice_name: 'Japanese - Decisive Princess',
  },
  {
    voice_id: 'Japanese_LoyalKnight',
    voice_name: 'Japanese - Loyal Knight',
  },
  {
    voice_id: 'Japanese_DominantMan',
    voice_name: 'Japanese - Dominant Man',
  },
  {
    voice_id: 'Japanese_DependableWoman',
    voice_name: 'Japanese - Dependable Woman',
  },
  {
    voice_id: 'Japanese_GentleButler',
    voice_name: 'Japanese - Gentle Butler',
  },
  {
    voice_id: 'Japanese_KindLady',
    voice_name: 'Japanese - Kind Lady',
  },
  {
    voice_id: 'Japanese_CalmLady',
    voice_name: 'Japanese - Calm Lady',
  },
  {
    voice_id: 'Japanese_OptimisticYouth',
    voice_name: 'Japanese - Optimistic Youth',
  },
  {
    voice_id: 'Japanese_SportyStudent',
    voice_name: 'Japanese - Sporty Student',
  },
];

interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
}

interface InworldVoice {
  voiceId: string;
  displayName?: string;
  langCode?: string;
  gender?: string;
}

const SETTINGS_TABS: ReadonlyArray<{
  id: SettingsTab;
  label: string;
  group: 'Operação' | 'Palco & Live' | 'Proteção';
}> = [
  { id: 'ai', label: 'IA', group: 'Operação' },
  { id: 'voice', label: 'Voz', group: 'Operação' },
  { id: 'personality', label: 'Personalidade', group: 'Operação' },
  { id: 'memory', label: 'Memórias', group: 'Operação' },
  { id: 'system', label: 'Sistema', group: 'Operação' },
  { id: 'avatar', label: 'Avatar', group: 'Palco & Live' },
  { id: 'stage', label: 'Palco (OBS)', group: 'Palco & Live' },
  { id: 'vision', label: 'Visão', group: 'Palco & Live' },
  { id: 'twitch', label: 'Twitch', group: 'Palco & Live' },
  { id: 'mic', label: 'Microfone', group: 'Palco & Live' },
  { id: 'safety', label: 'Segurança', group: 'Proteção' },
];

const SETTINGS_TAB_GROUPS: ReadonlyArray<{
  label: 'Operação' | 'Palco & Live' | 'Proteção';
  tabs: ReadonlyArray<SettingsTab>;
}> = [
  { label: 'Operação', tabs: ['ai', 'voice', 'personality', 'memory', 'system'] },
  { label: 'Palco & Live', tabs: ['avatar', 'stage', 'vision', 'twitch', 'mic'] },
  { label: 'Proteção', tabs: ['safety'] },
];

function renderSettingsTabIcon(id: SettingsTab) {
  switch (id) {
    case 'ai':
      return <IconCpu size={15} />;
    case 'voice':
      return <IconAudioLines size={15} />;
    case 'personality':
      return <IconSparkles size={15} />;
    case 'memory':
      return <IconBrain size={15} />;
    case 'system':
      return <IconCpu size={15} />;
    case 'avatar':
      return <IconUser size={15} />;
    case 'stage':
      return <IconStage size={15} />;
    case 'vision':
      return <IconEye size={15} />;
    case 'twitch':
      return <IconRadio size={15} />;
    case 'mic':
      return <IconMic size={15} />;
    case 'safety':
      return <IconShield size={15} />;
  }
}

const IDLE_PROMPT_DELAY_OPTIONS = [
  { label: '30 segundos', value: 30 },
  { label: '60 segundos', value: 60 },
  { label: '90 segundos (padrão)', value: 90 },
  { label: '120 segundos (2 min)', value: 120 },
  { label: '180 segundos (3 min)', value: 180 },
] as const;

const TWITCH_RESPONSE_INTERVAL_OPTIONS = [
  { label: '10 segundos', value: 10_000 },
  { label: '20 segundos (padrão)', value: 20_000 },
  { label: '30 segundos', value: 30_000 },
  { label: '45 segundos', value: 45_000 },
  { label: '60 segundos', value: 60_000 },
] as const;

const TWITCH_QUEUE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;
const TWITCH_MESSAGE_AGE_OPTIONS = [30, 60, 90, 120] as const;

type SectionKey =
  | 'llm'
  | 'tts'
  | 'visual'
  | 'emotionEffects'
  | 'stream'
  | 'commentIntelligence'
  | 'manneri';

export function SettingsPanel({
  settings,
  updateCognitive,
  updateVoiceInputSttProvider,
  updateVoiceInputSttApiKey,
  updateVoiceInputLocalWhisperUrl,
  updateVoiceInputBargeInEnabled,
  applyBudgetPreset,
  moodState,
  onResetMood,
  availableModels,
  updateLLMProvider,
  updateLLMModel,
  updateLLMPersonalityId,
  updateLLMSystemPrompt,
  updateLLMApiKey,
  updateLLMEndpoint,
  updateLlmFallbackProviders,
  updateTtsFallbackProviders,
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
  updateVisualBackgroundMode,
  updateVisualLayoutMode,
  updateVisualShowInputInBroadcast,
  updateVisualLipSyncGain,
  updateVisualExpressionIntensity,
  updateVisualVrmReactionControlMode,
  updateVisualVrmEmotionEffect,
  resetVisualVrmEmotionEffectMap,
  updateVisualEmotionExpressionMapping,
  resetVisualEmotionExpressionMapping,
  updateVisualMotionSettings,
  updateScreenVisionDeviceId,
  updateScreenVisionPrompt,
  updateScreenVisionSettings,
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
  updateArbitratorMode,
  updateArbitratorMuted,
  updateArbitratorIdlePromptEnabled,
  updateArbitratorIdlePromptDelaySec,
  updateSafety,
  resetSafetyBlockedTerms,
  updateStage,
  resetStage,
  updateSoundboard,
  updateObsWebsocket,
  updateSystemSettings,
  applyRecommendedSystemProfile,
  hardwareProfile,
  onOpenStage,
  onPreviewStageSubtitle,
  getApiKeyForProvider,
  initialTab = 'ai',
  isProcessing,
  backgroundImageUrl,
  streamErrorMessage,
  twitchStatus = 'disconnected',
  twitchConnectedChannel = '',
  twitchStats,
  onClearTwitchQueue,
  safetyLogs = [],
  onClearSafetyLogs,
  screenVisionController,
  voiceStatus,
  llmStatus,
  llmCooldowns,
  ttsCooldowns,
  onResetProviderCooldowns,
  dailyUsage,
  availableExpressions = [],
  avatarLibrary,
  personalitiesManager,
  memoryManager,
  activePersonalityName,
  onTestEmotion,
  onTestGesture,
  onTestVrmaFile,
  onTestSoundEffect,
  obsWebsocket,
  onTestAudioPlay,
  onBackgroundImageChange,
  onResetKizunaData,
}: SettingsPanelProps) {
  const disabled = isProcessing;
  const personalitiesList: PersonalityItem[] = useMemo(() => {
    if (personalitiesManager) return personalitiesManager.personalities;
    return PERSONALITIES.map((p) => ({
      id: p.id,
      name: p.name,
      instructions: `${p.speakingStyle}\n\nLimites:\n${p.limits.map((l) => `- ${l}`).join('\n')}`,
      geminiVoice: p.defaultGeminiVoice || DEFAULT_GEMINI_VOICE,
      geminiStylePrompt: p.defaultGeminiStylePrompt || '',
      kokoroVoice: p.defaultKokoroVoice || DEFAULT_KOKORO_VOICE,
      avatarId: p.defaultAvatarId || DEFAULT_AVATAR_ID,
    }));
  }, [personalitiesManager]);
  const activePersonalityItem =
    personalitiesManager?.activePersonality ??
    personalitiesList.find((item) => item.id === settings.llm.personalityId);
  const activeBuiltInPersonality = getPersonalityById(settings.llm.personalityId);
  const storedAvatars = avatarLibrary?.storedAvatars ?? [];
  const activeBuiltInAvatar = useMemo(
    () =>
      avatarLibrary?.activeBuiltInAvatar ??
      getBuiltInAvatarById(avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID) ??
      null,
    [avatarLibrary?.activeAvatarId, avatarLibrary?.activeBuiltInAvatar],
  );
  const expressionCapabilities = useMemo(
    () => inspectVrmExpressionCapabilities(availableExpressions),
    [availableExpressions],
  );
  const activeAvatarId = avatarLibrary?.activeAvatarId || settings.visual.avatarId || DEFAULT_AVATAR_ID;
  const activeAvatarEmotionMap = useMemo(
    () =>
      getAvatarEmotionExpressionMap(
        settings.visual.vrmEmotionExpressionMaps,
        activeAvatarId,
      ),
    [activeAvatarId, settings.visual.vrmEmotionExpressionMaps],
  );
  const hasCustomEmotionMapping = useMemo(
    () => isCustomEmotionExpressionMap(activeAvatarEmotionMap),
    [activeAvatarEmotionMap],
  );
  const sortedAvailableExpressions = useMemo(
    () =>
      [...new Set(availableExpressions)].sort((a, b) =>
        a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
      ),
    [availableExpressions],
  );
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [stageUrlCopied, setStageUrlCopied] = useState(false);
  const stageUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'http://localhost:5173/?palco=1';
    return buildStageModeUrl(window.location);
  }, []);
  const [micDiagStatus, setMicDiagStatus] = useState<string>('');
  const [micDiagError, setMicDiagError] = useState<string>('');
  const [micDiagRunning, setMicDiagRunning] = useState(false);
  const [blockedTermsDraft, setBlockedTermsDraft] = useState(() =>
    formatBlockedTermsText(settings.safety.blockedTerms),
  );
  const [blockedTermsSavedMsg, setBlockedTermsSavedMsg] = useState('');

  useEffect(() => {
    setBlockedTermsDraft(formatBlockedTermsText(settings.safety.blockedTerms));
  }, [settings.safety.blockedTerms]);

  const handleSaveBlockedTerms = () => {
    const parsed = parseBlockedTermsText(blockedTermsDraft);
    updateSafety({ blockedTerms: parsed });
    setBlockedTermsSavedMsg(`Lista salva (${parsed.length} termos).`);
  };

  const handleRestoreBlockedTerms = () => {
    resetSafetyBlockedTerms();
    setBlockedTermsSavedMsg('Lista padrão restaurada (pt-BR e inglês).');
  };

  const handleRunMicDiagnostic = async () => {
    setMicDiagRunning(true);
    setMicDiagStatus('');
    setMicDiagError('');
    try {
      const result = await checkMicrophoneAvailability();
      if (!result.ok && result.notice) {
        setMicDiagError(voiceInputNoticeText(result.notice));
        return;
      }

      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const tracks = stream.getAudioTracks();
        const activeLabel = tracks[0]?.label || 'Microfone padrão do sistema';
        for (const track of tracks) {
          track.stop();
        }
        setMicDiagStatus(
          `Microfone OK! Dispositivo ativo: ${activeLabel} (Web Speech em pt-BR pronto).`,
        );
      } else {
        setMicDiagStatus(
          'Web Speech em pt-BR disponível neste navegador. Clique no botão de microfone no chat para começar a falar.',
        );
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicDiagError(
          voiceInputNoticeText({ type: 'permission' }),
        );
      } else if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') {
        setMicDiagError(
          voiceInputNoticeText({ type: 'device' }),
        );
      } else {
        setMicDiagError(
          `Falha ao testar o microfone (${error instanceof Error ? error.message : String(error)}).`,
        );
      }
    } finally {
      setMicDiagRunning(false);
    }
  };
  const normalizedTwitchChannel = useMemo(
    () => normalizeTwitchChannel(settings.stream.twitchChannel),
    [settings.stream.twitchChannel],
  );
  const isTwitchConnectedOrConnecting =
    settings.stream.twitchEnabled &&
    (twitchStatus === 'connected' ||
      twitchStatus === 'connecting' ||
      twitchStatus === 'reconnecting');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [kokoroTestStatus, setKokoroTestStatus] = useState<string>('');
  const [isTestingKokoro, setIsTestingKokoro] = useState(false);
  const kokoroVoices = useKokoroVoices(settings.tts.kokoroFallback.apiUrl, true);

  // Personality editor state (Phase 1.5)
  const [personalityEditorMode, setPersonalityEditorMode] = useState<
    'closed' | 'create' | 'edit'
  >('closed');
  const [editingPersonalityId, setEditingPersonalityId] = useState<
    string | null
  >(null);
  const [personalityFormName, setPersonalityFormName] = useState('');
  const [personalityFormInstructions, setPersonalityFormInstructions] =
    useState('');
  const [personalityFormGeminiPreset, setPersonalityFormGeminiPreset] =
    useState<string>(DEFAULT_GEMINI_VOICE);
  const [personalityFormGeminiCustom, setPersonalityFormGeminiCustom] =
    useState('');
  const [personalityFormKokoroVoice, setPersonalityFormKokoroVoice] =
    useState<string>(DEFAULT_KOKORO_VOICE);
  const [personalityFormAvatarId, setPersonalityFormAvatarId] =
    useState<string>(DEFAULT_AVATAR_ID);
  const [personalityFormError, setPersonalityFormError] = useState('');
  const [confirmingDeletePersonalityId, setConfirmingDeletePersonalityId] =
    useState<string | null>(null);

  const openCreatePersonalityForm = () => {
    setPersonalityEditorMode('create');
    setEditingPersonalityId(null);
    setPersonalityFormName('');
    setPersonalityFormInstructions('');
    setPersonalityFormGeminiPreset(DEFAULT_GEMINI_VOICE);
    setPersonalityFormGeminiCustom('');
    setPersonalityFormKokoroVoice(DEFAULT_KOKORO_VOICE);
    setPersonalityFormAvatarId(
      avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID,
    );
    setPersonalityFormError('');
    setConfirmingDeletePersonalityId(null);
  };

  const openEditPersonalityForm = (item: PersonalityItem) => {
    setPersonalityEditorMode('edit');
    setEditingPersonalityId(item.id);
    setPersonalityFormName(item.name);
    setPersonalityFormInstructions(item.instructions);
    if (isCustomGeminiVoiceId(item.geminiVoice)) {
      setPersonalityFormGeminiPreset('__custom__');
      setPersonalityFormGeminiCustom(item.geminiVoice);
    } else if (isPredefinedGeminiVoice(item.geminiVoice)) {
      setPersonalityFormGeminiPreset(item.geminiVoice);
      setPersonalityFormGeminiCustom('');
    } else {
      setPersonalityFormGeminiPreset('__custom__');
      setPersonalityFormGeminiCustom(item.geminiVoice);
    }
    setPersonalityFormKokoroVoice(item.kokoroVoice || DEFAULT_KOKORO_VOICE);
    setPersonalityFormAvatarId(item.avatarId || DEFAULT_AVATAR_ID);
    setPersonalityFormError('');
    setConfirmingDeletePersonalityId(null);
  };

  const closePersonalityForm = () => {
    setPersonalityEditorMode('closed');
    setEditingPersonalityId(null);
    setPersonalityFormError('');
  };

  const handleSavePersonalityForm = () => {
    if (!personalitiesManager) return;
    const trimmedName = personalityFormName.trim();
    if (!trimmedName) {
      setPersonalityFormError('Digite um nome para a personalidade.');
      return;
    }

    const geminiVoice =
      personalityFormGeminiPreset === '__custom__'
        ? personalityFormGeminiCustom.trim() || DEFAULT_GEMINI_VOICE
        : personalityFormGeminiPreset;
    const draft: PersonalityDraft = {
      name: trimmedName,
      instructions: personalityFormInstructions.trim(),
      geminiVoice,
      kokoroVoice: personalityFormKokoroVoice.trim() || DEFAULT_KOKORO_VOICE,
      avatarId: personalityFormAvatarId || DEFAULT_AVATAR_ID,
    };

    if (personalityEditorMode === 'create') {
      personalitiesManager.createNewPersonality(draft);
    } else if (personalityEditorMode === 'edit' && editingPersonalityId) {
      personalitiesManager.editPersonality(editingPersonalityId, draft);
    }
    closePersonalityForm();
  };

  const getAvatarLabelById = (avatarId: string): string => {
    const builtIn = getBuiltInAvatarById(avatarId || DEFAULT_AVATAR_ID);
    if (builtIn) {
      return builtIn.name;
    }
    const found = storedAvatars.find((avatar) => avatar.id === avatarId);
    return found ? found.name : 'Avatar indisponível (usará o padrão)';
  };

  const handleTestKokoro = async (voiceOverride?: string) => {
    setIsTestingKokoro(true);
    setKokoroTestStatus('Testando Kokoro local...');
    try {
      const startedAt = performance.now();
      const engine = createKokoroEngine(settings.tts);
      const voice =
        (voiceOverride ?? settings.tts.kokoroFallback.voice).trim() ||
        DEFAULT_KOKORO_VOICE;
      let usedFallbackVoice = false;
      let buffer: ArrayBuffer;
      try {
        buffer = await engine.fetchAudio(
          {
            message: 'Olá! A voz reserva do Kokoro está funcionando.',
            style: 'talk',
          },
          voice,
          settings.tts.kokoroFallback.apiKey?.trim() || '',
        );
      } catch (voiceError) {
        if (voice !== DEFAULT_KOKORO_VOICE) {
          usedFallbackVoice = true;
          buffer = await engine.fetchAudio(
            {
              message: 'Olá! A voz reserva do Kokoro está funcionando.',
              style: 'talk',
            },
            DEFAULT_KOKORO_VOICE,
            settings.tts.kokoroFallback.apiKey?.trim() || '',
          );
        } else {
          throw voiceError;
        }
      }
      const elapsed = Math.round(performance.now() - startedAt);
      setKokoroTestStatus(
        usedFallbackVoice
          ? `Voz "${voice}" indisponível no Kokoro — usando padrão (${DEFAULT_KOKORO_VOICE}). Reproduzindo (${elapsed} ms)...`
          : `Kokoro OK (${elapsed} ms). Reproduzindo áudio...`,
      );
      if (onTestAudioPlay) {
        await onTestAudioPlay(buffer);
      }
      setKokoroTestStatus(
        usedFallbackVoice
          ? `Aviso: voz "${voice}" indisponível. Áudio reproduzido com a voz padrão (${DEFAULT_KOKORO_VOICE}) em ${elapsed} ms.`
          : `Kokoro OK! Áudio gerado em ${elapsed} ms.`,
      );
    } catch (error) {
      const friendly = formatErrorInPortuguese(error, 'kokoro');
      setKokoroTestStatus(
        `${friendly} Endereço atual: ${settings.tts.kokoroFallback.apiUrl || 'http://localhost:8880/v1'}.`,
      );
    } finally {
      setIsTestingKokoro(false);
    }
  };
  const deepgram = useDeepgramVoices(
    settings.tts.engine === 'deepgram',
    settings.tts.deepgramVoiceListApiUrl || '/api/deepgram/v2/models',
  );
  const [systemPromptDraft, setSystemPromptDraft] = useState(
    settings.llm.systemPrompt,
  );
  const committedEndpoint = settings.llm.endpoint || '';
  const [endpointDraft, setEndpointDraft] = useState(committedEndpoint);
  const [kizunaResetState, setKizunaResetState] = useState<
    'idle' | 'confirming' | 'resetting' | 'success' | 'error'
  >('idle');

  const commitSystemPrompt = () => {
    if (systemPromptDraft !== settings.llm.systemPrompt) {
      updateLLMSystemPrompt(systemPromptDraft);
    }
  };
  const commitEndpoint = (endpoint: string) => {
    setEndpointDraft(endpoint);
    if (endpoint !== committedEndpoint) {
      updateLLMEndpoint(endpoint);
    }
  };
  const isOpenAIGPT5Model =
    settings.llm.provider === 'openai' &&
    isOpenAIReasoningModel(settings.llm.model);
  const isXaiReasoningEffortModelSelected =
    settings.llm.provider === 'xai' &&
    isXaiReasoningEffortModel(settings.llm.model);
  const xaiReasoningEffortValue: XaiReasoningEffort =
    isXaiReasoningEffortModelSelected
      ? normalizeXaiReasoningEffort(
          settings.llm.model,
          settings.llm.xaiReasoningEffort ||
            getDefaultXaiReasoningEffort(settings.llm.model),
        ) || 'none'
      : 'none';
  const xaiSupportedReasoningEfforts =
    settings.llm.provider === 'xai'
      ? getXaiSupportedReasoningEfforts(settings.llm.model)
      : [];
  const geminiNano = useGeminiNanoStatus(
    settings.llm.provider === 'gemini-nano',
  );

  const [voicevoxSpeakers, setVoicevoxSpeakers] = useState<VoiceSpeaker[]>([]);
  const [aivisSpeakers, setAivisSpeakers] = useState<VoiceSpeaker[]>([]);
  const minimaxVoices = MINIMAX_VOICES;
  const [elevenLabsVoices, setElevenLabsVoices] = useState<ElevenLabsVoice[]>(
    [],
  );
  const [inworldVoices, setInworldVoices] = useState<InworldVoice[]>([]);
  const [catalogVoices, setCatalogVoices] = useState<VoiceEngineVoice[]>([]);
  const [webSpeechVoices, setWebSpeechVoices] = useState<VoiceEngineVoice[]>(
    [],
  );
  const [isFetchingWebSpeechVoices, setIsFetchingWebSpeechVoices] =
    useState(false);
  const [fetchError, setFetchError] = useState('');
  const [isFetchingElevenLabsVoices, setIsFetchingElevenLabsVoices] =
    useState(false);
  const [isFetchingInworldVoices, setIsFetchingInworldVoices] = useState(false);
  const [isFetchingCatalogVoices, setIsFetchingCatalogVoices] = useState(false);
  const [openRouterVoices, setOpenRouterVoices] = useState<VoiceEngineVoice[]>(
    [],
  );
  const [isFetchingOpenRouterVoices, setIsFetchingOpenRouterVoices] =
    useState(false);
  const speakerRef = useRef(settings.tts.speaker);
  const [expandedSections, setExpandedSections] = useState<
    Record<SectionKey, boolean>
  >({
    llm: true,
    tts: true,
    visual: true,
    emotionEffects: true,
    stream: true,
    commentIntelligence: true,
    manneri: true,
  });

  useEffect(() => {
    speakerRef.current = settings.tts.speaker;
  }, [settings.tts.speaker]);

  const selectedAivisCloudPresetId = useMemo(() => {
    const matched = AIVIS_CLOUD_PRESETS.find(
      (preset) =>
        preset.modelUuid === (settings.tts.aivisCloudModelUuid || '') &&
        preset.speakerUuid === (settings.tts.aivisCloudSpeakerUuid || '') &&
        preset.styleId === (settings.tts.aivisCloudStyleId || ''),
    );
    return matched?.id || AIVIS_CLOUD_PRESETS[0].id;
  }, [
    settings.tts.aivisCloudModelUuid,
    settings.tts.aivisCloudSpeakerUuid,
    settings.tts.aivisCloudStyleId,
  ]);

  // Fetch speaker list for VOICEVOX / AivisSpeech
  useEffect(() => {
    if (
      settings.tts.engine !== 'voicevox' &&
      settings.tts.engine !== 'aivisSpeech'
    ) {
      return;
    }

    const controller = new AbortController();

    const fetchSpeakers = async () => {
      const isVoicevox = settings.tts.engine === 'voicevox';
      const baseUrl = isVoicevox
        ? settings.tts.voicevoxApiUrl || 'http://localhost:50021'
        : settings.tts.aivisSpeechApiUrl || 'http://localhost:10101';

      try {
        const response = await fetch(`${baseUrl}/speakers`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const speakers = (await response.json()) as VoiceSpeaker[];
        if (controller.signal.aborted) return;

        if (isVoicevox) {
          setVoicevoxSpeakers(speakers);
        } else {
          setAivisSpeakers(speakers);
        }
        setFetchError('');

        if (!speakerRef.current && speakers.length > 0) {
          const firstId = speakers[0]?.styles?.[0]?.id;
          if (firstId != null) updateTTSSpeaker(String(firstId));
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        if (isVoicevox) {
          setVoicevoxSpeakers([]);
          setFetchError(`Não foi possível conectar ao VOICEVOX (${message}).`);
        } else {
          setAivisSpeakers([]);
          setFetchError(
            `Não foi possível conectar ao AivisSpeech (${message}).`,
          );
        }
      }
    };

    void fetchSpeakers();

    return () => {
      controller.abort();
    };
  }, [
    settings.tts.engine,
    settings.tts.voicevoxApiUrl,
    settings.tts.aivisSpeechApiUrl,
    updateTTSSpeaker,
  ]);

  // Fetch ElevenLabs voice list after API key is entered
  useEffect(() => {
    if (settings.tts.engine !== 'elevenLabs') {
      return;
    }

    const apiKey = settings.tts.elevenLabsApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => {
        setElevenLabsVoices([]);
      });
      return;
    }

    const controller = new AbortController();

    const fetchElevenLabsVoices = async () => {
      setIsFetchingElevenLabsVoices(true);
      try {
        const response = await fetch(
          'https://api.elevenlabs.io/v2/voices?page_size=100',
          {
            method: 'GET',
            headers: {
              'xi-api-key': apiKey,
            },
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as {
          voices?: ElevenLabsVoice[];
        };
        if (controller.signal.aborted) return;

        const voices = payload.voices || [];
        setElevenLabsVoices(voices);
        setFetchError('');

        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.voice_id === speakerRef.current)
        ) {
          updateTTSSpeaker(voices[0].voice_id);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setElevenLabsVoices([]);
        setFetchError(`Não foi possível conectar ao ElevenLabs (${message}).`);
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingElevenLabsVoices(false);
        }
      }
    };

    void fetchElevenLabsVoices();

    return () => {
      controller.abort();
    };
  }, [settings.tts.engine, settings.tts.elevenLabsApiKey, updateTTSSpeaker]);

  useEffect(() => {
    if (settings.tts.engine !== 'inworld') {
      return;
    }

    const apiKey = settings.tts.inworldApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => {
        setInworldVoices([]);
      });
      return;
    }

    const controller = new AbortController();

    const fetchInworldVoices = async () => {
      setIsFetchingInworldVoices(true);
      try {
        const url = new URL('https://api.inworld.ai/voices/v1/voices');
        url.searchParams.set('orderBy', 'display_name asc');
        url.searchParams.set('pageSize', '2000');
        if (settings.tts.inworldLanguage?.trim()) {
          url.searchParams.set(
            'filter',
            `lang_code = "${settings.tts.inworldLanguage.trim()}"`,
          );
        }

        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: { Authorization: `Basic ${apiKey}` },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as {
          voices?: InworldVoice[];
        };
        if (controller.signal.aborted) return;

        const voices = payload.voices || [];
        setInworldVoices(voices);
        setFetchError('');

        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.voiceId === speakerRef.current)
        ) {
          updateTTSSpeaker(voices[0].voiceId);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setInworldVoices([]);
        setFetchError(`Não foi possível conectar ao Inworld (${message}).`);
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingInworldVoices(false);
        }
      }
    };

    void fetchInworldVoices();

    return () => {
      controller.abort();
    };
  }, [
    settings.tts.engine,
    settings.tts.inworldApiKey,
    settings.tts.inworldLanguage,
    updateTTSSpeaker,
  ]);

  useEffect(() => {
    const engine = settings.tts.engine;
    if (engine !== 'fishAudio' && engine !== 'cartesia') {
      return;
    }

    const apiKey =
      engine === 'fishAudio'
        ? settings.tts.fishAudioApiKey?.trim()
        : settings.tts.cartesiaApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => setCatalogVoices([]));
      return;
    }

    let active = true;
    const fetchCatalogVoices = async () => {
      setIsFetchingCatalogVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList(engine, {
          apiKey,
          voiceListApiUrl:
            engine === 'fishAudio'
              ? settings.tts.fishAudioVoiceListApiUrl
              : settings.tts.cartesiaVoiceListApiUrl,
          language:
            engine === 'cartesia' ? settings.tts.cartesiaLanguage : undefined,
          limit: engine === 'fishAudio' ? 100 : undefined,
          pageSize: 100,
        });
        if (!active) return;

        setCatalogVoices(voices);
        setFetchError('');
        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.id === settings.tts.speaker)
        ) {
          updateTTSSpeaker(voices[0].id);
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setCatalogVoices([]);
        setFetchError(
          `${engine === 'fishAudio' ? 'Fish Audio' : 'Cartesia'}音声一覧エラー: ${message}`,
        );
      } finally {
        if (active) {
          setIsFetchingCatalogVoices(false);
        }
      }
    };

    void fetchCatalogVoices();
    return () => {
      active = false;
    };
  }, [
    settings.tts.engine,
    settings.tts.fishAudioApiKey,
    settings.tts.fishAudioVoiceListApiUrl,
    settings.tts.cartesiaApiKey,
    settings.tts.cartesiaVoiceListApiUrl,
    settings.tts.cartesiaLanguage,
    settings.tts.speaker,
    updateTTSSpeaker,
  ]);

  // OpenRouter voices are scoped to the explicitly selected preview model.
  // A saved voice is kept while listed; otherwise the Japanese preset
  // (ono_anna, offered by Qwen3 TTS), an English voice, or the first one is
  // selected so speech never runs without a valid voice ID.
  const openRouterApiKey = getApiKeyForProvider('openrouter').trim();
  useEffect(() => {
    if (settings.tts.engine !== 'openRouter') return;
    const apiKey = openRouterApiKey;
    const model = settings.tts.openRouterModel;
    if (!apiKey || !model) {
      queueMicrotask(() => setOpenRouterVoices([]));
      return;
    }

    let active = true;
    const fetchOpenRouterVoices = async () => {
      setIsFetchingOpenRouterVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList('openRouter', {
          apiKey,
          openRouterModel: model,
        });
        if (!active) return;
        setOpenRouterVoices(voices);
        setFetchError('');
        if (!voices.some((voice) => voice.id === speakerRef.current)) {
          const preferred =
            voices.find((voice) => voice.id === 'ono_anna') ??
            voices.find((voice) => voice.id.startsWith('en-US-')) ??
            voices[0];
          updateTTSSpeaker(preferred?.id ?? '');
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setOpenRouterVoices([]);
        setFetchError(`OpenRouter音声一覧エラー: ${message}`);
      } finally {
        if (active) setIsFetchingOpenRouterVoices(false);
      }
    };

    void fetchOpenRouterVoices();
    return () => {
      active = false;
    };
  }, [
    settings.tts.engine,
    openRouterApiKey,
    settings.tts.openRouterModel,
    updateTTSSpeaker,
  ]);

  useEffect(() => {
    if (settings.tts.engine !== 'webSpeech') {
      return;
    }

    let active = true;
    const fetchWebSpeechVoices = async () => {
      setIsFetchingWebSpeechVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList('webSpeech');
        if (!active) return;
        setWebSpeechVoices(voices);
        setFetchError('');
        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.id === settings.tts.speaker)
        ) {
          updateTTSSpeaker(voices[0].id);
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setWebSpeechVoices([]);
        setFetchError(`Web Speech音声一覧エラー: ${message}`);
      } finally {
        if (active) {
          setIsFetchingWebSpeechVoices(false);
        }
      }
    };

    void fetchWebSpeechVoices();
    return () => {
      active = false;
    };
  }, [settings.tts.engine, settings.tts.speaker, updateTTSSpeaker]);

  const handleAivisCloudPresetChange = (presetId: string) => {
    const preset = AIVIS_CLOUD_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;

    updateAivisCloudModelUuid(preset.modelUuid);
    updateAivisCloudSpeakerUuid(preset.speakerUuid);
    updateAivisCloudStyleId(preset.styleId);
    updateTTSSpeaker(preset.modelUuid);
  };

  const toggleSection = (section: SectionKey) => {
    setExpandedSections((prev) => ({
      ...prev,
      [section]: !prev[section],
    }));
  };

  const handleConfirmKizunaReset = async () => {
    setKizunaResetState('resetting');
    try {
      await onResetKizunaData();
      setKizunaResetState('success');
    } catch {
      setKizunaResetState('error');
    }
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % SETTINGS_TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex =
        (currentIndex - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = SETTINGS_TABS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = SETTINGS_TABS[nextIndex];
    setActiveTab(nextTab.id);
    const nextButton = document.getElementById(`settings-tab-${nextTab.id}`);
    nextButton?.focus();
  };

  return (
    <div className="settings-panel">
      <aside className="settings-sidebar">
        <div
          className="settings-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Categorias de configurações"
        >
          {SETTINGS_TAB_GROUPS.map((group) => (
            <div key={group.label} className="settings-nav-group">
              <div className="settings-nav-group-label" aria-hidden="true">
                {group.label}
              </div>
              {group.tabs.map((tabId) => {
                const index = SETTINGS_TABS.findIndex((t) => t.id === tabId);
                const tab = SETTINGS_TABS[index];
                if (!tab) return null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`settings-tab-${tab.id}`}
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    aria-selected={activeTab === tab.id}
                    aria-controls={`settings-tabpanel-${tab.id}`}
                    className={`settings-tab-button${activeTab === tab.id ? ' is-active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    <span className="settings-tab-icon">
                      {renderSettingsTabIcon(tab.id)}
                    </span>
                    <span className="settings-tab-label">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </aside>

      <div className="settings-content">

      {/* Aba IA */}
      <div
        id="settings-tabpanel-ai"
        role="tabpanel"
        aria-labelledby="settings-tab-ai"
        className="settings-tab-panel"
        hidden={activeTab !== 'ai'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Configure a ordem dos provedores de IA com reserva automática (chaves
            salvas apenas localmente no seu navegador).
          </p>

          {/* Phase 9: Budget Preset Selector + Transparent Cost Estimate */}
          {(() => {
            const activePresetId: BudgetPresetId =
              settings.llm.budgetPreset ?? 'free';
            const activePreset =
              BUDGET_PRESETS.find((p) => p.id === activePresetId) ??
              BUDGET_PRESETS[0];
            const llmProviders =
              settings.llm.fallbackProviders ??
              createDefaultLlmFallbackProviders();
            const costEstimate = dailyUsage
              ? estimateMonthlyCostUsd(dailyUsage, llmProviders)
              : null;
            return (
              <div className="settings-field" style={{ marginBottom: 14 }}>
                <label htmlFor="budget-preset-select">
                  Preset de Orçamento (100% opcional — sem assinatura)
                </label>
                <select
                  id="budget-preset-select"
                  value={activePresetId}
                  onChange={(e) =>
                    applyBudgetPreset(e.target.value as BudgetPresetId)
                  }
                >
                  {BUDGET_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} — {preset.priceRangeLabel}
                    </option>
                  ))}
                </select>
                <p className="settings-field-hint">
                  {activePreset.description}
                </p>
                {costEstimate && (
                  <p
                    className="settings-field-hint"
                    style={{
                      color: costEstimate.hasPaidUsage ? '#facc15' : '#86efac',
                      marginTop: 4,
                    }}
                  >
                    Estimativa aproximada com o uso de hoje:{' '}
                    <strong>
                      {costEstimate.monthlyUsd <= 0
                        ? 'US$ 0,00/mês (100% grátis)'
                        : `~US$ ${costEstimate.monthlyUsd.toFixed(2)}/mês (hoje: ~US$ ${costEstimate.dailyUsd.toFixed(3)})`}
                    </strong>
                  </p>
                )}
              </div>
            );
          })()}

          <LlmFallbackEditor
            providers={
              settings.llm.fallbackProviders ??
              createDefaultLlmFallbackProviders()
            }
            onChange={updateLlmFallbackProviders}
            status={llmStatus}
            cooldowns={llmCooldowns}
            usageByProvider={dailyUsage?.byLlmProvider}
            onResetCooldowns={onResetProviderCooldowns}
          />

          {/* Phase 9: Inteligência & Humor (Arquitetura Cognitiva) */}
          <div
            className="settings-field"
            style={{
              marginTop: 16,
              padding: 12,
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.08)',
              background: 'rgba(255,255,255,0.02)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <label style={{ margin: 0 }}>
                Inteligência &amp; Humor (Camadas Cognitivas)
              </label>
              {onResetMood && (
                <button
                  type="button"
                  className="settings-file-trigger"
                  onClick={onResetMood}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                >
                  Resetar humor
                </button>
              )}
            </div>

            <label
              htmlFor="cognitive-mood-decay"
              style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
            >
              <input
                id="cognitive-mood-decay"
                type="checkbox"
                checked={settings.cognitive.moodDecayEnabled}
                onChange={(e) =>
                  updateCognitive({ moodDecayEnabled: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Humor dinâmico (Mood Decay contínuo que retorna ao padrão da personalidade)
            </label>

            <label
              htmlFor="cognitive-anti-repetition"
              style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
            >
              <input
                id="cognitive-anti-repetition"
                type="checkbox"
                checked={settings.cognitive.antiRepetitionEnabled}
                onChange={(e) =>
                  updateCognitive({ antiRepetitionEnabled: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Anti-repetição nativo em pt-BR (evita repetir aberturas e bordões recentes)
            </label>

            <label
              htmlFor="cognitive-rolling-summary"
              style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
            >
              <input
                id="cognitive-rolling-summary"
                type="checkbox"
                checked={settings.cognitive.rollingSummaryEnabled}
                onChange={(e) =>
                  updateCognitive({ rollingSummaryEnabled: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Resumo rolling da live atual (desligado por padrão para economizar cota grátis)
            </label>

            {moodState && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                  gap: 8,
                  marginTop: 10,
                }}
              >
                {(
                  [
                    ['Humor', moodState.humor],
                    ['Energia', moodState.energia],
                    ['Carinho', moodState.carinho],
                    ['Caos', moodState.caos],
                    ['Irritação', moodState.irritacao],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} style={{ fontSize: 12 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: 3,
                        color: 'var(--studio-text-muted, #9ea3ae)',
                      }}
                    >
                      <span>{label}</span>
                      <span>{value}%</span>
                    </div>
                    <div
                      style={{
                        height: 5,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.08)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, value))}%`,
                          height: '100%',
                          background: '#1fb5a3',
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <details className="settings-advanced">
            <summary>Compatibilidade legada (motor único)</summary>
            <div className="settings-advanced-body">
          <div className="settings-field">
            <label htmlFor="llm-provider">Serviço de IA</label>
            <select
              id="llm-provider"
              value={settings.llm.provider}
              onChange={(e) =>
                updateLLMProvider(e.target.value as ChatProviderOption)
              }
              disabled={disabled}
            >
              {PROVIDERS.map((p) => (
                <option key={p.value} value={p.value} disabled={p.disabled}>
                  {p.label}
                </option>
              ))}
            </select>
            <p className="settings-field-hint">
              Serviço que pensa e gera as respostas da VTuber. Recomendado:
              Gemini (camada grátis).
            </p>
          </div>

          {settings.llm.provider !== 'gemini-nano' && (
            <div className="settings-field">
              <label htmlFor="llm-apikey">
                Chave de API ({settings.llm.provider})
                {settings.llm.provider === 'openai-compatible'
                  ? ' (opcional)'
                  : ''}
              </label>
              <input
                id="llm-apikey"
                type="password"
                value={getApiKeyForProvider(settings.llm.provider)}
                onChange={(e) =>
                  updateLLMApiKey(settings.llm.provider, e.target.value)
                }
                placeholder={
                  settings.llm.provider === 'openai-compatible'
                    ? 'Informe apenas se necessário'
                    : 'Cole sua chave aqui'
                }
                disabled={disabled}
              />
              <p className="settings-field-hint">
                Fica salva apenas no seu navegador e nunca é enviada para o Git.
              </p>
            </div>
          )}

          {settings.llm.provider === 'openai-compatible' ? (
            <LocalLlmSetup
              endpoint={endpointDraft}
              onEndpointChange={setEndpointDraft}
              onEndpointCommit={commitEndpoint}
              model={settings.llm.model}
              onModelChange={updateLLMModel}
              apiKey={getApiKeyForProvider(settings.llm.provider)}
              disabled={disabled}
            />
          ) : settings.llm.provider === 'openrouter' ? (
            <div className="settings-field">
              <OpenRouterModelPicker
                hiddenModelIds={OPENROUTER_DEPRECATED_MODELS}
                value={settings.llm.model}
                legacyModels={
                  settings.llm.openRouterDynamicFreeModels?.models
                }
                onChange={updateLLMModel}
                curatedModels={AITuberOnAirCore.getSupportedModels(
                  'openrouter',
                ).map((id) => ({ id }))}
                disabled={disabled}
                locale="ja"
              />
            </div>
          ) : (
            <div className="settings-field">
              <label htmlFor="llm-model">Modelo de IA</label>
              <select
                id="llm-model"
                value={settings.llm.model}
                onChange={(e) => updateLLMModel(e.target.value)}
                disabled={disabled}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {settings.llm.provider === 'deepseek' &&
                    m === 'deepseek-flash'
                      ? 'DeepSeek V4.1 Flash 1017 (deepseek-flash)'
                      : getLlmModelLabel(settings.llm.provider, m)}
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">
                Modelo usado para responder. Padrão gratuito recomendado:
                gemini-3.5-flash-lite.
              </p>
            </div>
          )}
            </div>
          </details>

          {dailyUsage && (
            <div className="settings-mode-help" style={{ marginTop: 12 }}>
              <p>
                <strong>Uso hoje ({dailyUsage.date}):</strong> IA:{' '}
                {dailyUsage.llmCalls} · Voz Gemini:{' '}
                {dailyUsage.geminiTtsCalls} · Kokoro reserva:{' '}
                {dailyUsage.kokoroFallbackCalls}
              </p>
              <p>
                Acompanhe para não ultrapassar a cota diária da camada grátis.
              </p>
            </div>
          )}

          <details className="settings-advanced">
            <summary>Opções avançadas de IA e live</summary>
            <div className="settings-advanced-body">
              {isOpenAIGPT5Model && (
                <p className="settings-field-hint">
                  Modelos de raciocínio da OpenAI usam respostas bem curtas
                  neste app.
                </p>
              )}

              {settings.llm.provider === 'xai' && (
                <div className="settings-field">
                  <label htmlFor="xai-reasoning-effort">
                    Esforço de raciocínio (xAI)
                  </label>
                  <select
                    id="xai-reasoning-effort"
                    value={xaiReasoningEffortValue}
                    onChange={(e) =>
                      updateXaiReasoningEffort(
                        e.target.value as XaiReasoningEffort,
                      )
                    }
                    disabled={disabled || !isXaiReasoningEffortModelSelected}
                  >
                    {xaiSupportedReasoningEfforts.map((effort) => (
                      <option key={effort} value={effort}>
                        {effort === 'none'
                          ? 'Nenhum'
                          : effort === 'xhigh'
                            ? 'Muito alto'
                            : `${effort[0].toUpperCase()}${effort.slice(1)}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {settings.llm.provider === 'gemini-nano' && (
                <div className="settings-field">
                  <small>
                    O Gemini Nano roda localmente no Chrome (não precisa de
                    chave de API).
                  </small>
                  <small>{geminiNano.statusText}</small>
                  {geminiNano.downloadProgress != null && (
                    <small>{geminiNano.downloadProgress}%</small>
                  )}
                  {geminiNano.status === 'downloadable' && (
                    <button
                      type="button"
                      className="settings-action-button"
                      onClick={() => geminiNano.prepareModel()}
                      disabled={disabled || geminiNano.isPreparing}
                    >
                      {geminiNano.isPreparing
                        ? 'Preparando...'
                        : 'Preparar modelo'}
                    </button>
                  )}
                </div>
              )}

              <div className="settings-section" style={{ marginTop: 10 }}>
                <h3>Visão de tela</h3>
                <ScreenVisionPanel
                  disabled={disabled}
                  settings={settings.screenVision}
                  controller={screenVisionController}
                  visionCallsToday={dailyUsage?.visionCalls ?? 0}
                  hardwareRecommendation={
                    hardwareProfile?.profile
                      ? buildHardwareRecommendation(
                          hardwareProfile.profile,
                          settings.system.concurrentGaming,
                          hardwareProfile.services,
                        )
                      : null
                  }
                  onUpdateSettings={updateScreenVisionSettings}
                  onDeviceIdChange={updateScreenVisionDeviceId}
                  onPromptChange={updateScreenVisionPrompt}
                />
              </div>

              <StreamSettings
                stream={settings.stream}
                commentIntelligence={settings.commentIntelligence}
                manneri={settings.manneri}
                disabled={disabled}
                isExpanded={expandedSections.stream}
                isCommentIntelligenceExpanded={
                  expandedSections.commentIntelligence
                }
                isManneriExpanded={expandedSections.manneri}
                onToggleExpand={() => toggleSection('stream')}
                onToggleCommentIntelligence={() =>
                  toggleSection('commentIntelligence')
                }
                onToggleManneri={() => toggleSection('manneri')}
                streamErrorMessage={streamErrorMessage}
                updateStreamPlatform={updateStreamPlatform}
                updateYoutubeApiKey={updateYoutubeApiKey}
                updateYoutubeLiveId={updateYoutubeLiveId}
                updateYoutubeEnabled={updateYoutubeEnabled}
                updateYoutubeCommentIntervalMs={updateYoutubeCommentIntervalMs}
                updateTwitchClientId={updateTwitchClientId}
                updateTwitchAccessToken={updateTwitchAccessToken}
                updateTwitchChannel={updateTwitchChannel}
                updateTwitchEnabled={updateTwitchEnabled}
                updateTwitchCommentIntervalMs={updateTwitchCommentIntervalMs}
                updateCommentIntelligenceEnabled={
                  updateCommentIntelligenceEnabled
                }
                updateCommentIntelligenceMode={updateCommentIntelligenceMode}
                updateCommentIntelligenceJev={updateCommentIntelligenceJev}
                updateCommentIntelligenceStreamTopic={
                  updateCommentIntelligenceStreamTopic
                }
                updateCommentIntelligenceStreamTitle={
                  updateCommentIntelligenceStreamTitle
                }
                updateCommentIntelligenceTopicFilter={
                  updateCommentIntelligenceTopicFilter
                }
                updateCommentIntelligenceAnalysisIntervalMs={
                  updateCommentIntelligenceAnalysisIntervalMs
                }
                updateCommentIntelligenceMaxCommentsPerBatch={
                  updateCommentIntelligenceMaxCommentsPerBatch
                }
                updateCommentIntelligenceMinCommentsForLLMAnalysis={
                  updateCommentIntelligenceMinCommentsForLLMAnalysis
                }
                updateCommentIntelligenceBlockHighRiskViewers={
                  updateCommentIntelligenceBlockHighRiskViewers
                }
                updateCommentIntelligenceViewerBlockDurationMs={
                  updateCommentIntelligenceViewerBlockDurationMs
                }
                updateManneriEnabled={updateManneriEnabled}
                updateManneriSimilarityThreshold={
                  updateManneriSimilarityThreshold
                }
                updateManneriLookbackWindow={updateManneriLookbackWindow}
                updateManneriInterventionCooldownMs={
                  updateManneriInterventionCooldownMs
                }
                updateManneriMinMessageLength={updateManneriMinMessageLength}
              />
            </div>
          </details>
        </div>
      </div>

      {/* Aba Personalidade */}
      <div
        id="settings-tabpanel-personality"
        role="tabpanel"
        aria-labelledby="settings-tab-personality"
        className="settings-tab-panel"
        hidden={activeTab !== 'personality'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Crie, edite ou troque a personalidade da VTuber. Cada perfil guarda
            jeito de falar, voz principal, voz reserva e avatar.
          </p>
          <div className="settings-field">
            <label htmlFor="llm-personality">Personalidade ativa</label>
            <select
              id="llm-personality"
              value={settings.llm.personalityId}
              onChange={(e) => {
                setConfirmingDeletePersonalityId(null);
                closePersonalityForm();
                if (personalitiesManager) {
                  personalitiesManager.selectPersonality(e.target.value);
                } else {
                  updateLLMPersonalityId(e.target.value);
                }
              }}
              disabled={disabled}
            >
              {personalitiesList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value={CUSTOM_PERSONALITY_ID}>
                Personalizado (prompt manual)
              </option>
            </select>
            <p className="settings-field-hint">
              Ao trocar de personalidade, as vozes (Gemini e Kokoro) e o avatar
              vinculados são aplicados automaticamente.
            </p>

            {personalitiesManager && (
              <div className="settings-personality-actions">
                <button
                  type="button"
                  className="settings-action-button"
                  disabled={disabled}
                  onClick={openCreatePersonalityForm}
                >
                  Nova
                </button>
                <button
                  type="button"
                  className="settings-action-button"
                  disabled={disabled || !activePersonalityItem}
                  onClick={() => {
                    if (activePersonalityItem) {
                      openEditPersonalityForm(activePersonalityItem);
                    }
                  }}
                >
                  Editar
                </button>
                <button
                  type="button"
                  className="settings-action-button"
                  disabled={disabled || !activePersonalityItem}
                  onClick={() => {
                    if (activePersonalityItem) {
                      setConfirmingDeletePersonalityId(null);
                      closePersonalityForm();
                      personalitiesManager.duplicateExistingPersonality(
                        activePersonalityItem.id,
                      );
                    }
                  }}
                >
                  Duplicar
                </button>
                {confirmingDeletePersonalityId === activePersonalityItem?.id &&
                activePersonalityItem ? (
                  <>
                    <button
                      type="button"
                      className="settings-action-button is-danger"
                      disabled={disabled}
                      onClick={() => {
                        personalitiesManager.removePersonality(
                          activePersonalityItem.id,
                        );
                        setConfirmingDeletePersonalityId(null);
                        closePersonalityForm();
                      }}
                    >
                      Confirmar exclusão
                    </button>
                    <button
                      type="button"
                      className="settings-action-button"
                      disabled={disabled}
                      onClick={() => setConfirmingDeletePersonalityId(null)}
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="settings-action-button is-danger"
                    disabled={
                      disabled ||
                      !activePersonalityItem ||
                      personalitiesList.length <= 1
                    }
                    title={
                      personalitiesList.length <= 1
                        ? 'É necessário manter pelo menos uma personalidade.'
                        : undefined
                    }
                    onClick={() => {
                      if (activePersonalityItem) {
                        setConfirmingDeletePersonalityId(
                          activePersonalityItem.id,
                        );
                      }
                    }}
                  >
                    Apagar
                  </button>
                )}
              </div>
            )}

            {personalitiesManager?.personalityWarning && (
              <div className="settings-warning-box" role="status">
                <span>{personalitiesManager.personalityWarning}</span>
                <button
                  type="button"
                  className="assistant-error-close"
                  onClick={personalitiesManager.clearPersonalityWarning}
                  aria-label="Fechar aviso"
                >
                  &times;
                </button>
              </div>
            )}

            {personalityEditorMode !== 'closed' && personalitiesManager && (
              <div className="settings-personality-editor">
                <h4 className="settings-personality-editor-title">
                  {personalityEditorMode === 'create'
                    ? 'Nova personalidade'
                    : 'Editar personalidade'}
                </h4>

                <div className="settings-field">
                  <label htmlFor="personality-editor-name">Nome</label>
                  <input
                    id="personality-editor-name"
                    type="text"
                    value={personalityFormName}
                    onChange={(e) => {
                      setPersonalityFormName(e.target.value);
                      if (personalityFormError) setPersonalityFormError('');
                    }}
                    placeholder="Ex.: Miko (Animada)"
                    disabled={disabled}
                  />
                </div>

                <div className="settings-field">
                  <label htmlFor="personality-editor-instructions">
                    Instruções
                  </label>
                  <textarea
                    id="personality-editor-instructions"
                    rows={4}
                    value={personalityFormInstructions}
                    onChange={(e) =>
                      setPersonalityFormInstructions(e.target.value)
                    }
                    placeholder="Descreva o jeito de falar, personalidade e limites..."
                    disabled={disabled}
                  />
                </div>

                <div className="settings-field">
                  <label htmlFor="personality-editor-gemini-voice">
                    Voz do Gemini
                  </label>
                  <select
                    id="personality-editor-gemini-voice"
                    value={personalityFormGeminiPreset}
                    onChange={(e) =>
                      setPersonalityFormGeminiPreset(e.target.value)
                    }
                    disabled={disabled}
                  >
                    {GEMINI_PREDEFINED_VOICES.map((voice) => (
                      <option key={voice} value={voice}>
                        {voice}
                      </option>
                    ))}
                    <option value="__custom__">
                      ID personalizado (voice_...)
                    </option>
                  </select>
                  {personalityFormGeminiPreset === '__custom__' && (
                    <input
                      id="personality-editor-gemini-custom"
                      type="text"
                      style={{ marginTop: 6 }}
                      value={personalityFormGeminiCustom}
                      onChange={(e) =>
                        setPersonalityFormGeminiCustom(e.target.value)
                      }
                      placeholder="voice_..."
                      disabled={disabled}
                    />
                  )}
                </div>

                <div className="settings-field">
                  <KokoroVoicePicker
                    idPrefix="personality-editor-kokoro"
                    label="Voz do Kokoro (reserva local)"
                    value={personalityFormKokoroVoice}
                    onChange={setPersonalityFormKokoroVoice}
                    voiceGroups={kokoroVoices.voiceGroups}
                    voiceIds={kokoroVoices.voiceIds}
                    isLoadingVoices={kokoroVoices.isLoading}
                    isOnline={kokoroVoices.isOnline}
                    voicesError={kokoroVoices.error}
                    onRefreshVoices={kokoroVoices.refresh}
                    onPreviewVoice={(voiceSpec) =>
                      void handleTestKokoro(voiceSpec)
                    }
                    isPreviewing={isTestingKokoro}
                    previewStatus={kokoroTestStatus}
                    disabled={disabled}
                  />
                </div>

                <div className="settings-field">
                  <label htmlFor="personality-editor-avatar">Avatar</label>
                  <select
                    id="personality-editor-avatar"
                    value={personalityFormAvatarId}
                    onChange={(e) => setPersonalityFormAvatarId(e.target.value)}
                    disabled={disabled}
                  >
                    <optgroup label="Avatares padrão (inclusos)">
                      {BUILT_IN_AVATARS.map((avatar) => (
                        <option key={avatar.id} value={avatar.id}>
                          {getBuiltInAvatarSelectLabel(avatar)}
                        </option>
                      ))}
                    </optgroup>
                    {storedAvatars.length > 0 && (
                      <optgroup label="Avatares importados (.vrm)">
                        {storedAvatars.map((avatar) => (
                          <option key={avatar.id} value={avatar.id}>
                            {avatar.name} ({formatAvatarFileSize(avatar.size)})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {!isBuiltInAvatarId(personalityFormAvatarId) &&
                      !storedAvatars.some(
                        (a) => a.id === personalityFormAvatarId,
                      ) && (
                        <option value={personalityFormAvatarId}>
                          Avatar indisponível (usará o padrão)
                        </option>
                      )}
                  </select>
                </div>

                {personalityFormError && (
                  <p className="settings-field-error">{personalityFormError}</p>
                )}

                <div className="settings-personality-editor-buttons">
                  <button
                    type="button"
                    className="settings-action-button is-primary"
                    disabled={disabled}
                    onClick={handleSavePersonalityForm}
                  >
                    Salvar
                  </button>
                  <button
                    type="button"
                    className="settings-action-button"
                    disabled={disabled}
                    onClick={closePersonalityForm}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {personalityEditorMode === 'closed' && activePersonalityItem && (
              <div className="settings-mode-help">
                <p>
                  <strong>{activePersonalityItem.name}</strong>
                </p>
                {activePersonalityItem.instructions && (
                  <p style={{ whiteSpace: 'pre-line' }}>
                    {activePersonalityItem.instructions}
                  </p>
                )}
                <p>
                  <strong>Voz do Gemini:</strong>{' '}
                  {activePersonalityItem.geminiVoice || DEFAULT_GEMINI_VOICE} ·{' '}
                  <strong>Kokoro:</strong>{' '}
                  {activePersonalityItem.kokoroVoice || DEFAULT_KOKORO_VOICE}
                </p>
                <p>
                  <strong>Avatar:</strong>{' '}
                  {getAvatarLabelById(activePersonalityItem.avatarId)}
                </p>
              </div>
            )}
          </div>

          <div className="settings-field">
            <label htmlFor="llm-system-prompt">
              {activePersonalityItem || activeBuiltInPersonality
                ? 'Instruções extras (opcional)'
                : 'Prompt de sistema'}
            </label>
            <textarea
              id="llm-system-prompt"
              rows={activePersonalityItem || activeBuiltInPersonality ? 3 : 6}
              value={systemPromptDraft}
              onChange={(event) => setSystemPromptDraft(event.target.value)}
              onBlur={commitSystemPrompt}
              placeholder={
                activePersonalityItem || activeBuiltInPersonality
                  ? 'Ex.: nome do seu canal, jogos que você joga ou apelidos internos'
                  : DEFAULT_SYSTEM_PROMPT
              }
              disabled={disabled}
            />
            <p className="settings-field-hint">
              Salvo automaticamente ao sair do campo.
            </p>
          </div>

          <details className="settings-advanced">
            <summary>Opções avançadas de personalidade</summary>
            <div className="settings-advanced-body">
              <div className="settings-field settings-kizuna-field">
                <label htmlFor="kizuna-enabled">
                  <input
                    id="kizuna-enabled"
                    type="checkbox"
                    checked={settings.kizuna.enabled}
                    onChange={(event) =>
                      updateKizunaEnabled(event.target.checked)
                    }
                    disabled={disabled}
                  />
                  Registrar afinidade por espectador (Kizuna)
                </label>
                <p className="settings-field-hint">
                  Lembra quantas vezes cada pessoa conversou e ajusta o tom de
                  proximidade.
                </p>
                <div className="settings-kizuna-reset">
                  {kizunaResetState === 'confirming' ? (
                    <div
                      className="settings-kizuna-reset-confirmation"
                      role="group"
                      aria-label="Confirmação para limpar dados do Kizuna"
                    >
                      <p>
                        Tem certeza que deseja apagar os dados de afinidade?
                      </p>
                      <div className="settings-kizuna-reset-actions">
                        <button
                          type="button"
                          className="settings-action-button settings-kizuna-reset-button"
                          onClick={() => void handleConfirmKizunaReset()}
                          disabled={disabled}
                        >
                          Confirmar limpeza
                        </button>
                        <button
                          type="button"
                          className="settings-clear-button"
                          onClick={() => setKizunaResetState('idle')}
                          disabled={disabled}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="settings-action-button settings-kizuna-reset-button"
                      onClick={() => setKizunaResetState('confirming')}
                      disabled={disabled || kizunaResetState === 'resetting'}
                    >
                      {kizunaResetState === 'resetting'
                        ? 'Limpando...'
                        : 'Limpar dados de afinidade'}
                    </button>
                  )}
                  {kizunaResetState === 'success' && (
                    <p
                      className="settings-kizuna-reset-status is-success"
                      role="status"
                      aria-live="polite"
                    >
                      Dados de afinidade apagados.
                    </p>
                  )}
                  {kizunaResetState === 'error' && (
                    <p
                      className="settings-kizuna-reset-status is-error"
                      role="status"
                      aria-live="polite"
                    >
                      Não foi possível apagar os dados salvos. Verifique as
                      permissões do navegador.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </details>
        </div>
      </div>

      {/* Aba Voz */}
      <div
        id="settings-tabpanel-voice"
        role="tabpanel"
        aria-labelledby="settings-tab-voice"
        className="settings-tab-panel"
        hidden={activeTab !== 'voice'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Configure a ordem das vozes com reserva automática. O Kokoro local
            fica sempre por último para garantir que a VTuber nunca fique muda.
          </p>

          <TtsFallbackEditor
            providers={
              settings.tts.fallbackProviders ??
              createDefaultTtsFallbackProviders()
            }
            onChange={updateTtsFallbackProviders}
            ttsSettings={settings.tts}
            geminiApiKey={getApiKeyForProvider('gemini')}
            voiceStatus={voiceStatus}
            cooldowns={ttsCooldowns}
            usageByProvider={dailyUsage?.byTtsProvider}
            onResetCooldowns={onResetProviderCooldowns}
            onTestAudioPlay={onTestAudioPlay}
          />

          {voiceStatus && voiceStatus.activeSource !== 'none' && (
            <div className="settings-mode-help" style={{ marginBottom: 10 }}>
              <p>
                <strong>Voz em uso:</strong>{' '}
                {voiceStatus.activeSource === 'gemini'
                  ? 'Gemini TTS (principal)'
                  : voiceStatus.activeSource === 'kokoro'
                    ? `Kokoro local (${voiceStatus.fallbackReason || 'reserva ativa'})`
                    : 'Outro motor'}
              </p>
            </div>
          )}

          <details className="settings-advanced">
            <summary>Compatibilidade legada (motor único)</summary>
            <div className="settings-advanced-body">
          <div className="settings-field">
            <label htmlFor="tts-engine">Motor de voz</label>
            <select
              id="tts-engine"
              value={settings.tts.engine}
              onChange={(e) =>
                updateTTSEngine(e.target.value as TTSEngineOption)
              }
              disabled={disabled}
            >
              {TTS_ENGINES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="settings-field-hint">
              Serviço que transforma as respostas em fala. Recomendado: Gemini
              TTS com reserva Kokoro.
            </p>
          </div>

            {settings.tts.engine === 'openai' && (
              <>
                <p className="settings-field-hint">
                  OpenAI Speech APIのモデルは2027-01-06に提供終了予定です。
                  後継モデルにはRealtime
                  APIが必要で、この画面では利用できません。
                </p>
                <div className="settings-field">
                  <label htmlFor="tts-openai-model">モデル</label>
                  <select
                    id="tts-openai-model"
                    value={settings.tts.openAiModel || 'tts-1'}
                    onChange={(e) =>
                      updateTtsField('openAiModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {OPENAI_TTS_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openai-apikey">API Key (OpenAI)</label>
                  <input
                    id="tts-openai-apikey"
                    type="password"
                    value={getApiKeyForProvider('openai')}
                    onChange={(e) => updateLLMApiKey('openai', e.target.value)}
                    placeholder="OpenAI API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-speaker">Speaker</label>
                  <select
                    id="tts-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {getOpenAiSpeakers(settings.tts.openAiModel).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'geminiTts' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-enabled">
                    <input
                      id="tts-gemini-enabled"
                      type="checkbox"
                      checked={settings.tts.geminiTtsEnabled}
                      onChange={(e) => updateGeminiTtsEnabled(e.target.checked)}
                      disabled={disabled}
                      style={{ marginRight: 8 }}
                    />
                    Usar voz do Gemini (principal)
                  </label>
                  <p className="settings-field-hint">
                    Desmarque se quiser forçar a voz reserva do Kokoro para
                    testes.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-speaker">Voz pré-definida</label>
                  <select
                    id="tts-gemini-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      Boolean(settings.tts.geminiTtsCustomVoiceId?.trim())
                    }
                  >
                    {GEMINI_TTS_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                  <p className="settings-field-hint">
                    Voz pronta do Gemini usada para falar.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-custom-voice">
                    ID de voz personalizada (opcional)
                  </label>
                  <input
                    id="tts-gemini-custom-voice"
                    type="text"
                    value={settings.tts.geminiTtsCustomVoiceId || ''}
                    onChange={(e) =>
                      updateGeminiTtsCustomVoiceId(e.target.value)
                    }
                    placeholder="voice_..."
                    disabled={disabled}
                  />
                  <p className="settings-field-hint">
                    Se preencher com um ID voice_..., substitui a voz
                    pré-definida acima.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-chunk-mode">
                    Modo de geração de áudio
                  </label>
                  <select
                    id="tts-chunk-mode"
                    value={settings.tts.speechChunkMode}
                    onChange={(e) =>
                      updateSpeechChunkMode(e.target.value as SpeechChunkMode)
                    }
                    disabled={disabled}
                  >
                    <option value="sentence">
                      Por frase (começa a falar mais rápido)
                    </option>
                    <option value="response">
                      Um áudio por resposta (economiza cota)
                    </option>
                  </select>
                  <p className="settings-field-hint">
                    Se atingir o limite grátis do Gemini, mude para &quot;Um
                    áudio por resposta&quot;.
                  </p>
                </div>

                <div
                  className="settings-mode-help"
                  style={{ marginTop: 12, paddingTop: 10 }}
                >
                  <p>
                    <strong>Voz reserva local: Kokoro (sem cota)</strong>
                  </p>
                  <p>
                    Entra automaticamente se o Gemini TTS estiver desligado ou
                    atingir o limite.
                  </p>
                  <div className="settings-field" style={{ marginTop: 8 }}>
                    <label htmlFor="tts-kokoro-enabled">
                      <input
                        id="tts-kokoro-enabled"
                        type="checkbox"
                        checked={settings.tts.kokoroFallback.enabled}
                        onChange={(e) =>
                          updateKokoroFallback({ enabled: e.target.checked })
                        }
                        disabled={disabled}
                        style={{ marginRight: 8 }}
                      />
                      Ativar reserva automática com Kokoro
                    </label>
                  </div>
                  <div className="settings-field">
                    <KokoroVoicePicker
                      idPrefix="tts-kokoro"
                      label="Voz do Kokoro"
                      value={settings.tts.kokoroFallback.voice}
                      onChange={(voice) => updateKokoroFallback({ voice })}
                      voiceGroups={kokoroVoices.voiceGroups}
                      voiceIds={kokoroVoices.voiceIds}
                      isLoadingVoices={kokoroVoices.isLoading}
                      isOnline={kokoroVoices.isOnline}
                      voicesError={kokoroVoices.error}
                      onRefreshVoices={kokoroVoices.refresh}
                      onPreviewVoice={(voiceSpec) =>
                        void handleTestKokoro(voiceSpec)
                      }
                      isPreviewing={isTestingKokoro}
                      previewStatus={kokoroTestStatus}
                      disabled={disabled || !settings.tts.kokoroFallback.enabled}
                    />
                  </div>
                </div>

                <details className="settings-advanced">
                  <summary>Opções avançadas de voz</summary>
                  <div className="settings-advanced-body">
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-apikey">
                        Chave de API (Gemini)
                      </label>
                      <input
                        id="tts-gemini-apikey"
                        type="password"
                        value={getApiKeyForProvider('gemini')}
                        onChange={(e) =>
                          updateLLMApiKey('gemini', e.target.value)
                        }
                        placeholder="Usa a mesma chave da aba IA"
                        disabled={disabled}
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-model">Modelo de voz</label>
                      <select
                        id="tts-gemini-model"
                        value={
                          settings.tts.geminiTtsModel || GEMINI_TTS_MODELS[0]
                        }
                        onChange={(e) => updateGeminiTtsModel(e.target.value)}
                        disabled={disabled}
                      >
                        {GEMINI_TTS_MODELS.map((model) => (
                          <option key={model} value={model}>
                            {getTtsModelLabel(model)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-language">
                        Código de idioma
                      </label>
                      <input
                        id="tts-gemini-language"
                        type="text"
                        value={settings.tts.geminiTtsLanguageCode || ''}
                        onChange={(e) =>
                          updateGeminiTtsLanguageCode(e.target.value)
                        }
                        placeholder="pt-BR"
                        disabled={
                          disabled ||
                          (
                            settings.tts.geminiTtsModel || GEMINI_TTS_MODELS[0]
                          ).startsWith('gemini-3.8-')
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-prompt">
                        Estilo / entonação da fala
                      </label>
                      <input
                        id="tts-gemini-prompt"
                        type="text"
                        value={settings.tts.geminiTtsPrompt || ''}
                        onChange={(e) => updateGeminiTtsPrompt(e.target.value)}
                        placeholder="Fale em português do Brasil com voz animada e natural"
                        disabled={disabled}
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-url">
                        URL do servidor Kokoro-FastAPI
                      </label>
                      <input
                        id="tts-kokoro-url"
                        type="text"
                        value={settings.tts.kokoroFallback.apiUrl}
                        onChange={(e) =>
                          updateKokoroFallback({ apiUrl: e.target.value })
                        }
                        placeholder="http://localhost:8880/v1"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-model">Modelo Kokoro</label>
                      <input
                        id="tts-kokoro-model"
                        type="text"
                        value={settings.tts.kokoroFallback.model}
                        onChange={(e) =>
                          updateKokoroFallback({ model: e.target.value })
                        }
                        placeholder="kokoro"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-speed">
                        Velocidade do Kokoro
                      </label>
                      <input
                        id="tts-kokoro-speed"
                        type="text"
                        value={settings.tts.kokoroFallback.speed}
                        onChange={(e) =>
                          updateKokoroFallback({ speed: e.target.value })
                        }
                        placeholder="1.0"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                  </div>
                </details>
              </>
            )}

            {settings.tts.engine === 'xai' && (
              <>
                {settings.llm.provider !== 'xai' && (
                  <div className="settings-field">
                    <label htmlFor="tts-xai-apikey">API Key (xAI)</label>
                    <input
                      id="tts-xai-apikey"
                      type="password"
                      value={getApiKeyForProvider('xai')}
                      onChange={(e) => updateLLMApiKey('xai', e.target.value)}
                      placeholder="xai-..."
                      disabled={disabled}
                    />
                  </div>
                )}
                <div className="settings-field">
                  <label htmlFor="tts-xai-speaker">Speaker</label>
                  <select
                    id="tts-xai-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {XAI_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-language">Language</label>
                  <input
                    id="tts-xai-language"
                    type="text"
                    value={settings.tts.xaiLanguage || ''}
                    onChange={(e) => updateXaiLanguage(e.target.value)}
                    placeholder="auto"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-codec">Codec</label>
                  <select
                    id="tts-xai-codec"
                    value={settings.tts.xaiCodec || 'mp3'}
                    onChange={(e) => updateXaiCodec(e.target.value)}
                    disabled={disabled}
                  >
                    {XAI_CODECS.map((codec) => (
                      <option key={codec} value={codec}>
                        {codec}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-sample-rate">Sample Rate</label>
                  <select
                    id="tts-xai-sample-rate"
                    value={String(settings.tts.xaiSampleRate || 24000)}
                    onChange={(e) =>
                      updateXaiSampleRate(Number.parseInt(e.target.value, 10))
                    }
                    disabled={disabled}
                  >
                    {XAI_SAMPLE_RATES.map((sampleRate) => (
                      <option key={sampleRate} value={sampleRate}>
                        {sampleRate}
                      </option>
                    ))}
                  </select>
                </div>
                {(settings.tts.xaiCodec || 'mp3') === 'mp3' && (
                  <div className="settings-field">
                    <label htmlFor="tts-xai-bit-rate">Bit Rate</label>
                    <select
                      id="tts-xai-bit-rate"
                      value={String(settings.tts.xaiBitRate || 128000)}
                      onChange={(e) =>
                        updateXaiBitRate(Number.parseInt(e.target.value, 10))
                      }
                      disabled={disabled}
                    >
                      {XAI_BIT_RATES.map((bitRate) => (
                        <option key={bitRate} value={bitRate}>
                          {bitRate}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {settings.tts.engine === 'unrealSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-apikey">API Key</label>
                  <input
                    id="tts-unreal-apikey"
                    type="password"
                    value={settings.tts.unrealSpeechApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechApiKey', e.target.value)
                    }
                    placeholder="Unreal Speech API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-speaker">Speaker</label>
                  <select
                    id="tts-unreal-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {UNREAL_SPEECH_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-url">API URL</label>
                  <input
                    id="tts-unreal-url"
                    type="text"
                    value={settings.tts.unrealSpeechApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-codec">Codec</label>
                  <select
                    id="tts-unreal-codec"
                    value={settings.tts.unrealSpeechCodec || 'libmp3lame'}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechCodec', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {UNREAL_SPEECH_CODECS.map((codec) => (
                      <option key={codec} value={codec}>
                        {codec}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-bitrate">Bitrate</label>
                  <input
                    id="tts-unreal-bitrate"
                    type="text"
                    value={settings.tts.unrealSpeechBitrate || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechBitrate', e.target.value)
                    }
                    placeholder="192k"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-speed">Speed</label>
                  <input
                    id="tts-unreal-speed"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechSpeed', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-pitch">Pitch</label>
                  <input
                    id="tts-unreal-pitch"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechPitch || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechPitch', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-temperature">Temperature</label>
                  <input
                    id="tts-unreal-temperature"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'elevenLabs' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-apikey">API Key</label>
                  <input
                    id="tts-eleven-apikey"
                    type="password"
                    value={settings.tts.elevenLabsApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsApiKey', e.target.value)
                    }
                    placeholder="ElevenLabs API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speaker">Voice</label>
                  <select
                    id="tts-eleven-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.elevenLabsApiKey ||
                      isFetchingElevenLabsVoices ||
                      elevenLabsVoices.length === 0
                    }
                  >
                    {!settings.tts.elevenLabsApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.elevenLabsApiKey &&
                      isFetchingElevenLabsVoices && (
                        <option value="">取得中...</option>
                      )}
                    {settings.tts.elevenLabsApiKey &&
                      !isFetchingElevenLabsVoices &&
                      elevenLabsVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {elevenLabsVoices.map((voice) => (
                      <option key={voice.voice_id} value={voice.voice_id}>
                        {voice.category
                          ? `${voice.name} (${voice.category})`
                          : voice.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-url">API URL</label>
                  <input
                    id="tts-eleven-url"
                    type="text"
                    value={settings.tts.elevenLabsApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-model">Model</label>
                  <select
                    id="tts-eleven-model"
                    value={settings.tts.elevenLabsModel || ELEVENLABS_MODELS[0]}
                    onChange={(e) =>
                      updateTtsField('elevenLabsModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {ELEVENLABS_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-format">Output Format</label>
                  <select
                    id="tts-eleven-format"
                    value={
                      settings.tts.elevenLabsOutputFormat ||
                      ELEVENLABS_OUTPUT_FORMATS[0]
                    }
                    onChange={(e) =>
                      updateTtsField('elevenLabsOutputFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {ELEVENLABS_OUTPUT_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-language">Language Code</label>
                  <input
                    id="tts-eleven-language"
                    type="text"
                    value={settings.tts.elevenLabsLanguageCode || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsLanguageCode', e.target.value)
                    }
                    placeholder="ja"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-stability">Stability</label>
                  <input
                    id="tts-eleven-stability"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsStability || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsStability', e.target.value)
                    }
                    placeholder="0.5"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-similarity">
                    Similarity Boost
                  </label>
                  <input
                    id="tts-eleven-similarity"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsSimilarityBoost || ''}
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsSimilarityBoost',
                        e.target.value,
                      )
                    }
                    placeholder="0.75"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-style">Style</label>
                  <input
                    id="tts-eleven-style"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsStyle || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsStyle', e.target.value)
                    }
                    placeholder="0"
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speed">Speed</label>
                  <input
                    id="tts-eleven-speed"
                    type="number"
                    min="0.7"
                    max="1.2"
                    step="0.01"
                    value={settings.tts.elevenLabsSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsSpeed', e.target.value)
                    }
                    placeholder="1.0"
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-seed">Seed</label>
                  <input
                    id="tts-eleven-seed"
                    type="number"
                    value={settings.tts.elevenLabsSeed || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsSeed', e.target.value)
                    }
                    placeholder="optional"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speaker-boost">
                    Speaker Boost
                  </label>
                  <select
                    id="tts-eleven-speaker-boost"
                    value={settings.tts.elevenLabsUseSpeakerBoost || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsUseSpeakerBoost',
                        e.target.value as 'default' | 'true' | 'false',
                      )
                    }
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  >
                    <option value="default">Default</option>
                    <option value="true">On</option>
                    <option value="false">Off</option>
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-normalization">
                    Text Normalization
                  </label>
                  <select
                    id="tts-eleven-normalization"
                    value={
                      settings.tts.elevenLabsApplyTextNormalization || 'default'
                    }
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsApplyTextNormalization',
                        e.target.value as 'default' | 'auto' | 'on' | 'off',
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="default">Default</option>
                    <option value="auto">auto</option>
                    <option value="on">on</option>
                    <option value="off">off</option>
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'fishAudio' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-apikey">API Key</label>
                  <input
                    id="tts-fish-audio-apikey"
                    type="password"
                    value={settings.tts.fishAudioApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioApiKey', e.target.value)
                    }
                    placeholder="Fish Audio API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-speaker">
                    Reference Voice
                  </label>
                  <select
                    id="tts-fish-audio-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.fishAudioApiKey ||
                      isFetchingCatalogVoices ||
                      catalogVoices.length === 0
                    }
                  >
                    {!settings.tts.fishAudioApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.fishAudioApiKey &&
                      isFetchingCatalogVoices && (
                        <option value="">音声一覧を取得中...</option>
                      )}
                    {settings.tts.fishAudioApiKey &&
                      !isFetchingCatalogVoices &&
                      catalogVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {catalogVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-url">TTS API URL</label>
                  <input
                    id="tts-fish-audio-url"
                    type="text"
                    value={settings.tts.fishAudioApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-fish-audio-voices-url"
                    type="text"
                    value={settings.tts.fishAudioVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-model">Model</label>
                  <select
                    id="tts-fish-audio-model"
                    value={settings.tts.fishAudioModel || 's2-pro'}
                    onChange={(e) =>
                      updateTtsField('fishAudioModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-format">Format</label>
                  <select
                    id="tts-fish-audio-format"
                    value={settings.tts.fishAudioFormat || 'mp3'}
                    onChange={(e) =>
                      updateTtsField('fishAudioFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-latency">Latency</label>
                  <select
                    id="tts-fish-audio-latency"
                    value={settings.tts.fishAudioLatency || 'normal'}
                    onChange={(e) =>
                      updateTtsField('fishAudioLatency', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_LATENCIES.map((latency) => (
                      <option key={latency} value={latency}>
                        {latency}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-sample-rate">
                    Sample Rate
                  </label>
                  <input
                    id="tts-fish-audio-sample-rate"
                    type="number"
                    value={settings.tts.fishAudioSampleRate || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioSampleRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-bitrate">
                    MP3 Bitrate (kbps)
                  </label>
                  <select
                    id="tts-fish-audio-bitrate"
                    value={settings.tts.fishAudioMp3Bitrate || '128'}
                    onChange={(e) =>
                      updateTtsField('fishAudioMp3Bitrate', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {[64, 128, 192].map((bitrate) => (
                      <option key={bitrate} value={bitrate}>
                        {bitrate}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-speed">Speed</label>
                  <input
                    id="tts-fish-audio-speed"
                    type="number"
                    min="0.5"
                    max="2"
                    step="0.05"
                    value={settings.tts.fishAudioSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioSpeed', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Fish Audio はブラウザ CORS 制約のため、開発・preview では
                    Vite proxy を使用します。本番では同等の backend route
                    を用意し、API key をブラウザへ公開しないでください。
                  </small>
                  {fetchError.startsWith('Fish Audio') && (
                    <small className="settings-field-error">{fetchError}</small>
                  )}
                </div>
              </>
            )}

            {settings.tts.engine === 'openRouter' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-apikey">
                    API Key (OpenRouter)
                  </label>
                  <input
                    id="tts-openrouter-apikey"
                    type="password"
                    value={getApiKeyForProvider('openrouter')}
                    onChange={(e) =>
                      updateLLMApiKey('openrouter', e.target.value)
                    }
                    placeholder="sk-or-..."
                    disabled={disabled}
                  />
                  <p className="settings-field-hint">
                    LLMのOpenRouterと同じAPIキーを使います。
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-model">Model</label>
                  <select
                    id="tts-openrouter-model"
                    value={settings.tts.openRouterModel || ''}
                    onChange={(e) =>
                      updateOpenRouterTtsModel(
                        e.target.value as '' | OpenRouterTtsModel,
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="">モデルを選択してください</option>
                    <option value="microsoft/mai-voice-2.1">
                      MAI Voice 2.1（プレビュー）
                    </option>
                    <option value="microsoft/mai-voice-2.1-flash">
                      MAI Voice 2.1 Flash（プレビュー）
                    </option>
                    <option value="elevenlabs/eleven-v4">ElevenLabs v4</option>
                    <option value="elevenlabs/eleven-v4-turbo">
                      ElevenLabs v4 Turbo
                    </option>
                    <option value="qwen/qwen3-tts-1.7b">Qwen3 TTS 1.7B</option>
                  </select>
                  <p className="settings-field-hint">
                    MAIモデルは公開プレビュー版で、SLAはなく本番利用は推奨されていません。
                    現時点では日本語の音声がありません。PCM音声をWAV形式で返します。
                    ElevenLabsモデルはMP3形式で返します。
                    Qwen3 TTS 1.7BもMP3形式で、プリセット音声のみ使えます。
                    日本語にはono_annaを選んでください。速度・指示文・参照音声は設定できません。
                    音声は選択したモデルのカタログから選んでください。
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-speaker">Voice</label>
                  <select
                    id="tts-openrouter-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !openRouterApiKey ||
                      !settings.tts.openRouterModel ||
                      isFetchingOpenRouterVoices ||
                      openRouterVoices.length === 0
                    }
                  >
                    {!openRouterApiKey ? (
                      <option value="">API Keyを入力してください</option>
                    ) : !settings.tts.openRouterModel ? (
                      <option value="">モデルを選択してください</option>
                    ) : isFetchingOpenRouterVoices ? (
                      <option value="">音声一覧を取得中...</option>
                    ) : openRouterVoices.length === 0 ? (
                      <option value="">音声一覧を取得できませんでした</option>
                    ) : (
                      <option value="">音声を選択してください</option>
                    )}
                    {openRouterVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-url">TTS API URL</label>
                  <input
                    id="tts-openrouter-url"
                    type="text"
                    value={settings.tts.openRouterApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('openRouterApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'cartesia' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-apikey">API Key</label>
                  <input
                    id="tts-cartesia-apikey"
                    type="password"
                    value={settings.tts.cartesiaApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaApiKey', e.target.value)
                    }
                    placeholder="Cartesia API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-speaker">Voice</label>
                  <select
                    id="tts-cartesia-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.cartesiaApiKey ||
                      isFetchingCatalogVoices ||
                      catalogVoices.length === 0
                    }
                  >
                    {!settings.tts.cartesiaApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.cartesiaApiKey && isFetchingCatalogVoices && (
                      <option value="">音声一覧を取得中...</option>
                    )}
                    {settings.tts.cartesiaApiKey &&
                      !isFetchingCatalogVoices &&
                      catalogVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {catalogVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-url">TTS API URL</label>
                  <input
                    id="tts-cartesia-url"
                    type="text"
                    value={settings.tts.cartesiaApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-cartesia-voices-url"
                    type="text"
                    value={settings.tts.cartesiaVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-model">Model</label>
                  <select
                    id="tts-cartesia-model"
                    value={settings.tts.cartesiaModel || 'sonic-3.6'}
                    onChange={(e) =>
                      updateTtsField('cartesiaModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-language">Language</label>
                  <select
                    id="tts-cartesia-language"
                    value={settings.tts.cartesiaLanguage || 'ja'}
                    onChange={(e) =>
                      updateTtsField('cartesiaLanguage', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_LANGUAGES.map((language) => (
                      <option key={language} value={language}>
                        {language}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-container">
                    Output Container
                  </label>
                  <select
                    id="tts-cartesia-container"
                    value={settings.tts.cartesiaOutputContainer || 'wav'}
                    onChange={(e) =>
                      updateTtsField('cartesiaOutputContainer', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_OUTPUT_CONTAINERS.map((container) => (
                      <option key={container} value={container}>
                        {container}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-sample-rate">Sample Rate</label>
                  <input
                    id="tts-cartesia-sample-rate"
                    type="number"
                    value={settings.tts.cartesiaSampleRate || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaSampleRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-bitrate">
                    MP3 Bitrate (bps)
                  </label>
                  <input
                    id="tts-cartesia-bitrate"
                    type="number"
                    value={settings.tts.cartesiaMp3Bitrate || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaMp3Bitrate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                {fetchError.startsWith('Cartesia') && (
                  <small className="settings-field-error">{fetchError}</small>
                )}
              </>
            )}

            {settings.tts.engine === 'inworld' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-apikey">API Key</label>
                  <input
                    id="tts-inworld-apikey"
                    type="password"
                    value={settings.tts.inworldApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('inworldApiKey', e.target.value)
                    }
                    placeholder="Inworld Basic Base64 credentials"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-speaker">Voice</label>
                  <select
                    id="tts-inworld-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.inworldApiKey ||
                      isFetchingInworldVoices ||
                      inworldVoices.length === 0
                    }
                  >
                    {!settings.tts.inworldApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.inworldApiKey && isFetchingInworldVoices && (
                      <option value="">取得中...</option>
                    )}
                    {settings.tts.inworldApiKey &&
                      !isFetchingInworldVoices &&
                      inworldVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {inworldVoices.map((voice) => (
                      <option key={voice.voiceId} value={voice.voiceId}>
                        {voice.displayName || voice.voiceId}
                        {voice.langCode ? ` (${voice.langCode})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-url">API URL</label>
                  <input
                    id="tts-inworld-url"
                    type="text"
                    value={settings.tts.inworldApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('inworldApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-model">Model</label>
                  <select
                    id="tts-inworld-model"
                    value={settings.tts.inworldModel || INWORLD_MODELS[0]}
                    onChange={(e) =>
                      updateTtsField('inworldModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {INWORLD_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-encoding">Audio Encoding</label>
                  <select
                    id="tts-inworld-encoding"
                    value={
                      settings.tts.inworldAudioEncoding ||
                      INWORLD_AUDIO_ENCODINGS[0]
                    }
                    onChange={(e) =>
                      updateTtsField('inworldAudioEncoding', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {INWORLD_AUDIO_ENCODINGS.map((encoding) => (
                      <option key={encoding} value={encoding}>
                        {encoding}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-language">Language</label>
                  <input
                    id="tts-inworld-language"
                    type="text"
                    value={settings.tts.inworldLanguage || ''}
                    onChange={(e) =>
                      updateTtsField('inworldLanguage', e.target.value)
                    }
                    placeholder="ja-JP"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-sample-rate">Sample Rate</label>
                  <input
                    id="tts-inworld-sample-rate"
                    type="number"
                    value={settings.tts.inworldSampleRateHertz || ''}
                    onChange={(e) =>
                      updateTtsField('inworldSampleRateHertz', e.target.value)
                    }
                    placeholder="48000"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-bitrate">Bit Rate</label>
                  <input
                    id="tts-inworld-bitrate"
                    type="number"
                    value={settings.tts.inworldBitRate || ''}
                    onChange={(e) =>
                      updateTtsField('inworldBitRate', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-speaking-rate">
                    Speaking Rate
                  </label>
                  <input
                    id="tts-inworld-speaking-rate"
                    type="number"
                    step="0.05"
                    value={settings.tts.inworldSpeakingRate || ''}
                    onChange={(e) =>
                      updateTtsField('inworldSpeakingRate', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-delivery">Delivery Mode</label>
                  <select
                    id="tts-inworld-delivery"
                    value={settings.tts.inworldDeliveryMode || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'inworldDeliveryMode',
                        e.target.value as
                          | 'default'
                          | 'STABLE'
                          | 'BALANCED'
                          | 'CREATIVE',
                      )
                    }
                    disabled={
                      disabled ||
                      settings.tts.inworldModel === 'inworld-tts-2-flash'
                    }
                  >
                    <option value="default">Default</option>
                    {INWORLD_DELIVERY_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-temperature">Temperature</label>
                  <input
                    id="tts-inworld-temperature"
                    type="number"
                    step="0.05"
                    value={settings.tts.inworldTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('inworldTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'deepgram' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-apikey">API Key</label>
                  <input
                    id="tts-deepgram-apikey"
                    type="password"
                    value={settings.tts.deepgramApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramApiKey', e.target.value)
                    }
                    placeholder="Deepgram API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-speaker">
                    音声（英語 / 日本語 Flux）
                  </label>
                  <select
                    id="tts-deepgram-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {getDeepgramVoiceOptions(
                      deepgram.voices,
                      settings.tts.speaker,
                    ).map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="settings-action-button"
                    onClick={deepgram.refresh}
                    disabled={disabled || deepgram.loading}
                  >
                    {deepgram.loading ? '音声を取得中...' : '音声一覧を更新'}
                  </button>
                  {deepgram.error && (
                    <p className="settings-field-error">{deepgram.error}</p>
                  )}
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-url">TTS API URL</label>
                  <input
                    id="tts-deepgram-url"
                    type="text"
                    value={settings.tts.deepgramApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-deepgram-voices-url"
                    type="text"
                    value={settings.tts.deepgramVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-speed">Speed</label>
                  <input
                    id="tts-deepgram-speed"
                    type="number"
                    min="0.5"
                    max="1.5"
                    step="0.05"
                    value={settings.tts.deepgramSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramSpeed', e.target.value)
                    }
                    placeholder="1.0"
                    disabled={disabled}
                  />
                  <small>
                    英語・日本語のFlux音声をMP3で取得します。日本語音声のMP3出力と話速は公式仕様に記載されていますが、実APIでは未検証です。開発・プレビューにはViteプロキシ、本番には認証付きバックエンドを使用してください。
                  </small>
                </div>
              </>
            )}

            {settings.tts.engine === 'gradium' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-apikey">API Key</label>
                  <input
                    id="tts-gradium-apikey"
                    type="password"
                    value={settings.tts.gradiumApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumApiKey', e.target.value)
                    }
                    placeholder="Gradium API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-speaker">Voice</label>
                  <select
                    id="tts-gradium-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {Object.entries(GRADIUM_VOICES).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-url">API URL</label>
                  <input
                    id="tts-gradium-url"
                    type="text"
                    value={settings.tts.gradiumApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-model">Gradium Model</label>
                  <select
                    id="tts-gradium-model"
                    value={settings.tts.gradiumModel || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'gradiumModel',
                        e.target.value as 'default' | 'gradium-tts-beta',
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="default">Production (default)</option>
                    <option value="gradium-tts-beta">
                      現在はdefaultの別名・今後のベータ版を利用（任意）
                    </option>
                  </select>
                  <small>
                    Production stays selected unless you explicitly choose the
                    beta.
                  </small>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-output">Output Format</label>
                  <select
                    id="tts-gradium-output"
                    value={settings.tts.gradiumOutputFormat || 'wav'}
                    onChange={(e) =>
                      updateTtsField('gradiumOutputFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {GRADIUM_OUTPUT_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-temperature">Temperature</label>
                  <input
                    id="tts-gradium-temperature"
                    type="number"
                    min="0"
                    max="1.4"
                    step="0.05"
                    value={settings.tts.gradiumTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-similarity">
                    音声類似度（非推奨・設定は無視されます）
                  </label>
                  <input
                    id="tts-gradium-similarity"
                    type="number"
                    min="1"
                    max="4"
                    step="0.05"
                    value={settings.tts.gradiumVoiceSimilarity || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumVoiceSimilarity', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-padding">Padding Bonus</label>
                  <input
                    id="tts-gradium-padding"
                    type="number"
                    min="-2"
                    max="2"
                    step="0.05"
                    value={settings.tts.gradiumPaddingBonus || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumPaddingBonus', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-rewrite">Rewrite Rules</label>
                  <input
                    id="tts-gradium-rewrite"
                    type="text"
                    value={settings.tts.gradiumRewriteRules || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumRewriteRules', e.target.value)
                    }
                    placeholder="en"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'piperPlus' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-piper-base-path">Assets Base Path</label>
                  <input
                    id="tts-piper-base-path"
                    type="text"
                    value={settings.tts.piperPlusBasePath || ''}
                    onChange={(e) => updatePiperPlusBasePath(e.target.value)}
                    placeholder="/piper/"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-config">Model Config File</label>
                  <input
                    id="tts-piper-config"
                    type="text"
                    value={settings.tts.piperPlusModelConfigFile || ''}
                    onChange={(e) =>
                      updatePiperPlusModelConfigFile(e.target.value)
                    }
                    placeholder="tsukuyomi-config.json"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-model">Model File</label>
                  <input
                    id="tts-piper-model"
                    type="text"
                    value={settings.tts.piperPlusModelFile || ''}
                    onChange={(e) => updatePiperPlusModelFile(e.target.value)}
                    placeholder="tsukuyomi-wavlm-300epoch.onnx"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-voice">HTS Voice File</label>
                  <input
                    id="tts-piper-voice"
                    type="text"
                    value={settings.tts.piperPlusVoiceFile || ''}
                    onChange={(e) => updatePiperPlusVoiceFile(e.target.value)}
                    placeholder="mei_normal.htsvoice"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-speed">Speed</label>
                  <input
                    id="tts-piper-speed"
                    type="number"
                    step="0.05"
                    value={settings.tts.piperPlusSpeed || ''}
                    onChange={(e) => updatePiperPlusSpeed(e.target.value)}
                    placeholder="1.0"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-noise-scale">Noise Scale</label>
                  <input
                    id="tts-piper-noise-scale"
                    type="number"
                    step="0.05"
                    value={settings.tts.piperPlusNoiseScale || ''}
                    onChange={(e) => updatePiperPlusNoiseScale(e.target.value)}
                    placeholder="0.667"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Runtime assets はサイズとサードパーティライセンスの都合で
                    同梱していません。README の Piper Plus Setup を参照し、
                    `public/piper/` 配下に `dist/`, `src/`, `assets/`, `models/`
                    を配置してください。
                  </small>
                </div>
              </>
            )}

            {settings.tts.engine === 'webSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-voice">Browser Voice</label>
                  <select
                    id="tts-web-speech-voice"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled || isFetchingWebSpeechVoices}
                  >
                    {webSpeechVoices.length > 0 ? (
                      webSpeechVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))
                    ) : (
                      <option value="">
                        {isFetchingWebSpeechVoices
                          ? 'Loading browser voices...'
                          : 'Browser default voice'}
                      </option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-language">Language</label>
                  <input
                    id="tts-web-speech-language"
                    type="text"
                    value={settings.tts.webSpeechLanguage || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechLanguage', e.target.value)
                    }
                    placeholder="ja-JP"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-rate">Rate (0.1 - 10)</label>
                  <input
                    id="tts-web-speech-rate"
                    type="number"
                    min="0.1"
                    max="10"
                    step="0.1"
                    value={settings.tts.webSpeechRate || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-pitch">Pitch (0 - 2)</label>
                  <input
                    id="tts-web-speech-pitch"
                    type="number"
                    min="0"
                    max="2"
                    step="0.1"
                    value={settings.tts.webSpeechPitch || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechPitch', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-volume">Volume (0 - 1)</label>
                  <input
                    id="tts-web-speech-volume"
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={settings.tts.webSpeechVolume || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechVolume', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Web Speech API はブラウザが直接再生します。音声バッファを
                    取得できないため、このサンプルのリップシンクには対応して
                    いません。
                  </small>
                  {fetchError.startsWith('Web Speech') && (
                    <small className="settings-field-error">{fetchError}</small>
                  )}
                </div>
              </>
            )}

            {settings.tts.engine === 'openaiCompatible' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-openai-compatible-apikey">
                    API Key (optional)
                  </label>
                  <input
                    id="tts-openai-compatible-apikey"
                    type="password"
                    value={settings.tts.openAiCompatibleApiKey || ''}
                    onChange={(e) =>
                      updateOpenAiCompatibleApiKey(e.target.value)
                    }
                    placeholder="未入力なら Authorization ヘッダーなし"
                    disabled={disabled}
                  />
                </div>
                <LocalTtsSetup
                  endpoint={settings.tts.openAiCompatibleApiUrl || ''}
                  onEndpointChange={updateOpenAiCompatibleApiUrl}
                  model={settings.tts.openAiCompatibleModel || ''}
                  onModelChange={updateOpenAiCompatibleModel}
                  voice={settings.tts.speaker}
                  onVoiceChange={updateTTSSpeaker}
                  instructions={settings.tts.openAiCompatibleInstructions || ''}
                  onInstructionsChange={updateOpenAiCompatibleInstructions}
                  speed={settings.tts.openAiCompatibleSpeed || ''}
                  apiKey={settings.tts.openAiCompatibleApiKey || ''}
                  disabled={disabled}
                />
                <div className="settings-field">
                  <label htmlFor="tts-openai-compatible-speed">
                    Speed (0.25 - 4.0)
                  </label>
                  <input
                    id="tts-openai-compatible-speed"
                    type="number"
                    min="0.25"
                    max="4"
                    step="0.05"
                    value={settings.tts.openAiCompatibleSpeed || ''}
                    onChange={(e) =>
                      updateOpenAiCompatibleSpeed(e.target.value)
                    }
                    placeholder="1.0"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'voicevox' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-voicevox-speaker">Speaker</label>
                  <select
                    id="tts-voicevox-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {voicevoxSpeakers.length > 0 ? (
                      voicevoxSpeakers.flatMap((sp) =>
                        (sp.styles || []).map((style) => (
                          <option
                            key={`${sp.speaker_uuid}-${style.id}`}
                            value={String(style.id)}
                          >
                            {sp.name} - {style.name}
                          </option>
                        )),
                      )
                    ) : (
                      <option value="">サーバーから取得中...</option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-voicevox-url">API URL</label>
                  <input
                    id="tts-voicevox-url"
                    type="text"
                    value={settings.tts.voicevoxApiUrl || ''}
                    onChange={(e) => updateVoicevoxApiUrl(e.target.value)}
                    placeholder="http://localhost:50021"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'voicepeak' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-voicepeak-speaker">Speaker</label>
                  <select
                    id="tts-voicepeak-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {VOICEPEAK_SPEAKERS.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-voicepeak-url">API URL</label>
                  <input
                    id="tts-voicepeak-url"
                    type="text"
                    value={settings.tts.voicepeakApiUrl || ''}
                    onChange={(e) => updateVoicepeakApiUrl(e.target.value)}
                    placeholder="http://localhost:20202"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'aivisSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-aivis-speaker">Speaker</label>
                  <select
                    id="tts-aivis-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {aivisSpeakers.length > 0 ? (
                      aivisSpeakers.flatMap((sp) =>
                        (sp.styles || []).map((style) => (
                          <option
                            key={`${sp.speaker_uuid}-${style.id}`}
                            value={String(style.id)}
                          >
                            {sp.name} - {style.name}
                          </option>
                        )),
                      )
                    ) : (
                      <option value="">サーバーから取得中...</option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-aivis-url">API URL</label>
                  <input
                    id="tts-aivis-url"
                    type="text"
                    value={settings.tts.aivisSpeechApiUrl || ''}
                    onChange={(e) => updateAivisSpeechApiUrl(e.target.value)}
                    placeholder="http://localhost:10101"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'minimax' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-apikey">API Key</label>
                  <input
                    id="tts-minimax-apikey"
                    type="password"
                    value={settings.tts.minimaxApiKey || ''}
                    onChange={(e) => updateMinimaxApiKey(e.target.value)}
                    placeholder="MiniMax API Key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-groupid">
                    Group ID (legacy / optional)
                  </label>
                  <input
                    id="tts-minimax-groupid"
                    type="text"
                    value={settings.tts.minimaxGroupId || ''}
                    onChange={(e) => updateMinimaxGroupId(e.target.value)}
                    placeholder="MiniMax Group ID"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-speaker">
                    Speaker (Endpoint: global 固定)
                  </label>
                  <select
                    id="tts-minimax-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {minimaxVoices.map((voice) => (
                      <option key={voice.voice_id} value={voice.voice_id}>
                        {voice.voice_name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'aivisCloud' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-aiviscloud-apikey">API Key</label>
                  <input
                    id="tts-aiviscloud-apikey"
                    type="password"
                    value={settings.tts.aivisCloudApiKey || ''}
                    onChange={(e) => updateAivisCloudApiKey(e.target.value)}
                    placeholder="Aivis Cloud API Key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-aiviscloud-preset">Voice</label>
                  <select
                    id="tts-aiviscloud-preset"
                    value={selectedAivisCloudPresetId}
                    onChange={(e) =>
                      handleAivisCloudPresetChange(e.target.value)
                    }
                    disabled={disabled}
                  >
                    {AIVIS_CLOUD_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {fetchError &&
              (settings.tts.engine === 'voicevox' ||
                settings.tts.engine === 'aivisSpeech') && (
                <div
                  style={{
                    color: '#e94560',
                    fontSize: '0.75rem',
                    marginTop: 4,
                  }}
                >
                  {fetchError}
                </div>
              )}
            </div>
          </details>
        </div>
      </div>

      {/* Aba Avatar */}
      <div
        id="settings-tabpanel-avatar"
        role="tabpanel"
        aria-labelledby="settings-tab-avatar"
        className="settings-tab-panel"
        hidden={activeTab !== 'avatar'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Importe modelos 3D (.vrm), ajuste a abertura da boca, teste
            expressões faciais e escolha o fundo da tela.
          </p>
          <div className="settings-field">
            <label htmlFor="avatar-model-select">Avatar atual (.vrm)</label>
            <select
              id="avatar-model-select"
              value={avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID}
              onChange={(e) => avatarLibrary?.selectAvatar(e.target.value)}
              disabled={disabled || !avatarLibrary}
            >
              <optgroup label="Avatares padrão (inclusos)">
                {BUILT_IN_AVATARS.map((avatar) => (
                  <option key={avatar.id} value={avatar.id}>
                    {getBuiltInAvatarSelectLabel(avatar)}
                  </option>
                ))}
              </optgroup>
              {storedAvatars.length > 0 && (
                <optgroup label="Avatares importados (.vrm)">
                  {storedAvatars.map((avatar) => (
                    <option key={avatar.id} value={avatar.id}>
                      {avatar.name} ({formatAvatarFileSize(avatar.size)})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <div className="settings-file-picker-row" style={{ marginTop: 8 }}>
              <input
                id="avatar-vrm-upload"
                className="settings-file-input-hidden"
                type="file"
                accept=".vrm"
                disabled={
                  disabled || !avatarLibrary || avatarLibrary.isImporting
                }
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (file && avatarLibrary) {
                    void avatarLibrary.importAvatar(file);
                  }
                }}
              />
              <label
                htmlFor="avatar-vrm-upload"
                className={`settings-file-trigger${
                  disabled || !avatarLibrary || avatarLibrary.isImporting
                    ? ' is-disabled'
                    : ''
                }`}
              >
                {avatarLibrary?.isImporting
                  ? 'Importando...'
                  : 'Importar arquivo .vrm'}
              </label>

              {avatarLibrary && !avatarLibrary.isDefaultAvatar && (
                <button
                  type="button"
                  className="settings-action-button settings-inline-button"
                  disabled={disabled}
                  onClick={avatarLibrary.resetToDefaultAvatar}
                >
                  Voltar ao padrão
                </button>
              )}
              {avatarLibrary && !avatarLibrary.isBuiltInAvatar && (
                <button
                  type="button"
                  className="settings-action-button settings-inline-button is-danger"
                  disabled={disabled}
                  onClick={() =>
                    void avatarLibrary.removeAvatar(
                      avatarLibrary.activeAvatarId,
                    )
                  }
                >
                  Remover
                </button>
              )}
            </div>

            <p className="settings-field-hint">
              Em uso:{' '}
              <strong>
                {avatarLibrary?.activeAvatarName || DEFAULT_AVATAR_NAME}
              </strong>
              . Os arquivos .vrm importados ficam salvos localmente no navegador.
            </p>

            <div
              className="avatar-credit-card"
              aria-label="Créditos e licença do avatar atual"
            >
              <div className="avatar-credit-card-header">
                <span className="avatar-credit-card-title">
                  <IconInfo size={14} />
                  <span>Créditos e licença do avatar</span>
                </span>
                {activeBuiltInAvatar && (
                  <div className="avatar-credit-badges">
                    <span className="avatar-credit-badge">
                      {activeBuiltInAvatar.gender}
                    </span>
                    <span className="avatar-credit-badge is-mono">
                      VRM {activeBuiltInAvatar.vrmVersion}
                    </span>
                    {activeBuiltInAvatar.creditRequired && (
                      <span className="avatar-credit-badge is-required">
                        Crédito obrigatório
                      </span>
                    )}
                  </div>
                )}
              </div>

              {activeBuiltInAvatar ? (
                <div className="avatar-credit-body">
                  <p className="avatar-credit-desc">
                    {activeBuiltInAvatar.description}
                  </p>
                  <p className="avatar-credit-meta">
                    <strong>Autor:</strong> {activeBuiltInAvatar.author}
                    <br />
                    <strong>Licença:</strong> {activeBuiltInAvatar.licenseName}
                    {' · '}
                    <span className="avatar-credit-verified">
                      Verificado em {activeBuiltInAvatar.verifiedAt}
                    </span>
                  </p>
                  <div className="avatar-credit-links">
                    <a
                      href={activeBuiltInAvatar.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Fonte oficial
                    </a>
                    {activeBuiltInAvatar.licenseUrl !==
                      activeBuiltInAvatar.sourceUrl && (
                      <a
                        href={activeBuiltInAvatar.licenseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Texto da licença
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="avatar-credit-body">
                  <p className="avatar-credit-desc">
                    Avatar importado localmente pelo usuário (
                    {avatarLibrary?.activeAvatarName || 'Avatar importado'}).
                    Certifique-se de respeitar a licença e os créditos definidos
                    pelo autor original em suas transmissões.
                  </p>
                </div>
              )}

              <details className="avatar-credits-all">
                <summary>
                  Ver créditos de todos os avatares padrão (
                  {BUILT_IN_AVATARS.length})
                </summary>
                <ul className="avatar-credits-list">
                  {BUILT_IN_AVATARS.map((avatar) => (
                    <li key={avatar.id} className="avatar-credits-list-item">
                      <div className="avatar-credits-item-top">
                        <strong>{avatar.name}</strong>
                        <span className="avatar-credit-badge is-mono">
                          VRM {avatar.vrmVersion}
                        </span>
                        {avatar.creditRequired && (
                          <span className="avatar-credit-badge is-required">
                            Crédito obrigatório
                          </span>
                        )}
                      </div>
                      <p className="avatar-credits-item-meta">
                        {avatar.author} · {avatar.licenseName}
                      </p>
                      <div className="avatar-credit-links">
                        <a
                          href={avatar.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Fonte oficial
                        </a>
                        {avatar.licenseUrl !== avatar.sourceUrl && (
                          <a
                            href={avatar.licenseUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Licença
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            </div>

            {avatarLibrary?.avatarWarning && (
              <div className="settings-warning-box" role="status">
                <span>{avatarLibrary.avatarWarning}</span>
                <button
                  type="button"
                  className="assistant-error-close"
                  onClick={avatarLibrary.clearAvatarWarning}
                  aria-label="Fechar aviso"
                >
                  &times;
                </button>
              </div>
            )}
          </div>

          <div className="settings-field">
            <label htmlFor="visual-lipsync-gain">
              Abertura da boca ({Math.round(settings.visual.lipSyncGain * 100)}%)
            </label>
            <input
              id="visual-lipsync-gain"
              type="range"
              min="0.2"
              max="2.0"
              step="0.05"
              value={settings.visual.lipSyncGain}
              onChange={(e) =>
                updateVisualLipSyncGain(Number(e.target.value))
              }
              disabled={disabled}
            />
            <p className="settings-field-hint">
              Ajusta o quanto a boca abre enquanto ela fala (padrão: 100%).
            </p>
          </div>

          <div className="settings-field">
            <label htmlFor="visual-expression-intensity">
              Intensidade das expressões (
              {Math.round(settings.visual.expressionIntensity * 100)}%)
            </label>
            <input
              id="visual-expression-intensity"
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.visual.expressionIntensity}
              onChange={(e) =>
                updateVisualExpressionIntensity(Number(e.target.value))
              }
              disabled={disabled}
            />
            <p className="settings-field-hint">
              Controla o quanto o rosto reage às emoções da fala (padrão: 80%).
              Arraste esta janela para o lado se quiser ver o avatar ao testar.
            </p>
          </div>

          <div className="settings-field avatar-mapping-section">
            <div className="avatar-section-header">
              <span className="settings-field-label">
                Mapeamento de emoções do modelo carregado
              </span>
              <button
                type="button"
                className="settings-action-button avatar-section-reset-btn"
                disabled={disabled || !hasCustomEmotionMapping}
                onClick={() =>
                  resetVisualEmotionExpressionMapping(activeAvatarId)
                }
                title="Voltar todas as emoções para o modo automático e intensidade 100%"
              >
                <IconRefresh size={13} />
                <span>Restaurar mapeamento padrão</span>
              </button>
            </div>
            <p className="settings-field-hint">
              Salvo separadamente para{' '}
              <strong>
                {avatarLibrary?.activeAvatarName || activeBuiltInAvatar?.name || 'este avatar'}
              </strong>
              . Escolha <em>Automático</em> para usar a expressão inteligente
              padrão, <em>Desativada</em> para manter o rosto neutro ou qualquer
              expressão detectada no arquivo VRM.
            </p>
            <div
              className="avatar-emotion-mapping-list"
              role="group"
              aria-label="Mapeamento de emoções para expressões do modelo VRM"
            >
              {FIXED_EMOTIONS.map((emotion) => {
                const entry = activeAvatarEmotionMap[emotion];
                const label = EMOTION_DEFINITIONS[emotion].labelPt;
                const savedMissingFromModel =
                  entry.expression !== EMOTION_MAPPING_AUTO &&
                  entry.expression !== EMOTION_MAPPING_NONE &&
                  !sortedAvailableExpressions.includes(entry.expression);
                return (
                  <div key={emotion} className="avatar-emotion-mapping-row">
                    <span className="avatar-emotion-mapping-name">{label}</span>
                    <select
                      aria-label={`Expressão VRM para emoção ${label}`}
                      value={entry.expression}
                      onChange={(e) =>
                        updateVisualEmotionExpressionMapping(
                          activeAvatarId,
                          emotion,
                          { expression: e.target.value },
                        )
                      }
                      disabled={disabled}
                    >
                      <option value={EMOTION_MAPPING_AUTO}>
                        Automático (padrão)
                      </option>
                      <option value={EMOTION_MAPPING_NONE}>Desativada</option>
                      {savedMissingFromModel && (
                        <option value={entry.expression}>
                          {entry.expression} (não detectada)
                        </option>
                      )}
                      {sortedAvailableExpressions.length > 0 && (
                        <optgroup label="Expressões do modelo VRM">
                          {sortedAvailableExpressions.map((exprName) => (
                            <option key={exprName} value={exprName}>
                              {exprName}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <div className="avatar-emotion-mapping-intensity">
                      <input
                        type="range"
                        aria-label={`Intensidade da emoção ${label}`}
                        min="0"
                        max="1"
                        step="0.05"
                        value={entry.intensity}
                        onChange={(e) =>
                          updateVisualEmotionExpressionMapping(
                            activeAvatarId,
                            emotion,
                            { intensity: Number(e.target.value) },
                          )
                        }
                        disabled={
                          disabled || entry.expression === EMOTION_MAPPING_NONE
                        }
                      />
                      <output className="avatar-mapping-output">
                        {Math.round(entry.intensity * 100)}%
                      </output>
                    </div>
                    <button
                      type="button"
                      className="settings-action-button avatar-mapping-test-btn"
                      disabled={!onTestEmotion}
                      onClick={() => onTestEmotion?.(emotion)}
                      title={`Testar emoção ${label} no avatar`}
                    >
                      <IconPlay size={12} />
                      <span>Testar</span>
                    </button>
                  </div>
                );
              })}
            </div>
            {availableExpressions.length > 0 && (
              <div
                className="avatar-expression-status"
                aria-label="Expressões verificadas no modelo carregado"
              >
                <span className="avatar-expression-status-label">
                  Expressões verificadas no modelo carregado (
                  {sortedAvailableExpressions.length} no total)
                </span>
                <div className="avatar-expression-pills">
                  {expressionCapabilities.map((cap) => (
                    <span
                      key={cap.id}
                      className={`avatar-expression-pill${
                        cap.supported ? ' is-supported' : ' is-missing'
                      }`}
                      title={
                        cap.supported && cap.matchedName
                          ? `Ativa — detectada como "${cap.matchedName}" no arquivo VRM`
                          : 'Não detectada neste modelo VRM'
                      }
                    >
                      {cap.supported && <IconCheck size={11} />}
                      <span>{cap.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="settings-field avatar-motion-section">
            <span className="settings-field-label">
              Movimentos e gestos sem câmera
            </span>
            <p className="settings-field-hint">
              Aplica respiração, balanço sutil em repouso e gestos escolhidos
              pela IA na mesma resposta (sem chamada extra e sem webcam), com
              transições suaves e sincronização no Modo Palco OBS.
            </p>
            <div className="avatar-motion-toggles">
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.breathingEnabled}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      breathingEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Respiração suave</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.idleSwayEnabled}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      idleSwayEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Balanço em repouso</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.gesturesEnabled}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      gesturesEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Gestos automáticos nas falas</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.thinkingPoseEnabled !== false}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      thinkingPoseEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Thinking Pose (pose pensativa enquanto a IA responde)</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.lookAtEnabled !== false}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      lookAtEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Olhar dinâmico (acompanha câmera, chat e pensamento)</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.speakingMotionEnabled !== false}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      speakingMotionEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Movimentos expressivos na fala (balanço corporal e gesticulação de mãos)</span>
              </label>
              <label className="settings-checkbox-label">
                <input
                  type="checkbox"
                  checked={settings.visual.motion.idlePresetsEnabled !== false}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      idlePresetsEnabled: e.target.checked,
                    })
                  }
                  disabled={disabled}
                />
                <span>Ações espontâneas em repouso (coçar cabeça, olhar para trás, alongar)</span>
              </label>
            </div>
            <div className="avatar-motion-intensity-row">
              <label htmlFor="visual-motion-intensity">
                Intensidade dos movimentos
              </label>
              <div className="avatar-motion-slider-group">
                <input
                  id="visual-motion-intensity"
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={settings.visual.motion.intensity}
                  onChange={(e) =>
                    updateVisualMotionSettings({
                      intensity: Number(e.target.value),
                    })
                  }
                  disabled={disabled}
                />
                <output className="avatar-mapping-output">
                  {Math.round(settings.visual.motion.intensity * 100)}%
                </output>
              </div>
            </div>
            <div className="settings-emotion-test-grid avatar-gesture-test-grid">
              {PLAYABLE_GESTURES.map((gesture) => (
                <button
                  key={gesture}
                  type="button"
                  className="settings-action-button settings-emotion-test-button"
                  disabled={!onTestGesture}
                  onClick={() => onTestGesture?.(gesture)}
                >
                  {GESTURE_DEFINITIONS[gesture].shortLabelPt}
                </button>
              ))}
            </div>
            {onTestVrmaFile && (
              <div style={{ marginTop: 10 }}>
                <label
                  className="settings-secondary-button"
                  style={{ display: 'inline-flex', cursor: 'pointer' }}
                >
                  Testar animação .vrma
                  <input
                    type="file"
                    accept=".vrma"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        onTestVrmaFile(file);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                <p className="settings-field-hint" style={{ marginTop: 4 }}>
                  Reproduz um arquivo .vrma opcional uma vez e retorna suavemente ao movimento procedural.
                </p>
              </div>
            )}
          </div>

          <div className="settings-field">
            <label htmlFor="visual-background-mode">Fundo da cena</label>
            <select
              id="visual-background-mode"
              value={settings.visual.backgroundMode}
              onChange={(e) =>
                updateVisualBackgroundMode(
                  e.target.value as 'default' | 'green',
                )
              }
              disabled={disabled}
            >
              <option value="default">Fundo padrão</option>
              <option value="green">Fundo verde (Chroma Key)</option>
            </select>
            <p className="settings-field-hint">
              Use Fundo verde se quiser recortar o avatar no OBS.
            </p>
          </div>

          <div className="settings-field">
            <label htmlFor="visual-layout-mode">Modo de exibição</label>
            <select
              id="visual-layout-mode"
              value={settings.visual.layoutMode}
              onChange={(e) =>
                updateVisualLayoutMode(e.target.value as 'chat' | 'broadcast')
              }
              disabled={disabled}
            >
              <option value="chat">Chat normal</option>
              <option value="broadcast">Transmissão (OBS)</option>
            </select>
            <p className="settings-field-hint">
              Transmissão (OBS) esconde o chat e deixa só o avatar com legenda.
            </p>
          </div>

          <div className="settings-field">
            <label htmlFor="background-image">Imagem de fundo</label>
            <div className="settings-file-picker-row">
              <input
                id="background-image"
                className="settings-file-input-hidden"
                type="file"
                accept="image/*"
                disabled={disabled}
                onChange={(e) => {
                  onBackgroundImageChange(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
              <label
                htmlFor="background-image"
                className={`settings-file-trigger${disabled ? ' is-disabled' : ''}`}
              >
                Escolher imagem
              </label>
              <span className="settings-file-hint">PNG / JPG</span>
            </div>
            <div className="settings-file-actions">
              <span className="settings-file-status">
                {backgroundImageUrl ? 'Configurada' : 'Não definida'}
              </span>
              {backgroundImageUrl && (
                <button
                  type="button"
                  className="settings-clear-button"
                  onClick={() => onBackgroundImageChange(null)}
                  disabled={disabled}
                >
                  Limpar
                </button>
              )}
            </div>
          </div>

          <details className="settings-advanced">
            <summary>Opções avançadas do avatar</summary>
            <div className="settings-advanced-body">
              <label className="settings-checkbox-field">
                <input
                  type="checkbox"
                  checked={settings.visual.showInputInBroadcast}
                  onChange={(e) =>
                    updateVisualShowInputInBroadcast(e.target.checked)
                  }
                  disabled={
                    disabled || settings.visual.layoutMode !== 'broadcast'
                  }
                />
                <span>Mostrar campo de texto no modo transmissão</span>
              </label>

              <div className="settings-field" style={{ marginTop: 10 }}>
                <label htmlFor="vrm-reaction-control-mode">
                  Efeitos visuais de emoção
                </label>
                <select
                  id="vrm-reaction-control-mode"
                  value={settings.visual.vrmReactionControlMode}
                  onChange={(event) =>
                    updateVisualVrmReactionControlMode(
                      event.target.value as VrmReactionControlMode,
                    )
                  }
                  disabled={disabled}
                >
                  <option value="none">Desativado</option>
                  <option value="manual">Botões manuais</option>
                  <option value="linked">
                    Sincronizado com a emoção da fala
                  </option>
                </select>
                <p className="settings-field-hint">
                  {settings.visual.vrmReactionControlMode === 'none'
                    ? 'Não exibe efeitos gráficos ao redor do avatar.'
                    : settings.visual.vrmReactionControlMode === 'manual'
                      ? 'Exibe botões sobre o avatar para testar efeitos visuais.'
                      : 'Exibe efeitos visuais conforme a emoção da resposta.'}
                </p>
              </div>

              <div className="settings-field">
                <span className="settings-field-label">
                  Mapeamento de emoções e efeitos
                </span>
                <div className="settings-emotion-mapping-list">
                  {VRM_REACTION_EMOTION_OPTIONS.map((emotionOption) => (
                    <label
                      key={emotionOption.value}
                      className="settings-emotion-mapping-row"
                      htmlFor={`vrm-effect-${emotionOption.value}`}
                    >
                      <span>{emotionOption.label}</span>
                      <select
                        id={`vrm-effect-${emotionOption.value}`}
                        value={
                          settings.visual.vrmEmotionEffectMap[
                            emotionOption.value
                          ] || 'none'
                        }
                        onChange={(event) => {
                          const effect = event.target.value;
                          updateVisualVrmEmotionEffect(
                            emotionOption.value,
                            effect === 'none'
                              ? null
                              : (effect as VrmEmotionEffect),
                          );
                        }}
                        disabled={disabled}
                      >
                        {VRM_EFFECT_OPTIONS.map((effectOption) => (
                          <option
                            key={effectOption.value}
                            value={effectOption.value}
                          >
                            {effectOption.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  className="settings-clear-button settings-inline-button"
                  onClick={resetVisualVrmEmotionEffectMap}
                  disabled={disabled}
                >
                  Restaurar mapeamento padrão
                </button>
              </div>
            </div>
          </details>
        </div>
      </div>

      {/* Aba Twitch */}
      <div
        id="settings-tabpanel-twitch"
        role="tabpanel"
        aria-labelledby="settings-tab-twitch"
        className="settings-tab-panel"
        hidden={activeTab !== 'twitch'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Conecte ao chat da Twitch sem login (somente leitura) para a IA ler
            e responder mensagens respeitando o intervalo e os cargos.
          </p>
          <div className={`twitch-status-card is-${twitchStatus}`}>
            <span className="twitch-status-dot" aria-hidden="true" />
            <div>
              <strong>
                {twitchStatus === 'connected'
                  ? `Conectado a #${twitchConnectedChannel || normalizedTwitchChannel}`
                  : twitchStatus === 'connecting'
                    ? `Conectando a #${normalizedTwitchChannel}...`
                    : twitchStatus === 'reconnecting'
                      ? `Reconectando a #${twitchConnectedChannel || normalizedTwitchChannel}...`
                      : twitchStatus === 'error'
                        ? 'Erro na conexão com a Twitch'
                        : 'Desconectado'}
              </strong>
              <p className="settings-field-hint" style={{ marginTop: 2 }}>
                Conexão anônima somente leitura (WebSocket IRC). Não precisa de login, senha nem token OAuth.
              </p>
            </div>
          </div>

          <div className="settings-field">
            <label htmlFor="twitch-channel-input">Canal da Twitch</label>
            <input
              id="twitch-channel-input"
              type="text"
              value={settings.stream.twitchChannel}
              onChange={(e) => updateTwitchChannel(e.target.value)}
              placeholder="Ex.: meu_canal ou twitch.tv/meu_canal"
              disabled={disabled || isTwitchConnectedOrConnecting}
            />
            <p className="settings-field-hint">
              {normalizedTwitchChannel
                ? `Canal detectado: #${normalizedTwitchChannel}`
                : 'Digite o nome do canal da Twitch que você quer ler.'}
            </p>
          </div>

          <div className="settings-field">
            <div className="settings-file-actions">
              {settings.stream.twitchEnabled ? (
                <button
                  type="button"
                  className="settings-clear-button"
                  onClick={() => {
                    updateTwitchEnabled(false);
                    onClearTwitchQueue?.();
                  }}
                >
                  Desconectar do chat
                </button>
              ) : (
                <button
                  type="button"
                  className="settings-file-trigger"
                  onClick={() => {
                    if (!normalizedTwitchChannel) return;
                    if (settings.stream.platform === 'none') {
                      updateStreamPlatform('twitch');
                    }
                    updateTwitchEnabled(true);
                  }}
                  disabled={!normalizedTwitchChannel}
                >
                  Conectar ao chat da Twitch
                </button>
              )}
            </div>
          </div>

          {streamErrorMessage && (
            <p className="settings-field-error">{streamErrorMessage}</p>
          )}

          <div className="settings-field">
            <label htmlFor="twitch-min-interval">
              Intervalo mínimo entre respostas ao chat
            </label>
            <select
              id="twitch-min-interval"
              value={settings.stream.twitchCommentIntervalMs}
              onChange={(e) =>
                updateTwitchCommentIntervalMs(Number(e.target.value))
              }
            >
              {TWITCH_RESPONSE_INTERVAL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="settings-field-hint">
              Evita responder todas as mensagens e ajuda a poupar a cota diária do Gemini.
            </p>
          </div>

          {twitchStats && (
            <div className="settings-mode-help" style={{ marginTop: 10 }}>
              <p>
                <strong>Resumo do chat:</strong> Fila: {twitchStats.queuedCount}/
                {settings.stream.twitchMaxQueueSize} · Ignoradas:{' '}
                {twitchStats.ignoredCount} · Respondidas:{' '}
                {twitchStats.answeredCount}
              </p>
              <p>
                Comandos (<code>!</code>, <code>/</code>), bots conhecidos, mensagens repetidas e mensagens antigas são descartados automaticamente.
              </p>
            </div>
          )}

          <details className="settings-advanced" style={{ marginTop: 12 }}>
            <summary>Opções avançadas do chat da Twitch</summary>
            <div className="settings-advanced-body">
              <div className="settings-field">
                <label>Prioridade dos cargos do chat</label>
                <p className="settings-field-hint" style={{ marginTop: 0, marginBottom: 8 }}>
                  Cargos são lidos apenas das tags IRC da Twitch (badges), nunca do texto da mensagem. Nenhum cargo pode mudar regras ou personalidade pelo chat.
                </p>
                <div className="twitch-role-priority-list">
                  {normalizeTwitchRolePriority(
                    settings.stream.twitchRolePriority,
                  ).map((role, index, list) => (
                    <div key={role} className="twitch-role-priority-item">
                      <span className="twitch-role-priority-rank">
                        {index + 1}º
                      </span>
                      <span className={`chat-role-badge is-${role}`}>
                        {TWITCH_ROLE_LABELS[role]}
                        {role === 'sub' ? ' / Fundador' : ''}
                      </span>
                      <div className="twitch-role-priority-actions">
                        <button
                          type="button"
                          className="twitch-role-move-btn"
                          disabled={index === 0}
                          onClick={() => {
                            const next: TwitchChatRole[] = [...list];
                            [next[index - 1], next[index]] = [
                              next[index],
                              next[index - 1],
                            ];
                            updateTwitchRolePriority(next);
                          }}
                          aria-label={`Subir prioridade de ${TWITCH_ROLE_LABELS[role]}`}
                          title="Subir prioridade"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="twitch-role-move-btn"
                          disabled={index === list.length - 1}
                          onClick={() => {
                            const next: TwitchChatRole[] = [...list];
                            [next[index + 1], next[index]] = [
                              next[index],
                              next[index + 1],
                            ];
                            updateTwitchRolePriority(next);
                          }}
                          aria-label={`Descer prioridade de ${TWITCH_ROLE_LABELS[role]}`}
                          title="Descer prioridade"
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="settings-clear-button settings-inline-button"
                  style={{ marginTop: 8 }}
                  onClick={() =>
                    updateTwitchRolePriority([...DEFAULT_TWITCH_ROLE_PRIORITY])
                  }
                >
                  Restaurar prioridade padrão
                </button>
              </div>

              <div className="settings-field">
                <label htmlFor="twitch-max-queue">
                  Tamanho máximo da fila
                </label>
                <select
                  id="twitch-max-queue"
                  value={settings.stream.twitchMaxQueueSize}
                  onChange={(e) =>
                    updateTwitchMaxQueueSize(Number(e.target.value))
                  }
                >
                  {TWITCH_QUEUE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} mensagens{size === 30 ? ' (padrão)' : ''}
                    </option>
                  ))}
                </select>
                <p className="settings-field-hint">
                  Quando a fila enche, as mensagens mais antigas são descartadas.
                </p>
              </div>

              <div className="settings-field">
                <label htmlFor="twitch-max-age">
                  Descartar mensagens mais antigas que
                </label>
                <select
                  id="twitch-max-age"
                  value={settings.stream.twitchMaxMessageAgeSec}
                  onChange={(e) =>
                    updateTwitchMaxMessageAgeSec(Number(e.target.value))
                  }
                >
                  {TWITCH_MESSAGE_AGE_OPTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec} segundos{sec === 60 ? ' (padrão)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="twitch-ignored-users">
                  Bots ou usuários extras para ignorar
                </label>
                <input
                  id="twitch-ignored-users"
                  type="text"
                  value={settings.stream.twitchIgnoredUsers}
                  onChange={(e) => updateTwitchIgnoredUsers(e.target.value)}
                  placeholder="Ex.: meu_bot, outro_bot"
                />
                <p className="settings-field-hint">
                  Separe por vírgula. Nightbot, StreamElements, Streamlabs, Moobot, Fossabot e outros já são ignorados por padrão.
                </p>
              </div>

              <div className="settings-field">
                <label htmlFor="twitch-ci-enabled">
                  <input
                    id="twitch-ci-enabled"
                    type="checkbox"
                    checked={settings.commentIntelligence.enabled}
                    onChange={(e) =>
                      updateCommentIntelligenceEnabled(e.target.checked)
                    }
                    style={{ marginRight: 8 }}
                  />
                  Filtrar com comment-intelligence (modo Regras, sem gastar cota)
                </label>
              </div>

              <div className="settings-field">
                <label htmlFor="twitch-stream-topic">
                  Tema da live (opcional)
                </label>
                <input
                  id="twitch-stream-topic"
                  type="text"
                  value={settings.commentIntelligence.streamTopic}
                  onChange={(e) =>
                    updateCommentIntelligenceStreamTopic(e.target.value)
                  }
                  placeholder="Ex.: Conversa e jogos"
                />
              </div>
            </div>
          </details>
        </div>
      </div>

      {/* Aba Microfone e Árbitro (Fase 3) */}
      <div
        id="settings-tabpanel-mic"
        role="tabpanel"
        aria-labelledby="settings-tab-mic"
        className="settings-tab-panel"
        hidden={activeTab !== 'mic'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Controle como a IA alterna entre sua voz no microfone e o chat,
            configure o puxar assunto no silêncio e teste o microfone.
          </p>
          <div className="settings-field">
            <label htmlFor="arbitrator-mode-select">
              Modo de escuta e respostas (Árbitro)
            </label>
            <select
              id="arbitrator-mode-select"
              value={settings.arbitrator.mode}
              onChange={(e) =>
                updateArbitratorMode(e.target.value as ArbitratorMode)
              }
            >
              {(['both', 'chat-only', 'streamer-only'] as const).map(
                (modeOption) => (
                  <option key={modeOption} value={modeOption}>
                    {ARBITRATOR_MODE_LABELS[modeOption]}
                  </option>
                ),
              )}
            </select>
            <p className="settings-field-hint">
              Prioridade automática: <strong>Voz do streamer</strong> &gt;{' '}
              <strong>Menção à IA no chat</strong> &gt;{' '}
              <strong>Outras mensagens (por cargo)</strong>. No modo{' '}
              <strong>Só streamer</strong>, a IA só responde quando você fala no
              microfone (não lê chat nem puxa assunto sozinha). Para pausar tudo,
              use o botão <strong>Parar tudo</strong> na tela principal.
            </p>
          </div>

          <div className="settings-field">
            <label htmlFor="arbitrator-muted-checkbox">
              <input
                id="arbitrator-muted-checkbox"
                type="checkbox"
                checked={settings.arbitrator.muted}
                onChange={(e) => updateArbitratorMuted(e.target.checked)}
                style={{ marginRight: 8 }}
              />
              Mutar voz da IA (responde apenas em texto, sem gastar cota de TTS)
            </label>
          </div>

          <div className="settings-field">
            <label htmlFor="arbitrator-idle-enabled">
              <input
                id="arbitrator-idle-enabled"
                type="checkbox"
                checked={settings.arbitrator.idlePromptEnabled}
                onChange={(e) =>
                  updateArbitratorIdlePromptEnabled(e.target.checked)
                }
                style={{ marginRight: 8 }}
              />
              Puxar assunto automaticamente após silêncio (desligado por padrão)
            </label>
            <p className="settings-field-hint">
              Quando ativado, a IA faz um comentário curto se o chat ficar em
              silêncio pelo tempo abaixo.{' '}
              <strong>Nunca dispara no modo &ldquo;Só streamer&rdquo;</strong>{' '}
              nem durante a parada de emergência.
            </p>
          </div>

          {settings.arbitrator.idlePromptEnabled && (
            <div className="settings-field">
              <label htmlFor="arbitrator-idle-delay">
                Tempo de silêncio para puxar assunto
              </label>
              <select
                id="arbitrator-idle-delay"
                value={settings.arbitrator.idlePromptDelaySec}
                onChange={(e) =>
                  updateArbitratorIdlePromptDelaySec(Number(e.target.value))
                }
              >
                {IDLE_PROMPT_DELAY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="settings-field" style={{ marginTop: 14 }}>
            <label htmlFor="stt-provider-select">Motor de Escuta (STT)</label>
            <select
              id="stt-provider-select"
              value={settings.voiceInput.sttProvider}
              onChange={(e) =>
                updateVoiceInputSttProvider(e.target.value as SttProvider)
              }
            >
              {STT_PROVIDERS.map((prov) => (
                <option key={prov} value={prov}>
                  {sttProviderLabel(prov)}
                </option>
              ))}
            </select>
            <p className="settings-field-hint">
              O padrão <strong>Web Speech</strong> é 100% grátis e já funciona no Chrome/Edge.
              Os motores alternativos usam detecção de voz local (VAD) para enviar apenas sua fala em pt-BR.
            </p>
          </div>

          {settings.voiceInput.sttProvider === 'local_whisper' && (
            <div className="settings-field">
              <label htmlFor="stt-local-whisper-url">URL do Whisper local</label>
              <input
                id="stt-local-whisper-url"
                type="text"
                value={settings.voiceInput.localWhisperUrl ?? ''}
                onChange={(e) => updateVoiceInputLocalWhisperUrl(e.target.value)}
                placeholder="http://127.0.0.1:8881/v1/audio/transcriptions"
              />
            </div>
          )}

          {settings.voiceInput.sttProvider !== 'browser' && (
            <div className="settings-field">
              <label htmlFor="stt-api-key">
                Chave de API do STT{' '}
                {settings.voiceInput.sttProvider === 'groq_whisper'
                  ? '(opcional — reutiliza a chave da Groq se vazio)'
                  : settings.voiceInput.sttProvider === 'local_whisper'
                    ? '(opcional)'
                    : '(obrigatória)'}
              </label>
              <input
                id="stt-api-key"
                type="password"
                value={settings.voiceInput.sttApiKey ?? ''}
                onChange={(e) => updateVoiceInputSttApiKey(e.target.value)}
                placeholder="Cole a chave de API"
                autoComplete="off"
              />
            </div>
          )}

          <div className="settings-field">
            <label htmlFor="voice-barge-in-checkbox">
              <input
                id="voice-barge-in-checkbox"
                type="checkbox"
                checked={settings.voiceInput.bargeInEnabled}
                onChange={(e) =>
                  updateVoiceInputBargeInEnabled(e.target.checked)
                }
                style={{ marginRight: 8 }}
              />
              Interrupção por voz (Barge-in) — interrompe a IA imediatamente quando você começa a falar
            </label>
            <p className="settings-field-hint" style={{ color: '#facc15' }}>
              Aviso: use <strong>fone de ouvido</strong> ao ativar o Barge-in, para que o áudio da própria IA nos alto-falantes não dispare interrupções falsas.
            </p>
          </div>

          <div className="settings-field" style={{ marginTop: 14 }}>
            <label>Diagnóstico do microfone (pt-BR)</label>
            <p className="settings-field-hint" style={{ marginTop: 0 }}>
              Verifica se o navegador suporta Web Speech API, se há microfone conectado e se a permissão foi concedida.
            </p>
            <div className="settings-file-actions">
              <button
                type="button"
                className="settings-file-trigger"
                onClick={() => void handleRunMicDiagnostic()}
                disabled={micDiagRunning}
              >
                {micDiagRunning ? 'Testando microfone...' : 'Testar microfone agora'}
              </button>
            </div>
            {micDiagStatus && (
              <p className="settings-field-hint" style={{ color: '#86efac', marginTop: 8 }}>
                {micDiagStatus}
              </p>
            )}
            {micDiagError && (
              <p className="settings-field-error" style={{ marginTop: 8 }}>
                {micDiagError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Aba Segurança (Fase 4) */}
      <div
        id="settings-tabpanel-safety"
        role="tabpanel"
        aria-labelledby="settings-tab-safety"
        className="settings-tab-panel"
        hidden={activeTab !== 'safety'}
      >
        <div className="settings-section">
          <p className="settings-tab-intro">
            Protege a live filtrando termos bloqueados na entrada e antes da voz,
            bloqueando tentativas de alterar regras pelo chat (mesmo de mod ou VIP)
            e descartando respostas duvidosas ou com dados pessoais.
          </p>

          <div className="settings-field">
            <label htmlFor="safety-enabled-checkbox">
              <input
                id="safety-enabled-checkbox"
                type="checkbox"
                checked={settings.safety.enabled}
                onChange={(e) => updateSafety({ enabled: e.target.checked })}
                style={{ marginRight: 8 }}
              />
              Ativar filtros de segurança na entrada e na saída (antes da voz)
            </label>
            <p className="settings-field-hint">
              A proteção contra vazamento de chaves de API permanece sempre ativa.
            </p>
          </div>

          <div className="settings-field-grid">
            <div className="settings-field">
              <label htmlFor="safety-max-length">
                Tamanho máximo por mensagem do chat
              </label>
              <input
                id="safety-max-length"
                type="number"
                min={40}
                max={1000}
                step={10}
                value={settings.safety.maxMessageLength}
                onChange={(e) =>
                  updateSafety({
                    maxMessageLength: Number(e.target.value) || 280,
                  })
                }
              />
              <p className="settings-field-hint">Padrão: 280 caracteres.</p>
            </div>

            <div className="settings-field">
              <label htmlFor="safety-viewer-cooldown">
                Intervalo mínimo por viewer (segundos)
              </label>
              <input
                id="safety-viewer-cooldown"
                type="number"
                min={0}
                max={300}
                step={5}
                value={settings.safety.viewerCooldownSec}
                onChange={(e) =>
                  updateSafety({
                    viewerCooldownSec: Number(e.target.value) || 0,
                  })
                }
              />
              <p className="settings-field-hint">
                Evita spam do mesmo usuário (padrão: 15 s).
              </p>
            </div>
          </div>

          <div className="settings-field">
            <label htmlFor="safety-ignore-links">
              <input
                id="safety-ignore-links"
                type="checkbox"
                checked={settings.safety.ignoreLinks}
                onChange={(e) =>
                  updateSafety({ ignoreLinks: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Ignorar links no chat e não falar URLs
            </label>
          </div>

          <div className="settings-field">
            <label htmlFor="safety-block-pii">
              <input
                id="safety-block-pii"
                type="checkbox"
                checked={settings.safety.blockPersonalData}
                onChange={(e) =>
                  updateSafety({ blockPersonalData: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Bloquear dados pessoais (e-mail, telefone, endereço e CPF)
            </label>
          </div>

          <div className="settings-field">
            <label htmlFor="safety-block-injection">
              <input
                id="safety-block-injection"
                type="checkbox"
                checked={settings.safety.blockPromptInjection}
                onChange={(e) =>
                  updateSafety({ blockPromptInjection: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Bloquear tentativas de injeção de prompt (chat nunca vira instrução)
            </label>
          </div>

          <div className="settings-field">
            <label htmlFor="safety-discard-doubt">
              <input
                id="safety-discard-doubt"
                type="checkbox"
                checked={settings.safety.discardOnDoubt}
                onChange={(e) =>
                  updateSafety({ discardOnDoubt: e.target.checked })
                }
                style={{ marginRight: 8 }}
              />
              Na dúvida, descartar a resposta antes da voz e registrar o motivo
            </label>
          </div>

          <div className="settings-field" style={{ marginTop: 16 }}>
            <label htmlFor="safety-blocked-terms">
              Lista de termos bloqueados ({settings.safety.blockedTerms.length}{' '}
              termos — um por linha)
            </label>
            <textarea
              id="safety-blocked-terms"
              rows={7}
              value={blockedTermsDraft}
              onChange={(e) => {
                setBlockedTermsDraft(e.target.value);
                if (blockedTermsSavedMsg) setBlockedTermsSavedMsg('');
              }}
              placeholder="Digite um termo ou frase bloqueada por linha..."
            />
            <p className="settings-field-hint">
              Aplicada na entrada (chat) e na saída (antes do TTS), com
              reconhecimento de acentos e variações simples.
            </p>
            <div className="settings-file-actions">
              <button
                type="button"
                className="settings-file-trigger"
                onClick={handleSaveBlockedTerms}
              >
                Salvar lista de termos
              </button>
              <button
                type="button"
                className="settings-file-trigger is-secondary"
                onClick={handleRestoreBlockedTerms}
              >
                Restaurar padrão
              </button>
            </div>
            {blockedTermsSavedMsg && (
              <p className="settings-field-hint" style={{ color: '#86efac' }}>
                {blockedTermsSavedMsg}
              </p>
            )}
          </div>

          <div className="settings-field" style={{ marginTop: 18 }}>
            <div className="safety-log-header">
              <label>
                Registro de bloqueios e respostas descartadas (
                {safetyLogs.length})
              </label>
              {safetyLogs.length > 0 && onClearSafetyLogs && (
                <button
                  type="button"
                  className="settings-inline-link-btn"
                  onClick={onClearSafetyLogs}
                >
                  Limpar registro
                </button>
              )}
            </div>
            {safetyLogs.length === 0 ? (
              <p className="settings-field-hint">
                Nenhum bloqueio registrado nesta sessão. Quando uma mensagem do
                chat ou resposta da IA for descartada, o motivo aparecerá aqui.
              </p>
            ) : (
              <ul className="safety-log-list" aria-live="polite">
                {safetyLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className={`safety-log-item is-${entry.direction}`}
                  >
                    <div className="safety-log-item-meta">
                      <span
                        className={`safety-log-badge is-${entry.direction}`}
                      >
                        {entry.direction === 'output'
                          ? 'Saída descartada'
                          : 'Entrada bloqueada'}
                      </span>
                      <span className="safety-log-category">
                        {SAFETY_CATEGORY_LABELS[entry.category]}
                      </span>
                      <span className="safety-log-time">
                        {new Date(entry.timestamp).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="safety-log-reason">{entry.reason}</p>
                    <p className="safety-log-preview">
                      {entry.source
                        ? `${entry.source}${entry.authorName ? ` · ${entry.authorName}` : ''}: `
                        : ''}
                      {entry.preview || '(conteúdo oculto)'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* ABA PALCO (OBS) */}
      <div
        role="tabpanel"
        id="settings-tabpanel-stage"
        aria-labelledby="settings-tab-stage"
        className="settings-section"
        hidden={activeTab !== 'stage'}
      >
        <div className="settings-section-body">
          <p className="settings-tab-intro">
            Configure a tela limpa do <strong>Modo Palco</strong> para o OBS (só
            avatar e legendas, sem controles, chaves ou erros). Mantenha este
            painel aberto no Google Chrome para usar o microfone.
          </p>

          <div className="settings-field">
            <label htmlFor="stage-url-input">Endereço do Modo Palco</label>
            <div className="stage-url-row">
              <input
                id="stage-url-input"
                type="text"
                readOnly
                value={stageUrl}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className="settings-secondary-button"
                onClick={() => {
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(stageUrl).then(() => {
                      setStageUrlCopied(true);
                      window.setTimeout(() => setStageUrlCopied(false), 2000);
                    });
                  }
                }}
              >
                {stageUrlCopied ? (
                  <>
                    <IconCheck size={14} /> Copiado
                  </>
                ) : (
                  <>
                    <IconCopy size={14} /> Copiar URL
                  </>
                )}
              </button>
              {onOpenStage && (
                <button
                  type="button"
                  className="settings-primary-button"
                  onClick={onOpenStage}
                >
                  <IconStage size={14} /> Abrir janela do palco
                </button>
              )}
            </div>
            <p className="settings-field-hint">
              Recomendado com microfone: deixe este painel no Chrome e abra o
              palco em outra janela do Chrome para capturar no OBS (Captura de
              Janela + Chroma Key verde), ou cole a URL em uma Fonte de
              Navegador do OBS para fundo transparente.
            </p>
          </div>

          <div className="settings-field">
            <label htmlFor="stage-background-mode">Fundo do palco</label>
            <select
              id="stage-background-mode"
              value={settings.stage.backgroundMode}
              onChange={(e) =>
                updateStage({
                  backgroundMode: e.target.value as StageBackgroundMode,
                })
              }
            >
              {(
                ['green', 'solid', 'transparent'] as StageBackgroundMode[]
              ).map((modeOption) => (
                <option key={modeOption} value={modeOption}>
                  {STAGE_BACKGROUND_LABELS[modeOption]}
                </option>
              ))}
            </select>
          </div>

          {settings.stage.backgroundMode === 'solid' && (
            <div className="settings-field">
              <label htmlFor="stage-background-color">Cor de fundo sólida</label>
              <div className="stage-color-row">
                <input
                  id="stage-background-color"
                  type="color"
                  value={settings.stage.backgroundColor}
                  onChange={(e) =>
                    updateStage({ backgroundColor: e.target.value })
                  }
                />
                <span className="stage-color-hex">
                  {settings.stage.backgroundColor}
                </span>
                {(['#111827', '#000000', '#1e1b4b', '#0000ff'] as const).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="stage-color-swatch"
                      style={{ backgroundColor: preset }}
                      aria-label={`Usar cor ${preset}`}
                      title={preset}
                      onClick={() => updateStage({ backgroundColor: preset })}
                    />
                  ),
                )}
              </div>
            </div>
          )}

          <div className="settings-field">
            <label htmlFor="stage-avatar-scale">
              Tamanho do avatar ({Math.round(settings.stage.avatarScale * 100)}
              %)
            </label>
            <input
              id="stage-avatar-scale"
              type="range"
              min={50}
              max={200}
              step={5}
              value={Math.round(settings.stage.avatarScale * 100)}
              onChange={(e) =>
                updateStage({ avatarScale: Number(e.target.value) / 100 })
              }
            />
          </div>

          <div className="settings-field">
            <label htmlFor="stage-avatar-offset-x">
              Posição horizontal (Esq ← → Dir): {settings.stage.avatarOffsetX}%
            </label>
            <input
              id="stage-avatar-offset-x"
              type="range"
              min={-50}
              max={50}
              step={1}
              value={settings.stage.avatarOffsetX}
              onChange={(e) =>
                updateStage({ avatarOffsetX: Number(e.target.value) })
              }
            />
          </div>

          <div className="settings-field">
            <label htmlFor="stage-avatar-offset-y">
              Posição vertical (Baixo ← → Cima): {settings.stage.avatarOffsetY}%
            </label>
            <input
              id="stage-avatar-offset-y"
              type="range"
              min={-50}
              max={50}
              step={1}
              value={settings.stage.avatarOffsetY}
              onChange={(e) =>
                updateStage({ avatarOffsetY: Number(e.target.value) })
              }
            />
          </div>

          <div className="settings-field">
            <button
              type="button"
              className="settings-secondary-button"
              onClick={() =>
                updateStage({
                  avatarScale: 1.0,
                  avatarOffsetX: 0,
                  avatarOffsetY: 0,
                })
              }
            >
              Centralizar avatar (padrão)
            </button>
          </div>

          <hr className="settings-divider" />

          <div className="settings-field">
            <label className="settings-checkbox-field">
              <input
                type="checkbox"
                checked={settings.stage.subtitleEnabled}
                onChange={(e) =>
                  updateStage({ subtitleEnabled: e.target.checked })
                }
              />
              <span>Mostrar legendas da fala da IA no palco</span>
            </label>
            <p className="settings-field-hint">
              Usa apenas texto já limpo (sem etiquetas) e aprovado pelo filtro
              de segurança.
            </p>
          </div>

          {settings.stage.subtitleEnabled && (
            <>
              <div className="settings-field">
                <label htmlFor="stage-subtitle-font">Fonte da legenda</label>
                <select
                  id="stage-subtitle-font"
                  value={settings.stage.subtitleFont}
                  onChange={(e) =>
                    updateStage({
                      subtitleFont: e.target.value as SubtitleFontOption,
                    })
                  }
                >
                  {(
                    ['sans', 'rounded', 'serif', 'mono'] as SubtitleFontOption[]
                  ).map((fontOption) => (
                    <option key={fontOption} value={fontOption}>
                      {SUBTITLE_FONT_LABELS[fontOption]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="stage-subtitle-size">
                  Tamanho da legenda ({settings.stage.subtitleSize} px)
                </label>
                <input
                  id="stage-subtitle-size"
                  type="range"
                  min={16}
                  max={48}
                  step={1}
                  value={settings.stage.subtitleSize}
                  onChange={(e) =>
                    updateStage({ subtitleSize: Number(e.target.value) })
                  }
                />
              </div>

              <div className="settings-field">
                <label htmlFor="stage-subtitle-position">
                  Posição da legenda
                </label>
                <select
                  id="stage-subtitle-position"
                  value={settings.stage.subtitlePosition}
                  onChange={(e) =>
                    updateStage({
                      subtitlePosition: e.target
                        .value as SubtitlePositionOption,
                    })
                  }
                >
                  {(
                    ['bottom', 'lower-middle', 'top'] as SubtitlePositionOption[]
                  ).map((posOption) => (
                    <option key={posOption} value={posOption}>
                      {SUBTITLE_POSITION_LABELS[posOption]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="stage-subtitle-duration">
                  Tempo até sumir após a fala ({settings.stage.subtitleDurationSec}{' '}
                  s)
                </label>
                <input
                  id="stage-subtitle-duration"
                  type="range"
                  min={3}
                  max={20}
                  step={1}
                  value={settings.stage.subtitleDurationSec}
                  onChange={(e) =>
                    updateStage({
                      subtitleDurationSec: Number(e.target.value),
                    })
                  }
                />
              </div>

              {onPreviewStageSubtitle && (
                <div className="settings-field">
                  <button
                    type="button"
                    className="settings-secondary-button"
                    onClick={() =>
                      onPreviewStageSubtitle(
                        'Olá, chat! Esta é uma legenda de teste no Modo Palco.',
                      )
                    }
                  >
                    <IconMessageSquare size={14} /> Testar legenda no palco
                  </button>
                </div>
              )}
            </>
          )}

          <div className="settings-field" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="settings-clear-button"
              onClick={resetStage}
            >
              Restaurar padrões do palco
            </button>
          </div>

          <hr style={{ borderColor: 'rgba(255,255,255,0.08)', margin: '18px 0' }} />

          <h4 className="settings-section-title">Soundboard / Efeitos sonoros (SFX)</h4>
          <p className="settings-field-hint">
            Permite que a IA acione efeitos sonoros sintetizados localmente via tags controladas (com cooldown anti-spam).
          </p>
          <div className="settings-field">
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.soundboard.enabled}
                onChange={(e) => updateSoundboard({ enabled: e.target.checked })}
              />
              <span>Permitir SFX automáticos nas falas da IA</span>
            </label>
          </div>
          <div className="settings-field">
            <label htmlFor="soundboard-volume">
              Volume dos efeitos ({Math.round(settings.soundboard.volume * 100)}%)
            </label>
            <input
              id="soundboard-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.soundboard.volume}
              onChange={(e) =>
                updateSoundboard({ volume: Number(e.target.value) })
              }
            />
          </div>
          <div className="settings-field">
            <label htmlFor="soundboard-cooldown">
              Intervalo mínimo entre SFX ({settings.soundboard.cooldownSeconds} s)
            </label>
            <input
              id="soundboard-cooldown"
              type="number"
              min={0}
              max={120}
              value={settings.soundboard.cooldownSeconds}
              onChange={(e) =>
                updateSoundboard({ cooldownSeconds: Number(e.target.value) })
              }
            />
          </div>
          {onTestSoundEffect && (
            <div className="settings-field">
              <label>Testar efeitos disponíveis</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {SOUND_EFFECT_IDS.map((sfxId) => (
                  <button
                    key={sfxId}
                    type="button"
                    className="settings-action-button"
                    onClick={() => onTestSoundEffect(sfxId)}
                  >
                    {SOUND_EFFECT_LABELS[sfxId]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <hr style={{ borderColor: 'rgba(255,255,255,0.08)', margin: '18px 0' }} />

          <h4 className="settings-section-title">OBS WebSocket v5 (opcional)</h4>
          <p className="settings-field-hint">
            Conexão estritamente local (127.0.0.1 / localhost) para capturar fontes direto na Visão de Tela e controlar cenas/filtros em allowlist.
          </p>
          <div className="settings-field">
            <label htmlFor="obs-ws-url">Endereço local do OBS WebSocket</label>
            <input
              id="obs-ws-url"
              type="text"
              value={settings.obsWebsocket.url}
              onChange={(e) => updateObsWebsocket({ url: e.target.value })}
              placeholder="ws://127.0.0.1:4455"
              disabled={obsWebsocket?.isConnected}
            />
          </div>
          <div className="settings-field">
            <label htmlFor="obs-ws-password">Senha do OBS WebSocket (opcional)</label>
            <input
              id="obs-ws-password"
              type="password"
              value={settings.obsWebsocket.password}
              onChange={(e) => updateObsWebsocket({ password: e.target.value })}
              placeholder="Deixe vazio se a autenticação estiver desativada"
              disabled={obsWebsocket?.isConnected}
            />
          </div>
          {obsWebsocket && (
            <div className="settings-field">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="settings-action-button"
                  onClick={() => {
                    if (obsWebsocket.isConnected) {
                      obsWebsocket.disconnect();
                    } else {
                      void obsWebsocket.connect();
                    }
                  }}
                >
                  {obsWebsocket.isConnected
                    ? 'Desconectar do OBS'
                    : obsWebsocket.status === 'connecting'
                      ? 'Conectando...'
                      : 'Conectar ao OBS'}
                </button>
                {obsWebsocket.isConnected && (
                  <button
                    type="button"
                    className="settings-secondary-button"
                    onClick={() => void obsWebsocket.refreshResources()}
                  >
                    Atualizar fontes
                  </button>
                )}
              </div>
              <p className="settings-field-hint" style={{ marginTop: 6 }}>
                Status: {obsWebsocket.statusMessage}
              </p>
            </div>
          )}
          <div className="settings-field">
            <label htmlFor="obs-ws-vision-source">
              Fonte do OBS para Visão de Tela
            </label>
            {obsWebsocket && obsWebsocket.sources.length > 0 ? (
              <select
                id="obs-ws-vision-source"
                value={settings.obsWebsocket.visionSourceName}
                onChange={(e) =>
                  updateObsWebsocket({ visionSourceName: e.target.value })
                }
              >
                <option value="">Selecione uma fonte...</option>
                {obsWebsocket.sources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="obs-ws-vision-source"
                type="text"
                value={settings.obsWebsocket.visionSourceName}
                onChange={(e) =>
                  updateObsWebsocket({ visionSourceName: e.target.value })
                }
                placeholder="Nome exato da fonte no OBS (ex.: Captura de Jogo)"
              />
            )}
          </div>
          <div className="settings-field">
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.obsWebsocket.allowSceneSwitch}
                onChange={(e) =>
                  updateObsWebsocket({ allowSceneSwitch: e.target.checked })
                }
              />
              <span>Permitir troca de cena (apenas cenas da allowlist)</span>
            </label>
            {settings.obsWebsocket.allowSceneSwitch && (
              <input
                type="text"
                style={{ marginTop: 6 }}
                value={settings.obsWebsocket.allowedScenes.join(', ')}
                onChange={(e) =>
                  updateObsWebsocket({
                    allowedScenes: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Cenas permitidas separadas por vírgula (ex.: Jogo, Conversa)"
              />
            )}
          </div>
          <div className="settings-field">
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.obsWebsocket.allowFilterToggle}
                onChange={(e) =>
                  updateObsWebsocket({ allowFilterToggle: e.target.checked })
                }
              />
              <span>Permitir controle de filtros (apenas filtros da allowlist)</span>
            </label>
            {settings.obsWebsocket.allowFilterToggle && (
              <input
                type="text"
                style={{ marginTop: 6 }}
                value={settings.obsWebsocket.allowedFilters.join(', ')}
                onChange={(e) =>
                  updateObsWebsocket({
                    allowedFilters: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="Filtros permitidos separados por vírgula (ex.: Blur, Zoom)"
              />
            )}
          </div>
        </div>
      </div>

      {/* ABA SISTEMA */}
      {activeTab === 'system' && (
        <div
          role="tabpanel"
          id="settings-tabpanel-system"
          aria-labelledby="settings-tab-system"
          className="settings-section"
        >
          <div className="settings-section-body">
            <SystemProfilePanel
              profile={hardwareProfile?.profile ?? null}
              services={
                hardwareProfile?.services ?? {
                  kokoro: false,
                  ollama: false,
                  lmStudio: false,
                  whisper: false,
                }
              }
              isLoading={hardwareProfile?.isLoading ?? false}
              isRefreshing={hardwareProfile?.isRefreshing ?? false}
              error={hardwareProfile?.error ?? null}
              onRefresh={() => {
                void hardwareProfile?.refresh();
              }}
              systemSettings={settings.system}
              useLocalKokoro={settings.tts.kokoroFallback.enabled}
              useLocalLlm={
                settings.llm.provider === 'openai-compatible' ||
                Boolean(
                  settings.llm.fallbackProviders?.some(
                    (entry) => entry.id === 'openai-compatible' && entry.enabled,
                  ),
                )
              }
              useScreenVision={settings.screenVision.enabled}
              onUpdateSystemSettings={updateSystemSettings}
              onApplyRecommendation={applyRecommendedSystemProfile}
            />
          </div>
        </div>
      )}

      {/* ABA VISÃO */}
      {activeTab === 'vision' && (
        <div
          role="tabpanel"
          id="settings-tabpanel-vision"
          aria-labelledby="settings-tab-vision"
          className="settings-section"
        >
          <div className="settings-section-body">
            <h3 style={{ marginTop: 0 }}>Visão de tela</h3>
            <p className="settings-field-hint" style={{ marginBottom: 14 }}>
              Permite que a VTuber veja uma janela do jogo/app ou a Câmera Virtual do OBS para comentar quando você perguntar (Modo Passivo) ou quando a cena mudar (Modo Proativo).
            </p>
            <ScreenVisionPanel
              disabled={disabled}
              settings={settings.screenVision}
              controller={screenVisionController}
              visionCallsToday={dailyUsage?.visionCalls ?? 0}
              hardwareRecommendation={
                hardwareProfile?.profile
                  ? buildHardwareRecommendation(
                      hardwareProfile.profile,
                      settings.system.concurrentGaming,
                      hardwareProfile.services,
                    )
                  : null
              }
              onUpdateSettings={updateScreenVisionSettings}
              onDeviceIdChange={updateScreenVisionDeviceId}
              onPromptChange={updateScreenVisionPrompt}
            />
          </div>
        </div>
      )}

      {/* ABA MEMÓRIAS */}
      {activeTab === 'memory' && memoryManager && (
        <div
          role="tabpanel"
          id="settings-tabpanel-memory"
          aria-labelledby="settings-tab-memory"
          className="settings-section"
        >
          <div className="settings-section-body">
            <MemoryPanel
              memoryManager={memoryManager}
              personalityId={
                personalitiesManager?.activePersonality?.id ||
                settings.llm.personalityId ||
                'default'
              }
              personalityName={
                activePersonalityName ||
                personalitiesManager?.activePersonality?.name ||
                'Personalidade atual'
              }
            />
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
