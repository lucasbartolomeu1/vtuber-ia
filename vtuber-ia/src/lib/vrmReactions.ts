import type {
  VrmExpressionPart,
  VrmOneShotAnimationName,
} from './vrmExpressionController';
import type { FixedGesture } from './avatarMotion';
import type { SoundEffectId } from './soundboard';
import {
  EMOTION_MAPPING_AUTO,
  EMOTION_MAPPING_NONE,
  resolveMappedExpressionName,
  type AvatarEmotionExpressionMap,
} from './emotionMapping';
import { normalizeFixedEmotion, type FixedEmotion } from './emotionParser';

export interface ScreenplayLike {
  emotion?: string;
  gesture?: FixedGesture;
  sfx?: SoundEffectId | null;
  text?: string;
  /** Apply expression/gesture immediately without waiting for audio playback (e.g. TTS disabled) */
  immediate?: boolean;
  /** Upgrade an already-active or pending streaming speech reaction with late/full-text emotion/gesture */
  updateActive?: boolean;
}

export const VRM_EMOTION_EFFECTS = [
  'happy',
  'surprised',
  'sad',
  'angry',
  'relaxed',
  'thinking',
] as const;

export type VrmEmotionEffect = (typeof VRM_EMOTION_EFFECTS)[number];

export const VRM_REACTION_EMOTIONS = [
  ...VRM_EMOTION_EFFECTS,
  'neutral',
] as const;

export type VrmReactionEmotion = (typeof VRM_REACTION_EMOTIONS)[number];
export type VrmReactionControlMode = 'none' | 'manual' | 'linked';
export type VrmEmotionEffectMap = Record<
  VrmReactionEmotion,
  VrmEmotionEffect | null
>;

export interface VrmEmotionEffectReactionDraft {
  effect: VrmEmotionEffect;
  durationMs?: number;
}

export type VrmEmotionEffectReaction = VrmEmotionEffectReactionDraft & {
  id: number;
};

export const DEFAULT_VRM_EMOTION_EFFECT_MAP: VrmEmotionEffectMap = {
  happy: 'happy',
  surprised: 'surprised',
  sad: 'sad',
  angry: 'angry',
  relaxed: 'relaxed',
  thinking: 'thinking',
  neutral: null,
};

export type VrmAvatarReactionDraft =
  | {
      type: 'emote';
      name: string;
      intensity?: number;
      fadeMs?: number;
      holdMs?: number;
    }
  | {
      type: 'gesture';
      parts: readonly VrmExpressionPart[];
      fadeMs?: number;
      holdMs?: number;
    }
  | {
      type: 'animation';
      name: VrmOneShotAnimationName;
    }
  | {
      type: 'reset';
      fadeMs?: number;
    };

export type VrmAvatarReaction = VrmAvatarReactionDraft & { id: number };

const REACTION_KEYWORDS = {
  laugh: /笑|ｗ|w{2,}|あは|えへ|ふふ|哈哈|lol/i,
  pout: /ぷん|むっ|怒|腹立|ひどい|もうっ/,
  teary: /泣|涙|うるうる|悲し|寂し|さみし|つらい|ごめん/,
  surprised: /[!?！？]|驚|びっくり|まさか|えっ|本当/,
  happy: /嬉し|うれし|楽しい|楽しか|ありがとう|助かる|いいね|最高/,
  relaxed: /なるほど|了解|わかった|大丈夫|安心|ほっと/,
} as const;

export function createVrmReactionFromScreenplay(
  screenplay: ScreenplayLike,
  effectMap: VrmEmotionEffectMap = DEFAULT_VRM_EMOTION_EFFECT_MAP,
): VrmAvatarReactionDraft | null {
  const emotion = screenplay.emotion?.toLowerCase().trim();
  const text = screenplay.text ?? '';

  if (!isVrmReactionEmotion(emotion)) return null;
  const effect = effectMap[emotion];
  return effect ? createVrmReactionFromEffect(effect, text) : null;
}

export function createVrmEmotionEffectReactionFromScreenplay(
  screenplay: ScreenplayLike,
  effectMap: VrmEmotionEffectMap = DEFAULT_VRM_EMOTION_EFFECT_MAP,
): VrmEmotionEffectReactionDraft | null {
  const emotion = screenplay.emotion?.toLowerCase().trim();
  if (!isVrmReactionEmotion(emotion)) return null;
  const effect = effectMap[emotion];
  return effect ? { effect } : null;
}

export function createLinkedVrmEmotionEffectReaction(
  controlMode: VrmReactionControlMode,
  screenplay: ScreenplayLike,
  effectMap: VrmEmotionEffectMap,
): VrmEmotionEffectReactionDraft | null {
  return controlMode === 'linked'
    ? createVrmEmotionEffectReactionFromScreenplay(screenplay, effectMap)
    : null;
}

