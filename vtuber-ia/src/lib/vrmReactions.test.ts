import { describe, expect, it } from 'vitest';
import {
  buildPreviewEmotionReaction,
  buildSpeechEmotionReaction,
  createLinkedVrmEmotionEffectReaction,
  createVrmReactionFromScreenplay,
  DEFAULT_VRM_EMOTION_EFFECT_MAP,
  HAPPY_EYE_SMILE_HOLD_MS,
  PREVIEW_EMOTION_HOLD_MS,
} from './vrmReactions';

describe('createLinkedVrmEmotionEffectReaction', () => {
  it('creates a visual effect immediately in linked mode', () => {
    const reaction = createLinkedVrmEmotionEffectReaction(
      'linked',
      { emotion: 'happy', text: 'うれしい！' },
      DEFAULT_VRM_EMOTION_EFFECT_MAP,
    );

    expect(reaction).toEqual({ effect: 'happy' });
  });

  it('uses a customized emotion effect mapping', () => {
    const reaction = createLinkedVrmEmotionEffectReaction(
      'linked',
      { emotion: 'happy' },
      { ...DEFAULT_VRM_EMOTION_EFFECT_MAP, happy: 'surprised' },
    );

    expect(reaction).toEqual({ effect: 'surprised' });
  });

  it('returns null when the mapping is none', () => {
    const reaction = createLinkedVrmEmotionEffectReaction(
      'linked',
      { emotion: 'happy' },
      { ...DEFAULT_VRM_EMOTION_EFFECT_MAP, happy: null },
    );

    expect(reaction).toBeNull();
  });

  it.each(['none', 'manual'] as const)(
    'does not create an automatic reaction in %s mode',
    (mode) => {
      expect(
        createLinkedVrmEmotionEffectReaction(
          mode,
          { emotion: 'happy' },
          DEFAULT_VRM_EMOTION_EFFECT_MAP,
        ),
      ).toBeNull();
    },
  );

  it('keeps the native VRM reaction separate from the visual effect', () => {
    expect(createVrmReactionFromScreenplay({ emotion: 'happy' })).toMatchObject(
      { type: 'emote', name: 'happy' },
    );
  });
});

