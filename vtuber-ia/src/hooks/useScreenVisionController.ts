import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeDHashFromLuma9x8,
  createVisionChangeDebouncer,
  evaluateVisualChange,
  type PrivacyMask,
  type ScreenVisionSettings,
  type VisualFrameSignature,
} from '../lib/screenVision';

export interface ObsVisionBridge {
  isConnected: boolean;
  sourceName: string;
  captureScreenshot: (
    sourceName?: string,
    maxDimension?: number,
    jpegQuality?: number,
  ) => Promise<string | null>;
}

interface ScreenVisionControllerOptions {
  settings: ScreenVisionSettings;
  visionCallsToday: number;
  disabled?: boolean;
  obsVision?: ObsVisionBridge;
  onCapture: (imageDataUrl: string, prompt: string) => Promise<void> | void;
  onEnabledChange: (enabled: boolean) => void;
  onDeviceIdChange: (deviceId: string) => void;
}

const ANALYSIS_WIDTH = 36;
const ANALYSIS_HEIGHT = 24;

function captureMaskedFrame(
  video: HTMLVideoElement,
  maxDimension: 512 | 768,
  jpegQuality: number,
  privacyMasks: readonly PrivacyMask[],
): string | null {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  if (!srcW || !srcH) {
    return null;
  }

  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    return null;
  }

  canvas.width = targetW;
  canvas.height = targetH;
  context.drawImage(video, 0, 0, targetW, targetH);

  // Paint solid black rectangles over privacy masks before encoding JPEG
  if (privacyMasks.length > 0) {
    context.fillStyle = '#000000';
    for (const mask of privacyMasks) {
      const mx = Math.floor(mask.x * targetW);
      const my = Math.floor(mask.y * targetH);
      const mw = Math.ceil(mask.width * targetW);
      const mh = Math.ceil(mask.height * targetH);
      context.fillRect(mx, my, mw, mh);
    }
  }

  return canvas.toDataURL('image/jpeg', jpegQuality);
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function applyPrivacyMasksToDataUrl(
  dataUrl: string,
  maxDimension: 512 | 768,
  jpegQuality: number,
  privacyMasks: readonly PrivacyMask[],
): Promise<{
  maskedDataUrl: string;
  image: HTMLImageElement;
} | null> {
  const img = await loadImageElement(dataUrl);
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return null;
  }

  const scale = Math.min(
    1,
    maxDimension / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  canvas.width = targetW;
  canvas.height = targetH;
  ctx.drawImage(img, 0, 0, targetW, targetH);

  if (privacyMasks.length > 0) {
    ctx.fillStyle = '#000000';
    for (const mask of privacyMasks) {
      ctx.fillRect(
        Math.floor(mask.x * targetW),
        Math.floor(mask.y * targetH),
        Math.ceil(mask.width * targetW),
        Math.ceil(mask.height * targetH),
      );
    }
  }

  return {
    maskedDataUrl: canvas.toDataURL('image/jpeg', jpegQuality),
    image: img,
  };
}

