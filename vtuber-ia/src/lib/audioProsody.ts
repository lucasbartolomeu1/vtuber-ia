/**
 * Utilitários puros de prosódia e continuidade de áudio entre frases TTS:
 * - Trimming de silêncio excessivo no início/fim de chunks (MP3/WAV) com micro-fades (zero cliques)
 * - Pausas naturais guiadas por pontuação entre frases
 * - Síntese procedural ultra-sutil de inspiração natural antes de frases longas
 * - Coalescência leve de interjeições muito curtas para evitar fala picotada
 */

export interface TrimSilenceOptions {
  /** Amplitude threshold below which audio is considered silence (default 0.008 ≈ -42 dBFS) */
  threshold?: number;
  /** Safety margin kept before the first speech sample in ms (preserves soft consonants) */
  leadingMarginMs?: number;
  /** Safety margin kept after the last speech sample in ms (preserves natural decay) */
  trailingMarginMs?: number;
}

export interface TrimRange {
  startSample: number;
  endSample: number;
}

/**
 * Finds the active audio range inside a PCM channel, trimming excessive encoder/API
 * dead silence while keeping natural consonant attack and tail margins.
 */
export function trimSilenceRange(
  samples: Float32Array,
  sampleRate: number,
  options: TrimSilenceOptions = {},
): TrimRange {
  const len = samples.length;
  if (len === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { startSample: 0, endSample: len };
  }

  const threshold = options.threshold ?? 0.008;
  const leadingMarginSamples = Math.round(
    ((options.leadingMarginMs ?? 18) / 1000) * sampleRate,
  );
  const trailingMarginSamples = Math.round(
    ((options.trailingMarginMs ?? 36) / 1000) * sampleRate,
  );

  let firstActive = -1;
  for (let i = 0; i < len; i += 1) {
    if (Math.abs(samples[i]) >= threshold) {
      firstActive = i;
      break;
    }
  }

  // Entirely silent buffer: keep original bounds so caller handles gracefully
  if (firstActive === -1) {
    return { startSample: 0, endSample: len };
  }

  let lastActive = firstActive;
  for (let i = len - 1; i >= firstActive; i -= 1) {
    if (Math.abs(samples[i]) >= threshold) {
      lastActive = i;
      break;
    }
  }

  const startSample = Math.max(0, firstActive - leadingMarginSamples);
  const endSample = Math.min(len, lastActive + 1 + trailingMarginSamples);

  // Guard against degenerate ultra-short trims (< 40ms)
  const minSamples = Math.round(0.04 * sampleRate);
  if (endSample - startSample < minSamples) {
    return { startSample: 0, endSample: len };
  }

  return { startSample, endSample };
}

/**
 * Applies smooth micro fade-in and fade-out ramps in place so trimmed buffers never click or pop.
 */
