import { describe, expect, it } from 'vitest';
import {
  analyzeVisemesFromSamples,
  createZeroVisemes,
  normalizeVisemeWeights,
  smoothVisemeWeights,
} from './visemeLipsync';

function createSineWave(
  freqHz: number,
  sampleRate = 16000,
  durationSec = 0.032,
  amplitude = 0.25,
): Float32Array {
  const length = Math.floor(sampleRate * durationSec);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    samples[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
  }
  return samples;
}

describe('visemeLipsync', () => {
  it('retorna tudo zerado abaixo da porta de silêncio', () => {
    const quiet = createSineWave(850, 16000, 0.032, 0.005);
    const result = analyzeVisemesFromSamples(quiet, 16000, 1.0);
    expect(result.mouthLevel).toBe(0);
    expect(result.visemes).toEqual(createZeroVisemes());
  });

  it('identifica visema "ou" para energia concentrada em graves (~320 Hz)', () => {
    const samples = createSineWave(320, 16000, 0.032, 0.22);
    const result = analyzeVisemesFromSamples(samples, 16000, 1.0);
    expect(result.mouthLevel).toBeGreaterThan(0.1);
    expect(result.visemes.ou).toBeGreaterThan(result.visemes.aa);
    expect(result.visemes.ou).toBeGreaterThan(result.visemes.ih);
  });

  it('identifica visema "aa" para formante aberto médio-grave (~920 Hz)', () => {
    const samples = createSineWave(920, 16000, 0.032, 0.22);
    const result = analyzeVisemesFromSamples(samples, 16000, 1.0);
    expect(result.mouthLevel).toBeGreaterThan(0.1);
    expect(result.visemes.aa).toBeGreaterThan(result.visemes.ou);
    expect(result.visemes.aa).toBeGreaterThan(result.visemes.ih);
  });

  it('identifica visema "ee" para formante médio-agudo (~2000 Hz)', () => {
    const samples = createSineWave(2000, 16000, 0.032, 0.22);
    const result = analyzeVisemesFromSamples(samples, 16000, 1.0);
    expect(result.visemes.ee).toBeGreaterThan(result.visemes.aa);
    expect(result.visemes.ee).toBeGreaterThan(result.visemes.ou);
  });

  it('identifica visema "ih" para formante agudo (~2900 Hz)', () => {
    const samples = createSineWave(2900, 16000, 0.032, 0.22);
    const result = analyzeVisemesFromSamples(samples, 16000, 1.0);
    expect(result.visemes.ih).toBeGreaterThan(result.visemes.aa);
    expect(result.visemes.ih).toBeGreaterThan(result.visemes.ou);
  });

  it('aplica suavização exponencial assimétrica e fecha para zero no silêncio', () => {
    const start = createZeroVisemes();
    const target = { aa: 0.6, ih: 0, ou: 0, ee: 0, oh: 0 };
    const attacked = smoothVisemeWeights(start, target);
    expect(attacked.aa).toBeGreaterThan(0.2);
    expect(attacked.aa).toBeLessThan(0.6);

    let closed = attacked;
    for (let i = 0; i < 6; i += 1) {
      closed = smoothVisemeWeights(closed, createZeroVisemes());
    }
    expect(closed.aa).toBe(0);
  });

  it('normaliza pesos inválidos com segurança', () => {
    expect(normalizeVisemeWeights(null)).toEqual(createZeroVisemes());
    expect(
      normalizeVisemeWeights({ aa: 2, ih: -1, ou: 0.4, ee: Number.NaN, oh: 0.2 }),
    ).toEqual({ aa: 1, ih: 0, ou: 0.4, ee: 0, oh: 0.2 });
  });
});
