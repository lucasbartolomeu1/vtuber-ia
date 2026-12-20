import { createElement } from 'react';
import type {
  VrmEmotionEffect,
  VrmReactionEmotion,
} from '../../lib/vrmReactions';
import type {
  ChatProviderOption,
  TTSEngineOption,
} from '../../types/settings';
import {
  IconAudioLines,
  IconBrain,
  IconCpu,
  IconEye,
  IconMic,
  IconRadio,
  IconShield,
  IconSparkles,
  IconStage,
  IconUser,
} from '../StudioIcons';
import type { MinimaxVoice, SettingsTab } from './settingsTypes';

export const PROVIDERS: {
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

export const TTS_ENGINES: { value: TTSEngineOption; label: string }[] = [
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

export const VRM_REACTION_EMOTION_OPTIONS: ReadonlyArray<{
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

export const VRM_EFFECT_OPTIONS: ReadonlyArray<{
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

export const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.1-flash-tts-preview',
  'gemini-2.5-flash-preview-tts',
  'gemini-2.5-pro-preview-tts',
] as const;

export const GEMINI_TTS_SPEAKERS = [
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

export const XAI_SPEAKERS = ['ara', 'eve', 'leo', 'rex', 'sal'];
export const XAI_CODECS = ['mp3', 'wav', 'pcm', 'mulaw', 'alaw'] as const;
export const XAI_SAMPLE_RATES = [
  8000, 16000, 22050, 24000, 44100, 48000,
] as const;
export const XAI_BIT_RATES = [32000, 64000, 96000, 128000, 192000] as const;

export const UNREAL_SPEECH_SPEAKERS = [
  'af_bella',
  'af_sarah',
  'am_adam',
  'am_michael',
] as const;
export const UNREAL_SPEECH_CODECS = [
  'libmp3lame',
  'pcm_mulaw',
  'pcm_s16le',
] as const;

export const ELEVENLABS_MODELS = [
  'eleven_v4',
  'eleven_v3',
  'eleven_flash_v2_5',
  'eleven_multilingual_v2',
] as const;
export const ELEVENLABS_OUTPUT_FORMATS = [
  'mp3_44100_128',
  'mp3_22050_32',
  'pcm_16000',
  'ulaw_8000',
] as const;

export const FISH_AUDIO_MODELS = [
  's2-pro',
  's2.1-pro-free',
  's2.1-pro',
  's1',
  'drama-3-preview',
  'drama-3',
] as const;
export const FISH_AUDIO_FORMATS = ['mp3', 'wav', 'pcm', 'opus'] as const;
export const FISH_AUDIO_LATENCIES = ['normal', 'balanced', 'low'] as const;

export const CARTESIA_MODELS = [
  'sonic-3.5',
  'sonic-3.6',
  'sonic-3.6-2026-08-27',
] as const;
export const CARTESIA_LANGUAGES = [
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
export const CARTESIA_OUTPUT_CONTAINERS = ['wav', 'mp3'] as const;

export const INWORLD_MODELS = [
  'inworld-tts-2',
  'inworld-tts-2-flash',
] as const;
export const INWORLD_AUDIO_ENCODINGS = [
  'MP3',
  'OGG_OPUS',
  'FLAC',
  'LINEAR16',
  'WAV',
  'PCM',
  'ALAW',
  'MULAW',
] as const;
export const INWORLD_DELIVERY_MODES = [
  'STABLE',
  'BALANCED',
  'CREATIVE',
] as const;

export const GRADIUM_VOICES: Record<string, string> = {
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

export const GRADIUM_OUTPUT_FORMATS = [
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

export const VOICEPEAK_SPEAKERS = [
  { id: 'f1', name: '日本人女性 1' },
  { id: 'f2', name: '日本人女性 2' },
  { id: 'f3', name: '日本人女性 3' },
  { id: 'm1', name: '日本人男性 1' },
  { id: 'm2', name: '日本人男性 2' },
  { id: 'm3', name: '日本人男性 3' },
  { id: 'c', name: '女の子' },
];

export const AIVIS_CLOUD_PRESETS = [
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

export const MINIMAX_VOICES: MinimaxVoice[] = [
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

export const SETTINGS_TABS: ReadonlyArray<{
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

export const SETTINGS_TAB_GROUPS: ReadonlyArray<{
  label: 'Operação' | 'Palco & Live' | 'Proteção';
  tabs: ReadonlyArray<SettingsTab>;
}> = [
  { label: 'Operação', tabs: ['ai', 'voice', 'personality', 'memory', 'system'] },
  { label: 'Palco & Live', tabs: ['avatar', 'stage', 'vision', 'twitch', 'mic'] },
  { label: 'Proteção', tabs: ['safety'] },
];

export function renderSettingsTabIcon(id: SettingsTab) {
  switch (id) {
    case 'ai':
      return createElement(IconCpu, { size: 15 });
    case 'voice':
      return createElement(IconAudioLines, { size: 15 });
    case 'personality':
      return createElement(IconSparkles, { size: 15 });
    case 'memory':
      return createElement(IconBrain, { size: 15 });
    case 'system':
      return createElement(IconCpu, { size: 15 });
    case 'avatar':
      return createElement(IconUser, { size: 15 });
    case 'stage':
      return createElement(IconStage, { size: 15 });
    case 'vision':
      return createElement(IconEye, { size: 15 });
    case 'twitch':
      return createElement(IconRadio, { size: 15 });
    case 'mic':
      return createElement(IconMic, { size: 15 });
    case 'safety':
      return createElement(IconShield, { size: 15 });
  }
}

export const IDLE_PROMPT_DELAY_OPTIONS = [
  { label: '30 segundos', value: 30 },
  { label: '60 segundos', value: 60 },
  { label: '90 segundos (padrão)', value: 90 },
  { label: '120 segundos (2 min)', value: 120 },
  { label: '180 segundos (3 min)', value: 180 },
] as const;

export const TWITCH_RESPONSE_INTERVAL_OPTIONS = [
  { label: '10 segundos', value: 10_000 },
  { label: '20 segundos (padrão)', value: 20_000 },
  { label: '30 segundos', value: 30_000 },
  { label: '45 segundos', value: 45_000 },
  { label: '60 segundos', value: 60_000 },
] as const;

export const TWITCH_QUEUE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;
export const TWITCH_MESSAGE_AGE_OPTIONS = [30, 60, 90, 120] as const;
