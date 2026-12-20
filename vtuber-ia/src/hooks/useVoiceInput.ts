import type { RealtimeTranscriptionSession } from '@aituber-onair/transcription';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_LOCAL_VOICE_INPUT,
  DEFAULT_LOCAL_WHISPER_URL,
  type LocalVoiceInputSettings,
  type SttProvider,
  VOICE_INPUT_RESTART_DELAY_MS,
  type VoiceInputMode,
  type VoiceInputNotice,
  type VoiceInputPhase,
  type VoiceInputService,
  checkMicrophoneAvailability,
  createVoiceInputSession,
  isCloudVoiceInputService,
  shouldRetryVoiceInput,
  transcribeAudioWithSttProvider,
  voiceInputNoticeForError,
} from '../lib/voiceInput';
import { createVoiceActivityDetector } from '../lib/voiceActivity';

interface UseVoiceInputOptions {
  mode: VoiceInputMode;
  service: VoiceInputService;
  local?: LocalVoiceInputSettings;
  sttProvider?: SttProvider;
  sttApiKey?: string;
  localWhisperUrl?: string;
  bargeInEnabled?: boolean;
  isAiSpeaking?: boolean;
  onBargeIn?: () => void;
  /** Returns the API key for a cloud service, or an empty string. */
  getApiKey: (service: VoiceInputService) => string;
  /** True while the reply is generated or spoken (pauses listening to avoid echo). */
  busy: boolean;
  /** True when the arbitrator mode does not accept microphone input (e.g. chat-only or paused). */
  disabledByMode?: boolean;
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onUserSpeakingChange?: (speaking: boolean) => void;
}

/**
 * Microphone input for the streamer.
 *
 * - Uses pt-BR Web Speech (or configured service).
 * - Immediately pauses listening whenever the AI starts speaking/thinking (`busy`)
 *   to avoid echo, and resumes in continuous mode after the reply finishes.
 * - Surfaces clear diagnostic notices for permission, unsupported browser,
 *   missing/busy microphone device, or network errors.
 */
