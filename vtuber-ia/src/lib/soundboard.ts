/**
 * Soundboard / SFX sintetizados 100% via Web Audio API (allowlist fixa,
 * sem dependência de arquivos MP3 externos com direitos autorais).
 */

export const SOUND_EFFECT_IDS = [
  'ding',
  'suspense',
  'erro',
  'alerta',
  'vitoria',
] as const;

export type SoundEffectId = (typeof SOUND_EFFECT_IDS)[number];

export const SOUND_EFFECT_LABELS: Readonly<Record<SoundEffectId, string>> = {
  ding: 'Acerto (Ding)',
  suspense: 'Suspense',
  erro: 'Erro cômico',
  alerta: 'Alerta',
  vitoria: 'Vitória',
};

export interface SoundboardSettings {
  enabled: boolean;
  /** Volume entre 0 e 1 (padrão 0.55). */
  volume: number;
  /** Intervalo mínimo em segundos entre SFX disparados pela IA (padrão 8 s). */
  cooldownSeconds: number;
}

export const DEFAULT_SOUNDBOARD_SETTINGS: Readonly<SoundboardSettings> =
  Object.freeze({
    enabled: false,
    volume: 0.55,
    cooldownSeconds: 8,
  });

export function normalizeSoundboardSettings(
  value: unknown,
): SoundboardSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_SOUNDBOARD_SETTINGS };
  }
  const candidate = value as Partial<SoundboardSettings>;
  const rawVolume = candidate.volume;
  const volume =
    typeof rawVolume === 'number' && Number.isFinite(rawVolume)
      ? Math.min(Math.max(Math.round(rawVolume * 100) / 100, 0), 1)
      : DEFAULT_SOUNDBOARD_SETTINGS.volume;
  const rawCooldown = candidate.cooldownSeconds;
  const cooldownSeconds =
    typeof rawCooldown === 'number' && Number.isFinite(rawCooldown)
      ? Math.min(Math.max(Math.round(rawCooldown), 0), 120)
      : DEFAULT_SOUNDBOARD_SETTINGS.cooldownSeconds;

  return {
    enabled:
      typeof candidate.enabled === 'boolean'
        ? candidate.enabled
        : DEFAULT_SOUNDBOARD_SETTINGS.enabled,
    volume,
    cooldownSeconds,
  };
}

export function normalizeSoundEffectId(
  value?: string | null,
): SoundEffectId | null {
  if (!value) return null;
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if ((SOUND_EFFECT_IDS as readonly string[]).includes(cleaned)) {
    return cleaned as SoundEffectId;
  }
  return null;
}

export function isSoundEffectAllowedByCooldown(
  lastPlayedAtMs: number,
  cooldownSeconds: number,
  nowMs = Date.now(),
): boolean {
  if (cooldownSeconds <= 0) return true;
  if (lastPlayedAtMs <= 0) return true;
  return nowMs - lastPlayedAtMs >= cooldownSeconds * 1000;
}

let sharedAudioContext: AudioContext | null = null;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    try {
      sharedAudioContext = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

function scheduleTone(
  ctx: AudioContext,
  master: GainNode,
  type: OscillatorType,
  startFreq: number,
  endFreq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const startAt = ctx.currentTime + startOffsetSec;
  const endAt = startAt + durationSec;

  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, startAt);
  if (endFreq !== startFreq) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, endFreq),
      endAt,
    );
  }

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + Math.min(0.015, durationSec * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, endAt);

  osc.connect(gain);
  gain.connect(master);
  osc.start(startAt);
  osc.stop(endAt + 0.02);
}

/**
 * Reproduz um efeito sonoro da allowlist usando síntese Web Audio API.
 * Seguro em ambientes sem suporte a áudio (ex.: JSDOM em testes).
 */
export function playSoundEffect(id: SoundEffectId, volume = 0.55): boolean {
  const clampedVol = Math.min(Math.max(Number.isFinite(volume) ? volume : 0.55, 0), 1);
  if (clampedVol <= 0) return false;

  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    const master = ctx.createGain();
    master.gain.setValueAtTime(clampedVol, ctx.currentTime);
    master.connect(ctx.destination);

    let totalDurationSec = 0.4;
    switch (id) {
      case 'ding':
        scheduleTone(ctx, master, 'sine', 880, 880, 0, 0.32, 0.45);
        scheduleTone(ctx, master, 'triangle', 1760, 1760, 0, 0.22, 0.18);
        totalDurationSec = 0.36;
        break;
      case 'suspense':
        scheduleTone(ctx, master, 'sawtooth', 110, 62, 0, 0.55, 0.32);
        scheduleTone(ctx, master, 'sine', 82, 48, 0.05, 0.6, 0.4);
        totalDurationSec = 0.7;
        break;
      case 'erro':
        scheduleTone(ctx, master, 'sawtooth', 240, 195, 0, 0.16, 0.32);
        scheduleTone(ctx, master, 'sawtooth', 180, 130, 0.16, 0.24, 0.32);
        totalDurationSec = 0.45;
        break;
      case 'alerta':
        scheduleTone(ctx, master, 'triangle', 740, 740, 0, 0.11, 0.35);
        scheduleTone(ctx, master, 'triangle', 988, 988, 0.13, 0.14, 0.35);
        totalDurationSec = 0.32;
        break;
      case 'vitoria':
        scheduleTone(ctx, master, 'triangle', 523.25, 523.25, 0, 0.12, 0.35);
        scheduleTone(ctx, master, 'triangle', 659.25, 659.25, 0.11, 0.12, 0.35);
        scheduleTone(ctx, master, 'triangle', 783.99, 783.99, 0.22, 0.14, 0.35);
        scheduleTone(ctx, master, 'triangle', 1046.5, 1046.5, 0.35, 0.32, 0.42);
        totalDurationSec = 0.72;
        break;
    }

    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          master.disconnect();
        } catch {
          // ignore
        }
      }, Math.ceil((totalDurationSec + 0.1) * 1000));
    }

    return true;
  } catch {
    return false;
  }
}
