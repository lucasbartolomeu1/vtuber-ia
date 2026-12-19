import {
  resolveTwitchRoleFromIrcTags,
  type TwitchChatRole,
} from './twitchRoles';

export type { TwitchChatRole };

export interface TwitchChatMessage {
  id?: string;
  userName: string;
  userLogin?: string;
  userComment: string;
  publishedAt?: string;
  timestamp?: number;
  channel?: string;
  role?: TwitchChatRole;
  isFounder?: boolean;
  badges?: string[];
}

export type TwitchIgnoreReason = 'empty' | 'command' | 'bot' | 'duplicate';

export interface TwitchFilterOptions {
  extraIgnoredUsers?: Iterable<string>;
  seenMessageIds?: Set<string>;
  maxSeenMessageIds?: number;
}

export interface TwitchFilterDecision {
  ignore: boolean;
  reason?: TwitchIgnoreReason;
}

export type ParsedTwitchIrcEvent =
  | { type: 'ping'; payload: string }
  | { type: 'reconnect' }
  | { type: 'join'; channel: string }
  | { type: 'notice'; message: string }
  | { type: 'privmsg'; message: TwitchChatMessage };

export const DEFAULT_TWITCH_MAX_QUEUE_SIZE = 30;
export const DEFAULT_TWITCH_MAX_MESSAGE_AGE_SEC = 60;
export const DEFAULT_TWITCH_MIN_RESPONSE_INTERVAL_MS = 20_000;

export const DEFAULT_IGNORED_TWITCH_BOTS: ReadonlySet<string> = new Set([
  'nightbot',
  'streamelements',
  'streamlabs',
  'moobot',
  'fossabot',
  'wizebot',
  'coebot',
  'phantombot',
  'deepbot',
  'ankhbot',
  'stay_hydrated_bot',
  'sery_bot',
  'soundalerts',
  'botrixoficial',
  'botrix',
  'kofistreambot',
  'commanderroot',
  'pokemoncommunitygame',
  'creatisbot',
  'cloudbot',
  'own3d',
  'tangiabot',
  'pretzelrocks',
  'kattah',
  'tawmtawm',
  'drapsnatt',
]);

/**
 * Normalizes a Twitch channel input (login, #channel, @channel, or twitch.tv URL)
 * into a valid lowercase Twitch login name. Returns '' when invalid.
 */