export function useVoiceInput({
  mode,
  service,
  local = DEFAULT_LOCAL_VOICE_INPUT,
  sttProvider = 'browser',
  sttApiKey = '',
  localWhisperUrl = DEFAULT_LOCAL_WHISPER_URL,
  bargeInEnabled = false,
  isAiSpeaking = false,
  onBargeIn,
  getApiKey,
  busy,
  disabledByMode = false,
  onInterimTranscript,
  onFinalTranscript,
  onUserSpeakingChange,
}: UseVoiceInputOptions) {
  const [phase, setPhase] = useState<VoiceInputPhase>('idle');
  const [continuousActive, setContinuousActive] = useState(false);
  const [notice, setNotice] = useState<VoiceInputNotice | null>(null);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);

  // Session callbacks outlive renders, so they read the latest values here.
  const modeRef = useRef(mode);
  const serviceRef = useRef(service);
  const localRef = useRef(local);
  const sttProviderRef = useRef<SttProvider>(sttProvider);
  const sttApiKeyRef = useRef(sttApiKey);
  const localWhisperUrlRef = useRef(localWhisperUrl);
  const onBargeInRef = useRef(onBargeIn);
  const getApiKeyRef = useRef(getApiKey);
  const busyRef = useRef(busy);
  const disabledByModeRef = useRef(disabledByMode);
  const onInterimRef = useRef(onInterimTranscript);
  const onFinalRef = useRef(onFinalTranscript);
  const onUserSpeakingChangeRef = useRef(onUserSpeakingChange);
  useLayoutEffect(() => {
    modeRef.current = mode;
    serviceRef.current = service;
    localRef.current = local;
    sttProviderRef.current = sttProvider;
    sttApiKeyRef.current = sttApiKey;
    localWhisperUrlRef.current = localWhisperUrl;
    onBargeInRef.current = onBargeIn;
    getApiKeyRef.current = getApiKey;
    busyRef.current = busy;
    disabledByModeRef.current = disabledByMode;
    onInterimRef.current = onInterimTranscript;
    onFinalRef.current = onFinalTranscript;
    onUserSpeakingChangeRef.current = onUserSpeakingChange;
  });

  const vadCleanupRef = useRef<(() => void) | null>(null);

  const sessionRef = useRef<RealtimeTranscriptionSession | null>(null);
  const sessionServiceRef = useRef<VoiceInputService | null>(null);
  const sessionLocalRef = useRef<LocalVoiceInputSettings | null>(null);
  const generationRef = useRef(0);
  // True from pressing the mic until an utterance is confirmed or stopped.
  const acceptingRef = useRef(false);
  const continuousRef = useRef(false);
  const awaitingReplyRef = useRef(false);
  const retryCountRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const listenRef = useRef<() => void>(() => undefined);

  const updateUserSpeaking = useCallback((speaking: boolean) => {
    setIsUserSpeaking(speaking);
    onUserSpeakingChangeRef.current?.(speaking);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const endContinuous = useCallback(() => {
    continuousRef.current = false;
    awaitingReplyRef.current = false;
    setContinuousActive(false);
  }, []);

  const stopSession = useCallback(() => {
    generationRef.current += 1;
    acceptingRef.current = false;
    vadCleanupRef.current?.();
    vadCleanupRef.current = null;
    setPhase('idle');
    setInterimTranscript('');
    updateUserSpeaking(false);
    void sessionRef.current?.stop().catch(() => undefined);
  }, [updateUserSpeaking]);

  const stopAll = useCallback(() => {
    clearTimer();
    endContinuous();
    stopSession();
  }, [clearTimer, endContinuous, stopSession]);

  /** Listens again after a pause, unless the conversation moved on. */
  const scheduleListen = useCallback(() => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (
        !continuousRef.current ||
        acceptingRef.current ||
        busyRef.current ||
        disabledByModeRef.current
      ) {
        return;
      }
      if (awaitingReplyRef.current) {
        awaitingReplyRef.current = false;
      }
      listenRef.current();
    }, VOICE_INPUT_RESTART_DELAY_MS);
  }, [clearTimer]);

  const handleError = useCallback(
    (code: string, message?: string) => {
      if (!acceptingRef.current) return;
      acceptingRef.current = false;
      setPhase('idle');
      setInterimTranscript('');
      updateUserSpeaking(false);

      if (code === 'no-speech') {
        // Silence is normal while waiting; keep the continuous loop going.
        if (
          continuousRef.current &&
          !awaitingReplyRef.current &&
          !busyRef.current &&
          !disabledByModeRef.current
        ) {
          scheduleListen();
        } else {
          endContinuous();
        }
        return;
      }

      if (
        shouldRetryVoiceInput({
          code,
          message,
          mode: modeRef.current,
          sessionActive: continuousRef.current,
          awaitingReply: awaitingReplyRef.current,
          retryCount: retryCountRef.current,
        })
      ) {
        retryCountRef.current += 1;
        void sessionRef.current?.stop().catch(() => undefined);
        scheduleListen();
        return;
      }

      clearTimer();
      endContinuous();
      setNotice(voiceInputNoticeForError(code, serviceRef.current, message));
      void sessionRef.current?.stop().catch(() => undefined);
    },
    [clearTimer, endContinuous, scheduleListen, updateUserSpeaking],
  );

  const ensureSession = useCallback(
    async (target: VoiceInputService) => {
      const localSettings = localRef.current;
      const sameLocalSettings =
        sessionLocalRef.current?.baseUrl === localSettings.baseUrl &&
        sessionLocalRef.current?.model === localSettings.model &&
        sessionLocalRef.current?.apiKey === localSettings.apiKey;
      if (
        sessionRef.current &&
        sessionServiceRef.current === target &&
        (target !== 'local' || sameLocalSettings)
      ) {
        return sessionRef.current;
      }

      const previous = sessionRef.current;
      sessionRef.current = null;
      sessionServiceRef.current = null;
      if (previous) {
        await previous.dispose().catch(() => undefined);
      }

      const session = createVoiceInputSession(
        target,
        async () => {
          const key = getApiKeyRef.current(target).trim();
          if (!key) throw new Error('Missing API key');
          return key;
        },
        localSettings,
      );

      session.onTranscript((update) => {
        if (sessionRef.current !== session || !acceptingRef.current) return;
        const text = update.text.trim();
        if (!update.isFinal) {
          if (target !== 'local') {
            setInterimTranscript(update.text);
            updateUserSpeaking(Boolean(text));
            onInterimRef.current(update.text);
          }
          return;
        }
        if (!text) return;

        acceptingRef.current = false;
        retryCountRef.current = 0;
        setPhase('idle');
        setInterimTranscript('');
        setLastTranscript(text);
        updateUserSpeaking(false);
        void session.stop().catch(() => undefined);

        if (modeRef.current === 'continuous' && continuousRef.current) {
          awaitingReplyRef.current = true;
        } else {
          endContinuous();
        }
        onFinalRef.current(text);
        if (awaitingReplyRef.current) {
          // Covers replies that fail before the busy flag ever turns on.
          scheduleListen();
        }
      });

      session.onStateChange((state) => {
        if (sessionRef.current !== session) return;
        if (state === 'connecting' || state === 'listening') {
          if (acceptingRef.current) setPhase(state);
          return;
        }
        if (state === 'idle' && acceptingRef.current) {
          // The service closed without a confirmed utterance (silence).
          acceptingRef.current = false;
          setPhase('idle');
          setInterimTranscript('');
          updateUserSpeaking(false);
          if (
            continuousRef.current &&
            !awaitingReplyRef.current &&
            !busyRef.current &&
            !disabledByModeRef.current
          ) {
            scheduleListen();
          } else if (!continuousRef.current) {
            endContinuous();
          }
          return;
        }
        if (state !== 'stopping' && !acceptingRef.current) {
          setPhase('idle');
        }
      });

      session.onError((error) => {
        if (sessionRef.current === session) {
          handleError(error.code, error.message);
        }
      });

      sessionRef.current = session;
      sessionServiceRef.current = target;
      sessionLocalRef.current = { ...localSettings };
      return session;
    },
    [endContinuous, handleError, scheduleListen, updateUserSpeaking],
  );

  const listen = useCallback(() => {
    if (disabledByModeRef.current) {
      return;
    }
    const target = serviceRef.current;
    if (
      isCloudVoiceInputService(target) &&
      !getApiKeyRef.current(target).trim()
    ) {
      clearTimer();
      endContinuous();
      setNotice({ type: 'missing-key', service: target });
      return;
    }

    const generation = ++generationRef.current;
    acceptingRef.current = true;
    setPhase('connecting');

    // Phase 9: Custom STT provider (Groq Whisper / Local Whisper / Deepgram) with local VAD + MediaRecorder
    const activeStt = sttProviderRef.current;
    if (activeStt !== 'browser') {
      void (async () => {
        try {
          if (
            typeof navigator === 'undefined' ||
            !navigator.mediaDevices?.getUserMedia ||
            typeof MediaRecorder === 'undefined'
          ) {
            throw new Error('Navegador não suporta captura de áudio para STT externo.');
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          if (generation !== generationRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          const audioCtx = new AudioContext();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);

          const samples = new Float32Array(analyser.fftSize);
          const vad = createVoiceActivityDetector({
            minSpeechMs: 250,
            silenceMs: 900,
          });
          const recorder = new MediaRecorder(stream);
          const chunks: BlobPart[] = [];
          let speechConfirmed = false;
          let preRollSilenceTicks = 0;
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };

          let intervalId: number | null = null;
          let disposed = false;
          const cleanup = () => {
            if (disposed) return;
            disposed = true;
            if (intervalId !== null) window.clearInterval(intervalId);
            if (recorder.state !== 'inactive') {
              try {
                recorder.stop();
              } catch {
                // ignore
              }
            }
            stream.getTracks().forEach((t) => t.stop());
            void audioCtx.close().catch(() => undefined);
          };
          vadCleanupRef.current = cleanup;

          recorder.onstop = () => {
            if (generation !== generationRef.current) {
              return;
            }
            if (!speechConfirmed) {
              // False-start noise burst before minSpeechMs: reset buffer and keep listening
              chunks.length = 0;
              preRollSilenceTicks = 0;
              return;
            }
            if (chunks.length === 0) {
              cleanup();
              acceptingRef.current = false;
              setPhase('idle');
              updateUserSpeaking(false);
              if (continuousRef.current && !busyRef.current) {
                scheduleListen();
              }
              return;
            }
            const blob = new Blob(chunks, {
              type: recorder.mimeType || 'audio/webm',
            });
            void transcribeAudioWithSttProvider({
              provider: activeStt,
              audioBlob: blob,
              language: 'pt-BR',
              apiKey: sttApiKeyRef.current,
              localWhisperUrl: localWhisperUrlRef.current,
            })
              .then((text) => {
                if (generation !== generationRef.current) return;
                cleanup();
                acceptingRef.current = false;
                setPhase('idle');
                updateUserSpeaking(false);
                if (text) {
                  setLastTranscript(text);
                  if (modeRef.current === 'continuous' && continuousRef.current) {
                    awaitingReplyRef.current = true;
                  } else {
                    endContinuous();
                  }
                  onFinalRef.current(text);
                  if (awaitingReplyRef.current) {
                    scheduleListen();
                  }
                } else if (continuousRef.current && !busyRef.current) {
                  scheduleListen();
                }
              })
              .catch((err) => {
                cleanup();
                const msg = err instanceof Error ? err.message : String(err);
                handleError('stt-provider-failed', msg);
              });
          };

          setPhase('listening');
          intervalId = window.setInterval(() => {
            if (disposed || generation !== generationRef.current) return;
            analyser.getFloatTimeDomainData(samples);
            const res = vad.update(samples, performance.now());
            // Start capturing at the very first speech frame so the initial ~250ms is never clipped
            if (res.isSpeechFrame && recorder.state === 'inactive') {
              chunks.length = 0;
              speechConfirmed = false;
              preRollSilenceTicks = 0;
              recorder.start();
            } else if (
              !res.isSpeechFrame &&
              !speechConfirmed &&
              recorder.state === 'recording'
            ) {
              preRollSilenceTicks += 1;
              if (preRollSilenceTicks >= 6) {
                recorder.stop();
              }
            } else if (res.isSpeechFrame) {
              preRollSilenceTicks = 0;
            }

            if (res.speechStarted) {
              speechConfirmed = true;
              updateUserSpeaking(true);
              if (recorder.state === 'inactive') {
                chunks.length = 0;
                recorder.start();
              }
            } else if (res.speechEnded) {
              updateUserSpeaking(false);
              if (intervalId !== null) {
                window.clearInterval(intervalId);
                intervalId = null;
              }
              if (recorder.state !== 'inactive') {
                recorder.stop();
              } else {
                cleanup();
                acceptingRef.current = false;
                setPhase('idle');
                if (continuousRef.current && !busyRef.current) {
                  scheduleListen();
                }
              }
            }
          }, 50);
        } catch (error) {
          if (generation === generationRef.current && acceptingRef.current) {
            const msg = error instanceof Error ? error.message : String(error ?? '');
            handleError('audio-capture', msg);
          }
        }
      })();
      return;
    }

    void (async () => {
      try {
        if (target === 'browser') {
          const diagnostic = await checkMicrophoneAvailability();
          if (generation !== generationRef.current) return;
          if (!diagnostic.ok && diagnostic.notice) {
            acceptingRef.current = false;
            setPhase('idle');
            clearTimer();
            endContinuous();
            setNotice(diagnostic.notice);
            return;
          }
        }

        const session = await ensureSession(target);
        if (generation !== generationRef.current) return;
        await session.start();
        if (generation !== generationRef.current) {
          await session.stop().catch(() => undefined);
          return;
        }
        if (acceptingRef.current) setPhase('listening');
      } catch (error) {
        // Invalid URLs or startup failures can throw before an onError listener fires.
        if (generation === generationRef.current && acceptingRef.current) {
          const code =
            error && typeof error === 'object' && 'code' in error
              ? String(error.code)
              : 'connection-failed';
          const message =
            error instanceof Error ? error.message : String(error ?? '');
          handleError(code, message);
        }
      }
    })();
  }, [clearTimer, endContinuous, ensureSession, handleError, scheduleListen, updateUserSpeaking]);
  useLayoutEffect(() => {
    listenRef.current = listen;
  }, [listen]);

  const toggle = useCallback(() => {
    if (acceptingRef.current || continuousRef.current) {
      stopAll();
      return;
    }
    if (busyRef.current || disabledByModeRef.current) return;

    setNotice(null);
    retryCountRef.current = 0;
    if (modeRef.current === 'continuous') {
      continuousRef.current = true;
      setContinuousActive(true);
    }
    listen();
  }, [listen, stopAll]);

  // Pause listening immediately whenever the AI starts speaking/thinking (avoids echo)
  // and resume in continuous mode once the AI finishes.
  useEffect(() => {
    if (busy) {
      clearTimer();
      if (acceptingRef.current) {
        if (continuousRef.current) {
          awaitingReplyRef.current = true;
        }
        stopSession();
      }
      return;
    }

    if (
      !busy &&
      !disabledByMode &&
      continuousRef.current &&
      (awaitingReplyRef.current || !acceptingRef.current)
    ) {
      scheduleListen();
    }
  }, [busy, clearTimer, disabledByMode, scheduleListen, stopSession]);

  // Stop listening if arbitrator mode switches to chat-only or paused.
  useEffect(() => {
    if (disabledByMode && (acceptingRef.current || continuousRef.current)) {
      stopAll();
    }
  }, [disabledByMode, stopAll]);

  // Phase 9: Barge-in monitor while AI is speaking (only when explicitly enabled by user)
  useEffect(() => {
    if (!bargeInEnabled || !isAiSpeaking || disabledByMode) {
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let intervalId: number | null = null;

    const cleanup = () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    };

    void navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;
        audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(mediaStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);

        const samples = new Float32Array(analyser.fftSize);
        const vad = createVoiceActivityDetector({
          minSpeechMs: 300,
          silenceMs: 900,
          baseRmsThreshold: 0.04,
        });

        intervalId = window.setInterval(() => {
          if (cancelled) return;
          analyser.getFloatTimeDomainData(samples);
          const res = vad.update(samples, performance.now());
          if (res.speechStarted) {
            cleanup();
            onBargeInRef.current?.();
          }
        }, 50);
      })
      .catch(() => {
        // Ignore mic permission errors during passive barge-in monitor
      });

    return cleanup;
  }, [bargeInEnabled, isAiSpeaking, disabledByMode]);

  useEffect(() => {
    return () => {
      generationRef.current += 1;
      acceptingRef.current = false;
      continuousRef.current = false;
      vadCleanupRef.current?.();
      vadCleanupRef.current = null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      const session = sessionRef.current;
      sessionRef.current = null;
      void session?.dispose().catch(() => undefined);
    };
  }, []);

  /** Call before switching mode or service so the old session ends. */
  const reset = useCallback(() => {
    stopAll();
    setNotice(null);
  }, [stopAll]);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return {
    phase,
    continuousActive,
    notice,
    interimTranscript,
    lastTranscript,
    isUserSpeaking,
    toggle,
    stop: stopAll,
    reset,
    clearNotice,
  };
}
