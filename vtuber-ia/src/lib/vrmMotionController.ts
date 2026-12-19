import { Euler, Quaternion } from 'three';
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

export interface MotionBoneNode {
  quaternion: Quaternion;
}

export interface VrmMotionHumanoidLike {
  getNormalizedBoneNode(
    name: VrmMotionBoneName,
  ): MotionBoneNode | null | undefined;
}

interface TrackedBoneState {
  node: MotionBoneNode;
  baseQuat: Quaternion;
  lastResultQuat: Quaternion;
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

interface TargetPose {
  x: number;
  y: number;
  z: number;
  weight: number;
}

const MAX_DELTA_SECONDS = 0.1;
const EXTERNAL_CHANGE_EPSILON = 1e-5;

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Envelope suave que sobe no início, sustenta e retorna suavemente a 0.
 */
function smoothEnvelope(t: number, fadeInEnd: number, fadeOutStart: number): number {
  if (t <= 0 || t >= 1) return 0;
  const rise = smoothstep(0, fadeInEnd, t);
  const fall = 1 - smoothstep(fadeOutStart, 1, t);
  return rise * fall;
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

function setTargetPose(
  targets: Map<VrmMotionBoneName, TargetPose>,
  bone: VrmMotionBoneName,
  x: number,
  y: number,
  z: number,
  weight: number,
): void {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z) ||
    !Number.isFinite(weight)
  ) {
    return;
  }
  const clampedWeight = Math.min(Math.max(weight, 0), 1);
  if (clampedWeight <= 1e-5) return;
  targets.set(bone, { x, y, z, weight: clampedWeight });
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
 * Controlador procedural suave para avatares VRM (0.x e 1.0 via ossos normalizados).
 *
 * - Aplica deltas aditivos (`multiply`) para respiração, balanço em repouso,
 *   `nod`, `tilt`, `shake` e movimentos sutis de cabeça/tronco.
 * - Aplica poses-alvo absolutas via `slerp` para os braços em `wave` e `cheer`,
 *   evitando rotações em eixos já inclinados pelo `idle_loop.vrma`.
 * - Converte quaternions de espaço VRM 1.0 para VRM 0.x quando `metaVersion === '0'`.
 * - Mantém rastreamento exato da pose base para nunca acumular rotação frame a frame.
 */
export class VrmMotionController {
  private readonly bones = new Map<VrmMotionBoneName, TrackedBoneState>();
  private readonly metaVersion: VrmMetaVersion;
  private readonly tempEuler = new Euler(0, 0, 0, 'XYZ');
  private readonly tempQuat = new Quaternion();

  private breathPhase = 0;
  private breathInhaleImpulse = 0;
  private swayTime = 0;
  private talkGestureTime = 0;
  private speakingBlend = 0;
  private smoothedVoiceEnergy = 0;
  private thinkingBlend = 0;
  private idlePresetCountdownSec = 10 + Math.random() * 5;
  private lastIdlePreset: PlayableGesture | null = null;
  private activeGesture: ActiveGestureState | null = null;

