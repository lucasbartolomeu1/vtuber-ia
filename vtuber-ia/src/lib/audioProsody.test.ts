import { describe, expect, it } from 'vitest';
import {
  applyMicroFadesInPlace,
  coalesceShortSpeechChunks,
  computeInterSentencePauseMs,
  shouldInsertBreath,
  synthesizeBreathSamples,
  trimSilenceRange,
} from './audioProsody';

describe('audioProsody', () => {
  it('trims excessive leading and trailing silence while preserving attack and tail margins', () => {
    const sampleRate = 1000; // 1 sample = 1 ms for simple arithmetic
    const samples = new Float32Array(1000);
    // Speech active from 300ms to 700ms
    for (let i = 300; i < 700; i += 1) {
      samples[i] = 0.25;
    }

    const range = trimSilenceRange(samples, sampleRate, {
      threshold: 0.01,
      leadingMarginMs: 20,
      trailingMarginMs: 35,
    });

    expect(range.startSample).toBe(280);
    expect(range.endSample).toBe(735);
  });

  it('applies smooth micro fade-in and fade-out ramps with zero clicks at boundaries', () => {
    const sampleRate = 1000;
    const samples = new Float32Array(100).fill(1);
    applyMicroFadesInPlace(samples, sampleRate, 10, 14);

    expect(samples[0]).toBeCloseTo(0, 5);
    expect(samples[samples.length - 1]).toBeCloseTo(0, 5);
    expect(samples[50]).toBeCloseTo(1, 5);
  });

  it('computes natural inter-sentence pauses scaled by punctuation and upcoming sentence length', () => {
    const shortExclaim = computeInterSentencePauseMs('Uau!', 'Que massa!', true);
    const period = computeInterSentencePauseMs(
      'Essa frase tem tamanho normal para conversa.',
      'Outra frase normal.',
      true,
    );
    const ellipsisLong = computeInterSentencePauseMs(
      'Deixa eu pensar um pouco...',
      'Acho que a melhor estratégia para essa fase é ir pela esquerda e pegar o item escondido antes do chefe.',
      true,
    );

    expect(shortExclaim).toBeLessThan(period);
    expect(ellipsisLong).toBeGreaterThan(period);
  });

  it('decides when to insert a subtle breath and synthesizes soft bounded inhale samples', () => {
    expect(
      shouldInsertBreath({
        prevText: 'Primeira frase.',
        nextText: 'Segunda frase curta.',
        continuousSpeechSec: 1.2,
        sentenceIndex: 0,
      }),
    ).toBe(false);

    expect(
      shouldInsertBreath({
        prevText: 'Falei bastante coisa aqui sem parar.',
        nextText: 'E agora vou continuar explicando o plano inteiro com calma.',
        continuousSpeechSec: 3.8,
        sentenceIndex: 1,
      }),
    ).toBe(true);

    const breath = synthesizeBreathSamples(24000, 160, 0.022);
    expect(breath.length).toBe(Math.round(0.16 * 24000));
    let maxAbs = 0;
    for (let i = 0; i < breath.length; i += 1) {
      expect(Number.isFinite(breath[i])).toBe(true);
      maxAbs = Math.max(maxAbs, Math.abs(breath[i]));
    }
    expect(maxAbs).toBeGreaterThan(0.01);
    expect(maxAbs).toBeLessThanOrEqual(0.023);
    expect(Math.abs(breath[0])).toBeLessThan(0.002);
    expect(Math.abs(breath[breath.length - 1])).toBeLessThan(0.002);
  });

  it('coalesces tiny interjections with adjacent sentences while preserving normal sentences', () => {
    expect(
      coalesceShortSpeechChunks(['Uau!', 'Que jogada incrível você fez agora!'], 12),
    ).toEqual(['Uau! Que jogada incrível você fez agora!']);

    expect(
      coalesceShortSpeechChunks(['Primeira frase.', 'Segunda frase.'], 12),
    ).toEqual(['Primeira frase.', 'Segunda frase.']);
  });
});