export function normalizeTwitchChannel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  let candidate = trimmed;

  // Handle full URLs like https://www.twitch.tv/channel or twitch.tv/channel
  const urlMatch = candidate.match(
    /^(?:https?:\/\/)?(?:www\.|m\.)?twitch\.tv\/([^/?#\s]+)/i,
  );
  if (urlMatch?.[1]) {
    candidate = urlMatch[1];
  }

  candidate = candidate.replace(/^[#@]+/, '').trim().toLowerCase();

  if (!/^[a-z0-9_]{1,25}$/.test(candidate)) {
    return '';
  }

  return candidate;
}

export function parseIgnoredUsersList(raw: string): Set<string> {
  const result = new Set<string>();
  if (!raw.trim()) {
    return result;
  }

  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part.replace(/^[#@]+/, '').trim().toLowerCase();
    if (cleaned) {
      result.add(cleaned);
    }
  }

  return result;
}

export function isTwitchCommand(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith('!') || trimmed.startsWith('/');
}

export function isTwitchBotUser(
  userLoginOrName: string,
  extraIgnoredUsers?: Iterable<string>,
): boolean {
  const normalized = userLoginOrName.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  if (DEFAULT_IGNORED_TWITCH_BOTS.has(normalized)) {
    return true;
  }
  if (extraIgnoredUsers) {
    for (const user of extraIgnoredUsers) {
      if (user.trim().toLowerCase() === normalized) {
        return true;
      }
    }
  }
  return false;
}

export function shouldIgnoreTwitchChatMessage(
  message: TwitchChatMessage,
  options: TwitchFilterOptions = {},
): TwitchFilterDecision {
  const text = message.userComment.trim();
  if (!text) {
    return { ignore: true, reason: 'empty' };
  }

  if (isTwitchCommand(text)) {
    return { ignore: true, reason: 'command' };
  }

  const login = (message.userLogin || message.userName || '').trim();
  if (isTwitchBotUser(login, options.extraIgnoredUsers)) {
    return { ignore: true, reason: 'bot' };
  }

  const messageId = message.id?.trim();
  if (messageId && options.seenMessageIds) {
    if (options.seenMessageIds.has(messageId)) {
      return { ignore: true, reason: 'duplicate' };
    }
    options.seenMessageIds.add(messageId);
    const maxSeen = options.maxSeenMessageIds ?? 500;
    while (options.seenMessageIds.size > maxSeen) {
      const oldest = options.seenMessageIds.values().next().value;
      if (oldest === undefined) break;
      options.seenMessageIds.delete(oldest);
    }
  }

  return { ignore: false };
}

function unescapeIrcTagValue(value: string): string {
  return value.replace(/\\([:\\srn\\])/g, (_match, char: string) => {
    switch (char) {
      case ':':
        return ';';
      case 's':
        return ' ';
      case 'r':
        return '\r';
      case 'n':
        return '\n';
      case '\\':
        return '\\';
      default:
        return char;
    }
  });
}

function parseIrcTags(tagSection: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const pair of tagSection.split(';')) {
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) {
      tags[pair] = '';
    } else {
      const key = pair.slice(0, eqIndex);
      const rawValue = pair.slice(eqIndex + 1);
      tags[key] = unescapeIrcTagValue(rawValue);
    }
  }
  return tags;
}

/**
 * Parses a single Twitch IRC line (with or without IRCv3 tags) into a typed event.
 */
export function parseTwitchIrcLine(
  rawLine: string,
  now = Date.now(),
): ParsedTwitchIrcEvent | null {
  const line = rawLine.replace(/\r?\n$/, '');
  if (!line.trim()) {
    return null;
  }

  if (line.startsWith('PING')) {
    const payload = line.slice(4).trim() || ':tmi.twitch.tv';
    return { type: 'ping', payload };
  }

  let cursor = 0;
  let tags: Record<string, string> = {};

  if (line.startsWith('@')) {
    const spaceIdx = line.indexOf(' ');
    if (spaceIdx === -1) return null;
    tags = parseIrcTags(line.slice(1, spaceIdx));
    cursor = spaceIdx + 1;
  }

  let prefix = '';
  if (line[cursor] === ':') {
    const spaceIdx = line.indexOf(' ', cursor);
    if (spaceIdx === -1) return null;
    prefix = line.slice(cursor + 1, spaceIdx);
    cursor = spaceIdx + 1;
  }

  const rest = line.slice(cursor);
  if (!rest) return null;

  const trailingSep = rest.indexOf(' :');
  const commandAndParams =
    trailingSep === -1 ? rest : rest.slice(0, trailingSep);
  const trailing = trailingSep === -1 ? '' : rest.slice(trailingSep + 2);
  const parts = commandAndParams.trim().split(/\s+/);
  const command = parts[0]?.toUpperCase();

  if (!command) {
    return null;
  }

  if (command === 'RECONNECT') {
    return { type: 'reconnect' };
  }

  if (command === 'JOIN') {
    const rawChannel = parts[1] || trailing;
    const channel = normalizeTwitchChannel(rawChannel);
    if (channel) {
      return { type: 'join', channel };
    }
    return null;
  }

  if (command === 'NOTICE') {
    return { type: 'notice', message: trailing || commandAndParams };
  }

  if (command === 'PRIVMSG') {
    const channel = normalizeTwitchChannel(parts[1] || '');
    const loginFromPrefix = prefix.split('!')[0]?.trim().toLowerCase() || '';
    const displayName = tags['display-name']?.trim() || loginFromPrefix;
    if (!displayName) {
      return null;
    }

    // Strip IRC /me CTCP ACTION wrapper if present
    let text = trailing;
    if (text.startsWith('\u0001ACTION ') && text.endsWith('\u0001')) {
      text = text.slice(8, -1);
    }
    text = text.trim();
    if (!text) {
      return null;
    }

    const parsedTs = Number(tags['tmi-sent-ts']);
    const timestamp =
      Number.isFinite(parsedTs) && parsedTs > 0 ? parsedTs : now;
    const id =
      tags.id?.trim() ||
      `twitch:${loginFromPrefix || displayName}:${timestamp}:${text}`;
    const roleInfo = resolveTwitchRoleFromIrcTags(tags);

    return {
      type: 'privmsg',
      message: {
        id,
        userName: displayName,
        userLogin: loginFromPrefix || displayName.toLowerCase(),
        userComment: text,
        publishedAt: new Date(timestamp).toISOString(),
        timestamp,
        channel: channel || undefined,
        role: roleInfo.role,
        isFounder: roleInfo.isFounder,
        badges: roleInfo.badges,
      },
    };
  }

  return null;
}

export function pruneExpiredComments<T extends { timestamp: number }>(
  queue: T[],
  maxMessageAgeMs: number,
  now = Date.now(),
): { active: T[]; droppedExpired: number } {
  if (maxMessageAgeMs <= 0) {
    return { active: [...queue], droppedExpired: 0 };
  }
  const cutoff = now - maxMessageAgeMs;
  const active: T[] = [];
  let droppedExpired = 0;

  for (const item of queue) {
    if (item.timestamp >= cutoff) {
      active.push(item);
    } else {
      droppedExpired += 1;
    }
  }

  return { active, droppedExpired };
}

export function enqueueBoundedComments<T extends { timestamp: number }>(
  queue: T[],
  incoming: T[],
  options: {
    maxQueueSize: number;
    maxMessageAgeMs: number;
    now?: number;
  },
): { queue: T[]; droppedOverflow: number; droppedExpired: number } {
  const now = options.now ?? Date.now();
  const maxQueueSize = Math.max(1, Math.floor(options.maxQueueSize));
  const combined = [...queue, ...incoming];
  const { active, droppedExpired } = pruneExpiredComments(
    combined,
    options.maxMessageAgeMs,
    now,
  );

  let droppedOverflow = 0;
  let bounded = active;
  if (active.length > maxQueueSize) {
    droppedOverflow = active.length - maxQueueSize;
    bounded = active.slice(active.length - maxQueueSize);
  }

  return {
    queue: bounded,
    droppedOverflow,
    droppedExpired,
  };
}
