import { Euler, Quaternion, Vector3 } from 'three';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  GESTURE_DEFINITIONS,
  IDLE_SPONTANEOUS_GESTURES,
  clampMotionIntensity,
  type AvatarMotionSettings,
  type PlayableGesture,
} from './avatarMotion';
import type { FixedEmotion } from './emotionParser';

export const VRM_MOTION_BONE_NAMES = [
  'hips',
  'spine',
  'chest',
  'upperChest',
  'neck',
  'head',
  'leftShoulder',
  'rightShoulder',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftHand',
  'rightHand',
] as const;

export interface VrmSpeakingMotionContext {
  /** Real-time smoothed mouth openness [0, 1] used to drive speech emphasis */
  mouthLevel?: number;
  /** Current active emotion to modulate body energy and posture */
  emotion?: FixedEmotion;
}

export type VrmMotionBoneName = (typeof VRM_MOTION_BONE_NAMES)[number];

export type VrmMetaVersion = '0' | '1';

export type ArmSide = 'right' | 'left';

export interface MotionBoneNode {
  quaternion: Quaternion;
  getWorldPosition?: (target: Vector3) => Vector3;
}

export interface VrmMotionHumanoidLike {
  getNormalizedBoneNode(
    name: VrmMotionBoneName,
  ): MotionBoneNode | null | undefined;
}

export interface VrmRigMetrics {
  hasUpperChest: boolean;
  /** Relative shoulder half-width ratio compared to anime baseline (~0.108m = 1.0) */
  shoulderRatio: number;
  /** Forearm-to-upper-arm length ratio (~1.0 for standard proportions, ~0.63 for Seed-san) */
  forearmRatio: number;
}

export type AvatarRigPreset = 'standard' | 'seed-san' | 'sakurada' | 'arthur';

export interface AvatarMotionProfile {
  id: string;
  rigPreset: AvatarRigPreset;
  swayScale: number;
  speakingBodyScale: number;
  speakingArmScale: number;
  headTiltScale: number;
  gestureEnergyScale: number;
  /** Extra outward shoulder clearance (rad) to prevent chest/jacket clipping */
  shoulderClearance: number;
  /** Elbow flexion compensation (rad) for non-standard forearm ratios */
  forearmBendComp: number;
  hasUpperChest: boolean;
  idlePresetPool: readonly PlayableGesture[];
}

export interface UpperArmPoseParams {
  /** Rotation down from T-pose (> 0 lowers arm to side, ~1.25 = relaxed; < 0 raises above shoulder) */
  down: number;
  /** Forward elevation toward +Z (> 0 lifts lowered arm forward) */
  forward?: number;
  /** Horizontal adduction across chest (> 0 brings arm forward/across; < 0 opens backward) */
  across?: number;
  /** Humeral axial twist around X (> 0 internal/external roll) */
  twist?: number;
}

export interface ForearmPoseParams {
  /** Anatomical 1-DOF elbow flexion in Y, clamped to [0, 2.35] rad (never bends sideways in Z) */
  bend: number;
  /** Forearm pronation/supination around X to orient palm */
  pronate?: number;
}

export interface HandPoseParams {
  pitch?: number;
  yaw?: number;
  roll?: number;
}

interface TrackedBoneState {
  node: MotionBoneNode;
  baseQuat: Quaternion;
  lastResultQuat: Quaternion;
  smoothedDelta: Quaternion;
  hasApplied: boolean;
}

interface ActiveGestureState {
  gesture: PlayableGesture;
  elapsedSec: number;
  durationSec: number;
  intensity: number;
}

interface EulerOffset {
  x: number;
  y: number;
  z: number;
}

interface TargetQuatPose {
  quat: Quaternion;
  weight: number;
}

const MAX_DELTA_SECONDS = 0.1;
const EXTERNAL_CHANGE_EPSILON = 1e-5;
const IDENTITY_QUAT = new Quaternion();
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);

const BASELINE_SHOULDER_HALF_WIDTH = 0.108;

const BUILT_IN_AVATAR_PROFILES: Readonly<
  Record<string, Omit<AvatarMotionProfile, 'hasUpperChest'>>
