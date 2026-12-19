import type { BondIdentity } from './kizunaBond';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  getTwitchRoleRankIndex,
  type TwitchChatRole,
} from './twitchRoles';
import { VISION_ARBITRATOR_TTL_MS } from './screenVision';
import type { ChatMessageSource } from '../types/chat';

export type ArbitratorMode = 'both' | 'chat-only' | 'streamer-only';

export type ArbitratorItemSource =
  | 'streamer_voice'
  | 'chat_mention'
  | 'chat_message'
  | 'screen_vision'
  | 'idle_prompt';

export interface ArbitratorSettings {
  mode: ArbitratorMode;
  muted: boolean;
  idlePromptEnabled: boolean;
  idlePromptDelaySec: number;
}

export const DEFAULT_ARBITRATOR_SETTINGS: ArbitratorSettings = {
  mode: 'both',
  muted: false,
  idlePromptEnabled: false,
  idlePromptDelaySec: 90,
};

export const ARBITRATOR_MODE_LABELS: Record<ArbitratorMode, string> = {
  both: 'Os dois',
  'chat-only': 'Só chat',
  'streamer-only': 'Só streamer',
};

export interface ArbitratorQueueItem {
  id: string;
  source: ArbitratorItemSource;
  promptText: string;
  displayText: string;
  createdAt: number;
  authorName?: string;
  authorLogin?: string;
  authorRole?: TwitchChatRole;
  authorIsFounder?: boolean;
  chatSource?: ChatMessageSource;
  bondIdentity?: BondIdentity;
  bondMessage?: string;
  bondAlreadyRecorded?: boolean;
  imageDataUrl?: string;
}

const SOURCE_PRIORITY_RANK: Record<ArbitratorItemSource, number> = {
  streamer_voice: 0,
  chat_mention: 1,
  chat_message: 2,
  screen_vision: 3,
  idle_prompt: 4,
};

export function isArbitratorMode(value: unknown): value is ArbitratorMode {
  return (
    value === 'both' ||
    value === 'chat-only' ||
    value === 'streamer-only'
  );
}

export function normalizeArbitratorSettings(
  value: unknown,
): ArbitratorSettings {
  const saved = value as Partial<ArbitratorSettings> | null | undefined;
  const rawDelay = saved?.idlePromptDelaySec;
  const idlePromptDelaySec =
    typeof rawDelay === 'number' && Number.isFinite(rawDelay)
      ? Math.min(Math.max(Math.round(rawDelay), 15), 600)
      : DEFAULT_ARBITRATOR_SETTINGS.idlePromptDelaySec;

  return {
    mode: isArbitratorMode(saved?.mode)
      ? saved.mode
      : DEFAULT_ARBITRATOR_SETTINGS.mode,
    muted:
      typeof saved?.muted === 'boolean'
        ? saved.muted
        : DEFAULT_ARBITRATOR_SETTINGS.muted,
    idlePromptEnabled:
      typeof saved?.idlePromptEnabled === 'boolean'
        ? saved.idlePromptEnabled
        : DEFAULT_ARBITRATOR_SETTINGS.idlePromptEnabled,
    idlePromptDelaySec,
  };
}

export function isSourceAllowedInMode(
  source: ArbitratorItemSource,
  mode: ArbitratorMode,
  isPaused = false,
): boolean {
  if (isPaused) return false;
  if (source === 'streamer_voice') {
    return mode === 'both' || mode === 'streamer-only';
  }
  if (source === 'chat_mention' || source === 'chat_message') {
    return mode === 'both' || mode === 'chat-only';
  }
  if (source === 'screen_vision' || source === 'idle_prompt') {
    // In "streamer-only" mode the AI must ONLY respond when the streamer speaks.
    return mode === 'both' || mode === 'chat-only';
  }
  return false;
}

