import { describe, expect, it } from 'vitest';
import {
  computeFrameFeatures,
  createVoiceActivityDetector,
} from './voiceActivity';

function makeSineFrame(amplitude: number, freqCycles = 16, length = 512): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freqCycles * i) / length);
  }
  return buf;
}

describe('voiceActivity', () => {
  it('computes RMS and ZCR accurately', () => {
    const silence = new Float32Array(256);
    expect(computeFrameFeatures(silence)).toEqual({ rms: 0, zcr: 0 });

    const voiceLike = makeSineFrame(0.2, 20, 512);
    const features = computeFrameFeatures(voiceLike);
    expect(features.rms).toBeGreaterThan(0.1);
    expect(features.zcr).toBeGreaterThan(0.05);
    expect(features.zcr).toBeLessThan(0.2);
  });

  it('requires >= 300ms of continuous speech to trigger speechStarted (barge-in) and 900ms silence to end', () => {
    const vad = createVoiceActivityDetector({
      minSpeechMs: 300,
      silenceMs: 900,
    });
    const voice = makeSineFrame(0.15, 20, 512);
    const silence = new Float32Array(512);

    // Short spike (100ms) should NOT trigger barge-in
    expect(vad.update(voice, 0).speechStarted).toBe(false);
    expect(vad.update(voice, 100).speechStarted).toBe(false);
    expect(vad.update(silence, 200).speaking).toBe(false);

    // Continuous speech >= 300ms triggers speechStarted
    expect(vad.update(voice, 1000).speechStarted).toBe(false);
    expect(vad.update(voice, 1150).speechStarted).toBe(false);
    const confirmed = vad.update(voice, 1320);
    expect(confirmed.speechStarted).toBe(true);
    expect(confirmed.speaking).toBe(true);

    // Short pause (400ms) keeps speaking active
    expect(vad.update(silence, 1400).speechEnded).toBe(false);
    expect(vad.update(silence, 1800).speaking).toBe(true);

    // Silence >= 900ms ends the phrase
    const ended = vad.update(silence, 2350);
    expect(ended.speechEnded).toBe(true);
    expect(ended.speaking).toBe(false);
  });
});
