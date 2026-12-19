/**
 * Analisador espectral leve de visemas (aa, ih, ou, ee, oh) para português do Brasil.
 * Opera diretamente sobre amostras PCM do AudioBuffer sincronizado ao timestamp audível,
 * usando filtros de Goertzel em bandas de formantes F1/F2, sem dependências WASM.
 */

export const VISEME_NAMES = ['aa', 'ih', 'ou', 'ee', 'oh'] as const;
export type VisemeName = (typeof VISEME_NAMES)[number];

export interface VisemeWeights {
  aa: number;
  ih: number;
  ou: number;
  ee: number;
  oh: number;
}

export const ZERO_VISEMES: Readonly<VisemeWeights> = Object.freeze({
  aa: 0,
  ih: 0,
  ou: 0,
  ee: 0,
  oh: 0,
});

/** Piso de ruído abaixo do qual a boca permanece fechada. */
export const VISEME_SILENCE_THRESHOLD = 0.022;
/** Teto de RMS que mapeia para abertura base máxima. */
export const VISEME_RMS_CEILING = 0.24;
/** Abertura máxima base com ganho 1.0 (mantém a boca natural). */
export const VISEME_BASE_MAX_OPENNESS = 0.56;
/** Limite rígido superior de peso de visema mesmo com ganho máximo. */
export const VISEME_MAX_WEIGHT = 0.85;
/** Janela de análise em segundos centrada no instante audível (~32 ms). */
export const VISEME_ANALYSIS_WINDOW_SECONDS = 0.032;

const DEFAULT_ATTACK_ALPHA = 0.48;
const DEFAULT_RELEASE_ALPHA = 0.52;
const DEFAULT_SILENCE_RELEASE_ALPHA = 0.72;
const SNAP_ZERO_THRESHOLD = 0.01;