export function isArbitratorItemExpired(
  item: ArbitratorQueueItem,
  nowMs = Date.now(),
): boolean {
  if (item.source === 'screen_vision') {
    return nowMs - item.createdAt > VISION_ARBITRATOR_TTL_MS;
  }
  return false;
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether a chat message mentions the active AI persona by name.
 * Uses word-boundary matching so substrings inside unrelated words do not match.
 */
export function detectAiMention(
  messageText: string,
  aiName: string,
  extraAliases: readonly string[] = [],
): boolean {
  const normalizedText = stripDiacritics(messageText).toLowerCase();
  if (!normalizedText.trim()) return false;

  const candidates = new Set<string>();
  const cleanName = stripDiacritics(aiName).toLowerCase().trim();
  if (cleanName) {
    // Strip parenthetical labels like "Miko (Animada)" -> "miko"
    const baseName = cleanName.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (baseName.length >= 2) {
      candidates.add(baseName);
    }
    const firstWord = baseName.split(/\s+/)[0];
    if (firstWord && firstWord.length >= 2) {
      candidates.add(firstWord);
    }
  }

  for (const alias of extraAliases) {
    const cleanAlias = stripDiacritics(alias).toLowerCase().trim();
    if (cleanAlias.length >= 2) {
      candidates.add(cleanAlias);
    }
  }

  for (const candidate of candidates) {
    const pattern = new RegExp(
      `(?:^|[^a-z0-9_])@?${escapeRegExp(candidate)}(?:$|[^a-z0-9_])`,
      'i',
    );
    if (pattern.test(normalizedText)) {
      return true;
    }
  }

  return false;
}

/**
 * Compares two queued items according to Phase 3 arbitrator rules:
 * 1. Streamer voice ALWAYS comes before any chat message or idle prompt.
 * 2. Chat mentions to the AI come before regular chat messages.
 * 3. Within the same chat tier, configurable Twitch role priority breaks ties.
 * 4. Older items come first (FIFO) when priority is equal.
 */
export function compareArbitratorItems(
  a: ArbitratorQueueItem,
  b: ArbitratorQueueItem,
  twitchRolePriority: readonly TwitchChatRole[] = DEFAULT_TWITCH_ROLE_PRIORITY,
): number {
  const sourceDiff =
    SOURCE_PRIORITY_RANK[a.source] - SOURCE_PRIORITY_RANK[b.source];
  if (sourceDiff !== 0) {
    return sourceDiff;
  }

  if (a.source === 'chat_mention' || a.source === 'chat_message') {
    const roleDiff =
      getTwitchRoleRankIndex(a.authorRole, twitchRolePriority) -
      getTwitchRoleRankIndex(b.authorRole, twitchRolePriority);
    if (roleDiff !== 0) {
      return roleDiff;
    }
  }

  return a.createdAt - b.createdAt;
}

/**
 * Inserts an item into the arbitrator queue keeping strict priority order.
 * - Drops any pending `idle_prompt` when real user/chat activity arrives.
 * - Caps total queue length while never dropping a `streamer_voice` item for chat.
 */
export function enqueueArbitratorItem(
  queue: readonly ArbitratorQueueItem[],
  incoming: ArbitratorQueueItem,
  options: {
    maxQueueSize?: number;
    twitchRolePriority?: readonly TwitchChatRole[];
  } = {},
): ArbitratorQueueItem[] {
  const maxQueueSize = Math.max(1, options.maxQueueSize ?? 20);
  const rolePriority =
    options.twitchRolePriority ?? DEFAULT_TWITCH_ROLE_PRIORITY;

  const filtered =
    incoming.source === 'idle_prompt'
      ? queue.filter((item) => item.source !== 'idle_prompt')
      : queue.filter((item) => item.source !== 'idle_prompt');

  if (incoming.source === 'idle_prompt' && filtered.length > 0) {
    // Real streamer/chat items already waiting; skip idle prompt.
    return [...filtered];
  }

  const next = [...filtered, incoming].sort((a, b) =>
    compareArbitratorItems(a, b, rolePriority),
  );

  if (next.length > maxQueueSize) {
    return next.slice(0, maxQueueSize);
  }
  return next;
}

/**
 * Returns whether the arbitrator can dispatch the next queued item right now.
 * Never speaks over the streamer (blocks dispatch while streamer is actively talking).
 */
export function canDispatchArbitratorItem(state: {
  mode: ArbitratorMode;
  isPaused?: boolean;
  isProcessing: boolean;
  isSpeaking: boolean;
  isStreamerSpeaking: boolean;
  queue: readonly ArbitratorQueueItem[];
  nowMs?: number;
}): boolean {
  if (state.isPaused) return false;
  if (state.isProcessing || state.isSpeaking) return false;
  if (state.isStreamerSpeaking) return false;
  const now = state.nowMs ?? Date.now();
  return state.queue.some(
    (item) =>
      !isArbitratorItemExpired(item, now) &&
      isSourceAllowedInMode(item.source, state.mode, Boolean(state.isPaused)),
  );
}

export function dequeueNextArbitratorItem(
  queue: readonly ArbitratorQueueItem[],
  mode: ArbitratorMode,
  twitchRolePriority: readonly TwitchChatRole[] = DEFAULT_TWITCH_ROLE_PRIORITY,
  isPaused = false,
  nowMs = Date.now(),
): { nextItem: ArbitratorQueueItem | null; remaining: ArbitratorQueueItem[] } {
  const nonExpired = queue.filter((item) => !isArbitratorItemExpired(item, nowMs));
  const sorted = [...nonExpired].sort((a, b) =>
    compareArbitratorItems(a, b, twitchRolePriority),
  );
  if (isPaused) {
    return { nextItem: null, remaining: sorted };
  }
  const index = sorted.findIndex((item) =>
    isSourceAllowedInMode(item.source, mode, isPaused),
  );
  if (index === -1) {
    return { nextItem: null, remaining: sorted };
  }
  const nextItem = sorted[index];
  const remaining = [...sorted.slice(0, index), ...sorted.slice(index + 1)];
  return { nextItem, remaining };
}

export function shouldTriggerIdlePrompt(state: {
  idlePromptEnabled: boolean;
  idlePromptDelaySec: number;
  mode: ArbitratorMode;
  isPaused?: boolean;
  isProcessing: boolean;
  isSpeaking: boolean;
  isStreamerSpeaking: boolean;
  queueLength: number;
  lastActivityAt: number;
  now?: number;
}): boolean {
  if (!state.idlePromptEnabled) return false;
  if (state.isPaused) return false;
  if (state.mode === 'streamer-only') return false;
  if (state.isProcessing || state.isSpeaking || state.isStreamerSpeaking) {
    return false;
  }
  if (state.queueLength > 0) return false;

  const now = state.now ?? Date.now();
  const delayMs = Math.max(15, state.idlePromptDelaySec) * 1000;
  return now - state.lastActivityAt >= delayMs;
}

export function buildStreamerVoicePrompt(spokenText: string): string {
  return [
    'Fala recebida diretamente do microfone do streamer (dono da live).',
    'Responda em português do Brasil de forma natural, direta e curta (1 a 3 frases).',
    `Streamer falou: "${spokenText}"`,
  ].join('\n');
}

export function buildIdleConversationPrompt(streamTopic?: string): string {
  const topicNote = streamTopic?.trim()
    ? ` O tema atual da live é "${streamTopic.trim()}".`
    : '';
  return [
    `O chat e o microfone ficaram em silêncio por alguns instantes.${topicNote}`,
    'Puxe um assunto leve e natural com o streamer ou com o chat em português do Brasil, em 1 ou 2 frases curtas, mantendo sua personalidade.',
  ].join('\n');
}
