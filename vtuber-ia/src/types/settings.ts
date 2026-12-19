import type { InworldModel, OpenRouterTtsModel } from '@aituber-onair/core';
import type { XaiReasoningEffort } from '@aituber-onair/core';
import type { EmotionEffectAnchor } from '../lib/emotionEffectAnchor';
import type { AvatarEmotionExpressionMap } from '../lib/emotionMapping';
import type { AvatarMotionSettings } from '../lib/avatarMotion';
import type {
  VrmEmotionEffectMap,
  VrmReactionControlMode,
} from '../lib/vrmReactions';
import type {
  LocalVoiceInputSettings,
  SttProvider,
  VoiceInputMode,
  VoiceInputService,
} from '../lib/voiceInput';
import type { CognitiveSettings } from '../lib/cognitiveEngine';
import type { BudgetPresetId } from '../lib/budgetPresets';
import type { TwitchChatRole } from '../lib/twitchRoles';
import type { ArbitratorSettings } from '../lib/arbitrator';
import type { SafetySettings } from '../lib/safety';
import type { StageSettings } from '../lib/stageMode';
import type { SystemSettings } from '../lib/hardwareProfile';
import type { ScreenVisionSettings } from '../lib/screenVision';
import type { SoundboardSettings } from '../lib/soundboard';
import type { ObsWebsocketSettings } from '../lib/obsWebsocket';
import type {
  LlmFallbackProviderConfig,
  TtsFallbackProviderConfig,
} from '../lib/providerFallback';

export type { ScreenVisionSettings };

export type ChatProviderOption =
  | 'openai'
  | 'openai-compatible'
  | 'openrouter'
  | 'gemini'
  | 'gemini-nano'
  | 'claude'
  | 'zai'
  | 'kimi'
  | 'xai'
  | 'deepseek'
  | 'mistral'
  | 'sakana'
  | 'sarashina'
  | 'plamo';
export type TTSEngineOption =
  | 'openai'
  | 'geminiTts'
  | 'openaiCompatible'
  | 'voicevox'
  | 'voicepeak'
  | 'aivisSpeech'
  | 'aivisCloud'
  | 'minimax'
  | 'xai'
  | 'unrealSpeech'
  | 'elevenLabs'
  | 'fishAudio'
  | 'cartesia'
  | 'inworld'
  | 'deepgram'
  | 'gradium'
  | 'openRouter'
  | 'piperPlus'
  | 'webSpeech'
  | 'none';
export type StreamingPlatformOption = 'none' | 'youtube' | 'twitch';

export interface ProviderApiKeys {
  openai?: string;
  'openai-compatible'?: string;
  openrouter?: string;
  gemini?: string;
  claude?: string;
  zai?: string;
  kimi?: string;
  xai?: string;
  deepseek?: string;
  mistral?: string;
  sakana?: string;
  sarashina?: string;
  plamo?: string;
}

export interface LLMSettings {
  provider: ChatProviderOption;
  model: string;
  personalityId: string;
  systemPrompt: string;
  endpoint?: string;
  xaiReasoningEffort?: XaiReasoningEffort;
  apiKeys: ProviderApiKeys;
  budgetPreset?: BudgetPresetId;
  fallbackProviders?: LlmFallbackProviderConfig[];
  openRouterDynamicFreeModels?: {
    models: string[];
    fetchedAt: number;
    maxCandidates: number;
  };
}

export type SpeechChunkMode = 'sentence' | 'response';

export interface KokoroFallbackSettings {
  enabled: boolean;
  apiUrl: string;
  model: string;
  voice: string;
  speed: string;
  apiKey?: string;
}

