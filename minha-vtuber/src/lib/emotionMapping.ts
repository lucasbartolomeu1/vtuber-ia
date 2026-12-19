import { FIXED_EMOTIONS, type FixedEmotion } from './emotionParser';

export const EMOTION_MAPPING_AUTO = 'auto';
export const EMOTION_MAPPING_NONE = 'none';

export interface EmotionExpressionMappingEntry {
  /** 'auto' (comportamento inteligente padrão), 'none' (desativada) ou nome exato de uma expressão do VRM carregado. */
  expression: string;
  /** Intensidade individual da emoção entre 0 e 1 (1 = 100%, multiplicador neutro em 'auto'). */
  intensity: number;
}

export type AvatarEmotionExpressionMap = Record<
  FixedEmotion,
  EmotionExpressionMappingEntry
>;

export const DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP: Readonly<AvatarEmotionExpressionMap> =
  Object.freeze({
    neutral: Object.freeze({ expression: EMOTION_MAPPING_AUTO, intensity: 1 }),
    happy: Object.freeze({ expression: EMOTION_MAPPING_AUTO, intensity: 1 }),
    sad: Object.freeze({ expression: EMOTION_MAPPING_AUTO, intensity: 1 }),
    angry: Object.freeze({ expression: EMOTION_MAPPING_AUTO, intensity: 1 }),
    surprised: Object.freeze({ expression: EMOTION_MAPPING_AUTO, intensity: 1 }),
  });

const MAX_STORED_AVATAR_MAPS = 48;
const MAX_EXPRESSION_NAME_LENGTH = 80;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function createDefaultAvatarEmotionExpressionMap(): AvatarEmotionExpressionMap {
  return {
    neutral: { ...DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.neutral },
    happy: { ...DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.happy },
    sad: { ...DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.sad },
    angry: { ...DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.angry },
    surprised: { ...DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.surprised },
  };
}

export function clampEmotionIntensity(value: unknown, fallback = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(Math.round(value * 100) / 100, 0), 1);
}

export function normalizeEmotionExpressionEntry(
  value: unknown,
  fallback: EmotionExpressionMappingEntry = {
    expression: EMOTION_MAPPING_AUTO,
    intensity: 1,
  },
): EmotionExpressionMappingEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...fallback };
  }

  const candidate = value as Partial<EmotionExpressionMappingEntry>;
  const rawExpression =
    typeof candidate.expression === 'string'
      ? candidate.expression.trim().slice(0, MAX_EXPRESSION_NAME_LENGTH)
      : '';

  const expression = rawExpression || fallback.expression;
  const intensity = clampEmotionIntensity(candidate.intensity, fallback.intensity);

  return { expression, intensity };
}

export function normalizeAvatarEmotionExpressionMap(
  value: unknown,
): AvatarEmotionExpressionMap {
  const source =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Partial<Record<FixedEmotion, unknown>>)
      : {};

  const result = createDefaultAvatarEmotionExpressionMap();
  for (const emotion of FIXED_EMOTIONS) {
    result[emotion] = normalizeEmotionExpressionEntry(
      source[emotion],
      DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP[emotion],
    );
  }
  return result;
}

export function normalizeEmotionExpressionMapsByAvatar(
  value: unknown,
): Record<string, AvatarEmotionExpressionMap> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([avatarId, entry]) => {
      const trimmed = avatarId.trim();
      return (
        trimmed.length > 0 &&
        !FORBIDDEN_KEYS.has(trimmed) &&
        Boolean(entry && typeof entry === 'object' && !Array.isArray(entry))
      );
    })
    .slice(-MAX_STORED_AVATAR_MAPS);

  const normalized: Record<string, AvatarEmotionExpressionMap> = {};
  for (const [avatarId, entry] of entries) {
    normalized[avatarId.trim()] = normalizeAvatarEmotionExpressionMap(entry);
  }
  return normalized;
}

export function getAvatarEmotionExpressionMap(
  maps: Record<string, AvatarEmotionExpressionMap> | undefined,
  avatarId: string | undefined,
): AvatarEmotionExpressionMap {
  if (!maps || !avatarId) {
    return createDefaultAvatarEmotionExpressionMap();
  }
  const found = maps[avatarId];
  return found
    ? normalizeAvatarEmotionExpressionMap(found)
    : createDefaultAvatarEmotionExpressionMap();
}

export function isCustomEmotionExpressionMap(
  map: AvatarEmotionExpressionMap | undefined,
): boolean {
  if (!map) return false;
  return FIXED_EMOTIONS.some((emotion) => {
    const entry = map[emotion];
    return (
      entry.expression !== EMOTION_MAPPING_AUTO ||
      Math.abs(entry.intensity - 1) > 0.001
    );
  });
}

export function resolveMappedExpressionName(
  targetName: string,
  availableExpressions?: ReadonlySet<string>,
): string {
  const trimmed = targetName.trim();
  if (!trimmed || !availableExpressions || availableExpressions.size === 0) {
    return trimmed;
  }
  if (availableExpressions.has(trimmed)) {
    return trimmed;
  }
  const lowered = trimmed.toLowerCase();
  for (const candidate of availableExpressions) {
    if (candidate.toLowerCase() === lowered) {
      return candidate;
    }
  }
  return trimmed;
}