export function createVrmReactionFromEffect(
  effect: VrmEmotionEffect,
  text = '',
): VrmAvatarReactionDraft {
  if (effect === 'happy') {
    return REACTION_KEYWORDS.laugh.test(text)
      ? { type: 'animation', name: 'laugh' }
      : { type: 'emote', name: 'happy', intensity: 0.8, holdMs: 3500 };
  }

  if (effect === 'angry') {
    return REACTION_KEYWORDS.pout.test(text)
      ? { type: 'animation', name: 'pout' }
      : { type: 'emote', name: 'angry', intensity: 0.75, holdMs: 2500 };
  }

  if (effect === 'sad') {
    return REACTION_KEYWORDS.teary.test(text)
      ? { type: 'animation', name: 'teary' }
      : { type: 'emote', name: 'sad', intensity: 0.7, holdMs: 3000 };
  }

  if (effect === 'surprised') {
    return {
      type: 'gesture',
      parts: [
        { name: 'surprised', intensity: 0.7 },
        { name: 'eyeWideLeft', intensity: 0.55 },
        { name: 'eyeWideRight', intensity: 0.55 },
        { name: 'browInnerUp', intensity: 0.45 },
      ],
      holdMs: 1600,
    };
  }

  if (effect === 'relaxed') {
    return { type: 'emote', name: 'relaxed', intensity: 0.45, holdMs: 3000 };
  }

  return {
    type: 'gesture',
    parts: [
      { name: 'relaxed', intensity: 0.28 },
      { name: 'browInnerUp', intensity: 0.42 },
      { name: 'eyeSquintLeft', intensity: 0.18 },
      { name: 'eyeSquintRight', intensity: 0.18 },
    ],
    holdMs: 3000,
  };
}

export function normalizeVrmEmotionEffectMap(
  value: unknown,
): VrmEmotionEffectMap {
  const source =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Partial<VrmEmotionEffectMap>)
      : {};

  return Object.fromEntries(
    VRM_REACTION_EMOTIONS.map((emotion) => {
      const candidate = source[emotion];
      const effect =
        candidate === null || isVrmEmotionEffect(candidate)
          ? candidate
          : DEFAULT_VRM_EMOTION_EFFECT_MAP[emotion];
      return [emotion, effect];
    }),
  ) as VrmEmotionEffectMap;
}

export function isVrmReactionControlMode(
  value: unknown,
): value is VrmReactionControlMode {
  return value === 'none' || value === 'manual' || value === 'linked';
}

export function isVrmEmotionEffect(value: unknown): value is VrmEmotionEffect {
  return VRM_EMOTION_EFFECTS.some((effect) => effect === value);
}

function isVrmReactionEmotion(value: unknown): value is VrmReactionEmotion {
  return VRM_REACTION_EMOTIONS.some((emotion) => emotion === value);
}

export const HAPPY_EYE_SMILE_HOLD_MS = 1500;
export const PREVIEW_EMOTION_HOLD_MS = 1700;

function clampIntensity(intensity: number): number {
  if (!Number.isFinite(intensity)) return 0.8;
  return Math.min(Math.max(intensity, 0), 1);
}

function hasExpressionMatching(
  availableExpressions: ReadonlySet<string>,
  candidates: readonly string[],
): boolean {
  const lowered = new Set(
    [...availableExpressions].map((name) => name.toLowerCase()),
  );
  return candidates.some((candidate) => lowered.has(candidate.toLowerCase()));
}

/**
 * Builds a speech-safe VRM facial reaction for one of the 5 fixed emotions:
 * - happy: momentary anime ^^ eye-smile (~1.5s) then smoothly reopens eyes
 *          into an eyes-open smile (ARKit mouthSmile when available, or
 *          relaxed/fun fallback on basic VRM models) for the rest of speech.
 * - sad / angry: smooth transition with eyes open and mouth free for lip-sync.
 * - surprised: uses eyeWide + browInnerUp when available so the mouth is never
 *              locked open; falls back to brief `surprised` if unavailable.
 * - neutral: smooth reset to neutral.
 */
