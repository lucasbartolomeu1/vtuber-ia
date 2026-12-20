import type { useAvatarLibrary } from '../../hooks/useAvatarLibrary';
import type { UseHardwareProfileResult } from '../../hooks/useHardwareProfile';
import type { useMemoryManager } from '../../hooks/useMemoryManager';
import type { useObsWebsocket } from '../../hooks/useObsWebsocket';
import type { usePersonalities } from '../../hooks/usePersonalities';
import type { useScreenVisionController } from '../../hooks/useScreenVisionController';
import type { useSettings } from '../../hooks/useSettings';
import type { PlayableGesture } from '../../lib/avatarMotion';
import type { MoodState } from '../../lib/cognitiveEngine';
import type { FixedEmotion } from '../../lib/emotionParser';
import type {
  ProviderCooldownMap,
  ProviderRuntimeStatus,
} from '../../lib/providerFallback';
import type { SafetyLogEntry } from '../../lib/safety';
import type { SoundEffectId } from '../../lib/soundboard';
import type { VoicePlaybackStatus } from '../../lib/speechPipeline';
import type { DailyUsageCounts } from '../../lib/usageCounter';
import type { TwitchConnectionStatus } from '../../services/twitch/twitchService';

export type SettingsHook = ReturnType<typeof useSettings>;
export type ScreenVisionController = ReturnType<
  typeof useScreenVisionController
>;
export type AvatarLibraryController = ReturnType<typeof useAvatarLibrary>;
export type PersonalitiesController = ReturnType<typeof usePersonalities>;
export type MemoryManagerController = ReturnType<typeof useMemoryManager>;
export type ObsWebsocketController = ReturnType<typeof useObsWebsocket>;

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

export interface TwitchChatStats {
  queuedCount: number;
  ignoredCount: number;
  answeredCount: number;
}

export interface SettingsPanelProps extends SettingsHook {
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
  obsWebsocket?: ObsWebsocketController;
  onTestAudioPlay?: (buffer: ArrayBuffer) => Promise<void>;
  onOpenStage?: () => void;
  onPreviewStageSubtitle?: (text: string) => void;
  hardwareProfile?: UseHardwareProfileResult;
  onBackgroundImageChange: (file: File | null) => void;
  onResetKizunaData: () => Promise<void>;
}

export type SectionKey =
  | 'llm'
  | 'tts'
  | 'visual'
  | 'emotionEffects'
  | 'stream'
  | 'commentIntelligence'
  | 'manneri';

export interface VoiceSpeaker {
  name: string;
  speaker_uuid: string;
  styles: { name: string; id: number }[];
}

export interface MinimaxVoice {
  voice_id: string;
  voice_name: string;
}

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
}

export interface InworldVoice {
  voiceId: string;
  displayName?: string;
  langCode?: string;
  gender?: string;
}