  constructor(
    humanoid: VrmMotionHumanoidLike | null | undefined,
    metaVersion: VrmMetaVersion = '1',
  ) {
    this.metaVersion = metaVersion === '0' ? '0' : '1';
    if (!humanoid) return;
    for (const boneName of VRM_MOTION_BONE_NAMES) {
      const node = humanoid.getNormalizedBoneNode(boneName);
      if (!node || !node.quaternion) continue;
      this.bones.set(boneName, {
        node,
        baseQuat: node.quaternion.clone(),
        lastResultQuat: node.quaternion.clone(),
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

  triggerGesture(gesture: PlayableGesture, intensity = 1): void {
    const def = GESTURE_DEFINITIONS[gesture];
    if (!def || def.durationMs <= 0) return;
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

  private scheduleNextIdlePreset(minSec = 9, maxSec = 15): void {
    this.idlePresetCountdownSec = minSec + Math.random() * Math.max(0.5, maxSec - minSec);
  }

  private pickNextIdlePreset(): PlayableGesture {
    const candidates = IDLE_SPONTANEOUS_GESTURES.filter(
      (gesture) => gesture !== this.lastIdlePreset,
    );
    const pool = candidates.length > 0 ? candidates : IDLE_SPONTANEOUS_GESTURES;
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
      ? Math.min(Math.max(rawDeltaSeconds, 0), MAX_DELTA_SECONDS)
      : 0;
    const globalIntensity = clampMotionIntensity(
      rawSettings.intensity,
      DEFAULT_AVATAR_MOTION_SETTINGS.intensity,
    );

    const offsets = new Map<VrmMotionBoneName, EulerOffset>();
    const targetPoses = new Map<VrmMotionBoneName, TargetPose>();

    // Decay synchronized breath inhale impulse
    if (this.breathInhaleImpulse > 0.001) {
      this.breathInhaleImpulse *= Math.exp(-delta / 0.18);
      if (this.breathInhaleImpulse < 0.002) {
        this.breathInhaleImpulse = 0;
      }
    }

    // 1. Respiração suave (~3,8s em repouso; levemente mais viva durante a fala + impulso nas pausas)
    if (rawSettings.breathingEnabled && globalIntensity > 0.001) {
      const breathFreq = isSpeaking
        ? (Math.PI * 2) / 3.2
        : (Math.PI * 2) / 3.8;
      this.breathPhase = (this.breathPhase + delta * breathFreq) % (Math.PI * 2);
      const breathWave = Math.sin(this.breathPhase) + this.breathInhaleImpulse * 0.85;
      const breathScale = globalIntensity * (isSpeaking ? 1.25 : 1.0);

      // Em espaço normalizado VRM 1.0: -X abre o peito; ombros +Z (esq) / -Z (dir) sobem
      addOffset(offsets, 'chest', -0.028 * breathWave * breathScale, 0, 0);
      addOffset(offsets, 'upperChest', -0.018 * breathWave * breathScale, 0, 0);
      addOffset(offsets, 'leftShoulder', 0, 0, 0.024 * breathWave * breathScale);
      addOffset(offsets, 'rightShoulder', 0, 0, -0.024 * breathWave * breathScale);
    }

    // 2. Balanço orgânico em repouso (frequências não-harmônicas evitam aspecto robótico)
    if (rawSettings.idleSwayEnabled && globalIntensity > 0.001) {
      this.swayTime += delta;
      const t = this.swayTime;
      const s = globalIntensity;

      addOffset(
        offsets,
        'hips',
        0,
        Math.sin(t * 0.43 + 0.3) * 0.018 * s,
        Math.sin(t * 0.53) * 0.014 * s,
      );
      addOffset(
        offsets,
        'spine',
        Math.sin(t * 0.37) * 0.014 * s,
        Math.sin(t * 0.43 + 0.5) * 0.016 * s,
        Math.sin(t * 0.53) * 0.026 * s,
      );
      addOffset(
        offsets,
        'neck',
        0,
        Math.sin(t * 0.29 + 0.7) * 0.032 * s,
        Math.sin(t * 0.41 + 1.1) * 0.018 * s,
      );
      addOffset(
        offsets,
        'head',
        Math.sin(t * 0.61) * 0.016 * s,
        Math.sin(t * 0.31 + 1.6) * 0.042 * s,
        Math.sin(t * 0.47 + 0.4) * 0.026 * s,
      );
    }

    // 2.2. Movimento expressivo estilo VTuber durante a fala (balanço lateral + ênfase vocal + gesticulação de mãos)
    const speakingMotionActive =
      isSpeaking &&
      rawSettings.speakingMotionEnabled !== false &&
      globalIntensity > 0.001;
    const speakTarget = speakingMotionActive ? 1 : 0;
    const speakTau = speakingMotionActive ? 0.24 : 0.32;
    this.speakingBlend += (speakTarget - this.speakingBlend) * (1 - Math.exp(-delta / speakTau));
    if (Math.abs(this.speakingBlend - speakTarget) < 0.002) {
      this.speakingBlend = speakTarget;
    }

    const rawMouth = Math.min(Math.max(speakingContext?.mouthLevel ?? (isSpeaking ? 0.35 : 0), 0), 1);
    const targetVoiceEnergy = speakingMotionActive ? Math.min(1, rawMouth * 1.45) : 0;
    this.smoothedVoiceEnergy +=
      (targetVoiceEnergy - this.smoothedVoiceEnergy) * (1 - Math.exp(-delta / 0.09));

    if (this.speakingBlend > 0.005 && globalIntensity > 0.001) {
      this.talkGestureTime += delta * (0.95 + this.smoothedVoiceEnergy * 0.75);
      const st = this.talkGestureTime;
      const emotion = speakingContext?.emotion ?? 'neutral';
      const emotionMult =
        emotion === 'happy' || emotion === 'surprised'
          ? 1.25
          : emotion === 'angry'
            ? 1.15
            : emotion === 'sad'
              ? 0.65
              : 1.0;
      const w = this.speakingBlend * Math.min(globalIntensity, 1.35) * emotionMult;
      const ve = this.smoothedVoiceEnergy;

      // Balanço corporal de um lado pro outro (quadril -> coluna -> peito -> cabeça)
      addOffset(
        offsets,
        'hips',
        0,
        Math.sin(st * 1.05) * 0.045 * w,
        Math.sin(st * 0.85) * 0.032 * w,
      );
      addOffset(
        offsets,
        'spine',
        (Math.sin(st * 1.65) * 0.022 + ve * 0.032) * w,
        Math.sin(st * 1.05 + 0.35) * 0.055 * w,
        Math.sin(st * 0.85 + 0.2) * 0.068 * w,
      );
      addOffset(
        offsets,
        'chest',
        (-0.015 + ve * 0.028) * w,
        Math.sin(st * 1.05 + 0.55) * 0.03 * w,
        Math.sin(st * 0.85 + 0.45) * 0.045 * w,
      );
      addOffset(
        offsets,
        'neck',
        ve * Math.sin(st * 3.4) * 0.025 * w,
        Math.sin(st * 0.92 + 0.4) * 0.042 * w,
        Math.sin(st * 1.18 + 0.3) * 0.038 * w,
      );
      addOffset(
        offsets,
        'head',
        (Math.sin(st * 2.9) * 0.026 + ve * Math.sin(st * 4.3) * 0.055) * w,
        Math.sin(st * 0.92 + 0.9) * 0.072 * w,
        Math.sin(st * 1.18 + 0.65) * 0.082 * w,
      );

      // Postura emocional leve no tronco/ombros
      if (emotion === 'sad') {
        addOffset(offsets, 'chest', 0.055 * this.speakingBlend * globalIntensity, 0, 0);
        addOffset(offsets, 'head', 0.07 * this.speakingBlend * globalIntensity, 0, 0);
      } else if (emotion === 'angry') {
        addOffset(offsets, 'spine', 0.045 * this.speakingBlend * globalIntensity, 0, 0);
      } else if (emotion === 'happy') {
        addOffset(offsets, 'chest', -0.03 * this.speakingBlend * globalIntensity, 0, 0);
      }

      // Gesticulação natural de mãos/braços alternando suavemente enquanto fala
      // (cedendo prioridade imediatamente quando há um gesto explícito da IA)
      if (!this.activeGesture && rawSettings.gesturesEnabled) {
        // Alternância orgânica entre mão direita, mão esquerda e ambas abertas
        const cycle = (st * 0.42) % (Math.PI * 2);
        const rightLead = Math.max(0, Math.sin(cycle));
        const leftLead = Math.max(0, Math.sin(cycle + Math.PI * 0.72));
        const baseArmWeight =
          this.speakingBlend * Math.min(globalIntensity, 1.1) * (0.28 + ve * 0.42);
        const rightWeight = Math.min(0.76, baseArmWeight * (0.35 + rightLead * 0.85));
        const leftWeight = Math.min(0.76, baseArmWeight * (0.35 + leftLead * 0.85));
        const pulseR = Math.sin(st * 2.6) * (0.08 + ve * 0.14);
        const pulseL = Math.sin(st * 2.4 + 1.4) * (0.08 + ve * 0.14);

        if (rightWeight > 0.04) {
          setTargetPose(
            targetPoses,
            'rightUpperArm',
            -0.38 - ve * 0.12,
            0.24 + pulseR * 0.5,
            0.76 - rightLead * 0.18,
            rightWeight,
          );
          setTargetPose(
            targetPoses,
            'rightLowerArm',
            0,
            1.28 + pulseR + ve * 0.2,
            -0.12,
            rightWeight,
          );
          setTargetPose(
            targetPoses,
            'rightHand',
            0.08 * pulseR,
            0.12 * pulseR,
            -0.18 - ve * 0.1,
            rightWeight,
          );
        }

        if (leftWeight > 0.04) {
          setTargetPose(
            targetPoses,
            'leftUpperArm',
            -0.38 - ve * 0.12,
            -0.24 - pulseL * 0.5,
            -0.76 + leftLead * 0.18,
            leftWeight,
          );
          setTargetPose(
            targetPoses,
            'leftLowerArm',
            0,
            -1.28 - pulseL - ve * 0.2,
            0.12,
            leftWeight,
          );
          setTargetPose(
            targetPoses,
            'leftHand',
            0.08 * pulseL,
            -0.12 * pulseL,
            0.18 + ve * 0.1,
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
    this.thinkingBlend += (thinkingTarget - this.thinkingBlend) * thinkingAlpha;
    if (Math.abs(this.thinkingBlend - thinkingTarget) < 0.002) {
      this.thinkingBlend = thinkingTarget;
    }
    if (this.thinkingBlend > 0.002 && globalIntensity > 0.001) {
      const w = this.thinkingBlend * Math.min(globalIntensity, 1.25);
      addOffset(offsets, 'head', -0.08 * w, 0.11 * w, 0.13 * w);
      addOffset(offsets, 'neck', -0.025 * w, 0.04 * w, 0.045 * w);
    }

    // 2.8. Agendador orgânico de presets em repouso (coçar cabeça, olhar para trás, alongar, etc.)
    if (isSpeaking || isThinking) {
      if (this.idlePresetCountdownSec < 6) {
        this.scheduleNextIdlePreset(7, 13);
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
        this.triggerGesture(chosen, 0.78);
        this.scheduleNextIdlePreset(10, 17);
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
          this.applyGestureMotion(
            offsets,
            targetPoses,
            this.activeGesture.gesture,
            progress,
            this.activeGesture.intensity * globalIntensity,
          );
        }
      }
    }

    // 4. Aplicação sem acúmulo: se o osso não foi sobrescrito externamente (mixer),
    //    restauramos exatamente a pose base antes de aplicar slerp / multiply.
    for (const [boneName, state] of this.bones) {
      const current = state.node.quaternion;
      if (state.hasApplied && quaternionsClose(current, state.lastResultQuat)) {
        current.copy(state.baseQuat);
      } else {
        state.baseQuat.copy(current);
      }

      const targetPose = targetPoses.get(boneName);
      if (targetPose) {
        this.tempEuler.set(targetPose.x, targetPose.y, targetPose.z, 'XYZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        convertVrm1QuaternionForVersion(this.tempQuat, this.metaVersion);
        current.slerp(this.tempQuat, targetPose.weight);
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
        current.multiply(this.tempQuat);
      }

      state.lastResultQuat.copy(current);
      state.hasApplied = true;
    }
  }

  private applyGestureMotion(
    offsets: Map<VrmMotionBoneName, EulerOffset>,
    targetPoses: Map<VrmMotionBoneName, TargetPose>,
    gesture: PlayableGesture,
    t: number,
    scale: number,
  ): void {
    switch (gesture) {
      case 'wave': {
        const env = smoothEnvelope(t, 0.22, 0.78);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);
        const wavePhase = t * Math.PI * 2 * 3.0;

        // Pose-alvo absoluta em espaço normalizado VRM 1.0 (braço direito à altura do rosto)
        setTargetPose(targetPoses, 'rightUpperArm', -1.35, 0.25, 0.2, blendWeight);
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          1.65 + Math.sin(wavePhase) * 0.28,
          0.15,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightHand',
          0,
          Math.sin(wavePhase - 0.5) * 0.18,
          0,
          blendWeight,
        );

        // Cabeça levemente inclinada e tronco sutil como delta aditivo
        addOffset(offsets, 'head', -0.03 * env * scale, 0, 0.08 * env * scale);
        addOffset(offsets, 'spine', 0, 0, 0.025 * env * scale);
        break;
      }
      case 'nod': {
        const env = smoothEnvelope(t, 0.12, 0.88);
        // 2 acenos positivos naturais (abaixa a cabeça e retorna)
        const pulse = (0.5 - 0.5 * Math.cos(t * Math.PI * 2 * 2)) * env;
        addOffset(offsets, 'head', 0.2 * pulse * scale, 0, 0);
        addOffset(offsets, 'neck', 0.09 * pulse * scale, 0, 0);
        break;
      }
      case 'tilt': {
        const env = smoothEnvelope(t, 0.26, 0.74);
        addOffset(
          offsets,
          'head',
          0,
          -0.04 * env * scale,
          0.24 * env * scale,
        );
        addOffset(offsets, 'neck', 0, 0, 0.08 * env * scale);
        addOffset(offsets, 'spine', 0, 0, 0.025 * env * scale);
        break;
      }
      case 'shake': {
        const env = smoothEnvelope(t, 0.14, 0.86);
        const osc = Math.sin(t * Math.PI * 2 * 2) * env;
        addOffset(offsets, 'head', 0, 0.21 * osc * scale, 0);
        addOffset(offsets, 'neck', 0, 0.07 * osc * scale, 0);
        break;
      }
      case 'cheer': {
        const env = smoothEnvelope(t, 0.22, 0.76);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);
        const bounce = Math.abs(Math.sin(t * Math.PI * 4));

        // Poses-alvo simétricas em espaço normalizado VRM 1.0 (braços para cima e à frente)
        setTargetPose(
          targetPoses,
          'rightUpperArm',
          -0.35,
          0.32,
          -0.52 + bounce * 0.1,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftUpperArm',
          -0.35,
          -0.32,
          0.52 - bounce * 0.1,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          0.35,
          -0.65 + bounce * 0.16,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftLowerArm',
          0,
          -0.35,
          0.65 - bounce * 0.16,
          blendWeight,
        );

        // Tronco e cabeça leves como delta aditivo
        addOffset(offsets, 'chest', -0.06 * env * scale, 0, 0);
        addOffset(
          offsets,
          'head',
          (-0.06 - bounce * 0.04) * env * scale,
          0,
          0,
        );
        break;
      }
      case 'scratch_head': {
        const env = smoothEnvelope(t, 0.22, 0.78);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);
        const osc = Math.sin(t * Math.PI * 2 * 3.5);

        setTargetPose(
          targetPoses,
          'rightUpperArm',
          -1.45,
          0.35,
          -0.35,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          1.85 + osc * 0.14,
          0.25,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightHand',
          0.15,
          osc * 0.22,
          -0.1,
          blendWeight,
        );

        addOffset(
          offsets,
          'head',
          0.08 * env * scale,
          -0.1 * env * scale,
          -0.14 * env * scale,
        );
        addOffset(
          offsets,
          'neck',
          0.03 * env * scale,
          -0.04 * env * scale,
          -0.05 * env * scale,
        );
        addOffset(offsets, 'spine', 0, 0, -0.03 * env * scale);
        break;
      }
      case 'look_back': {
        const env = smoothEnvelope(t, 0.24, 0.74);
        addOffset(offsets, 'hips', 0, -0.1 * env * scale, 0);
        addOffset(
          offsets,
          'spine',
          0.02 * env * scale,
          -0.18 * env * scale,
          -0.03 * env * scale,
        );
        addOffset(offsets, 'chest', 0, -0.16 * env * scale, 0);
        addOffset(
          offsets,
          'neck',
          -0.03 * env * scale,
          -0.24 * env * scale,
          0.04 * env * scale,
        );
        addOffset(
          offsets,
          'head',
          -0.04 * env * scale,
          -0.38 * env * scale,
          0.06 * env * scale,
        );
        addOffset(
          offsets,
          'rightShoulder',
          0,
          -0.08 * env * scale,
          -0.04 * env * scale,
        );
        break;
      }
      case 'shrug': {
        const env = smoothEnvelope(t, 0.22, 0.76);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);

        addOffset(offsets, 'leftShoulder', 0, 0, 0.22 * env * scale);
        addOffset(offsets, 'rightShoulder', 0, 0, -0.22 * env * scale);
        setTargetPose(
          targetPoses,
          'rightUpperArm',
          -0.22,
          0.15,
          0.85,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftUpperArm',
          -0.22,
          -0.15,
          -0.85,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          1.15,
          -0.25,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftLowerArm',
          0,
          -1.15,
          0.25,
          blendWeight,
        );
        setTargetPose(targetPoses, 'rightHand', 0, 0, -0.28, blendWeight);
        setTargetPose(targetPoses, 'leftHand', 0, 0, 0.28, blendWeight);
        addOffset(
          offsets,
          'head',
          0.04 * env * scale,
          0.05 * env * scale,
          0.14 * env * scale,
        );
        break;
      }
      case 'stretch': {
        const env = smoothEnvelope(t, 0.26, 0.72);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);

        addOffset(offsets, 'chest', -0.14 * env * scale, 0, 0);
        addOffset(offsets, 'upperChest', -0.08 * env * scale, 0, 0);
        addOffset(
          offsets,
          'head',
          -0.12 * env * scale,
          0,
          0.04 * env * scale,
        );
        setTargetPose(
          targetPoses,
          'rightUpperArm',
          -0.65,
          -0.12,
          -0.78,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftUpperArm',
          -0.65,
          0.12,
          0.78,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          0.55,
          -0.35,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'leftLowerArm',
          0,
          -0.55,
          0.35,
          blendWeight,
        );
        break;
      }
      case 'think_chin': {
        const env = smoothEnvelope(t, 0.24, 0.76);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);

        setTargetPose(
          targetPoses,
          'rightUpperArm',
          -0.95,
          0.52,
          0.42,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          1.95,
          0.12,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightHand',
          0.12,
          0.15,
          -0.08,
          blendWeight,
        );
        addOffset(
          offsets,
          'head',
          -0.05 * env * scale,
          0.1 * env * scale,
          0.12 * env * scale,
        );
        addOffset(
          offsets,
          'neck',
          -0.02 * env * scale,
          0.04 * env * scale,
          0.04 * env * scale,
        );
        break;
      }
      case 'hand_on_hip': {
        const env = smoothEnvelope(t, 0.24, 0.74);
        const blendWeight = Math.min(Math.max(env * Math.min(scale, 1), 0), 1);

        setTargetPose(
          targetPoses,
          'rightUpperArm',
          0.12,
          -0.25,
          0.72,
          blendWeight,
        );
        setTargetPose(
          targetPoses,
          'rightLowerArm',
          0,
          1.45,
          0.42,
          blendWeight,
        );
        setTargetPose(targetPoses, 'rightHand', 0, 0, -0.25, blendWeight);
        addOffset(
          offsets,
          'hips',
          0,
          0.06 * env * scale,
          -0.04 * env * scale,
        );
        addOffset(
          offsets,
          'spine',
          -0.03 * env * scale,
          -0.04 * env * scale,
          0.05 * env * scale,
        );
        addOffset(
          offsets,
          'head',
          -0.04 * env * scale,
          0.06 * env * scale,
          -0.07 * env * scale,
        );
        break;
      }
    }
  }
}