> = {
  'default-miko': {
    id: 'default-miko',
    rigPreset: 'standard',
    swayScale: 1.0,
    speakingBodyScale: 1.0,
    speakingArmScale: 0.95,
    headTiltScale: 1.0,
    gestureEnergyScale: 1.0,
    shoulderClearance: 0.0,
    forearmBendComp: 0.0,
    idlePresetPool: IDLE_SPONTANEOUS_GESTURES,
  },
  'default-vrm1-sample': {
    id: 'default-vrm1-sample',
    rigPreset: 'standard',
    swayScale: 0.78,
    speakingBodyScale: 0.75,
    speakingArmScale: 0.68,
    headTiltScale: 0.85,
    gestureEnergyScale: 0.85,
    shoulderClearance: 0.02,
    forearmBendComp: 0.0,
    idlePresetPool: ['tilt', 'look_back', 'think_chin', 'shrug', 'stretch'],
  },
  'default-seed-san': {
    id: 'default-seed-san',
    rigPreset: 'seed-san',
    swayScale: 0.88,
    speakingBodyScale: 0.85,
    speakingArmScale: 0.8,
    headTiltScale: 0.9,
    gestureEnergyScale: 0.92,
    shoulderClearance: 0.12,
    forearmBendComp: -0.18,
    idlePresetPool: [
      'tilt',
      'look_back',
      'shrug',
      'think_chin',
      'hand_on_hip',
      'stretch',
    ],
  },
  'default-sakurada-fumiriya': {
    id: 'default-sakurada-fumiriya',
    rigPreset: 'sakurada',
    swayScale: 0.72,
    speakingBodyScale: 0.72,
    speakingArmScale: 0.68,
    headTiltScale: 0.72,
    gestureEnergyScale: 0.85,
    shoulderClearance: 0.1,
    forearmBendComp: 0.06,
    idlePresetPool: [
      'look_back',
      'shrug',
      'think_chin',
      'hand_on_hip',
      'stretch',
      'tilt',
    ],
  },
  'default-arthur-rocketbox': {
    id: 'default-arthur-rocketbox',
    rigPreset: 'arthur',
    swayScale: 0.55,
    speakingBodyScale: 0.55,
    speakingArmScale: 0.45,
    headTiltScale: 0.58,
    gestureEnergyScale: 0.72,
    shoulderClearance: 0.2,
    forearmBendComp: 0.0,
    idlePresetPool: ['tilt', 'look_back', 'think_chin', 'shrug', 'nod'],
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Envelope suave que sobe no início, sustenta e retorna suavemente a 0.
 */
function smoothEnvelope(
  t: number,
  fadeInEnd: number,
  fadeOutStart: number,
): number {
  if (t <= 0 || t >= 1) return 0;
  const rise = smoothstep(0, fadeInEnd, t);
  const fall = 1 - smoothstep(fadeOutStart, 1, t);
  return rise * fall;
}

/**
 * Infere o ID de avatar built-in a partir da URL do arquivo `.vrm`.
 */
export function inferAvatarIdFromUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  const lower = url.toLowerCase();
  if (lower.includes('miko.vrm')) return 'default-miko';
  if (lower.includes('vrm1-sample.vrm')) return 'default-vrm1-sample';
  if (lower.includes('seed-san.vrm')) return 'default-seed-san';
  if (lower.includes('sakurada-fumiriya.vrm')) {
    return 'default-sakurada-fumiriya';
  }
  if (lower.includes('arthur-rocketbox.vrm')) {
    return 'default-arthur-rocketbox';
  }
  return undefined;
}

/**
 * Mede proporções básicas do rig VRM de forma segura (com fallback para mocks sem `getWorldPosition`).
 */
export function measureVrmRigMetrics(
  humanoid: VrmMotionHumanoidLike | null | undefined,
): VrmRigMetrics {
  if (!humanoid) {
    return { hasUpperChest: true, shoulderRatio: 1.0, forearmRatio: 1.0 };
  }

  const hasUpperChest = Boolean(humanoid.getNormalizedBoneNode('upperChest'));
  let shoulderRatio = 1.0;
  let forearmRatio = 1.0;

  try {
    const leftUpper = humanoid.getNormalizedBoneNode('leftUpperArm');
    const rightUpper = humanoid.getNormalizedBoneNode('rightUpperArm');
    const rightLower = humanoid.getNormalizedBoneNode('rightLowerArm');
    const rightHand = humanoid.getNormalizedBoneNode('rightHand');

    if (
      leftUpper?.getWorldPosition &&
      rightUpper?.getWorldPosition
    ) {
      const pL = leftUpper.getWorldPosition(new Vector3());
      const pR = rightUpper.getWorldPosition(new Vector3());
      const halfWidth = pL.distanceTo(pR) * 0.5;
      if (Number.isFinite(halfWidth) && halfWidth > 0.04) {
        shoulderRatio = clamp(halfWidth / BASELINE_SHOULDER_HALF_WIDTH, 0.75, 2.2);
      }
    }

    if (
      rightUpper?.getWorldPosition &&
      rightLower?.getWorldPosition &&
      rightHand?.getWorldPosition
    ) {
      const pShoulder = rightUpper.getWorldPosition(new Vector3());
      const pElbow = rightLower.getWorldPosition(new Vector3());
      const pWrist = rightHand.getWorldPosition(new Vector3());
      const upperLen = pShoulder.distanceTo(pElbow);
      const lowerLen = pElbow.distanceTo(pWrist);
      if (
        Number.isFinite(upperLen) &&
        Number.isFinite(lowerLen) &&
        upperLen > 0.05 &&
        lowerLen > 0.05
      ) {
        forearmRatio = clamp(lowerLen / upperLen, 0.55, 1.35);
      }
    }
  } catch {
    // Fallback seguro para rigs parciais ou mocks de teste
  }

  return { hasUpperChest, shoulderRatio, forearmRatio };
}

/**
 * Resolve o perfil de calibração de movimento combinando identidade do avatar e métricas reais do rig.
 */
export function resolveAvatarMotionProfile(
  avatarId?: string,
  rig?: VrmRigMetrics,
): AvatarMotionProfile {
  const hasUpperChest = rig?.hasUpperChest ?? true;
  const builtIn = avatarId ? BUILT_IN_AVATAR_PROFILES[avatarId] : undefined;
  if (builtIn) {
    return {
      ...builtIn,
      hasUpperChest,
    };
  }

  const shoulderRatio = rig?.shoulderRatio ?? 1.0;
  const forearmRatio = rig?.forearmRatio ?? 1.0;
  const shoulderClearance = clamp((shoulderRatio - 1.0) * 0.22, 0, 0.22);
  const forearmBendComp = clamp((forearmRatio - 1.0) * 0.45, -0.2, 0.12);

  return {
    id: avatarId || 'custom',
    rigPreset: 'standard',
    swayScale: 0.82,
    speakingBodyScale: 0.8,
    speakingArmScale: 0.75,
    headTiltScale: 0.85,
    gestureEnergyScale: 0.88,
    shoulderClearance,
    forearmBendComp,
    hasUpperChest,
    idlePresetPool: IDLE_SPONTANEOUS_GESTURES,
  };
}

/**
 * Compõe quaternion anatômico para o braço superior (`rightUpperArm` / `leftUpperArm`)
 * em espaço normalizado VRM 1.0 (`+Z` frente, `+Y` cima, `-X` direita, `+X` esquerda).
 * Ordem: `qForward * qAcross * qDown * qTwist`.
 */
export function composeUpperArmQuaternion(
  side: ArmSide,
  params: UpperArmPoseParams,
  target = new Quaternion(),
): Quaternion {
  const sideSign = side === 'right' ? 1 : -1;
  const twist = params.twist ?? 0;
  const down = params.down;
  const across = params.across ?? 0;
  const forward = params.forward ?? 0;

  // Reflexão no plano YZ mantém rotações em AXIS_X invariantes e inverte apenas Y e Z
  const qTwist = new Quaternion().setFromAxisAngle(AXIS_X, twist);
  const qDown = new Quaternion().setFromAxisAngle(AXIS_Z, sideSign * down);
  const qAcross = new Quaternion().setFromAxisAngle(AXIS_Y, sideSign * across);
  const qForward = new Quaternion().setFromAxisAngle(AXIS_X, -forward);

  return target
    .copy(qForward)
    .multiply(qAcross)
    .multiply(qDown)
    .multiply(qTwist);
}

/**
 * Compõe quaternion anatômico para o antebraço (`rightLowerArm` / `leftLowerArm`)
 * em espaço normalizado VRM 1.0.
 * Dobradiça 1-DOF em `Y` (`bend >= 0`, nunca dobra lateralmente em `Z`) + pronação/supinação em `X`.
 * Ordem: `qBend * qPronate`.
 */
export function composeForearmQuaternion(
  side: ArmSide,
  params: ForearmPoseParams,
  target = new Quaternion(),
): Quaternion {
  const sideSign = side === 'right' ? 1 : -1;
  const clampedBend = clamp(params.bend, 0, 2.35);
  const pronate = params.pronate ?? 0;

  const qBend = new Quaternion().setFromAxisAngle(
    AXIS_Y,
    sideSign * clampedBend,
  );
  // Pronação/supinação em AXIS_X não inverte sinal no espelhamento YZ
  const qPronate = new Quaternion().setFromAxisAngle(AXIS_X, pronate);

  return target.copy(qBend).multiply(qPronate);
}

/**
 * Compõe quaternion suave para o pulso (`rightHand` / `leftHand`) em espaço normalizado VRM 1.0.
 */
export function composeHandQuaternion(
  side: ArmSide,
  params: HandPoseParams,
  target = new Quaternion(),
): Quaternion {
  const sideSign = side === 'right' ? 1 : -1;
  const pitch = params.pitch ?? 0;
  const yaw = params.yaw ?? 0;
  const roll = params.roll ?? 0;

  return target.setFromEuler(
    new Euler(roll, sideSign * yaw, sideSign * pitch, 'XYZ'),
  );
}

function addOffset(
  offsets: Map<VrmMotionBoneName, EulerOffset>,
  bone: VrmMotionBoneName,
  x: number,
  y: number,
  z: number,
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return;
  }
  const existing = offsets.get(bone);
  if (existing) {
    existing.x += x;
    existing.y += y;
    existing.z += z;
  } else {
    offsets.set(bone, { x, y, z });
  }
}

