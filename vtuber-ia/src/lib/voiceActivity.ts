export interface VadOptions {
  /** Minimum continuous speech duration (ms) to confirm speech / trigger barge-in. */
  minSpeechMs?: number;
  /** Silence duration (ms) after speech to trigger end-of-utterance. */
  silenceMs?: number;
  /** Minimum RMS energy threshold before adaptive noise floor kicks in. */
  baseRmsThreshold?: number;
  /** Minimum zero-crossing rate for voice-like signal (filters pure DC hum). */
  minZcr?: number;
  /** Maximum zero-crossing rate for voice-like signal (filters pure white hiss). */
  maxZcr?: number;
}

export interface VadFrameFeatures {
  rms: number;
  zcr: number;
}

export interface VadUpdateResult {
  isSpeechFrame: boolean;
  speaking: boolean;
  speechStarted: boolean;
  speechEnded: boolean;
  rms: number;
  zcr: number;
  noiseFloor: number;
}

export interface VoiceActivityDetector {
  update: (samples: Float32Array, nowMs: number) => VadUpdateResult;
  reset: () => void;
}

export const DEFAULT_VAD_MIN_SPEECH_MS = 300;
export const DEFAULT_VAD_SILENCE_MS = 900;

export function computeFrameFeatures(samples: Float32Array): VadFrameFeatures {
  if (samples.length === 0) {
    return { rms: 0, zcr: 0 };
  }
  let sumSq = 0;
  let crossings = 0;
  let prev = samples[0];
  for (let i = 0; i < samples.length; i += 1) {
    const val = samples[i];
    sumSq += val * val;
    if (i > 0 && ((prev >= 0 && val < 0) || (prev < 0 && val >= 0))) {
      crossings += 1;
    }
    prev = val;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const zcr = samples.length > 1 ? crossings / (samples.length - 1) : 0;
  return { rms, zcr };
}

/**
 * Lightweight local Voice Activity Detector (adaptive RMS + zero-crossing rate).
 * Confirms speech only after `minSpeechMs` (default 300ms) to avoid false barge-in
 * from keyboard clicks, and signals end-of-phrase after `silenceMs` (default 900ms).
 */
export function createVoiceActivityDetector(
  options: VadOptions = {},
): VoiceActivityDetector {
  const minSpeechMs = options.minSpeechMs ?? DEFAULT_VAD_MIN_SPEECH_MS;
  const silenceMs = options.silenceMs ?? DEFAULT_VAD_SILENCE_MS;
  const baseRmsThreshold = options.baseRmsThreshold ?? 0.018;
  const minZcr = options.minZcr ?? 0.01;
  const maxZcr = options.maxZcr ?? 0.45;

  let noiseFloor = baseRmsThreshold * 0.5;
  let speaking = false;
  let speechCandidateSince: number | null = null;
  let silenceSince: number | null = null;

  return {
    update(samples: Float32Array, nowMs: number): VadUpdateResult {
      const { rms, zcr } = computeFrameFeatures(samples);
      const dynamicThreshold = Math.max(baseRmsThreshold, noiseFloor * 2.4);
      const isSpeechFrame =
        rms >= dynamicThreshold && zcr >= minZcr && zcr <= maxZcr;

      let speechStarted = false;
      let speechEnded = false;

      if (isSpeechFrame) {
        silenceSince = null;
        if (!speaking) {
          if (speechCandidateSince === null) {
            speechCandidateSince = nowMs;
          } else if (nowMs - speechCandidateSince >= minSpeechMs) {
            speaking = true;
            speechStarted = true;
          }
        }
      } else {
        // Slowly adapt noise floor on non-speech frames
        noiseFloor = noiseFloor * 0.92 + rms * 0.08;
        speechCandidateSince = null;
        if (speaking) {
          if (silenceSince === null) {
            silenceSince = nowMs;
          } else if (nowMs - silenceSince >= silenceMs) {
            speaking = false;
            speechEnded = true;
            silenceSince = null;
          }
        }
      }

      return {
        isSpeechFrame,
        speaking,
        speechStarted,
        speechEnded,
        rms,
        zcr,
        noiseFloor,
      };
    },

    reset() {
      noiseFloor = baseRmsThreshold * 0.5;
      speaking = false;
      speechCandidateSince = null;
      silenceSince = null;
    },
  };
}
