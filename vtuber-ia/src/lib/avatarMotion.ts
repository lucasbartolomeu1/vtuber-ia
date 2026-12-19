/**
 * Catálogo fixo de gestos sem câmera, aliases pt-BR/EN, configurações
 * persistidas de movimento procedural e payloads de disparo.
 */

export const FIXED_GESTURES = [
  'none',
  'wave',
  'nod',
  'tilt',
  'shake',
  'cheer',
  'scratch_head',
  'look_back',
  'shrug',
  'stretch',
  'think_chin',
  'hand_on_hip',
] as const;

export type FixedGesture = (typeof FIXED_GESTURES)[number];

export const PLAYABLE_GESTURES = [
  'wave',
  'nod',
  'tilt',
  'shake',
  'cheer',
  'scratch_head',
  'look_back',
  'shrug',
  'stretch',
  'think_chin',
  'hand_on_hip',
] as const;

export type PlayableGesture = (typeof PLAYABLE_GESTURES)[number];

/** Subconjunto natural usado pelo agendador autônomo quando o avatar está parado em repouso. */
export const IDLE_SPONTANEOUS_GESTURES: readonly PlayableGesture[] = [
  'scratch_head',
  'look_back',
  'shrug',
  'stretch',
  'think_chin',
  'hand_on_hip',
  'tilt',
];

export interface GestureDefinition {
  id: FixedGesture;
  labelPt: string;
  shortLabelPt: string;
  durationMs: number;
  aliases: readonly string[];
}

export const GESTURE_DEFINITIONS: Readonly<Record<FixedGesture, GestureDefinition>> = {
  none: {
    id: 'none',
    labelPt: 'Nenhum',
    shortLabelPt: 'Nenhum',
    durationMs: 0,
    aliases: ['none', 'nenhum', 'nenhuma', 'idle', 'parado', 'parada'],
  },
  wave: {
    id: 'wave',
    labelPt: 'Acenar',
    shortLabelPt: 'Acenar',
    durationMs: 2100,
    aliases: ['wave', 'acenar', 'aceno', 'acenando', 'tchau'],
  },
  nod: {
    id: 'nod',
    labelPt: 'Concordar',
    shortLabelPt: 'Concordar',
    durationMs: 1200,
    aliases: ['nod', 'concordar', 'concordando', 'assentir'],
  },
  tilt: {
    id: 'tilt',
    labelPt: 'Inclinar a cabeça',
    shortLabelPt: 'Inclinar cabeça',
    durationMs: 1600,
    aliases: ['tilt', 'inclinar', 'inclinando', 'cabeca', 'inclinar cabeca'],
  },
  shake: {
    id: 'shake',
    labelPt: 'Negar com a cabeça',
    shortLabelPt: 'Negar',
    durationMs: 1300,
    aliases: ['shake', 'negar', 'negando', 'negar cabeca', 'nao'],
  },
  cheer: {
    id: 'cheer',
    labelPt: 'Comemorar',
    shortLabelPt: 'Comemorar',
    durationMs: 1800,
    aliases: ['cheer', 'comemorar', 'comemorando', 'celebrar', 'vibrar'],
  },
  scratch_head: {
    id: 'scratch_head',
    labelPt: 'Coçar a cabeça',
    shortLabelPt: 'Coçar cabeça',
    durationMs: 2400,
    aliases: [
      'scratch_head',
      'scratch head',
      'cocar cabeca',
      'cocar a cabeca',
      'sem graca',
      'constrangido',
      'constrangida',
    ],
  },
  look_back: {
    id: 'look_back',
    labelPt: 'Olhar para trás',
    shortLabelPt: 'Olhar trás',
    durationMs: 2300,
    aliases: [
      'look_back',
      'look back',
      'olhar para tras',
      'olhar tras',
      'olhar pro lado',
      'olhar ao redor',
    ],
  },
  shrug: {
    id: 'shrug',
    labelPt: 'Dar de ombros',
    shortLabelPt: 'Dar de ombros',
    durationMs: 1800,
    aliases: ['shrug', 'dar de ombros', 'ombros', 'tanto faz', 'sei la'],
  },
  stretch: {
    id: 'stretch',
    labelPt: 'Espreguiçar',
    shortLabelPt: 'Espreguiçar',
    durationMs: 2500,
    aliases: ['stretch', 'espreguicar', 'alongar', 'alongando', 'cansado', 'cansada'],
  },
  think_chin: {
    id: 'think_chin',
    labelPt: 'Mão no queixo',
    shortLabelPt: 'Mão no queixo',
    durationMs: 2400,
    aliases: [
      'think_chin',
      'think chin',
      'mao no queixo',
      'queixo',
      'refletir',
      'refletindo',
    ],
  },
  hand_on_hip: {
    id: 'hand_on_hip',
    labelPt: 'Mão na cintura',
    shortLabelPt: 'Mão cintura',
    durationMs: 2200,
    aliases: [
      'hand_on_hip',
      'hand on hip',
      'mao na cintura',
      'cintura',
      'confiante',
      'pose',
    ],
  },
};