export function applyMicroFadesInPlace(
  samples: Float32Array,
  sampleRate: number,
  fadeInMs = 10,
  fadeOutMs = 14,
): void {
  const len = samples.length;
  if (len === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) return;

  const fadeInSamples = Math.min(
    Math.floor(len / 3),
    Math.round((fadeInMs / 1000) * sampleRate),
  );
  const fadeOutSamples = Math.min(
    Math.floor(len / 3),
    Math.round((fadeOutMs / 1000) * sampleRate),
  );

  for (let i = 0; i < fadeInSamples; i += 1) {
    const t = i / Math.max(1, fadeInSamples);
    // Smooth cosine ramp (0 -> 1)
    samples[i] *= 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  for (let i = 0; i < fadeOutSamples; i += 1) {
    const t = i / Math.max(1, fadeOutSamples);
    const idx = len - 1 - i;
    samples[idx] *= 0.5 - 0.5 * Math.cos(Math.PI * t);
  }
}

/**
 * Returns a trimmed copy of a decoded Web Audio `AudioBuffer` with micro-fades applied.
 * Scans across all channels so stereo voices are never clipped unevenly.
 */
export function trimAudioBufferSilence(
  ctx: AudioContext,
  buffer: AudioBuffer,
  options?: TrimSilenceOptions,
): AudioBuffer {
  const numChannels = buffer.numberOfChannels;
  if (numChannels <= 0 || buffer.length === 0) return buffer;

  let startSample = buffer.length;
  let endSample = 0;
  for (let ch = 0; ch < numChannels; ch += 1) {
    const range = trimSilenceRange(
      buffer.getChannelData(ch),
      buffer.sampleRate,
      options,
    );
    startSample = Math.min(startSample, range.startSample);
    endSample = Math.max(endSample, range.endSample);
  }

  if (startSample <= 0 && endSample >= buffer.length) {
    return buffer;
  }

  const trimmedLength = endSample - startSample;
  if (trimmedLength <= 0 || trimmedLength >= buffer.length) {
    return buffer;
  }

  const trimmed = ctx.createBuffer(numChannels, trimmedLength, buffer.sampleRate);
  for (let ch = 0; ch < numChannels; ch += 1) {
    const dest = trimmed.getChannelData(ch);
    dest.set(buffer.getChannelData(ch).subarray(startSample, endSample));
    applyMicroFadesInPlace(dest, buffer.sampleRate);
  }

  return trimmed;
}

/**
 * Computes a natural inter-sentence pause (in ms) based on punctuation and sentence length,
 * emulating human conversational cadence instead of robotic fixed gaps.
 */
export function computeInterSentencePauseMs(
  prevText?: string,
  nextText?: string,
  deterministic = false,
): number {
  const prev = (prevText ?? '').trim();
  const next = (nextText ?? '').trim();

  let baseMs = 150;
  if (!prev) {
    baseMs = 135;
  } else if (/(\.\.\.|…)$/.test(prev) || prev.includes('\n')) {
    baseMs = 250;
  } else if (/[!?]$/.test(prev)) {
    baseMs = prev.length < 24 ? 115 : 175;
  } else if (/\.$/.test(prev)) {
    baseMs = prev.length < 26 ? 120 : 165;
  } else if (/[,;:]$/.test(prev)) {
    baseMs = 95;
  }

  // Slightly deeper pause right before a long sentence so the speaker can "take a breath"
  if (next.length >= 85) {
    baseMs += 45;
  }

  if (deterministic) {
    return Math.round(baseMs);
  }

  // Small organic jitter (±14 ms) avoids metronomic pacing
  const jitter = (Math.random() * 2 - 1) * 14;
  return Math.max(70, Math.round(baseMs + jitter));
}

export interface BreathDecisionParams {
  prevText?: string;
  nextText?: string;
  continuousSpeechSec: number;
  sentenceIndex: number;
}

/**
 * Decides whether a subtle, natural inhale breath should bridge the pause
 * between two consecutive sentences.
 */
export function shouldInsertBreath({
  prevText,
  nextText,
  continuousSpeechSec,
  sentenceIndex,
}: BreathDecisionParams): boolean {
  if (sentenceIndex <= 0) return false;
  const nextLen = (nextText ?? '').trim().length;
  const prevTrimmed = (prevText ?? '').trim();

  // Never breathe before a tiny 1-2 word tail
  if (nextLen > 0 && nextLen < 18) return false;

  // Breathe after ~3.2s of continuous talking, before long sentences, or after ellipsis pauses
  if (continuousSpeechSec >= 3.2) return true;
  if (nextLen >= 75) return true;
  if (/(\.\.\.|…)$/.test(prevTrimmed) && nextLen >= 25) return true;

  return false;
}

/**
 * Synthesizes a subtle, organic soft inhale (pink/band-limited air noise with smooth envelope)
 * at low amplitude (~ -33 dBFS) so transitions between long sentences sound human rather than
 * dropping into dead digital silence.
 */
export function synthesizeBreathSamples(
  sampleRate: number,
  durationMs = 165,
  peakGain = 0.022,
): Float32Array {
  const safeRate = Math.max(8000, Math.round(sampleRate || 24000));
  const length = Math.max(1, Math.round((durationMs / 1000) * safeRate));
  const out = new Float32Array(length);

  // Deterministic LCG seeded slightly per call for gentle texture without harsh bursts
  let seed = (Date.now() & 0xffff) || 1337;
  const nextNoise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Simple 1-pole high-pass (~550 Hz) + 1-pole low-pass (~2300 Hz) approximates soft vocal-tract air
  const hpAlpha = Math.exp((-2 * Math.PI * 550) / safeRate);
  const lpAlpha = 1 - Math.exp((-2 * Math.PI * 2300) / safeRate);

  let prevIn = 0;
  let hpState = 0;
  let lpState = 0;
  let maxAbs = 0;

  for (let i = 0; i < length; i += 1) {
    const raw = nextNoise();
    hpState = hpAlpha * (hpState + raw - prevIn);
    prevIn = raw;
    lpState += lpAlpha * (hpState - lpState);

    const t = i / Math.max(1, length - 1);
    // Asymmetric natural inhale envelope: gentle rise (0..0.32), brief sustain, soft exhale tail (0.55..1)
    let env: number;
    if (t < 0.32) {
      env = Math.sin((t / 0.32) * (Math.PI / 2));
    } else if (t < 0.55) {
      env = 1.0 - (t - 0.32) * 0.45;
    } else {
      const tail = (t - 0.55) / 0.45;
      env = 0.8965 * Math.cos(tail * (Math.PI / 2));
    }

    const sample = lpState * env;
    out[i] = sample;
    const abs = Math.abs(sample);
    if (abs > maxAbs) maxAbs = abs;
  }

  if (maxAbs > 1e-6) {
    const norm = peakGain / maxAbs;
    for (let i = 0; i < length; i += 1) {
      out[i] *= norm;
    }
  }

  return out;
}

export function createBreathAudioBuffer(
  ctx: AudioContext,
  durationMs = 165,
  peakGain = 0.022,
): AudioBuffer {
  const samples = synthesizeBreathSamples(ctx.sampleRate, durationMs, peakGain);
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  return buffer;
}

/**
 * Coalesces very short adjacent sentences (e.g. "Uau!" + "Que legal isso!")
 * into a single TTS chunk so interjections flow naturally with the next phrase
 * instead of creating isolated robotic chunks.
 */
export function coalesceShortSpeechChunks(
  sentences: readonly string[],
  minChunkChars = 22,
  maxCombinedChars = 160,
): string[] {
  if (sentences.length <= 1) return [...sentences];
  const result: string[] = [];

  for (let i = 0; i < sentences.length; i += 1) {
    const current = sentences[i].trim();
    if (!current) continue;

    if (
      result.length > 0 &&
      result[result.length - 1].length < minChunkChars &&
      result[result.length - 1].length + 1 + current.length <= maxCombinedChars
    ) {
      result[result.length - 1] = `${result[result.length - 1]} ${current}`;
    } else {
      result.push(current);
    }
  }

  // If the very last chunk is tiny and fits onto the previous one, merge it too
  if (
    result.length >= 2 &&
    result[result.length - 1].length < minChunkChars &&
    result[result.length - 2].length + 1 + result[result.length - 1].length <=
      maxCombinedChars
  ) {
    const tail = result.pop()!;
    result[result.length - 1] = `${result[result.length - 1]} ${tail}`;
  }

  return result;
}