function extractFrameSignatureFromDrawable(
  drawable: HTMLVideoElement | HTMLImageElement,
  dHashCanvas: HTMLCanvasElement,
  lumaCanvas: HTMLCanvasElement,
  privacyMasks: readonly PrivacyMask[],
): VisualFrameSignature | null {
  const width =
    drawable instanceof HTMLVideoElement
      ? drawable.videoWidth
      : drawable.naturalWidth;
  const height =
    drawable instanceof HTMLVideoElement
      ? drawable.videoHeight
      : drawable.naturalHeight;
  if (!width || !height) {
    return null;
  }

  const dHashCtx = dHashCanvas.getContext('2d', { willReadFrequently: true });
  const lumaCtx = lumaCanvas.getContext('2d', { willReadFrequently: true });
  if (!dHashCtx || !lumaCtx) {
    return null;
  }

  dHashCanvas.width = 9;
  dHashCanvas.height = 8;
  dHashCtx.drawImage(drawable, 0, 0, 9, 8);
  if (privacyMasks.length > 0) {
    dHashCtx.fillStyle = '#000000';
    for (const mask of privacyMasks) {
      dHashCtx.fillRect(
        Math.floor(mask.x * 9),
        Math.floor(mask.y * 8),
        Math.ceil(mask.width * 9),
        Math.ceil(mask.height * 8),
      );
    }
  }
  const dHashData = dHashCtx.getImageData(0, 0, 9, 8).data;
  const luma9x8 = new Uint8Array(72);
  for (let i = 0; i < 72; i += 1) {
    const o = i * 4;
    luma9x8[i] = Math.round(
      0.299 * dHashData[o] + 0.587 * dHashData[o + 1] + 0.114 * dHashData[o + 2],
    );
  }
  const dHash = computeDHashFromLuma9x8(luma9x8);

  lumaCanvas.width = ANALYSIS_WIDTH;
  lumaCanvas.height = ANALYSIS_HEIGHT;
  lumaCtx.drawImage(drawable, 0, 0, ANALYSIS_WIDTH, ANALYSIS_HEIGHT);
  const lumaData = lumaCtx.getImageData(
    0,
    0,
    ANALYSIS_WIDTH,
    ANALYSIS_HEIGHT,
  ).data;
  const totalPixels = ANALYSIS_WIDTH * ANALYSIS_HEIGHT;
  const luma = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const o = i * 4;
    luma[i] = Math.round(
      0.299 * lumaData[o] + 0.587 * lumaData[o + 1] + 0.114 * lumaData[o + 2],
    );
  }

  return {
    dHash,
    luma,
    width: ANALYSIS_WIDTH,
    height: ANALYSIS_HEIGHT,
  };
}