export function buildSpeechEmotionReaction(
  rawEmotion: string | undefined,
  expressionIntensity = 0.8,
  availableExpressions?: ReadonlySet<string>,
  customMapping?: AvatarEmotionExpressionMap,
): VrmAvatarReactionDraft {
  const emotion: FixedEmotion = normalizeFixedEmotion(rawEmotion);
  const globalScale = clampIntensity(expressionIntensity);
  const mappingEntry = customMapping?.[emotion];

  if (mappingEntry?.expression === EMOTION_MAPPING_NONE) {
    return { type: 'reset', fadeMs: 240 };
  }

  const entryIntensity = mappingEntry
    ? clampIntensity(mappingEntry.intensity)
    : 1;
  const scale = clampIntensity(globalScale * entryIntensity);

  if (mappingEntry && mappingEntry.expression !== EMOTION_MAPPING_AUTO) {
    if (scale <= 0.01) {
      return { type: 'reset', fadeMs: 240 };
    }
    const targetName = resolveMappedExpressionName(
      mappingEntry.expression,
      availableExpressions,
    );
    return {
      type: 'gesture',
      fadeMs: 220,
      parts: [{ name: targetName, intensity: scale, fadeMs: 220 }],
    };
  }

  if (emotion === 'neutral' || scale <= 0.01) {
    return { type: 'reset', fadeMs: 260 };
  }

  if (emotion === 'happy') {
    const hasMouthSmile =
      availableExpressions !== undefined &&
      hasExpressionMatching(availableExpressions, ['mouthSmileLeft']) &&
      hasExpressionMatching(availableExpressions, ['mouthSmileRight']);

    if (hasMouthSmile) {
      return {
        type: 'gesture',
        fadeMs: 220,
        parts: [
          // Momentary anime ^^ eye-close smile (~1.5s), then smoothly opens eyes
          {
            name: 'happy',
            intensity: 0.92 * scale,
            fadeMs: 200,
            holdMs: HAPPY_EYE_SMILE_HOLD_MS,
          },
          // Clearly visible eyes-open smile sustained for the rest of speech
          { name: 'mouthSmileLeft', intensity: 0.62 * scale, fadeMs: 220 },
          { name: 'mouthSmileRight', intensity: 0.62 * scale, fadeMs: 220 },
          { name: 'browOuterUpLeft', intensity: 0.35 * scale, fadeMs: 220 },
          { name: 'browOuterUpRight', intensity: 0.35 * scale, fadeMs: 220 },
        ],
      };
    }

    const hasRelaxed =
      availableExpressions !== undefined &&
      hasExpressionMatching(availableExpressions, ['relaxed', 'fun']);

    if (hasRelaxed) {
      return {
        type: 'gesture',
        fadeMs: 220,
        parts: [
          // Momentary ^^ smile, then smoothly transitions into a clearly visible relaxed/fun smile
          // (>0.5 even at default 0.8 intensity so isBinary VRM 1.0 models like Seed-san stay expressive)
          {
            name: 'happy',
            intensity: 0.95 * scale,
            fadeMs: 200,
            holdMs: HAPPY_EYE_SMILE_HOLD_MS,
          },
          { name: 'relaxed', intensity: 0.82 * scale, fadeMs: 240 },
        ],
      };
    }

    return {
      type: 'gesture',
      fadeMs: 220,
      parts: [{ name: 'happy', intensity: 0.85 * scale, fadeMs: 200 }],
    };
  }

  if (emotion === 'sad') {
    return {
      type: 'gesture',
      fadeMs: 280,
      parts: [
        { name: 'sad', intensity: 0.85 * scale, fadeMs: 280 },
        { name: 'browInnerUp', intensity: 0.65 * scale, fadeMs: 260 },
        { name: 'mouthFrownLeft', intensity: 0.48 * scale, fadeMs: 260 },
        { name: 'mouthFrownRight', intensity: 0.48 * scale, fadeMs: 260 },
      ],
    };
  }

  if (emotion === 'angry') {
    return {
      type: 'gesture',
      fadeMs: 220,
      parts: [
        { name: 'angry', intensity: 0.88 * scale, fadeMs: 220 },
        { name: 'browDownLeft', intensity: 0.68 * scale, fadeMs: 220 },
        { name: 'browDownRight', intensity: 0.68 * scale, fadeMs: 220 },
      ],
    };
  }

  // surprised: prefer eyeWide + browInnerUp so mouth stays 100% free for lip-sync
  const hasEyeWide =
    availableExpressions !== undefined &&
    hasExpressionMatching(availableExpressions, ['eyeWideLeft']) &&
    hasExpressionMatching(availableExpressions, ['eyeWideRight']);

  if (hasEyeWide) {
    return {
      type: 'gesture',
      fadeMs: 180,
      parts: [
        { name: 'eyeWideLeft', intensity: 0.95 * scale, fadeMs: 160 },
        { name: 'eyeWideRight', intensity: 0.95 * scale, fadeMs: 160 },
        { name: 'browInnerUp', intensity: 0.88 * scale, fadeMs: 160 },
      ],
    };
  }

  return {
    type: 'gesture',
    fadeMs: 180,
    parts: [
      {
        name: 'surprised',
        intensity: 0.85 * scale,
        fadeMs: 160,
        holdMs: 2200,
      },
    ],
  };
}

/**
 * Builds a short preview reaction for Settings test buttons (uses zero quota).
 */
