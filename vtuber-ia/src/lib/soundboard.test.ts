import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOUNDBOARD_SETTINGS,
  SOUND_EFFECT_IDS,
  isSoundEffectAllowedByCooldown,
  normalizeSoundEffectId,
  normalizeSoundboardSettings,
  playSoundEffect,
} from './soundboard';

describe('soundboard', () => {
  it('normaliza configurações com valores seguros e limites válidos', () => {
    expect(normalizeSoundboardSettings(null)).toEqual(
      DEFAULT_SOUNDBOARD_SETTINGS,
    );
    expect(
      normalizeSoundboardSettings({
        enabled: true,
        volume: 1.5,
        cooldownSeconds: -3,
      }),
    ).toEqual({
      enabled: true,
      volume: 1,
      cooldownSeconds: 0,
    });
  });

  it('aceita apenas IDs da allowlist fixa de SFX', () => {
    for (const id of SOUND_EFFECT_IDS) {
      expect(normalizeSoundEffectId(id)).toBe(id);
    }
    expect(normalizeSoundEffectId('VITÓRIA')).toBe('vitoria');
    expect(normalizeSoundEffectId('desconhecido')).toBeNull();
    expect(normalizeSoundEffectId('')).toBeNull();
  });

  it('respeita o cooldown entre disparos de SFX', () => {
    expect(isSoundEffectAllowedByCooldown(0, 8, 10_000)).toBe(true);
    expect(isSoundEffectAllowedByCooldown(10_000, 8, 15_000)).toBe(false);
    expect(isSoundEffectAllowedByCooldown(10_000, 8, 18_000)).toBe(true);
    expect(isSoundEffectAllowedByCooldown(10_000, 0, 10_001)).toBe(true);
  });

  it('não lança erro em ambiente sem AudioContext (JSDOM)', () => {
    expect(() => playSoundEffect('ding', 0.5)).not.toThrow();
    expect(playSoundEffect('ding', 0)).toBe(false);
  });
});