export function useScreenVisionController({
  settings,
  visionCallsToday,
  disabled = false,
  obsVision,
  onCapture,
  onEnabledChange,
  onDeviceIdChange,
}: ScreenVisionControllerOptions) {
  const captureVideoRef = useRef<HTMLVideoElement | null>(null);
  const dHashCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lumaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const obsCapturingRef = useRef(false);
  const lastObsFrameRef = useRef<string | null>(null);
  const captureRunningRef = useRef(false);
  const lastSignatureRef = useRef<VisualFrameSignature | null>(null);
  const lastProactiveSentAtRef = useRef(0);
  const debouncerRef = useRef(createVisionChangeDebouncer(1500));

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [obsCapturing, setObsCapturing] = useState(false);
  const [obsPreviewUrl, setObsPreviewUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const settingsRef = useRef(settings);
  const obsVisionRef = useRef(obsVision);
  const visionCallsTodayRef = useRef(visionCallsToday);
  const onCaptureRef = useRef(onCapture);
  const onEnabledChangeRef = useRef(onEnabledChange);

  useEffect(() => {
    settingsRef.current = settings;
    obsVisionRef.current = obsVision;
    visionCallsTodayRef.current = visionCallsToday;
    onCaptureRef.current = onCapture;
    onEnabledChangeRef.current = onEnabledChange;
  }, [settings, obsVision, visionCallsToday, onCapture, onEnabledChange]);

  const ensureCaptureVideo = useCallback(() => {
    if (captureVideoRef.current) {
      return captureVideoRef.current;
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    captureVideoRef.current = video;
    return video;
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const nextDevices = (
        await navigator.mediaDevices.enumerateDevices()
      ).filter((device) => device.kind === 'videoinput');
      setDevices(nextDevices);

      if (!settingsRef.current.deviceId && nextDevices[0]?.deviceId) {
        onDeviceIdChange(nextDevices[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, [onDeviceIdChange]);

  const stopCapture = useCallback(() => {
    const currentStream = streamRef.current;
    if (currentStream) {
      currentStream.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    obsCapturingRef.current = false;
    lastObsFrameRef.current = null;
    setObsCapturing(false);
    setObsPreviewUrl(null);
    setStream(null);
    lastSignatureRef.current = null;
    debouncerRef.current.reset();

    if (captureVideoRef.current) {
      captureVideoRef.current.srcObject = null;
    }
    onEnabledChangeRef.current(false);
  }, []);

  const captureObsMaskedFrame = useCallback(async () => {
    const bridge = obsVisionRef.current;
    if (!bridge || !bridge.isConnected || !bridge.sourceName.trim()) {
      return null;
    }
    const { maxDimension, jpegQuality, privacyMasks } = settingsRef.current;
    const rawDataUrl = await bridge.captureScreenshot(
      bridge.sourceName,
      maxDimension,
      jpegQuality,
    );
    if (!rawDataUrl) return null;
    const masked = await applyPrivacyMasksToDataUrl(
      rawDataUrl,
      maxDimension,
      jpegQuality,
      privacyMasks,
    );
    if (!masked) return null;
    lastObsFrameRef.current = masked.maskedDataUrl;
    setObsPreviewUrl(masked.maskedDataUrl);
    return masked;
  }, []);

  const startCapture = useCallback(async () => {
    const currentSettings = settingsRef.current;
    if (currentSettings.source === 'obs_source') {
      const bridge = obsVisionRef.current;
      if (!bridge || !bridge.isConnected) {
        setStatusMessage(
          'Conecte ao OBS WebSocket na aba Palco (OBS) antes de iniciar a visão por fonte do OBS.',
        );
        onEnabledChangeRef.current(false);
        return;
      }
      if (!bridge.sourceName.trim()) {
        setStatusMessage(
          'Selecione uma fonte do OBS na aba Palco (OBS) antes de iniciar.',
        );
        onEnabledChangeRef.current(false);
        return;
      }
      try {
        setStatusMessage('Capturando fonte do OBS...');
        const firstFrame = await captureObsMaskedFrame();
        if (!firstFrame) {
          setStatusMessage(
            'Não foi possível capturar a fonte do OBS selecionada.',
          );
          onEnabledChangeRef.current(false);
          return;
        }
        obsCapturingRef.current = true;
        setObsCapturing(true);
        lastSignatureRef.current = null;
        debouncerRef.current.reset();
        onEnabledChangeRef.current(true);
        setStatusMessage(`Vendo fonte do OBS: ${bridge.sourceName}.`);
      } catch (error) {
        setStatusMessage(
          error instanceof Error
            ? error.message
            : 'Falha ao capturar fonte do OBS.',
        );
        onEnabledChangeRef.current(false);
      }
      return;
    }

    try {
      // Stop any previous stream first without clearing enabled flag permanently
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      setStatusMessage('');
      let nextStream: MediaStream;

      if (currentSettings.source === 'window') {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setStatusMessage(
            'Este navegador não suporta captura de janela/tela (getDisplayMedia).',
          );
          onEnabledChangeRef.current(false);
          return;
        }
        nextStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 2, max: 5 },
            displaySurface: 'window',
          } as MediaTrackConstraints,
          audio: false,
        });
      } else {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatusMessage(
            'Este navegador não suporta captura de câmera virtual (getUserMedia).',
          );
          onEnabledChangeRef.current(false);
          return;
        }
        nextStream = await navigator.mediaDevices.getUserMedia({
          video: currentSettings.deviceId
            ? { deviceId: { exact: currentSettings.deviceId } }
            : true,
          audio: false,
        });
      }

      const videoTrack = nextStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          if (streamRef.current !== nextStream) return;
          streamRef.current = null;
          setStream(null);
          lastSignatureRef.current = null;
          debouncerRef.current.reset();
          if (captureVideoRef.current) {
            captureVideoRef.current.srcObject = null;
          }
          onEnabledChangeRef.current(false);
          setStatusMessage('Compartilhamento de tela encerrado.');
        });
      }

      const video = ensureCaptureVideo();
      video.srcObject = nextStream;
      await video.play();

      streamRef.current = nextStream;
      setStream(nextStream);
      lastSignatureRef.current = null;
      debouncerRef.current.reset();
      onEnabledChangeRef.current(true);
      setStatusMessage(
        currentSettings.source === 'window'
          ? 'Vendo a janela/tela selecionada.'
          : 'Vendo a Câmera Virtual selecionada.',
      );

      if (currentSettings.source === 'camera') {
        await refreshDevices();
      }
    } catch (error) {
      const isCancelled =
        error instanceof DOMException &&
        (error.name === 'NotAllowedError' || error.name === 'AbortError');
      setStatusMessage(
        isCancelled
          ? 'Compartilhamento cancelado.'
          : error instanceof Error
            ? `Não foi possível iniciar a visão: ${error.message}`
            : 'Não foi possível iniciar a captura de tela.',
      );
      onEnabledChangeRef.current(false);
    }
  }, [captureObsMaskedFrame, ensureCaptureVideo, refreshDevices]);

  const toggleCapture = useCallback(() => {
    if (streamRef.current || obsCapturingRef.current) {
      stopCapture();
    } else {
      void startCapture();
    }
  }, [startCapture, stopCapture]);

  const captureCurrentFrame = useCallback((): string | null => {
    if (obsCapturingRef.current) {
      return lastObsFrameRef.current;
    }
    const video = captureVideoRef.current;
    if (!video || !streamRef.current) {
      return null;
    }
    const { maxDimension, jpegQuality, privacyMasks } = settingsRef.current;
    return captureMaskedFrame(video, maxDimension, jpegQuality, privacyMasks);
  }, []);

  const captureCurrentFrameAsync = useCallback(async (): Promise<string | null> => {
    if (obsCapturingRef.current) {
      const masked = await captureObsMaskedFrame();
      return masked?.maskedDataUrl ?? lastObsFrameRef.current;
    }
    return captureCurrentFrame();
  }, [captureCurrentFrame, captureObsMaskedFrame]);

  const captureAndSend = useCallback(async () => {
    if (captureRunningRef.current || disabled) {
      return;
    }

    if (!streamRef.current && !obsCapturingRef.current) {
      setStatusMessage('Ative a visão de tela antes de comentar.');
      return;
    }

    const currentSettings = settingsRef.current;
    if (visionCallsTodayRef.current >= currentSettings.dailyLimit) {
      setStatusMessage(
        `Limite diário de visão atingido (${visionCallsTodayRef.current}/${currentSettings.dailyLimit} hoje).`,
      );
      return;
    }

    const imageDataUrl = await captureCurrentFrameAsync();
    if (!imageDataUrl) {
      setStatusMessage('Não foi possível capturar o quadro atual.');
      return;
    }

    setStatusMessage('Enviando quadro para a IA...');
    captureRunningRef.current = true;
    try {
      await onCaptureRef.current(imageDataUrl, currentSettings.prompt);
      setStatusMessage('Comentário sobre a tela enviado.');
    } catch (error) {
      setStatusMessage(
        error instanceof Error
          ? error.message
          : 'Falha ao enviar o quadro da tela.',
      );
    } finally {
      captureRunningRef.current = false;
    }
  }, [captureCurrentFrameAsync, disabled]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void refreshDevices();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [refreshDevices]);

  // Stop OBS source capture cleanly if the OBS WebSocket disconnects
  const obsConnected = obsVision?.isConnected ?? false;
  useEffect(() => {
    if (obsCapturing && !obsConnected) {
      const timeoutId = window.setTimeout(() => {
        stopCapture();
        setStatusMessage(
          'Conexão com o OBS WebSocket encerrada — captura de fonte interrompida.',
        );
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }
  }, [obsCapturing, obsConnected, stopCapture]);

  // Cleanup MediaStream on unmount
  useEffect(() => {
    return () => {
      obsCapturingRef.current = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (captureVideoRef.current) {
        captureVideoRef.current.srcObject = null;
      }
    };
  }, []);

  // Proactive local change detection loop (dHash + masked pixel diff + debounce)
  useEffect(() => {
    const active = Boolean(stream || obsCapturing);
    if (!active || disabled || settings.mode !== 'proactive') {
      lastSignatureRef.current = null;
      debouncerRef.current.reset();
      return;
    }

    if (!dHashCanvasRef.current) {
      dHashCanvasRef.current = document.createElement('canvas');
    }
    if (!lumaCanvasRef.current) {
      lumaCanvasRef.current = document.createElement('canvas');
    }

    const pollMs = obsCapturing ? 1500 : 500;
    let pollBusy = false;

    const pollIntervalId = window.setInterval(() => {
      if (pollBusy || captureRunningRef.current) return;
      const dHashCanvas = dHashCanvasRef.current;
      const lumaCanvas = lumaCanvasRef.current;
      if (!dHashCanvas || !lumaCanvas) return;

      const currentSettings = settingsRef.current;
      if (visionCallsTodayRef.current >= currentSettings.dailyLimit) {
        return;
      }

      const runCheck = async () => {
        pollBusy = true;
        try {
          const nowMs = Date.now();
          let nextSig: VisualFrameSignature | null = null;
          let candidateDataUrl: string | null = null;

          if (obsCapturingRef.current) {
            const masked = await captureObsMaskedFrame();
            if (!masked) return;
            candidateDataUrl = masked.maskedDataUrl;
            nextSig = extractFrameSignatureFromDrawable(
              masked.image,
              dHashCanvas,
              lumaCanvas,
              currentSettings.privacyMasks,
            );
          } else {
            const video = captureVideoRef.current;
            if (!video) return;
            nextSig = extractFrameSignatureFromDrawable(
              video,
              dHashCanvas,
              lumaCanvas,
              currentSettings.privacyMasks,
            );
          }

          if (!nextSig) return;

          const baselineSig = lastSignatureRef.current;
          if (!baselineSig) {
            lastSignatureRef.current = nextSig;
            return;
          }

          const evaluation = evaluateVisualChange(
            baselineSig,
            nextSig,
            currentSettings.sensitivity,
            currentSettings.privacyMasks,
          );

          const readyToTrigger = debouncerRef.current.update(
            evaluation.changed,
            nowMs,
          );
          if (!readyToTrigger) return;

          const minIntervalMs = Math.max(15, currentSettings.intervalSeconds) * 1000;
          if (nowMs - lastProactiveSentAtRef.current < minIntervalMs) {
            return;
          }

          const imageDataUrl = candidateDataUrl ?? captureCurrentFrame();
          if (!imageDataUrl) return;

          lastSignatureRef.current = nextSig;
          lastProactiveSentAtRef.current = nowMs;
          void onCaptureRef.current(imageDataUrl, currentSettings.prompt);
        } finally {
          pollBusy = false;
        }
      };

      void runCheck();
    }, pollMs);

    return () => {
      window.clearInterval(pollIntervalId);
    };
  }, [
    captureCurrentFrame,
    captureObsMaskedFrame,
    disabled,
    obsCapturing,
    settings.mode,
    stream,
  ]);

  const isCapturing = Boolean(stream || obsCapturing);

  return {
    devices,
    stream,
    obsPreviewUrl,
    isCapturing,
    isPreviewing: isCapturing,
    statusMessage,
    refreshDevices,
    startCapture,
    stopCapture,
    toggleCapture,
    start: () => {
      void startCapture();
    },
    stop: stopCapture,
    captureCurrentFrame,
    captureCurrentFrameAsync,
    captureAndSend,
  } as const;
}