describe('buildSpeechEmotionReaction', () => {
  const mikoExpressions = new Set([
    'neutral',
    'happy',
    'sad',
    'angry',
    'surprised',
    'eyeWideLeft',
    'eyeWideRight',
    'browInnerUp',
    'browDownLeft',
    'browDownRight',
    'mouthSmileLeft',
    'mouthSmileRight',
  ]);

  it('closes eyes in happy (^^) only briefly (~1.5s) and keeps eyes-open smile after', () => {
    const reaction = buildSpeechEmotionReaction('happy', 0.8, mikoExpressions);
    expect(reaction.type).toBe('gesture');
    if (reaction.type === 'gesture') {
      const happyPart = reaction.parts.find((p) => p.name === 'happy');
      expect(happyPart).toBeDefined();
      expect(happyPart?.holdMs).toBe(HAPPY_EYE_SMILE_HOLD_MS);
      expect(HAPPY_EYE_SMILE_HOLD_MS).toBeGreaterThanOrEqual(1000);
      expect(HAPPY_EYE_SMILE_HOLD_MS).toBeLessThanOrEqual(2000);

      const smileLeft = reaction.parts.find((p) => p.name === 'mouthSmileLeft');
      expect(smileLeft).toBeDefined();
      expect(smileLeft?.holdMs).toBeUndefined();
    }
  });

  it('avoids locking the mouth open on surprised when eyeWide expressions exist', () => {
    const reaction = buildSpeechEmotionReaction('surprised', 0.8, mikoExpressions);
    expect(reaction.type).toBe('gesture');
    if (reaction.type === 'gesture') {
      expect(reaction.parts.some((p) => p.name === 'surprised')).toBe(false);
      expect(reaction.parts.some((p) => p.name === 'eyeWideLeft')).toBe(true);
    }
  });

  it('returns reset for neutral or zero expression intensity', () => {
    expect(buildSpeechEmotionReaction('neutral', 0.8, mikoExpressions).type).toBe('reset');
    expect(buildSpeechEmotionReaction('happy', 0, mikoExpressions).type).toBe('reset');
  });

  it('builds timed preview reactions for settings test buttons', () => {
    const preview = buildPreviewEmotionReaction('angry', 0.8, mikoExpressions);
    expect(preview.type).toBe('gesture');
    if (preview.type === 'gesture') {
      expect(preview.holdMs).toBe(PREVIEW_EMOTION_HOLD_MS);
    }
  });

  it('keeps a warm smile via relaxed/fun after happy ^^ on VRM 1.0 models without ARKit', () => {
    const seedSanExpressions = new Set([
      'neutral',
      'happy',
      'sad',
      'angry',
      'surprised',
      'relaxed',
      'blink',
      'aa',
    ]);
    const reaction = buildSpeechEmotionReaction('happy', 0.8, seedSanExpressions);
    expect(reaction.type).toBe('gesture');
    if (reaction.type === 'gesture') {
      const happyPart = reaction.parts.find((p) => p.name === 'happy');
      const relaxedPart = reaction.parts.find((p) => p.name === 'relaxed');
      expect(happyPart?.holdMs).toBe(HAPPY_EYE_SMILE_HOLD_MS);
      expect(relaxedPart).toBeDefined();
      expect(relaxedPart?.holdMs).toBeUndefined();
    }

    const preview = buildPreviewEmotionReaction('happy', 0.8, seedSanExpressions);
    expect(preview.type).toBe('gesture');
    if (preview.type === 'gesture') {
      expect(preview.holdMs).toBe(PREVIEW_EMOTION_HOLD_MS);
      expect(preview.parts.some((p) => p.name === 'relaxed')).toBe(true);
    }
  });

  it('falls back to surprised preset on VRM 0.x models without eyeWide (even with Surprised capitalized)', () => {
    const sakuradaExpressions = new Set([
      'neutral',
      'joy',
      'sorrow',
      'angry',
      'fun',
      'Surprised',
      'blink',
      'a',
    ]);
    const reaction = buildSpeechEmotionReaction(
      'surprised',
      0.8,
      sakuradaExpressions,
    );
    expect(reaction.type).toBe('gesture');
    if (reaction.type === 'gesture') {
      expect(reaction.parts).toHaveLength(1);
      expect(reaction.parts[0].name).toBe('surprised');
      expect(reaction.parts[0].holdMs).toBe(2200);
      expect(reaction.parts[0].intensity).toBeGreaterThan(0.5);
    }

    const happy = buildSpeechEmotionReaction('happy', 0.8, sakuradaExpressions);
    expect(happy.type).toBe('gesture');
    if (happy.type === 'gesture') {
      const relaxedPart = happy.parts.find((p) => p.name === 'relaxed');
      expect(relaxedPart).toBeDefined();
      // Must stay > 0.5 at default 0.8 intensity so isBinary VRM 1.0 models (e.g. Seed-san) actually display it
      expect(relaxedPart?.intensity).toBeGreaterThan(0.5);
    }

    const sad = buildSpeechEmotionReaction('sad', 0.8, sakuradaExpressions);
    if (sad.type === 'gesture') {
      expect(sad.parts.find((p) => p.name === 'sad')?.intensity).toBeGreaterThan(0.5);
    }
    const angry = buildSpeechEmotionReaction('angry', 0.8, sakuradaExpressions);
    if (angry.type === 'gesture') {
      expect(angry.parts.find((p) => p.name === 'angry')?.intensity).toBeGreaterThan(0.5);
    }
  });

  it('does not assume ARKit mouthSmile/eyeWide when availableExpressions is undefined', () => {
    const happy = buildSpeechEmotionReaction('happy', 0.8, undefined);
    expect(happy.type).toBe('gesture');
    if (happy.type === 'gesture') {
      expect(happy.parts.some((p) => p.name === 'mouthSmileLeft')).toBe(false);
      expect(happy.parts.some((p) => p.name === 'happy')).toBe(true);
    }

    const surprised = buildSpeechEmotionReaction('surprised', 0.8, undefined);
    expect(surprised.type).toBe('gesture');
    if (surprised.type === 'gesture') {
      expect(surprised.parts.some((p) => p.name === 'eyeWideLeft')).toBe(false);
      expect(surprised.parts.some((p) => p.name === 'surprised')).toBe(true);
    }
  });
});
