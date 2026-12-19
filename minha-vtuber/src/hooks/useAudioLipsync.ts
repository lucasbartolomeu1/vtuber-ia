import { useCallback, useEffect, useRef, useState } from 'react';

/** Noise floor below which the mouth stays completely closed */
const SILENCE_THRESHOLD = 0.022;
/** RMS ceiling that maps to full base mouth openness */
const RMS_CEILING = 0.24;
/** Base maximum VRM mouth weight at gain 1.0 (keeps mouth opening natural) */
const BASE_MAX_OPENNESS = 0.52;
/** Hard upper clamp for VRM mouth weight even at maximum user gain */
const MAX_MOUTH_WEIGHT = 0.85;
/** Analysis window duration in seconds centered on the audible sample */
const ANALYSIS_WINDOW_SECONDS = 0.025;
/** Schedule lookahead so playback starts cleanly without clipping */
const SCHEDULE_LEAD_SECONDS = 0.02;
/** Asymmetric smoothing factors (fast close on pauses so mouth fully shuts) */
const ATTACK_ALPHA = 0.45;
const RELEASE_ALPHA = 0.55;
const SILENCE_RELEASE_ALPHA = 0.7;

interface PlayAudioOptions {
  onStart?: () => void;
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

function computeWindowRms(audioBuffer: AudioBuffer, timeSeconds: number): number {
  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const centerIndex = Math.floor(timeSeconds * sampleRate);
  const halfWindow = Math.max(
    1,
    Math.floor((ANALYSIS_WINDOW_SECONDS * sampleRate) / 2),
  );
  const start = Math.max(0, centerIndex - halfWindow);
  const end = Math.min(totalSamples, centerIndex + halfWindow);
  const count = end - start;
  if (count <= 0) return 0;

  const channelData = audioBuffer.getChannelData(0);
  let sumSq = 0;
  for (let i = start; i < end; i++) {
    const sample = channelData[i];
    sumSq += sample * sample;
  }
  return Math.sqrt(sumSq / count);
}

export function useAudioLipsync(lipSyncGain = 1.0) {
  /** Continuous mouth openness in [0, 1] */
  const [mouthLevel, setMouthLevel] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [smoothedValue, setSmoothedValue] = useState(0);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number>(0);
  const smoothedRef = useRef(0);
  const playbackGenerationRef = useRef(0);
  const lipSyncGainRef = useRef(lipSyncGain);
  lipSyncGainRef.current = lipSyncGain;

  const getAudioContext = useCallback(() => {
    if (!ctxRef.current || ctxRef.current.state === 'closed') {
      ctxRef.current = new AudioContext();
    }
    return ctxRef.current;
  }, []);

  const clearPlayback = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
      } catch {
        // already stopped
      }
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    smoothedRef.current = 0;
    setMouthLevel(0);
    setSmoothedValue(0);
    setIsSpeaking(false);
  }, []);

  const stopCurrent = useCallback(() => {
    playbackGenerationRef.current += 1;
    clearPlayback();
  }, [clearPlayback]);

  const play = useCallback(
    async (
      arrayBuffer: ArrayBuffer,
      options?: PlayAudioOptions,
    ): Promise<void> => {
      const generation = playbackGenerationRef.current + 1;
      playbackGenerationRef.current = generation;
      clearPlayback();

      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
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

      const startTime = ctx.currentTime + SCHEDULE_LEAD_SECONDS;
      const duration = audioBuffer.duration;
      let audibleStarted = false;
      let sourceEnded = false;

      return new Promise<void>((resolve) => {
        const finishPlayback = () => {
          if (generation !== playbackGenerationRef.current) {
            resolve();
            return;
          }
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = 0;
          }
          smoothedRef.current = 0;
          setMouthLevel(0);
          setSmoothedValue(0);
          setIsSpeaking(false);
          sourceRef.current = null;
          resolve();
        };

        const tick = () => {
          if (generation !== playbackGenerationRef.current) return;

          const audibleNow = getAudibleContextTime(ctx);
          const elapsed = audibleNow - startTime;

          // Keep mouth completely closed until audio actually reaches speakers
          if (elapsed < 0) {
            smoothedRef.current = 0;
            setMouthLevel(0);
            setSmoothedValue(0);
            rafRef.current = requestAnimationFrame(tick);
            return;
          }

          if (!audibleStarted) {
            audibleStarted = true;
            setIsSpeaking(true);
            options?.onStart?.();
          }

          if (elapsed >= duration) {
            smoothedRef.current = 0;
            setMouthLevel(0);
            setSmoothedValue(0);
            setIsSpeaking(false);
            if (sourceEnded) {
              finishPlayback();
              return;
            }
            rafRef.current = requestAnimationFrame(tick);
            return;
          }

          const rms = computeWindowRms(audioBuffer, elapsed);
          const effectiveRms =
            rms > SILENCE_THRESHOLD ? rms - SILENCE_THRESHOLD : 0;
          const normalized =
            effectiveRms > 0
              ? Math.pow(Math.min(effectiveRms / RMS_CEILING, 1), 0.85)
              : 0;

          const gainMultiplier = Math.min(
            Math.max(lipSyncGainRef.current, 0.2),
            2.0,
          );
          const targetOpenness = Math.min(
            normalized * BASE_MAX_OPENNESS * gainMultiplier,
            MAX_MOUTH_WEIGHT,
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

          setMouthLevel(smoothedRef.current);
          setSmoothedValue(smoothedRef.current);

          rafRef.current = requestAnimationFrame(tick);
        };

        source.onended = () => {
          sourceEnded = true;
          if (generation !== playbackGenerationRef.current) {
            resolve();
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
            }, Math.min(remainingMs, 400));
          }
        };

        source.start(startTime);
        rafRef.current = requestAnimationFrame(tick);
      });
    },
    [clearPlayback, getAudioContext],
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
    mouthLevel,
    isSpeaking,
    smoothedValue,
    play,
    stop: stopCurrent,
  };
}
