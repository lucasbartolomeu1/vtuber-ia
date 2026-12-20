import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeInterSentencePauseMs,
  createBreathAudioBuffer,
  shouldInsertBreath,
  trimAudioBufferSilence,
} from '../lib/audioProsody';
import {
  analyzeVisemesFromAudioBuffer,
  areVisemesEqual,
  createZeroVisemes,
  smoothVisemeWeights,
  type VisemeWeights,
} from '../lib/visemeLipsync';

/** Schedule lookahead so playback starts cleanly without clipping */
const SCHEDULE_LEAD_SECONDS = 0.025;
/** Extra lead right after AudioContext resumes from suspended so first syllable never clips on cold output devices */
const COLD_RESUME_LEAD_SECONDS = 0.065;
/** Short grace period before setting isSpeaking=false between consecutive sentences so UI/VRM never flickers */
const INTER_SENTENCE_SPEAKING_GRACE_MS = 280;
/** Asymmetric smoothing factors (fast close on pauses so mouth fully shuts) */
const ATTACK_ALPHA = 0.45;
const RELEASE_ALPHA = 0.55;
const SILENCE_RELEASE_ALPHA = 0.7;

export interface PlayAudioOptions {
  onStart?: () => void;
  onBreath?: () => void;
  text?: string;
  sentenceIndex?: number;
  hasMore?: boolean;
}

type AudioContextWithLatency = AudioContext & {
  outputLatency?: number;
};

function getAudibleContextTime(ctx: AudioContext): number {
  const ctxWithLatency = ctx as AudioContextWithLatency;
  if (typeof ctx.getOutputTimestamp === 'function') {
    const ts = ctx.getOutputTimestamp();
    if (
      ts &&
      typeof ts.contextTime === 'number' &&
      typeof ts.performanceTime === 'number' &&
      ts.contextTime > 0 &&
      ts.performanceTime > 0
    ) {
      const perfDelta = (performance.now() - ts.performanceTime) / 1000;
      return ts.contextTime + Math.max(0, Math.min(perfDelta, 0.2));
    }
  }
  const outputLatency =
    (ctxWithLatency.outputLatency ?? 0) + (ctx.baseLatency ?? 0);
  return ctx.currentTime - outputLatency;
}