export function normalizeMotionAliasKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALIAS_TO_GESTURE: Record<string, FixedGesture> = (() => {
  const map: Record<string, FixedGesture> = {};
  for (const gesture of FIXED_GESTURES) {
    const def = GESTURE_DEFINITIONS[gesture];
    map[gesture] = gesture;
    for (const alias of def.aliases) {
      map[normalizeMotionAliasKey(alias)] = gesture;
    }
  }
  return map;
})();

export function isKnownGestureAlias(value?: string | null): boolean {
  if (!value) return false;
  const key = normalizeMotionAliasKey(value);
  if (!key) return false;
  if (ALIAS_TO_GESTURE[key]) return true;
  const words = key.split(' ');
  return words.some((word) => Boolean(ALIAS_TO_GESTURE[word]));
}

export function normalizeFixedGesture(value?: string | null): FixedGesture {
  if (!value) return 'none';
  const key = normalizeMotionAliasKey(value);
  if (!key) return 'none';
  if (ALIAS_TO_GESTURE[key]) {
    return ALIAS_TO_GESTURE[key];
  }
  const words = key.split(' ');
  for (let i = words.length - 1; i >= 0; i -= 1) {
    if (ALIAS_TO_GESTURE[words[i]]) {
      return ALIAS_TO_GESTURE[words[i]];
    }
  }
  return 'none';
}

export function isPlayableGesture(value: unknown): value is PlayableGesture {
  return PLAYABLE_GESTURES.some((gesture) => gesture === value);
}

export type AvatarLookAtMode = 'camera' | 'chat' | 'thinking';

export function isAvatarLookAtMode(value: unknown): value is AvatarLookAtMode {
  return value === 'camera' || value === 'chat' || value === 'thinking';
}

export interface AvatarMotionSettings {
  breathingEnabled: boolean;
  idleSwayEnabled: boolean;
  gesturesEnabled: boolean;
  thinkingPoseEnabled: boolean;
  lookAtEnabled: boolean;
  /** Movimento corporal expressivo e gesticulação automática de mãos durante a fala. */
  speakingMotionEnabled?: boolean;
  /** Presets espontâneos periódicos em repouso (coçar cabeça, olhar para trás, alongar, etc.). */
  idlePresetsEnabled?: boolean;
  /** Multiplicador de intensidade de respiração, balanço e gestos (0 a 1.5, padrão 1.0). */
  intensity: number;
}

export const DEFAULT_AVATAR_MOTION_SETTINGS: Readonly<AvatarMotionSettings> =
  Object.freeze({
    breathingEnabled: true,
    idleSwayEnabled: true,
    gesturesEnabled: true,
    thinkingPoseEnabled: true,
    lookAtEnabled: true,
    speakingMotionEnabled: true,
    idlePresetsEnabled: true,
    intensity: 1.0,
  });

export function clampMotionIntensity(value: unknown, fallback = 1.0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(Math.round(value * 100) / 100, 0), 1.5);
}

export function normalizeAvatarMotionSettings(
  value: unknown,
): AvatarMotionSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_AVATAR_MOTION_SETTINGS };
  }
  const candidate = value as Partial<AvatarMotionSettings>;
  return {
    breathingEnabled:
      typeof candidate.breathingEnabled === 'boolean'
        ? candidate.breathingEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.breathingEnabled,
    idleSwayEnabled:
      typeof candidate.idleSwayEnabled === 'boolean'
        ? candidate.idleSwayEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.idleSwayEnabled,
    gesturesEnabled:
      typeof candidate.gesturesEnabled === 'boolean'
        ? candidate.gesturesEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.gesturesEnabled,
    thinkingPoseEnabled:
      typeof candidate.thinkingPoseEnabled === 'boolean'
        ? candidate.thinkingPoseEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.thinkingPoseEnabled,
    lookAtEnabled:
      typeof candidate.lookAtEnabled === 'boolean'
        ? candidate.lookAtEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.lookAtEnabled,
    speakingMotionEnabled:
      typeof candidate.speakingMotionEnabled === 'boolean'
        ? candidate.speakingMotionEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.speakingMotionEnabled,
    idlePresetsEnabled:
      typeof candidate.idlePresetsEnabled === 'boolean'
        ? candidate.idlePresetsEnabled
        : DEFAULT_AVATAR_MOTION_SETTINGS.idlePresetsEnabled,
    intensity: clampMotionIntensity(
      candidate.intensity,
      DEFAULT_AVATAR_MOTION_SETTINGS.intensity,
    ),
  };
}

export interface VrmMotionReaction {
  id: number;
  gesture: PlayableGesture;
  intensity?: number;
}

export function withMotionReactionId(
  gesture: PlayableGesture,
  id: number,
  intensity?: number,
): VrmMotionReaction {
  return intensity === undefined
    ? { id, gesture }
    : { id, gesture, intensity };
}