function setTargetQuat(
  targets: Map<VrmMotionBoneName, TargetQuatPose>,
  bone: VrmMotionBoneName,
  quat: Quaternion,
  weight: number,
): void {
  if (!Number.isFinite(weight)) return;
  const clampedWeight = clamp(weight, 0, 1);
  if (clampedWeight <= 1e-5) return;
  targets.set(bone, { quat: quat.clone(), weight: clampedWeight });
}

function quaternionsClose(a: Quaternion, b: Quaternion): boolean {
  return (
    Math.abs(a.x - b.x) < EXTERNAL_CHANGE_EPSILON &&
    Math.abs(a.y - b.y) < EXTERNAL_CHANGE_EPSILON &&
    Math.abs(a.z - b.z) < EXTERNAL_CHANGE_EPSILON &&
    Math.abs(a.w - b.w) < EXTERNAL_CHANGE_EPSILON
  );
}

/**
 * Converte um quaternion definido no espaço normalizado VRM 1.0 (+Z frente, +Y cima)
 * para o espaço normalizado VRM 0.x (espelhado em X e Z, como em @pixiv/three-vrm-animation).
 */
export function convertVrm1QuaternionForVersion(
  q: Quaternion,
  metaVersion: VrmMetaVersion,
): Quaternion {
  if (metaVersion === '0') {
    q.set(-q.x, q.y, -q.z, q.w);
  }
  return q;
}

/**
 * Controlador procedural suave e anatomicamente calibrado para avatares VRM (0.x e 1.0).
 *
 * - Usa helpers anatômicos baseados em quaternions para braços, cotovelos (1-DOF Y + pronação X)
 *   e mãos, evitando deslocamentos/dobras laterais de cotovelo em Z.
 * - Calibra amplitudes, folga de ombro, compensação de antebraço e pool de idle por perfil VRM
 *   (5 built-in + medição automática para qualquer `.vrm` importado).
 * - Aplica suavização exponencial por osso na camada procedural + `speakingArmBlend` dedicado
 *   para zero snaps em trocas de gestos e transições fala <-> gesto.
 */
export class VrmMotionController {
  private readonly bones = new Map<VrmMotionBoneName, TrackedBoneState>();
  private readonly metaVersion: VrmMetaVersion;
  private readonly profile: AvatarMotionProfile;
  private readonly tempEuler = new Euler(0, 0, 0, 'XYZ');
  private readonly tempQuat = new Quaternion();
  private readonly tempDesiredQuat = new Quaternion();
  private readonly tempInvBase = new Quaternion();
  private readonly tempDesiredDelta = new Quaternion();

  private breathPhase = 0;
  private breathInhaleImpulse = 0;
  private swayTime = 0;
  private talkGestureTime = 0;
  private speakingBlend = 0;
  private speakingArmBlend = 0;
  private smoothedVoiceEnergy = 0;
  private thinkingBlend = 0;
  private gestureCrossfadeRemainingSec = 0;
  private idlePresetCountdownSec = 18 + Math.random() * 10;
  private lastIdlePreset: PlayableGesture | null = null;
  private activeGesture: ActiveGestureState | null = null;
  private lookAtOffset = { x: 0, y: 0, z: 0 };

  constructor(
    humanoid: VrmMotionHumanoidLike | null | undefined,
    metaVersion: VrmMetaVersion = '1',
    avatarId?: string,
  ) {
    this.metaVersion = metaVersion === '0' ? '0' : '1';
    const rigMetrics = measureVrmRigMetrics(humanoid);
    this.profile = resolveAvatarMotionProfile(avatarId, rigMetrics);

    if (!humanoid) return;
    for (const boneName of VRM_MOTION_BONE_NAMES) {
      const node = humanoid.getNormalizedBoneNode(boneName);
      if (!node || !node.quaternion) continue;
      this.bones.set(boneName, {
        node,
        baseQuat: node.quaternion.clone(),
        lastResultQuat: node.quaternion.clone(),
        smoothedDelta: new Quaternion(),
        hasApplied: false,
      });
    }
  }

  get trackedBoneCount(): number {
    return this.bones.size;
  }

  get currentGesture(): PlayableGesture | null {
    return this.activeGesture?.gesture ?? null;
  }

  get currentThinkingBlend(): number {
    return this.thinkingBlend;
  }

  get motionProfile(): Readonly<AvatarMotionProfile> {
    return this.profile;
  }

  /**
   * Offset dinâmico de olhar (ex.: durante `look_back`) para somar ao `desiredLookAtPos`.
   */
  getLookAtOffset(): { x: number; y: number; z: number } {
    return {
      x: this.lookAtOffset.x,
      y: this.lookAtOffset.y,
      z: this.lookAtOffset.z,
    };
  }

  triggerGesture(gesture: PlayableGesture, intensity = 1): void {
    const def = GESTURE_DEFINITIONS[gesture];
    if (!def || def.durationMs <= 0) return;
    if (this.activeGesture) {
      // Crossfade suave ao interromper um gesto em andamento
      this.gestureCrossfadeRemainingSec = 0.18;
    }
    this.activeGesture = {
      gesture,
      elapsedSec: 0,
      durationSec: def.durationMs / 1000,
      intensity: clampMotionIntensity(intensity, 1),
    };
  }

  cancelGesture(): void {
    this.activeGesture = null;
  }

  /**
   * Triggers a gentle chest/shoulder inhale lift synchronized with inter-sentence breath audio.
   */
  triggerBreathInhale(): void {
    this.breathInhaleImpulse = 1;
  }

  private scheduleNextIdlePreset(minSec = 28, maxSec = 48): void {
    this.idlePresetCountdownSec =
      minSec + Math.random() * Math.max(1, maxSec - minSec);
  }

  private pickNextIdlePreset(): PlayableGesture {
    const basePool =
      this.profile.idlePresetPool.length > 0
        ? this.profile.idlePresetPool
        : IDLE_SPONTANEOUS_GESTURES;
    const candidates = basePool.filter(
      (gesture) => gesture !== this.lastIdlePreset,
    );
    const pool = candidates.length > 0 ? candidates : basePool;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastIdlePreset = chosen;
    return chosen;
  }