export function createZeroVisemes(): VisemeWeights {
  return { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
}

export function cloneVisemeWeights(v: VisemeWeights): VisemeWeights {
  return {
    aa: v.aa,
    ih: v.ih,
    ou: v.ou,
    ee: v.ee,
    oh: v.oh,
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

export function normalizeVisemeWeights(value: unknown): VisemeWeights {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return createZeroVisemes();
  }
  const candidate = value as Partial<VisemeWeights>;
  return {
    aa: clamp01(typeof candidate.aa === 'number' ? candidate.aa : 0),
    ih: clamp01(typeof candidate.ih === 'number' ? candidate.ih : 0),
    ou: clamp01(typeof candidate.ou === 'number' ? candidate.ou : 0),
    ee: clamp01(typeof candidate.ee === 'number' ? candidate.ee : 0),
    oh: clamp01(typeof candidate.oh === 'number' ? candidate.oh : 0),
  };
}

export function maxVisemeLevel(v: VisemeWeights): number {
  return Math.max(v.aa, v.ih, v.ou, v.ee, v.oh);
}

export function areVisemesEqual(a: VisemeWeights, b: VisemeWeights): boolean {
  return (
    Math.abs(a.aa - b.aa) < 1e-4 &&
    Math.abs(a.ih - b.ih) < 1e-4 &&
    Math.abs(a.ou - b.ou) < 1e-4 &&
    Math.abs(a.ee - b.ee) < 1e-4 &&
    Math.abs(a.oh - b.oh) < 1e-4
  );
}

/**
 * Calcula a magnitude espectral em uma frequência-alvo via algoritmo de Goertzel
 * sobre uma janela já ponderada por Hann.
 */
function goertzelMagnitude(
  windowedSamples: Float32Array,
  sampleRate: number,
  targetFreqHz: number,
): number {
  const n = windowedSamples.length;
  if (n === 0 || targetFreqHz <= 0 || targetFreqHz >= sampleRate / 2) {
    return 0;
  }
  const omega = (2 * Math.PI * targetFreqHz) / sampleRate;
  const coeff = 2 * Math.cos(omega);
  let sPrev = 0;
  let sPrev2 = 0;
  for (let i = 0; i < n; i += 1) {
    const s = windowedSamples[i] + coeff * sPrev - sPrev2;
    sPrev2 = sPrev;
    sPrev = s;
  }
  const power = sPrev2 * sPrev2 + sPrev * sPrev - coeff * sPrev * sPrev2;
  return Math.sqrt(Math.max(0, power)) / n;
}

function bandEnergy(
  windowedSamples: Float32Array,
  sampleRate: number,
  frequencies: readonly number[],
): number {
  let sum = 0;
  let count = 0;
  for (const freq of frequencies) {
    if (freq < sampleRate * 0.48) {
      sum += goertzelMagnitude(windowedSamples, sampleRate, freq);
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Analisa um segmento de amostras PCM e devolve a abertura geral (`mouthLevel`)
 * e os pesos dos 5 visemas vocálicos (`aa`, `ih`, `ou`, `ee`, `oh`) para pt-BR.
 */
export function analyzeVisemesFromSamples(
  samples: Float32Array,
  sampleRate: number,
  lipSyncGain = 1.0,
): { mouthLevel: number; visemes: VisemeWeights } {
  const n = samples.length;
  if (n === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { mouthLevel: 0, visemes: createZeroVisemes() };
  }

  let sumSq = 0;
  for (let i = 0; i < n; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / n);
  if (rms <= VISEME_SILENCE_THRESHOLD) {
    return { mouthLevel: 0, visemes: createZeroVisemes() };
  }

  const effectiveRms = rms - VISEME_SILENCE_THRESHOLD;
  const normalized = Math.pow(Math.min(effectiveRms / VISEME_RMS_CEILING, 1), 0.85);
  const gainMultiplier = Math.min(Math.max(lipSyncGain, 0.2), 2.0);
  const mouthLevel = Math.min(
    normalized * VISEME_BASE_MAX_OPENNESS * gainMultiplier,
    VISEME_MAX_WEIGHT,
  );

  // Aplica janela de Hann para reduzir vazamento espectral
  const windowed = new Float32Array(n);
  const denom = Math.max(1, n - 1);
  for (let i = 0; i < n; i += 1) {
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / denom));
    windowed[i] = samples[i] * hann;
  }

  // Bandas de formantes F1/F2 representativas de vogais em pt-BR:
  // low (u): 260-380 Hz | lowMid (o): 460-600 Hz | openMid (a): 720-1150 Hz
  // highMid (e): 1750-2250 Hz | high (i): 2550-3300 Hz
  const eLow = bandEnergy(windowed, sampleRate, [280, 360]);
  const eLowMid = bandEnergy(windowed, sampleRate, [480, 580]);
  const eOpenMid = bandEnergy(windowed, sampleRate, [760, 960, 1280]);
  const eHighMid = bandEnergy(windowed, sampleRate, [1800, 2150]);
  const eHigh = bandEnergy(windowed, sampleRate, [2600, 3100]);

  // Pontuação por visema combinando presença do formante principal e contraste
  const rawScores: VisemeWeights = {
    ou: eLow * 1.35 + eLowMid * 0.25,
    oh: eLowMid * 1.25 + eLow * 0.35 + eOpenMid * 0.2,
    aa: eOpenMid * 1.35 + eLowMid * 0.25,
    ee: eHighMid * 1.3 + eLowMid * 0.2 + eHigh * 0.15,
    ih: eHigh * 1.45 + eLow * 0.2 + eHighMid * 0.15,
  };

  const totalScore =
    rawScores.aa + rawScores.ih + rawScores.ou + rawScores.ee + rawScores.oh;

  if (totalScore <= 1e-6) {
    return {
      mouthLevel,
      visemes: { aa: mouthLevel, ih: 0, ou: 0, ee: 0, oh: 0 },
    };
  }

  // Realça o visema dominante (potência 1.6) para articulação mais expressiva no VRM
  const sharpened: VisemeWeights = {
    aa: Math.pow(rawScores.aa / totalScore, 1.6),
    ih: Math.pow(rawScores.ih / totalScore, 1.6),
    ou: Math.pow(rawScores.ou / totalScore, 1.6),
    ee: Math.pow(rawScores.ee / totalScore, 1.6),
    oh: Math.pow(rawScores.oh / totalScore, 1.6),
  };

  const maxSharp = Math.max(
    sharpened.aa,
    sharpened.ih,
    sharpened.ou,
    sharpened.ee,
    sharpened.oh,
    1e-6,
  );

  // Normaliza de modo que o visema dominante atinja `mouthLevel` e os secundários
  // acompanhem suavemente sem somar excessivamente (evita boca distorcida).
  const visemes: VisemeWeights = {
    aa: clamp01((sharpened.aa / maxSharp) * mouthLevel),
    ih: clamp01((sharpened.ih / maxSharp) * mouthLevel),
    ou: clamp01((sharpened.ou / maxSharp) * mouthLevel),
    ee: clamp01((sharpened.ee / maxSharp) * mouthLevel),
    oh: clamp01((sharpened.oh / maxSharp) * mouthLevel),
  };

  // Zera contribuições muito fracas (< 18% do dominante) para evitar "boca borrada"
  const cutoff = mouthLevel * 0.18;
  for (const key of VISEME_NAMES) {
    if (visemes[key] < cutoff) {
      visemes[key] = 0;
    }
  }

  return { mouthLevel, visemes };
}

/**
 * Extrai a janela centrada em `timeSeconds` de um `AudioBuffer` e calcula os visemas.
 */
export function analyzeVisemesFromAudioBuffer(
  audioBuffer: AudioBuffer,
  timeSeconds: number,
  lipSyncGain = 1.0,
): { mouthLevel: number; visemes: VisemeWeights } {
  const sampleRate = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const centerIndex = Math.floor(timeSeconds * sampleRate);
  const halfWindow = Math.max(
    1,
    Math.floor((VISEME_ANALYSIS_WINDOW_SECONDS * sampleRate) / 2),
  );
  const start = Math.max(0, centerIndex - halfWindow);
  const end = Math.min(totalSamples, centerIndex + halfWindow);
  if (end <= start) {
    return { mouthLevel: 0, visemes: createZeroVisemes() };
  }

  const channelData = audioBuffer.getChannelData(0);
  const slice = channelData.subarray(start, end);
  return analyzeVisemesFromSamples(slice, sampleRate, lipSyncGain);
}

/**
 * Suavização exponencial assimétrica por visema (ataque rápido, fechamento firme no silêncio).
 */
export function smoothVisemeWeights(
  current: VisemeWeights,
  target: VisemeWeights,
  attackAlpha = DEFAULT_ATTACK_ALPHA,
  releaseAlpha = DEFAULT_RELEASE_ALPHA,
  silenceReleaseAlpha = DEFAULT_SILENCE_RELEASE_ALPHA,
): VisemeWeights {
  const next = createZeroVisemes();
  for (const key of VISEME_NAMES) {
    const cur = current[key];
    const tgt = target[key];
    const alpha =
      tgt === 0
        ? silenceReleaseAlpha
        : tgt > cur
          ? attackAlpha
          : releaseAlpha;
    const value = cur + (tgt - cur) * alpha;
    next[key] = value < SNAP_ZERO_THRESHOLD ? 0 : clamp01(value);
  }
  return next;
}
