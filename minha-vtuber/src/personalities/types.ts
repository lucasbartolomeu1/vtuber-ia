export interface PersonalityProfile {
  id: string;
  name: string;
  description: string;
  speakingStyle: string;
  limits: readonly string[];
  defaultGeminiVoice?: string;
  defaultGeminiStylePrompt?: string;
  defaultKokoroVoice?: string;
  defaultAvatarId?: string;
}
