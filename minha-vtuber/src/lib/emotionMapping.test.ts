import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP,
  EMOTION_MAPPING_AUTO,
  EMOTION_MAPPING_NONE,
  createDefaultAvatarEmotionExpressionMap,
  getAvatarEmotionExpressionMap,
  isCustomEmotionExpressionMap,
  normalizeAvatarEmotionExpressionMap,
  normalizeEmotionExpressionMapsByAvatar,
  resolveMappedExpressionName,
} from './emotionMapping';
import {
  PREVIEW_EMOTION_HOLD_MS,
  buildPreviewEmotionReaction,
  buildSpeechEmotionReaction,
} from './vrmReactions';

describe('emotionMapping', () => {
  it('returns neutral default map (auto, intensity 1) when missing or invalid', () => {
    const normalized = normalizeAvatarEmotionExpressionMap(null);
    expect(normalized).toEqual(DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP);
    expect(isCustomEmotionExpressionMap(normalized)).toBe(false);

    const invalid = normalizeAvatarEmotionExpressionMap({
      happy: { expression: '   ', intensity: Number.NaN },
      sad: { expression: 'sorrow', intensity: 1.8 },
      angry: { expression: 'none', intensity: -0.5 },
    });
    expect(invalid.happy).toEqual({
      expression: EMOTION_MAPPING_AUTO,
      intensity: 1,
    });
    expect(invalid.sad).toEqual({
      expression: 'sorrow',
      intensity: 1,
    });
    expect(invalid.angry).toEqual({
      expression: EMOTION_MAPPING_NONE,
      intensity: 0,
    });
    expect(isCustomEmotionExpressionMap(invalid)).toBe(true);
  });

  it('normalizes maps by avatarId, ignores forbidden keys and keeps isolated copies', () => {
    const raw = {
      'default-miko': {
        happy: { expression: 'cheekPuff', intensity: 0.65 },
      },
      'custom-1': {
        sad: { expression: 'none', intensity: 0.5 },
      },
      '__proto__': {
        happy: { expression: 'evil', intensity: 1 },
      },
      '   ': {
        happy: { expression: 'ignored', intensity: 1 },
      },
    };
    const maps = normalizeEmotionExpressionMapsByAvatar(raw);
    expect(Object.keys(maps).sort()).toEqual(['custom-1', 'default-miko']);
    expect(maps['default-miko'].happy).toEqual({
      expression: 'cheekPuff',
      intensity: 0.65,
    });
    expect(maps['custom-1'].sad).toEqual({
      expression: EMOTION_MAPPING_NONE,
      intensity: 0.5,
    });

    const fetched = getAvatarEmotionExpressionMap(maps, 'unknown-avatar');
    expect(fetched).toEqual(DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP);
    fetched.happy.expression = 'mutated';
    expect(DEFAULT_AVATAR_EMOTION_EXPRESSION_MAP.happy.expression).toBe(
      EMOTION_MAPPING_AUTO,
    );
  });

  it('resolves exact or case-insensitive expression names from the loaded model', () => {
    const available = new Set(['Joy', 'Sorrow', 'cheekPuff', 'blink']);
    expect(resolveMappedExpressionName('cheekPuff', available)).toBe('cheekPuff');
    expect(resolveMappedExpressionName('joy', available)).toBe('Joy');
    expect(resolveMappedExpressionName('customExpr', available)).toBe('customExpr');
    expect(resolveMappedExpressionName('fun', undefined)).toBe('fun');
  });

  it('applies custom expression, disabled state, and individual intensity in buildSpeechEmotionReaction', () => {
    const available = new Set([
      'neutral',
      'happy',
      'sad',
      'angry',
      'surprised',
      'relaxed',
      'CheekPuff',
      'Fun',
    ]);

    const customMap = createDefaultAvatarEmotionExpressionMap();
    customMap.happy = { expression: 'cheekpuff', intensity: 0.5 };
    customMap.angry = { expression: EMOTION_MAPPING_NONE, intensity: 1 };
    customMap.sad = { expression: EMOTION_MAPPING_AUTO, intensity: 0.5 };
    customMap.neutral = { expression: 'fun', intensity: 0.4 };

    // Custom expression with combined intensity (global 0.8 * entry 0.5 = 0.4)
    const happyReaction = buildSpeechEmotionReaction(
      'happy',
      0.8,
      available,
      customMap,
    );
    expect(happyReaction).toEqual({
      type: 'gesture',
      fadeMs: 220,
      parts: [{ name: 'CheekPuff', intensity: 0.4, fadeMs: 220 }],
    });

    // Disabled emotion resets cleanly
    const angryReaction = buildSpeechEmotionReaction(
      'angry',
      0.8,
      available,
      customMap,
    );
    expect(angryReaction).toEqual({ type: 'reset', fadeMs: 240 });

    // Auto mode scales default intelligent reaction by entry.intensity
    const sadDefault = buildSpeechEmotionReaction('sad', 0.8, available);
    const sadScaled = buildSpeechEmotionReaction(
      'sad',
      0.8,
      available,
      customMap,
    );
    expect(sadDefault.type).toBe('gesture');
    expect(sadScaled.type).toBe('gesture');
    if (sadDefault.type === 'gesture' && sadScaled.type === 'gesture') {
      expect(sadScaled.parts[0].intensity).toBeCloseTo(
        (sadDefault.parts[0].intensity ?? 0) * 0.5,
        5,
      );
    }

    // Even neutral can be mapped to a specific expression when configured
    const neutralCustom = buildSpeechEmotionReaction(
      'neutral',
      1.0,
      available,
      customMap,
    );
    expect(neutralCustom).toEqual({
      type: 'gesture',
      fadeMs: 220,
      parts: [{ name: 'Fun', intensity: 0.4, fadeMs: 220 }],
    });
  });

  it('applies custom expression and disabled state in buildPreviewEmotionReaction', () => {
    const available = new Set(['happy', 'relaxed', 'Surprised']);
    const customMap = createDefaultAvatarEmotionExpressionMap();
    customMap.surprised = { expression: 'relaxed', intensity: 0.75 };
    customMap.happy = { expression: EMOTION_MAPPING_NONE, intensity: 1 };

    const previewCustom = buildPreviewEmotionReaction(
      'surprised',
      0.8,
      available,
      customMap,
    );
    expect(previewCustom.type).toBe('gesture');
    if (previewCustom.type === 'gesture') {
      expect(previewCustom.fadeMs).toBe(220);
      expect(previewCustom.holdMs).toBe(PREVIEW_EMOTION_HOLD_MS);
      expect(previewCustom.parts).toHaveLength(1);
      expect(previewCustom.parts[0].name).toBe('relaxed');
      expect(previewCustom.parts[0].fadeMs).toBe(220);
      expect(previewCustom.parts[0].intensity).toBeCloseTo(0.6, 5);
    }

    const previewDisabled = buildPreviewEmotionReaction(
      'happy',
      0.8,
      available,
      customMap,
    );
    expect(previewDisabled).toEqual({ type: 'reset', fadeMs: 220 });
  });
});