  update(
    rawDeltaSeconds: number,
    isSpeaking: boolean,
    rawSettings: AvatarMotionSettings = DEFAULT_AVATAR_MOTION_SETTINGS,
    isThinking = false,
    speakingContext?: VrmSpeakingMotionContext,
  ): void {
    if (this.bones.size === 0) return;

    const delta = Number.isFinite(rawDeltaSeconds)
      ? clamp(rawDeltaSeconds, 0, MAX_DELTA_SECONDS)
      : 0;
    const globalIntensity = clampMotionIntensity(
      rawSettings.intensity,
      DEFAULT_AVATAR_MOTION_SETTINGS.intensity,
    );

    const offsets = new Map<VrmMotionBoneName, EulerOffset>();
    const targetPoses = new Map<VrmMotionBoneName, TargetQuatPose>();
    let targetLookAtX = 0;
    let targetLookAtY = 0;
    let targetLookAtZ = 0;

    if (this.gestureCrossfadeRemainingSec > 0) {
      this.gestureCrossfadeRemainingSec = Math.max(
        0,
        this.gestureCrossfadeRemainingSec - delta,
      );
    }

    // Decay synchronized breath inhale impulse
    if (this.breathInhaleImpulse > 0.001) {
      this.breathInhaleImpulse *= Math.exp(-delta / 0.18);
      if (this.breathInhaleImpulse < 0.002) {
        this.breathInhaleImpulse = 0;
      }
    }

    // 1. Respiração suave (~4,0s em repouso; levemente mais viva na fala + impulso nas pausas)
    if (rawSettings.breathingEnabled && globalIntensity > 0.001) {
      const breathFreq = isSpeaking
        ? (Math.PI * 2) / 3.4
        : (Math.PI * 2) / 4.0;
      this.breathPhase = (this.breathPhase + delta * breathFreq) % (Math.PI * 2);
      const breathWave =
        Math.sin(this.breathPhase) + this.breathInhaleImpulse * 0.75;
      const breathScale = globalIntensity * (isSpeaking ? 1.15 : 1.0);

      // Modelos sem upperChest (ex.: Seed-san) absorvem a expansão no chest
      if (this.profile.hasUpperChest) {
        addOffset(offsets, 'chest', -0.022 * breathWave * breathScale, 0, 0);
        addOffset(
          offsets,
          'upperChest',
          -0.014 * breathWave * breathScale,
          0,
          0,
        );
      } else {
        addOffset(offsets, 'chest', -0.034 * breathWave * breathScale, 0, 0);
      }
      addOffset(
        offsets,
        'leftShoulder',
        0,
        0,
        0.018 * breathWave * breathScale,
      );
      addOffset(
        offsets,
        'rightShoulder',
        0,
        0,
        -0.018 * breathWave * breathScale,
      );
    }

    // 2.2. Estado de fala e energia vocal suavizada
    const speakingMotionActive =
      isSpeaking &&
      rawSettings.speakingMotionEnabled !== false &&
      globalIntensity > 0.001;
    const speakTarget = speakingMotionActive ? 1 : 0;
    const speakTau = speakingMotionActive ? 0.26 : 0.34;
    this.speakingBlend +=
      (speakTarget - this.speakingBlend) * (1 - Math.exp(-delta / speakTau));
    if (Math.abs(this.speakingBlend - speakTarget) < 0.002) {
      this.speakingBlend = speakTarget;
    }

    const rawMouth = clamp(
      speakingContext?.mouthLevel ?? (isSpeaking ? 0.32 : 0),
      0,
      1,
    );
    const targetVoiceEnergy = speakingMotionActive
      ? Math.min(1, rawMouth * 1.35)
      : 0;
    this.smoothedVoiceEnergy +=
      (targetVoiceEnergy - this.smoothedVoiceEnergy) *
      (1 - Math.exp(-delta / 0.14));
    if (this.smoothedVoiceEnergy < 0.002 && targetVoiceEnergy === 0) {
      this.smoothedVoiceEnergy = 0;
    }

    // 2. Balanço orgânico em repouso (sutil, lento e atenuado durante a fala)
    if (rawSettings.idleSwayEnabled && globalIntensity > 0.001) {
      this.swayTime += delta;
      const t = this.swayTime;
      const speechAttenuation = 1 - this.speakingBlend * 0.65;
      const s = globalIntensity * this.profile.swayScale * speechAttenuation;
      const hs = s * this.profile.headTiltScale;

      addOffset(
        offsets,
        'hips',
        0,
        Math.sin(t * 0.27 + 0.3) * 0.009 * s,
        Math.sin(t * 0.33) * 0.007 * s,
      );
      addOffset(
        offsets,
        'spine',
        Math.sin(t * 0.24) * 0.007 * s,
        Math.sin(t * 0.27 + 0.5) * 0.009 * s,
        Math.sin(t * 0.33) * 0.013 * s,
      );
      addOffset(
        offsets,
        'neck',
        0,
        Math.sin(t * 0.22 + 0.7) * 0.015 * hs,
        Math.sin(t * 0.31 + 1.1) * 0.009 * hs,
      );
      addOffset(
        offsets,
        'head',
        Math.sin(t * 0.42) * 0.008 * hs,
        Math.sin(t * 0.23 + 1.6) * 0.021 * hs,
        Math.sin(t * 0.35 + 0.4) * 0.013 * hs,
      );
    }

    // 2.3. Movimento corporal contido e natural durante a fala + gesticulação conversacional
    const wantSpeakingArms =
      speakingMotionActive &&
      !this.activeGesture &&
      rawSettings.gesturesEnabled;
    const armTarget = wantSpeakingArms ? 1 : 0;
    const armTau = wantSpeakingArms ? 0.35 : 0.16;
    this.speakingArmBlend +=
      (armTarget - this.speakingArmBlend) * (1 - Math.exp(-delta / armTau));
    if (Math.abs(this.speakingArmBlend - armTarget) < 0.002) {
      this.speakingArmBlend = armTarget;
    }

    if (this.speakingBlend > 0.005 && globalIntensity > 0.001) {
      const ve = this.smoothedVoiceEnergy;
      this.talkGestureTime += delta * (0.62 + ve * 0.25);
      const st = this.talkGestureTime;
      const emotion = speakingContext?.emotion ?? 'neutral';
      const emotionMult =
        emotion === 'happy' || emotion === 'surprised'
          ? 1.14
          : emotion === 'angry'
            ? 1.08
            : emotion === 'sad'
              ? 0.65
              : 1.0;
      const w =
        this.speakingBlend *
        Math.min(globalIntensity, 1.25) *
        this.profile.speakingBodyScale *
        emotionMult;
      const hw = w * this.profile.headTiltScale;

      // Balanço corporal sutil e natural (~3° a ~6° somados na cadeia inteira)
      addOffset(
        offsets,
        'hips',
        0,
        Math.sin(st * 0.72) * 0.014 * w,
        Math.sin(st * 0.58) * 0.011 * w,
      );
      addOffset(
        offsets,
        'spine',
        (Math.sin(st * 1.05) * 0.009 + ve * 0.014) * w,
        Math.sin(st * 0.72 + 0.35) * 0.018 * w,
        Math.sin(st * 0.58 + 0.2) * 0.022 * w,
      );
      addOffset(
        offsets,
        'chest',
        (-0.008 + ve * 0.012) * w,
        Math.sin(st * 0.72 + 0.55) * 0.012 * w,
        Math.sin(st * 0.58 + 0.45) * 0.016 * w,
      );
      // Micro-ênfases orgânicas na cabeça/pescoço ligadas à cadência vocal
      const vocalEmphasis = ve * Math.sin(st * 1.95);
      addOffset(
        offsets,
        'neck',
        vocalEmphasis * 0.014 * hw,
        Math.sin(st * 0.68 + 0.4) * 0.018 * hw,
        Math.sin(st * 0.84 + 0.3) * 0.014 * hw,
      );
      addOffset(
        offsets,
        'head',
        (Math.sin(st * 1.45) * 0.012 + vocalEmphasis * 0.028) * hw,
        Math.sin(st * 0.68 + 0.9) * 0.028 * hw,
        Math.sin(st * 0.84 + 0.65) * 0.026 * hw,
      );

      // Postura emocional leve no tronco/cabeça
      if (emotion === 'sad') {
        addOffset(
          offsets,
          'chest',
          0.04 * this.speakingBlend * globalIntensity * this.profile.speakingBodyScale,
          0,
          0,
        );
        addOffset(
          offsets,
          'head',
          0.05 * this.speakingBlend * globalIntensity * this.profile.headTiltScale,
          0,
          0,
        );
      } else if (emotion === 'angry') {
        addOffset(
          offsets,
          'spine',
          0.032 * this.speakingBlend * globalIntensity * this.profile.speakingBodyScale,
          0,
          0,
        );
      } else if (emotion === 'happy') {
        addOffset(
          offsets,
          'chest',
          -0.022 * this.speakingBlend * globalIntensity * this.profile.speakingBodyScale,
          0,
          0,
        );
      }

      // Gesticulação conversacional intermitente e contida (com fade suave via speakingArmBlend)
      if (this.speakingArmBlend > 0.005) {
        const voiceGate = smoothstep(0.1, 0.26, ve);
        // Envelope lento de frases: braços descansam ~40% do tempo
        const phraseWave = Math.sin(st * 0.34);
        const phraseActivity = smoothstep(-0.15, 0.35, phraseWave);
        const handSelector = Math.sin(st * 0.21 + 0.6);
        const rightLead = smoothstep(-0.2, 0.6, handSelector);
        const leftLead = smoothstep(-0.2, 0.6, -handSelector);

        const maxArmWeight =
          this.speakingArmBlend *
          Math.min(globalIntensity, 1.1) *
          this.profile.speakingArmScale *
          voiceGate *
          phraseActivity *
          (0.24 + ve * 0.14);

        const rightWeight = clamp(
          maxArmWeight * (0.28 + rightLead * 0.72),
          0,
          0.38,
        );
        const leftWeight = clamp(
          maxArmWeight * (0.28 + leftLead * 0.72),
          0,
          0.38,
        );

        const pulseR = Math.sin(st * 1.65) * (0.045 + ve * 0.065);
        const pulseL = Math.sin(st * 1.52 + 1.3) * (0.045 + ve * 0.065);

        if (rightWeight > 0.02) {
          setTargetQuat(
            targetPoses,
            'rightUpperArm',
            composeUpperArmQuaternion('right', {
              down: 1.1 - rightLead * 0.06,
              forward: 0.22 + ve * 0.06 + pulseR * 0.25,
              across: 0.18 + pulseR * 0.15,
              twist: 0.02,
            }),
            rightWeight,
          );
          setTargetQuat(
            targetPoses,
            'rightLowerArm',
            composeForearmQuaternion('right', {
              bend: 1.16 + pulseR * 0.65 + ve * 0.12,
              pronate: -0.82 + pulseR * 0.25,
            }),
            rightWeight,
          );
          setTargetQuat(
            targetPoses,
            'rightHand',
            composeHandQuaternion('right', {
              pitch: 0.04 + pulseR * 0.25,
              yaw: 0.04 * pulseR,
              roll: -0.04,
            }),
            rightWeight,
          );
        }

        if (leftWeight > 0.02) {
          setTargetQuat(
            targetPoses,
            'leftUpperArm',
            composeUpperArmQuaternion('left', {
              down: 1.1 - leftLead * 0.06,
              forward: 0.22 + ve * 0.06 + pulseL * 0.25,
              across: 0.18 + pulseL * 0.15,
              twist: 0.02,
            }),
            leftWeight,
          );
          setTargetQuat(
            targetPoses,
            'leftLowerArm',
            composeForearmQuaternion('left', {
              bend: 1.16 + pulseL * 0.65 + ve * 0.12,
              pronate: -0.82 + pulseL * 0.25,
            }),
            leftWeight,
          );
          setTargetQuat(
            targetPoses,
            'leftHand',
            composeHandQuaternion('left', {
              pitch: 0.04 + pulseL * 0.25,
              yaw: 0.04 * pulseL,
              roll: -0.04,
            }),
            leftWeight,
          );
        }
      }
    }

    // 2.5. Pose de pensamento (Thinking Pose): leve inclinação da cabeça + olhar para cima/lado
    const wantThinking =
      isThinking &&
      !isSpeaking &&
      rawSettings.thinkingPoseEnabled !== false &&
      globalIntensity > 0.001;
    const thinkingTarget = wantThinking ? 1 : 0;
    const thinkingTau = wantThinking ? 0.28 : 0.2;
    const thinkingAlpha = 1 - Math.exp(-delta / thinkingTau);
    this.thinkingBlend +=
      (thinkingTarget - this.thinkingBlend) * thinkingAlpha;
    if (Math.abs(this.thinkingBlend - thinkingTarget) < 0.002) {
      this.thinkingBlend = thinkingTarget;
    }
    if (this.thinkingBlend > 0.002 && globalIntensity > 0.001) {
      const w =
        this.thinkingBlend *
        Math.min(globalIntensity, 1.25) *
        this.profile.headTiltScale;
      addOffset(offsets, 'head', -0.075 * w, 0.1 * w, 0.12 * w);
      addOffset(offsets, 'neck', -0.024 * w, 0.036 * w, 0.04 * w);
    }

    // 2.8. Agendador orgânico de presets em repouso (intervalo natural 28–48s)
    if (isSpeaking || isThinking) {
      if (this.idlePresetCountdownSec < 12) {
        this.scheduleNextIdlePreset(18, 30);
      }
    } else if (
      !this.activeGesture &&
      rawSettings.idleSwayEnabled &&
      rawSettings.gesturesEnabled &&
      rawSettings.idlePresetsEnabled !== false &&
      globalIntensity > 0.001
    ) {
      this.idlePresetCountdownSec -= delta;
      if (this.idlePresetCountdownSec <= 0) {
        const chosen = this.pickNextIdlePreset();
        this.triggerGesture(chosen, 0.68);
        this.scheduleNextIdlePreset(28, 48);
      }
    }

    // 3. Gesto pontual com transições smoothstep e retorno limpo a 0
    if (this.activeGesture) {
      if (globalIntensity <= 0.001) {
        this.activeGesture = null;
      } else {
        this.activeGesture.elapsedSec += delta;
        const progress =
          this.activeGesture.durationSec > 0
            ? this.activeGesture.elapsedSec / this.activeGesture.durationSec
            : 1;

        if (progress >= 1) {
          this.activeGesture = null;
        } else {
          const lookOffset = this.applyGestureMotion(
            offsets,
            targetPoses,
            this.activeGesture.gesture,
            progress,
            this.activeGesture.intensity * globalIntensity,
          );
          if (lookOffset) {
            targetLookAtX = lookOffset.x;
            targetLookAtY = lookOffset.y;
            targetLookAtZ = lookOffset.z;
          }
        }
      }
    }

    // Suaviza o lookAtOffset para acompanhar o olhar durante `look_back`
    const lookSmoothAlpha = 1 - Math.exp(-delta / 0.14);
    this.lookAtOffset.x +=
      (targetLookAtX - this.lookAtOffset.x) * lookSmoothAlpha;
    this.lookAtOffset.y +=
      (targetLookAtY - this.lookAtOffset.y) * lookSmoothAlpha;
    this.lookAtOffset.z +=
      (targetLookAtZ - this.lookAtOffset.z) * lookSmoothAlpha;
    if (
      Math.abs(this.lookAtOffset.x) < 1e-4 &&
      Math.abs(this.lookAtOffset.y) < 1e-4 &&
      Math.abs(this.lookAtOffset.z) < 1e-4 &&
      targetLookAtX === 0 &&
      targetLookAtY === 0 &&
      targetLookAtZ === 0
    ) {
      this.lookAtOffset.x = 0;
      this.lookAtOffset.y = 0;
      this.lookAtOffset.z = 0;
    }

    // Verifica se todo movimento procedural está desativado para retorno imediato à pose base
    const allMotionDisabled =
      globalIntensity <= 0.001 ||
      (!rawSettings.breathingEnabled &&
        !rawSettings.idleSwayEnabled &&
        !speakingMotionActive &&
        this.speakingBlend === 0 &&
        this.speakingArmBlend === 0 &&
        !wantThinking &&
        this.thinkingBlend === 0 &&
        !this.activeGesture);

    const smoothTau =
      this.gestureCrossfadeRemainingSec > 0 ? 0.11 : 0.065;
    const boneSmoothAlpha =
      delta > 0 ? 1 - Math.exp(-delta / smoothTau) : 1;

    // 4. Aplicação sem acúmulo + suavização exponencial por osso na camada procedural
    for (const [boneName, state] of this.bones) {
      const current = state.node.quaternion;
      if (state.hasApplied && quaternionsClose(current, state.lastResultQuat)) {
        current.copy(state.baseQuat);
      } else {
        state.baseQuat.copy(current);
      }

      if (allMotionDisabled) {
        state.smoothedDelta.identity();
        state.lastResultQuat.copy(current);
        state.hasApplied = true;
        continue;
      }

      // Calcula a pose desejada para este frame a partir de baseQuat
      this.tempDesiredQuat.copy(state.baseQuat);
      let hasDesiredMotion = false;

      const targetPose = targetPoses.get(boneName);
      if (targetPose) {
        this.tempQuat.copy(targetPose.quat);
        convertVrm1QuaternionForVersion(this.tempQuat, this.metaVersion);
        this.tempDesiredQuat.slerp(this.tempQuat, targetPose.weight);
        hasDesiredMotion = true;
      }

      const offset = offsets.get(boneName);
      if (
        offset &&
        (Math.abs(offset.x) > 1e-6 ||
          Math.abs(offset.y) > 1e-6 ||
          Math.abs(offset.z) > 1e-6)
      ) {
        this.tempEuler.set(offset.x, offset.y, offset.z, 'XYZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        convertVrm1QuaternionForVersion(this.tempQuat, this.metaVersion);
        this.tempDesiredQuat.multiply(this.tempQuat);
        hasDesiredMotion = true;
      }

      if (hasDesiredMotion) {
        this.tempInvBase.copy(state.baseQuat).invert();
        this.tempDesiredDelta
          .copy(this.tempInvBase)
          .multiply(this.tempDesiredQuat);
      } else {
        this.tempDesiredDelta.identity();
      }

      state.smoothedDelta.slerp(this.tempDesiredDelta, boneSmoothAlpha);
      if (
        !hasDesiredMotion &&
        state.smoothedDelta.angleTo(IDENTITY_QUAT) < 1e-4
      ) {
        state.smoothedDelta.identity();
      }

      current.copy(state.baseQuat).multiply(state.smoothedDelta);
      state.lastResultQuat.copy(current);
      state.hasApplied = true;
    }
  }

  private applyGestureMotion(
    offsets: Map<VrmMotionBoneName, EulerOffset>,
    targetPoses: Map<VrmMotionBoneName, TargetQuatPose>,
    gesture: PlayableGesture,
    t: number,
    rawScale: number,
  ): { x: number; y: number; z: number } | null {
    const energy = this.profile.gestureEnergyScale;
    const scale = rawScale * energy;
    const headScale = scale * this.profile.headTiltScale;
    const rig = this.profile.rigPreset;

    switch (gesture) {
      case 'wave': {
        const env = smoothEnvelope(t, 0.22, 0.78);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);
        const wavePhase = t * Math.PI * 2 * 2.8;
        const waveOsc = Math.sin(wavePhase);

        const waveCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: 0.3, forward: 0.72, across: 0.24, twist: -0.42 },
            lower: {
              bend: 1.78 + waveOsc * 0.16,
              pronate: 0.3 + waveOsc * 0.12,
            },
            hand: { pitch: 0.06, yaw: waveOsc * 0.2, roll: 0.04 },
          },
          'seed-san': {
            upper: { down: 0.08, forward: 0.57, across: 0.52, twist: -0.68 },
            lower: {
              bend: 1.7 + waveOsc * 0.15,
              pronate: 0.3 + waveOsc * 0.12,
            },
            hand: { pitch: 0.06, yaw: waveOsc * 0.18, roll: 0.04 },
          },
          sakurada: {
            upper: { down: 0.38, forward: 0.66, across: 0.24, twist: -0.55 },
            lower: {
              bend: 1.8 + waveOsc * 0.15,
              pronate: 0.38 + waveOsc * 0.12,
            },
            hand: { pitch: 0.05, yaw: waveOsc * 0.18, roll: 0.03 },
          },
          arthur: {
            upper: { down: 0.42, forward: 0.5, across: 0.38, twist: -0.82 },
            lower: {
              bend: 1.9 + waveOsc * 0.12,
              pronate: 0.44 + waveOsc * 0.1,
            },
            hand: { pitch: 0.02, yaw: waveOsc * 0.14, roll: 0.02 },
          },
        };
        const cfg = waveCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );

        addOffset(
          offsets,
          'head',
          -0.025 * env * headScale,
          0,
          0.065 * env * headScale,
        );
        addOffset(offsets, 'spine', 0, 0, 0.02 * env * scale);
        return null;
      }

      case 'nod': {
        const env = smoothEnvelope(t, 0.14, 0.86);
        const pulse = (0.5 - 0.5 * Math.cos(t * Math.PI * 2 * 2)) * env;
        addOffset(offsets, 'head', 0.17 * pulse * headScale, 0, 0);
        addOffset(offsets, 'neck', 0.075 * pulse * headScale, 0, 0);
        return null;
      }

      case 'tilt': {
        const env = smoothEnvelope(t, 0.26, 0.74);
        addOffset(
          offsets,
          'head',
          0,
          -0.035 * env * headScale,
          0.21 * env * headScale,
        );
        addOffset(offsets, 'neck', 0, 0, 0.07 * env * headScale);
        addOffset(offsets, 'spine', 0, 0, 0.02 * env * scale);
        return null;
      }

      case 'shake': {
        const env = smoothEnvelope(t, 0.14, 0.86);
        const osc = Math.sin(t * Math.PI * 2 * 2) * env;
        addOffset(offsets, 'head', 0, 0.19 * osc * headScale, 0);
        addOffset(offsets, 'neck', 0, 0.065 * osc * headScale, 0);
        return null;
      }

      case 'cheer': {
        const env = smoothEnvelope(t, 0.22, 0.76);
        const blendWeight = clamp(
          env * Math.min(rawScale, 1) * (0.78 + 0.22 * energy),
          0,
          1,
        );
        const bounce = Math.abs(Math.sin(t * Math.PI * 3.5));

        const cheerCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: {
              down: -0.32 + bounce * 0.1,
              forward: 0.42,
              across: 0.2,
              twist: -0.5,
            },
            lower: { bend: 1.15 + bounce * 0.18, pronate: 0.25 },
            hand: { pitch: 0.1, yaw: 0.06, roll: 0.0 },
          },
          sakurada: {
            upper: {
              down: -0.32 + bounce * 0.1,
              forward: 0.42,
              across: 0.2,
              twist: -0.5,
            },
            lower: { bend: 1.15 + bounce * 0.18, pronate: 0.25 },
            hand: { pitch: 0.1, yaw: 0.06, roll: 0.0 },
          },
          'seed-san': {
            upper: {
              down: -0.2 + bounce * 0.08,
              forward: 0.56,
              across: 0.34,
              twist: -0.52,
            },
            lower: { bend: 1.25 + bounce * 0.16, pronate: 0.25 },
            hand: { pitch: 0.1, yaw: 0.06, roll: 0.0 },
          },
          arthur: {
            upper: {
              down: 0.52 + bounce * 0.08,
              forward: 0.5,
              across: 0.24,
              twist: -0.55,
            },
            lower: { bend: 1.56 + bounce * 0.16, pronate: 0.28 },
            hand: { pitch: 0.06, yaw: 0.04, roll: 0.0 },
          },
        };
        const cfg = cheerCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftUpperArm',
          composeUpperArmQuaternion('left', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftLowerArm',
          composeForearmQuaternion('left', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftHand',
          composeHandQuaternion('left', cfg.hand),
          blendWeight,
        );

        addOffset(offsets, 'chest', -0.05 * env * scale, 0, 0);
        addOffset(
          offsets,
          'head',
          (-0.05 - bounce * 0.03) * env * headScale,
          0,
          0,
        );
        return null;
      }

      case 'scratch_head': {
        const env = smoothEnvelope(t, 0.24, 0.76);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);
        const osc = Math.sin(t * Math.PI * 2 * 3.0);

        const scratchCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: -0.3, forward: 0.42, across: 0.58, twist: -1.02 },
            lower: { bend: 1.98 + osc * 0.08, pronate: -1.32 },
            hand: { pitch: 0.18 + osc * 0.12, yaw: osc * 0.1, roll: -0.15 },
          },
          'seed-san': {
            upper: { down: -0.4, forward: 0.72, across: 0.92, twist: -0.62 },
            lower: { bend: 1.9 + osc * 0.08, pronate: -1.38 },
            hand: { pitch: 0.16 + osc * 0.1, yaw: osc * 0.08, roll: -0.14 },
          },
          sakurada: {
            upper: { down: -0.4, forward: 0.24, across: 0.48, twist: -1.16 },
            lower: { bend: 2.08 + osc * 0.08, pronate: -1.4 },
            hand: { pitch: 0.16 + osc * 0.1, yaw: osc * 0.08, roll: -0.14 },
          },
          arthur: {
            upper: { down: 0.14, forward: 0.88, across: 0.92, twist: -0.62 },
            lower: { bend: 2.16 + osc * 0.07, pronate: -0.96 },
            hand: { pitch: 0.14 + osc * 0.08, yaw: osc * 0.06, roll: -0.1 },
          },
        };
        const cfg = scratchCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );

        addOffset(
          offsets,
          'head',
          0.06 * env * headScale,
          -0.07 * env * headScale,
          -0.1 * env * headScale,
        );
        addOffset(
          offsets,
          'neck',
          0.025 * env * headScale,
          -0.035 * env * headScale,
          -0.04 * env * headScale,
        );
        addOffset(offsets, 'spine', 0, 0, -0.022 * env * scale);
        return null;
      }

      case 'look_back': {
        const env = smoothEnvelope(t, 0.24, 0.74);
        // Rotação total natural ~38° distribuída da cintura até a cabeça
        addOffset(offsets, 'hips', 0, -0.06 * env * scale, 0);
        addOffset(
          offsets,
          'spine',
          0.015 * env * scale,
          -0.11 * env * scale,
          -0.02 * env * scale,
        );
        addOffset(offsets, 'chest', 0, -0.1 * env * scale, 0);
        addOffset(
          offsets,
          'neck',
          -0.02 * env * headScale,
          -0.15 * env * headScale,
          0.025 * env * headScale,
        );
        addOffset(
          offsets,
          'head',
          -0.03 * env * headScale,
          -0.25 * env * headScale,
          0.04 * env * headScale,
        );
        addOffset(
          offsets,
          'rightShoulder',
          0,
          -0.06 * env * scale,
          -0.03 * env * scale,
        );
        return {
          x: -1.15 * env * scale,
          y: 0.04 * env * scale,
          z: -0.35 * env * scale,
        };
      }

      case 'shrug': {
        const env = smoothEnvelope(t, 0.22, 0.76);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);

        addOffset(offsets, 'leftShoulder', 0, 0, 0.26 * env * scale);
        addOffset(offsets, 'rightShoulder', 0, 0, -0.26 * env * scale);

        const shrugCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: 1.14, forward: 0.06, across: -0.26, twist: -0.1 },
            lower: { bend: 1.62, pronate: -1.55 },
            hand: { pitch: -0.18, yaw: 0.14, roll: -0.12 },
          },
          'seed-san': {
            upper: { down: 1.14, forward: 0.26, across: -0.24, twist: -0.1 },
            lower: { bend: 1.62, pronate: -1.55 },
            hand: { pitch: -0.16, yaw: 0.12, roll: -0.1 },
          },
          sakurada: {
            upper: { down: 1.15, forward: -0.06, across: -0.26, twist: -0.1 },
            lower: { bend: 1.72, pronate: -1.55 },
            hand: { pitch: -0.16, yaw: 0.12, roll: -0.1 },
          },
          arthur: {
            upper: { down: 1.22, forward: 0.0, across: -0.32, twist: -0.1 },
            lower: { bend: 1.82, pronate: -1.55 },
            hand: { pitch: -0.14, yaw: 0.1, roll: -0.1 },
          },
        };
        const cfg = shrugCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftUpperArm',
          composeUpperArmQuaternion('left', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftLowerArm',
          composeForearmQuaternion('left', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftHand',
          composeHandQuaternion('left', cfg.hand),
          blendWeight,
        );
        addOffset(
          offsets,
          'head',
          0.03 * env * headScale,
          0.04 * env * headScale,
          0.11 * env * headScale,
        );
        return null;
      }

      case 'stretch': {
        const env = smoothEnvelope(t, 0.26, 0.72);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);

        if (rig === 'arthur') {
          addOffset(offsets, 'chest', -0.1 * env * scale, 0, 0);
          addOffset(offsets, 'head', -0.07 * env * headScale, 0, 0);
          addOffset(offsets, 'leftShoulder', 0, 0.06 * env * scale, 0);
          addOffset(offsets, 'rightShoulder', 0, -0.06 * env * scale, 0);
        } else {
          if (this.profile.hasUpperChest) {
            addOffset(offsets, 'chest', -0.11 * env * scale, 0, 0);
            addOffset(offsets, 'upperChest', -0.06 * env * scale, 0, 0);
          } else {
            addOffset(offsets, 'chest', -0.16 * env * scale, 0, 0);
          }
          addOffset(
            offsets,
            'head',
            -0.09 * env * headScale,
            0,
            0.03 * env * headScale,
          );
        }

        const stretchCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: -0.65, forward: 0.32, across: 0.15, twist: -0.35 },
            lower: { bend: 0.35, pronate: 0.15 },
            hand: { pitch: 0.05, yaw: 0.0, roll: 0.0 },
          },
          sakurada: {
            upper: { down: -0.65, forward: 0.32, across: 0.15, twist: -0.35 },
            lower: { bend: 0.35, pronate: 0.15 },
            hand: { pitch: 0.05, yaw: 0.0, roll: 0.0 },
          },
          'seed-san': {
            upper: { down: -0.32, forward: 0.42, across: 0.65, twist: -0.55 },
            lower: { bend: 0.65, pronate: 0.2 },
            hand: { pitch: 0.05, yaw: 0.0, roll: 0.0 },
          },
          arthur: {
            upper: { down: 0.48, forward: 0.4, across: 0.3, twist: -0.35 },
            lower: { bend: 0.95, pronate: -0.35 },
            hand: { pitch: 0.04, yaw: 0.0, roll: 0.0 },
          },
        };
        const cfg = stretchCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftUpperArm',
          composeUpperArmQuaternion('left', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftLowerArm',
          composeForearmQuaternion('left', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'leftHand',
          composeHandQuaternion('left', cfg.hand),
          blendWeight,
        );
        return null;
      }

      case 'think_chin': {
        const env = smoothEnvelope(t, 0.24, 0.76);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);

        const thinkCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: 1.05, forward: 0.25, across: 0.94, twist: -0.44 },
            lower: { bend: 2.2, pronate: 0.04 },
            hand: { pitch: 0.06, yaw: 0.06, roll: 0.02 },
          },
          'seed-san': {
            upper: { down: 1.48, forward: 0.85, across: 0.71, twist: 0.14 },
            lower: { bend: 2.2, pronate: 0.12 },
            hand: { pitch: 0.06, yaw: 0.06, roll: 0.02 },
          },
          sakurada: {
            upper: { down: 1.05, forward: 0.25, across: 1.05, twist: -0.44 },
            lower: { bend: 2.2, pronate: 0.12 },
            hand: { pitch: 0.06, yaw: 0.06, roll: 0.02 },
          },
          arthur: {
            upper: { down: 1.24, forward: 1.14, across: 1.08, twist: -0.28 },
            lower: { bend: 2.24, pronate: -0.25 },
            hand: { pitch: 0.14, yaw: 0.1, roll: 0.05 },
          },
        };
        const cfg = thinkCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );
        addOffset(
          offsets,
          'head',
          -0.04 * env * headScale,
          0.08 * env * headScale,
          0.095 * env * headScale,
        );
        addOffset(
          offsets,
          'neck',
          -0.018 * env * headScale,
          0.032 * env * headScale,
          0.035 * env * headScale,
        );
        return null;
      }

      case 'hand_on_hip': {
        const env = smoothEnvelope(t, 0.24, 0.74);
        const blendWeight = clamp(env * Math.min(rawScale, 1), 0, 1);

        const hipCfg: Record<
          AvatarRigPreset,
          {
            upper: UpperArmPoseParams;
            lower: ForearmPoseParams;
            hand: HandPoseParams;
          }
        > = {
          standard: {
            upper: { down: 0.85, forward: -0.17, across: 0.05, twist: 1.23 },
            lower: { bend: 1.5, pronate: -0.96 },
            hand: { pitch: -0.28, yaw: -0.14, roll: 0.1 },
          },
          'seed-san': {
            upper: { down: 1.05, forward: 0.0, across: -0.05, twist: 1.42 },
            lower: { bend: 1.5, pronate: -0.48 },
            hand: { pitch: -0.24, yaw: -0.12, roll: 0.08 },
          },
          sakurada: {
            upper: { down: 0.75, forward: 0.08, across: -0.25, twist: 1.58 },
            lower: { bend: 1.5, pronate: -1.04 },
            hand: { pitch: -0.26, yaw: -0.12, roll: 0.08 },
          },
          arthur: {
            upper: { down: 0.95, forward: -0.17, across: -0.05, twist: 1.23 },
            lower: { bend: 1.5, pronate: -0.64 },
            hand: { pitch: -0.22, yaw: -0.1, roll: 0.08 },
          },
        };
        const cfg = hipCfg[rig];

        setTargetQuat(
          targetPoses,
          'rightUpperArm',
          composeUpperArmQuaternion('right', cfg.upper),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightLowerArm',
          composeForearmQuaternion('right', cfg.lower),
          blendWeight,
        );
        setTargetQuat(
          targetPoses,
          'rightHand',
          composeHandQuaternion('right', cfg.hand),
          blendWeight,
        );
        addOffset(
          offsets,
          'hips',
          0,
          0.045 * env * scale,
          -0.03 * env * scale,
        );
        addOffset(
          offsets,
          'spine',
          -0.025 * env * scale,
          -0.03 * env * scale,
          0.035 * env * scale,
        );
        addOffset(
          offsets,
          'head',
          -0.03 * env * headScale,
          0.045 * env * headScale,
          -0.055 * env * headScale,
        );
        return null;
      }
    }
  }
}
