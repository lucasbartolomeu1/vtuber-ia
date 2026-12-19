import type { TwitchChatRole } from '../lib/twitchRoles';

export type ChatMessageSource = 'manual' | 'mic' | 'twitch' | 'youtube' | 'idle';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  source?: ChatMessageSource;
  authorName?: string;
  authorRole?: TwitchChatRole;
  authorIsFounder?: boolean;
}