export function useAudioLipsync(lipSyncGain = 1.0) {
  /** Continuous mouth openness in [0, 1] stored in a ref to avoid 60fps React re-renders */
  const mouthLevelRef = useRef(0);
  /** Real-time vowel viseme weights stored in a ref to avoid 60fps React re-renders */
  const visemesRef = useRef<VisemeWeights>(createZeroVisemes());
  const [isSpeaking, setIsSpeaking] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const preloadCacheRef = useRef<WeakMap<ArrayBuffer, Promise<AudioBuffer>>>(
    new WeakMap(),
  );
  const lastScheduledEndRef = useRef<number>(0);
  const lastSpokenTextRef = useRef<string>('');
  const continuousSpeechSecRef = useRef<number>(0);
  const speakingClearTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number>(0);
  const smoothedRef = useRef(0);
  const smoothedVisemesRef = useRef<VisemeWeights>(createZeroVisemes());
  const playbackGenerationRef = useRef(0);
  const lipSyncGainRef = useRef(lipSyncGain);
  useEffect(() => {
    lipSyncGainRef.current = lipSyncGain;
  }, [lipSyncGain]);
  const mouthListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const visemeListenersRef = useRef<Set<(visemes: VisemeWeights) => void>>(
    new Set(),
  );
  const breathListenersRef = useRef<Set<() => void>>(new Set());

  const emitMouthLevel = useCallback((level: number) => {
    const prev = mouthLevelRef.current;
    mouthLevelRef.current = level;
    if (prev !== level) {
      for (const listener of mouthListenersRef.current) {
        listener(level);
      }
    }
  }, []);

  const emitVisemes = useCallback((visemes: VisemeWeights) => {
    const prev = visemesRef.current;
    visemesRef.current = visemes;
    if (!areVisemesEqual(prev, visemes)) {
      for (const listener of visemeListenersRef.current) {
        listener(visemes);
      }
    }
  }, []);

  const subscribeMouthLevel = useCallback(
    (listener: (level: number) => void) => {
      mouthListenersRef.current.add(listener);
      return () => {
        mouthListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const subscribeVisemes = useCallback(
    (listener: (visemes: VisemeWeights) => void) => {
      visemeListenersRef.current.add(listener);
      return () => {
        visemeListenersRef.current.delete(listener);
      };
    },
    [],
  );

  const subscribeBreath = useCallback((listener: () => void) => {
    breathListenersRef.current.add(listener);
    return () => {
      breathListenersRef.current.delete(listener);
    };
  }, []);

  const emitBreath = useCallback(() => {
    for (const listener of breathListenersRef.current) {
      listener();
    }
  }, []);

  const getAudioContext = useCallback(() => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      ctxRef.current = new AudioContext();
    }
    return ctxRef.current;
  }, []);

  const decodeAndTrimBuffer = useCallback(
    (arrayBuffer: ArrayBuffer): Promise<AudioBuffer> => {
      const cached = preloadCacheRef.current.get(arrayBuffer);
      if (cached) return cached;

      const ctx = getAudioContext();
      const promise = ctx
        .decodeAudioData(arrayBuffer.slice(0))
        .then((decoded) => trimAudioBufferSilence(ctx, decoded))
        .catch((err) => {
          preloadCacheRef.current.delete(arrayBuffer);
          throw err;
        });

      preloadCacheRef.current.set(arrayBuffer, promise);
      return promise;
    },
    [getAudioContext],
  );

  const preload = useCallback(
    (arrayBuffer: ArrayBuffer) => {
      if (!arrayBuffer || arrayBuffer.byteLength === 0) return;
      void decodeAndTrimBuffer(arrayBuffer).catch(() => undefined);
    },
    [decodeAndTrimBuffer],
  );

  const cancelSpeakingClearTimer = useCallback(() => {
    if (speakingClearTimerRef.current !== null) {
      window.clearTimeout(speakingClearTimerRef.current);
      speakingClearTimerRef.current = null;
    }
  }, []);

  const clearPlayback = useCallback(
    (resetContinuity = true) => {
      cancelSpeakingClearTimer();
      for (const activeSource of activeSourcesRef.current) {
        try {
          activeSource.stop();
        } catch {
          // already stopped
        }
        try {
          activeSource.disconnect();
        } catch {
          // ignore
        }
      }
      activeSourcesRef.current.clear();
      if (sourceRef.current) {
        try {
          sourceRef.current.stop();
        } catch {
          // already stopped
        }
        try {
          sourceRef.current.disconnect();
        } catch {
          // ignore
        }
        sourceRef.current = null;
      }
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      smoothedRef.current = 0;
      smoothedVisemesRef.current = createZeroVisemes();
      emitMouthLevel(0);
      emitVisemes(smoothedVisemesRef.current);
      if (resetContinuity) {
        lastScheduledEndRef.current = 0;
        lastSpokenTextRef.current = '';
        continuousSpeechSecRef.current = 0;
        setIsSpeaking(false);
      }
    },
    [cancelSpeakingClearTimer, emitMouthLevel, emitVisemes],
  );

  const stopCurrent = useCallback(() => {
    playbackGenerationRef.current += 1;
    clearPlayback(true);
  }, [clearPlayback]);

  const play = useCallback(
    async (
      arrayBuffer: ArrayBuffer,
      options?: PlayAudioOptions,
    ): Promise<void> => {
      const generation = playbackGenerationRef.current + 1;
      playbackGenerationRef.current = generation;

      const ctx = getAudioContext();
      const nowBeforeDecode = ctx.currentTime;
      const isContinuation =
        lastScheduledEndRef.current > 0 &&
        nowBeforeDecode - lastScheduledEndRef.current < 0.65 &&
        (options?.sentenceIndex ?? 1) > 0;

      clearPlayback(!isContinuation);

      const wasSuspended = ctx.state === 'suspended';
      if (wasSuspended) {
        await ctx.resume();
      }

      const audioBuffer = await decodeAndTrimBuffer(arrayBuffer);
      if (generation !== playbackGenerationRef.current) {
        return;
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;

      const gain = ctx.createGain();
      gain.gain.value = 1.0;

      source.connect(gain);
      gain.connect(ctx.destination);

      sourceRef.current = source;
      activeSourcesRef.current.add(source);

      const leadSeconds = wasSuspended
        ? COLD_RESUME_LEAD_SECONDS
        : SCHEDULE_LEAD_SECONDS;
      const now = ctx.currentTime;

      let startTime = now + leadSeconds;
      if (isContinuation) {
        const pauseMs = computeInterSentencePauseMs(
          lastSpokenTextRef.current,
          options?.text,
        );
        const wantBreath = shouldInsertBreath({
          prevText: lastSpokenTextRef.current,
          nextText: options?.text,
          continuousSpeechSec: continuousSpeechSecRef.current,
          sentenceIndex: options?.sentenceIndex ?? 1,
        });

        // Target natural cadence relative to previous sentence end (never in the past)
        const desiredStart = lastScheduledEndRef.current + pauseMs / 1000;
        if (wantBreath) {
          const breathDurationMs = 165;
          const breathStart = Math.max(
            now + 0.01,
            lastScheduledEndRef.current + 0.015,
          );
          const breathBuffer = createBreathAudioBuffer(ctx, breathDurationMs);
          const breathSource = ctx.createBufferSource();
          breathSource.buffer = breathBuffer;
          breathSource.connect(ctx.destination);
          activeSourcesRef.current.add(breathSource);
          breathSource.onended = () => {
            activeSourcesRef.current.delete(breathSource);
            try {
              breathSource.disconnect();
            } catch {
              // ignore
            }
          };
          breathSource.start(breathStart);
          options?.onBreath?.();
          emitBreath();
          continuousSpeechSecRef.current = 0;

          // Ensure next sentence starts right after the soft inhale finishes
          startTime = Math.max(
            now + leadSeconds,
            desiredStart,
            breathStart + breathDurationMs / 1000 + 0.018,
          );
        } else {
          startTime = Math.max(now + leadSeconds, desiredStart);
        }
      } else {
        continuousSpeechSecRef.current = 0;
      }

      const duration = audioBuffer.duration;
      lastScheduledEndRef.current = startTime + duration;
      lastSpokenTextRef.current = options?.text ?? '';
      continuousSpeechSecRef.current += duration;

      let audibleStarted = false;
      let sourceEnded = false;
      const keepSpeakingAlive = Boolean(options?.hasMore);

      return new Promise<void>((resolve) => {
        let resolved = false;
        const finishPlayback = () => {
          if (resolved) return;
          resolved = true;
          activeSourcesRef.current.delete(source);
          if (generation !== playbackGenerationRef.current) {
            resolve();
            return;
          }
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = 0;
          }
          smoothedRef.current = 0;
          smoothedVisemesRef.current = createZeroVisemes();
          emitMouthLevel(0);
          emitVisemes(smoothedVisemesRef.current);
          sourceRef.current = null;
          if (keepSpeakingAlive) {
            // Keep isSpeaking=true across consecutive sentences to prevent VRM thinking/lookAt flicker;
            // auto-clear if the next chunk does not arrive shortly.
            cancelSpeakingClearTimer();
            speakingClearTimerRef.current = window.setTimeout(() => {
              if (generation === playbackGenerationRef.current) {
                setIsSpeaking(false);
              }
            }, INTER_SENTENCE_SPEAKING_GRACE_MS);
          } else {
            cancelSpeakingClearTimer();
            setIsSpeaking(false);
          }
          resolve();
        };

        const tick = () => {
          if (generation !== playbackGenerationRef.current) return;

          const audibleNow = getAudibleContextTime(ctx);
          const elapsed = audibleNow - startTime;

          // Keep mouth completely closed until audio actually reaches speakers
          if (elapsed < 0) {
            smoothedRef.current = 0;
            smoothedVisemesRef.current = createZeroVisemes();
            emitMouthLevel(0);
            emitVisemes(smoothedVisemesRef.current);
            rafRef.current = requestAnimationFrame(tick);
            return;
          }

          if (!audibleStarted) {
            audibleStarted = true;
            cancelSpeakingClearTimer();
            setIsSpeaking(true);
            options?.onStart?.();
          }

          if (elapsed >= duration) {
            smoothedRef.current = 0;
            smoothedVisemesRef.current = createZeroVisemes();
            emitMouthLevel(0);
            emitVisemes(smoothedVisemesRef.current);
            if (!keepSpeakingAlive) {
              setIsSpeaking(false);
            }
            if (sourceEnded) {
              finishPlayback();
              return;
            }
            rafRef.current = requestAnimationFrame(tick);
            return;
          }

          const { mouthLevel: targetOpenness, visemes: targetVisemes } =
            analyzeVisemesFromAudioBuffer(
              audioBuffer,
              elapsed,
              lipSyncGainRef.current,
            );

          const alpha =
            targetOpenness === 0
              ? SILENCE_RELEASE_ALPHA
              : targetOpenness > smoothedRef.current
                ? ATTACK_ALPHA
                : RELEASE_ALPHA;
          const nextSmoothed =
            smoothedRef.current + (targetOpenness - smoothedRef.current) * alpha;
          smoothedRef.current = nextSmoothed < 0.01 ? 0 : nextSmoothed;

          smoothedVisemesRef.current = smoothVisemeWeights(
            smoothedVisemesRef.current,
            targetVisemes,
            ATTACK_ALPHA,
            RELEASE_ALPHA,
            SILENCE_RELEASE_ALPHA,
          );

          emitMouthLevel(smoothedRef.current);
          emitVisemes(smoothedVisemesRef.current);

          rafRef.current = requestAnimationFrame(tick);
        };

        source.onended = () => {
          sourceEnded = true;
          if (generation !== playbackGenerationRef.current) {
            finishPlayback();
            return;
          }
          const audibleNow = getAudibleContextTime(ctx);
          const remainingMs = Math.max(
            0,
            (startTime + duration - audibleNow) * 1000,
          );
          if (remainingMs <= 16) {
            finishPlayback();
          } else {
            window.setTimeout(() => {
              finishPlayback();
            }, Math.min(remainingMs, keepSpeakingAlive ? 90 : 220));
          }
        };

        source.start(startTime);
        rafRef.current = requestAnimationFrame(tick);
      });
    },
    [
      cancelSpeakingClearTimer,
      clearPlayback,
      decodeAndTrimBuffer,
      emitBreath,
      emitMouthLevel,
      emitVisemes,
      getAudioContext,
    ],
  );

  useEffect(() => {
    return () => {
      stopCurrent();
      if (ctxRef.current && ctxRef.current.state !== 'closed') {
        void ctxRef.current.close();
      }
    };
  }, [stopCurrent]);

  return {
    mouthLevelRef,
    subscribeMouthLevel,
    visemesRef,
    subscribeVisemes,
    subscribeBreath,
    isSpeaking,
    preload,
    play,
    stop: stopCurrent,
  };
}