export function buildPreviewEmotionReaction(
  emotion: FixedEmotion,
  expressionIntensity = 0.8,
  availableExpressions?: ReadonlySet<string>,
  customMapping?: AvatarEmotionExpressionMap,
): VrmAvatarReactionDraft {
  const globalScale = clampIntensity(expressionIntensity);
  const mappingEntry = customMapping?.[emotion];

  if (mappingEntry?.expression === EMOTION_MAPPING_NONE) {
    return { type: 'reset', fadeMs: 220 };
  }

  const entryIntensity = mappingEntry
    ? clampIntensity(mappingEntry.intensity)
    : 1;
  const scale = clampIntensity(globalScale * entryIntensity);

  if (mappingEntry && mappingEntry.expression !== EMOTION_MAPPING_AUTO) {
    if (scale <= 0.01) {
      return { type: 'reset', fadeMs: 220 };
    }
    const targetName = resolveMappedExpressionName(
      mappingEntry.expression,
      availableExpressions,
    );
    return {
      type: 'gesture',
      fadeMs: 220,
      holdMs: PREVIEW_EMOTION_HOLD_MS,
      parts: [{ name: targetName, intensity: scale, fadeMs: 220 }],
    };
  }

  if (emotion === 'neutral' || scale <= 0.01) {
    return { type: 'reset', fadeMs: 220 };
  }

  if (emotion === 'happy') {
    const hasMouthSmile =
      availableExpressions !== undefined &&
      hasExpressionMatching(availableExpressions, ['mouthSmileLeft']) &&
      hasExpressionMatching(availableExpressions, ['mouthSmileRight']);

    if (hasMouthSmile) {
      return {
        type: 'gesture',
        fadeMs: 220,
        holdMs: PREVIEW_EMOTION_HOLD_MS,
        parts: [
          {
            name: 'happy',
            intensity: 0.92 * scale,
            fadeMs: 200,
            holdMs: HAPPY_EYE_SMILE_HOLD_MS,
          },
          { name: 'mouthSmileLeft', intensity: 0.62 * scale, fadeMs: 220 },
          { name: 'mouthSmileRight', intensity: 0.62 * scale, fadeMs: 220 },
        ],
      };
    }

    const hasRelaxed =
      availableExpressions !== undefined &&
      hasExpressionMatching(availableExpressions, ['relaxed', 'fun']);

    return {
      type: 'gesture',
      fadeMs: 220,
      holdMs: PREVIEW_EMOTION_HOLD_MS,
      parts: hasRelaxed
        ? [
            {
              name: 'happy',
              intensity: 0.95 * scale,
              fadeMs: 200,
              holdMs: HAPPY_EYE_SMILE_HOLD_MS,
            },
            { name: 'relaxed', intensity: 0.82 * scale, fadeMs: 240 },
          ]
        : [{ name: 'happy', intensity: 0.92 * scale, fadeMs: 200 }],
    };
  }

  const speechDraft = buildSpeechEmotionReaction(
    emotion,
    scale,
    availableExpressions,
  );
  if (speechDraft.type === 'gesture') {
    return {
      ...speechDraft,
      holdMs: PREVIEW_EMOTION_HOLD_MS,
    };
  }
  return speechDraft;
}

export function sustainVrmReactionForSpeech(
  draft: VrmAvatarReactionDraft,
  expressionIntensity = 0.8,
  availableExpressions?: ReadonlySet<string>,
): VrmAvatarReactionDraft {
  if (draft.type === 'reset') {
    return draft;
  }

  if (draft.type === 'emote') {
    return buildSpeechEmotionReaction(
      draft.name,
      expressionIntensity,
      availableExpressions,
    );
  }

  if (draft.type === 'animation') {
    const emotion: FixedEmotion =
      draft.name === 'laugh'
        ? 'happy'
        : draft.name === 'pout'
          ? 'angry'
          : 'sad';
    return buildSpeechEmotionReaction(
      emotion,
      expressionIntensity,
      availableExpressions,
    );
  }

  // Gesture draft (e.g. surprised)
  const hasSurprised = draft.parts.some(
    (p) => typeof p.name === 'string' && p.name.toLowerCase() === 'surprised',
  );
  if (hasSurprised) {
    return buildSpeechEmotionReaction(
      'surprised',
      expressionIntensity,
      availableExpressions,
    );
  }

  return buildSpeechEmotionReaction(
    'neutral',
    expressionIntensity,
    availableExpressions,
  );
}

export function withReactionId(
  draft: VrmAvatarReactionDraft,
  id: number,
): VrmAvatarReaction {
  return { ...draft, id } as VrmAvatarReaction;
}

export function withVrmEmotionEffectReactionId(
  draft: VrmEmotionEffectReactionDraft,
  id: number,
): VrmEmotionEffectReaction {
  return { ...draft, id };
}