export interface TTSSettings {
  engine: TTSEngineOption;
  openAiModel?: string;
  speaker: string;
  openAiCompatibleApiKey?: string;
  openAiCompatibleApiUrl?: string;
  openAiCompatibleModel?: string;
  openAiCompatibleSpeed?: string;
  openAiCompatibleInstructions?: string;
  geminiTtsEnabled: boolean;
  geminiTtsCustomVoiceId?: string;
  geminiTtsModel?: string;
  geminiTtsLanguageCode?: string;
  geminiTtsPrompt?: string;
  speechChunkMode: SpeechChunkMode;
  kokoroFallback: KokoroFallbackSettings;
  fallbackProviders?: TtsFallbackProviderConfig[];
  voicevoxApiUrl?: string;
  voicepeakApiUrl?: string;
  aivisSpeechApiUrl?: string;
  aivisCloudApiKey?: string;
  aivisCloudModelUuid?: string;
  aivisCloudSpeakerUuid?: string;
  aivisCloudStyleId?: string;
  minimaxApiKey?: string;
  minimaxGroupId?: string;
  xaiLanguage?: string;
  xaiCodec?: string;
  xaiSampleRate?: number;
  xaiBitRate?: number;
  unrealSpeechApiKey?: string;
  unrealSpeechApiUrl?: string;
  unrealSpeechBitrate?: string;
  unrealSpeechSpeed?: string;
  unrealSpeechPitch?: string;
  unrealSpeechCodec?: string;
  unrealSpeechTemperature?: string;
  elevenLabsApiKey?: string;
  elevenLabsApiUrl?: string;
  elevenLabsModel?: string;
  elevenLabsOutputFormat?: string;
  elevenLabsLanguageCode?: string;
  elevenLabsStability?: string;
  elevenLabsSimilarityBoost?: string;
  elevenLabsStyle?: string;
  elevenLabsUseSpeakerBoost?: 'default' | 'true' | 'false';
  elevenLabsSpeed?: string;
  elevenLabsSeed?: string;
  elevenLabsApplyTextNormalization?: 'default' | 'auto' | 'on' | 'off';
  fishAudioApiKey?: string;
  fishAudioApiUrl?: string;
  fishAudioVoiceListApiUrl?: string;
  fishAudioModel?: string;
  fishAudioFormat?: string;
  fishAudioSampleRate?: string;
  fishAudioMp3Bitrate?: string;
  fishAudioLatency?: string;
  fishAudioSpeed?: string;
  cartesiaApiKey?: string;
  cartesiaApiUrl?: string;
  cartesiaVoiceListApiUrl?: string;
  cartesiaModel?: string;
  cartesiaLanguage?: string;
  cartesiaOutputContainer?: string;
  cartesiaSampleRate?: string;
  cartesiaMp3Bitrate?: string;
  inworldApiKey?: string;
  inworldApiUrl?: string;
  inworldModel?: InworldModel;
  inworldAudioEncoding?: string;
  inworldSampleRateHertz?: string;
  inworldBitRate?: string;
  inworldSpeakingRate?: string;
  inworldLanguage?: string;
  inworldDeliveryMode?: 'default' | 'STABLE' | 'BALANCED' | 'CREATIVE';
  inworldTemperature?: string;
  deepgramApiKey?: string;
  deepgramApiUrl?: string;
  deepgramVoiceListApiUrl?: string;
  deepgramSpeed?: string;
  gradiumModel?: 'default' | 'gradium-tts-beta';
  gradiumApiKey?: string;
  gradiumApiUrl?: string;
  gradiumOutputFormat?: string;
  gradiumTemperature?: string;
  gradiumVoiceSimilarity?: string;
  gradiumPaddingBonus?: string;
  gradiumRewriteRules?: string;
  /** Empty until a public-preview model is chosen explicitly. */
  openRouterModel?: '' | OpenRouterTtsModel;
  openRouterApiUrl?: string;
  piperPlusBasePath?: string;
  piperPlusModelConfigFile?: string;
  piperPlusModelFile?: string;
  piperPlusVoiceFile?: string;
  piperPlusSpeed?: string;
  piperPlusNoiseScale?: string;
  webSpeechRate?: string;
  webSpeechPitch?: string;
  webSpeechVolume?: string;
  webSpeechLanguage?: string;
}

export interface StreamSettings {
  platform: StreamingPlatformOption;
  youtubeApiKey: string;
  youtubeLiveId: string;
  youtubeEnabled: boolean;
  youtubeCommentIntervalMs: number;
  twitchClientId: string;
  twitchAccessToken: string;
  twitchChannel: string;
  twitchEnabled: boolean;
  twitchCommentIntervalMs: number;
  twitchMaxQueueSize: number;
  twitchMaxMessageAgeSec: number;
  twitchIgnoredUsers: string;
  twitchRolePriority: TwitchChatRole[];
}

export interface CommentIntelligenceSettings {
  enabled: boolean;
  mode: 'rules' | 'hybrid' | 'llm-assisted';
  useSameLLMSettings: boolean;
  streamTopic: string;
  streamTitle: string;
  topicFilter: 'off' | 'prefer' | 'require';
  maxCommentsPerBatch: number;
  analysisIntervalMs: number;
  minCommentsForLLMAnalysis: number;
  blockHighRiskViewers: boolean;
  viewerBlockDurationMs: number;
  /** Engine for hybrid / LLM-assisted analysis: the LLM tab's model or Jev. */
  analysisEngine: 'llm' | 'jev';
  jevTransport: 'openrouter' | 'typesafe';
  /** Used only for the TypeSafe AI transport; OpenRouter reuses the LLM key. */
  typesafeApiKey: string;
}

export interface ManneriSettings {
  enabled: boolean;
  similarityThreshold: number;
  lookbackWindow: number;
  interventionCooldownMs: number;
  minMessageLength: number;
}

export interface KizunaSettings {
  enabled: boolean;
}

export interface VisualSettings {
  avatarId: string;
  backgroundMode: 'default' | 'green';
  layoutMode: 'chat' | 'broadcast';
  showInputInBroadcast: boolean;
  lipSyncGain: number;
  expressionIntensity: number;
  vrmEmotionEffectAnchors: Record<string, EmotionEffectAnchor>;
  vrmReactionControlMode: VrmReactionControlMode;
  vrmEmotionEffectMap: VrmEmotionEffectMap;
  vrmEmotionExpressionMaps: Record<string, AvatarEmotionExpressionMap>;
  motion: AvatarMotionSettings;
}

export interface VoiceInputSettings {
  local: LocalVoiceInputSettings;
  mode: VoiceInputMode;
  service: VoiceInputService;
  sttProvider: SttProvider;
  sttApiKey?: string;
  localWhisperUrl?: string;
  bargeInEnabled: boolean;
}

export interface AppSettings {
  llm: LLMSettings;
  tts: TTSSettings;
  visual: VisualSettings;
  screenVision: ScreenVisionSettings;
  stream: StreamSettings;
  commentIntelligence: CommentIntelligenceSettings;
  manneri: ManneriSettings;
  kizuna: KizunaSettings;
  cognitive: CognitiveSettings;
  voiceInput: VoiceInputSettings;
  arbitrator: ArbitratorSettings;
  safety: SafetySettings;
  stage: StageSettings;
  system: SystemSettings;
  soundboard: SoundboardSettings;
  obsWebsocket: ObsWebsocketSettings;
}
