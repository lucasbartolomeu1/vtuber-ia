import { Euler, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  GESTURE_DEFINITIONS,
  normalizeAvatarMotionSettings,
  normalizeFixedGesture,
} from './avatarMotion';
import {
  buildEmotionTagSystemPromptInstruction,
  extractEmotionAndCleanText,
  extractEmotionAndGesture,
} from './emotionParser';
import {
  createInitialStageSnapshot,
  mergeStageSyncSnapshot,
} from './stageSync';
import {
  VRM_MOTION_BONE_NAMES,
  VrmMotionController,
  convertVrm1QuaternionForVersion,
  type MotionBoneNode,
  type VrmMotionBoneName,
  type VrmMotionHumanoidLike,
} from './vrmMotionController';

function createMockHumanoid(
  bonesToInclude: readonly VrmMotionBoneName[] = VRM_MOTION_BONE_NAMES,
): {
  humanoid: VrmMotionHumanoidLike;
  nodes: Partial<Record<VrmMotionBoneName, MotionBoneNode>>;
  initialQuats: Partial<Record<VrmMotionBoneName, Quaternion>>;
} {
  const nodes: Partial<Record<VrmMotionBoneName, MotionBoneNode>> = {};
  const initialQuats: Partial<Record<VrmMotionBoneName, Quaternion>> = {};
  for (const name of bonesToInclude) {
    const q = new Quaternion();
    if (name === 'rightUpperArm') {
      q.setFromEuler(new Euler(0, 0, 1.1, 'XYZ'));
    } else if (name === 'leftUpperArm') {
      q.setFromEuler(new Euler(0, 0, -1.1, 'XYZ'));
    }
    nodes[name] = { quaternion: q };
    initialQuats[name] = q.clone();
  }
  return {
    humanoid: {
      getNormalizedBoneNode(name) {
        return nodes[name] ?? null;
      },
    },
    nodes,
    initialQuats,
  };
}

function expectFiniteQuat(q: Quaternion) {
  expect(Number.isFinite(q.x)).toBe(true);
  expect(Number.isFinite(q.y)).toBe(true);
  expect(Number.isFinite(q.z)).toBe(true);
  expect(Number.isFinite(q.w)).toBe(true);
}

describe('avatarMotion & gesture tag parsing', () => {
  it('extracts combined emotion + gesture tags in both orders and pt-BR aliases while stripping all tags', () => {
    expect(extractEmotionAndGesture('[happy][wave] Oi pessoal!')).toEqual({
      emotion: 'happy',
      gesture: 'wave',
      cleanText: 'Oi pessoal!',
    });

    expect(extractEmotionAndGesture('[wave][happy] Bem-vindos à live!')).toEqual({
      emotion: 'happy',
      gesture: 'wave',
      cleanText: 'Bem-vindos à live!',
    });

    expect(
      extractEmotionAndGesture('[feliz][acenar] Tudo bem por aí?'),
    ).toEqual({
      emotion: 'happy',
      gesture: 'wave',
      cleanText: 'Tudo bem por aí?',
    });

    expect(
      extractEmotionAndGesture('[surpresa][inclinar] Nossa, sério mesmo?'),
    ).toEqual({
      emotion: 'surprised',
      gesture: 'tilt',
      cleanText: 'Nossa, sério mesmo?',
    });

    expect(extractEmotionAndGesture('[happy] Sem gesto hoje.')).toEqual({
      emotion: 'happy',
      gesture: 'none',
      cleanText: 'Sem gesto hoje.',
    });

    // Backward-compatible wrapper must also strip gesture tags
    expect(extractEmotionAndCleanText('[happy][wave] Olá chat!')).toEqual({
      emotion: 'happy',
      cleanText: 'Olá chat!',
    });
  });

  it('normalizes gesture aliases and prompt instructions include fixed gestures', () => {
    expect(normalizeFixedGesture('comemorar')).toBe('cheer');
    expect(normalizeFixedGesture('concordar')).toBe('nod');
    expect(normalizeFixedGesture('negar')).toBe('shake');
    expect(normalizeFixedGesture('inexistente')).toBe('none');

    const instruction = buildEmotionTagSystemPromptInstruction();
    expect(instruction).toContain('[wave]');
    expect(instruction).toContain('[nod]');
    expect(instruction).toContain('[tilt]');
    expect(instruction).toContain('[shake]');
    expect(instruction).toContain('[cheer]');
  });

  it('normalizes motion settings with safe clamping', () => {
    expect(normalizeAvatarMotionSettings(undefined)).toEqual(
      DEFAULT_AVATAR_MOTION_SETTINGS,
    );
    expect(
      normalizeAvatarMotionSettings({
        breathingEnabled: false,
        idleSwayEnabled: true,
        gesturesEnabled: false,
        intensity: 5,
      }),
    ).toEqual({
      breathingEnabled: false,
      idleSwayEnabled: true,
      gesturesEnabled: false,
      intensity: 1.5,
    });
    expect(
      normalizeAvatarMotionSettings({ intensity: -2 }).intensity,
    ).toBe(0);
  });
});

describe('VrmMotionController', () => {
  it('never produces NaN or accumulates drift across 1000 frames without an AnimationMixer', () => {
    const { humanoid, nodes, initialQuats } = createMockHumanoid();
    const controller = new VrmMotionController(humanoid);

    for (let i = 0; i < 1000; i += 1) {
      controller.update(1 / 60, i % 180 < 90, DEFAULT_AVATAR_MOTION_SETTINGS);
    }

    for (const name of VRM_MOTION_BONE_NAMES) {
      expectFiniteQuat(nodes[name]!.quaternion);
      const angle = nodes[name]!.quaternion.angleTo(initialQuats[name]!);
      // Breathing + idle sway must stay subtle and never run away
      expect(angle).toBeLessThan(0.18);
    }

    // Disabling toggles returns every bone smoothly/exactly to base pose
    controller.update(1 / 60, false, {
      breathingEnabled: false,
      idleSwayEnabled: false,
      gesturesEnabled: false,
      intensity: 1,
    });

    for (const name of VRM_MOTION_BONE_NAMES) {
      expect(nodes[name]!.quaternion.angleTo(initialQuats[name]!)).toBeLessThan(
        1e-5,
      );
    }
  });

  it('applies each gesture smoothly and returns exactly to zero after completion', () => {
    const gestures = ['wave', 'nod', 'tilt', 'shake', 'cheer'] as const;

    for (const gesture of gestures) {
      const { humanoid, nodes, initialQuats } = createMockHumanoid();
      const controller = new VrmMotionController(humanoid);
      const settings = {
        breathingEnabled: false,
        idleSwayEnabled: false,
        gesturesEnabled: true,
        intensity: 1,
      };

      controller.triggerGesture(gesture, 1);
      expect(controller.currentGesture).toBe(gesture);

      // Advance to midpoint (~50%) and confirm visible motion
      const durationSec = GESTURE_DEFINITIONS[gesture].durationMs / 1000;
      const stepsToMid = Math.floor((durationSec * 0.45) / (1 / 60));
      let maxAngleMid = 0;
      for (let i = 0; i < stepsToMid; i += 1) {
        controller.update(1 / 60, false, settings);
        for (const name of VRM_MOTION_BONE_NAMES) {
          expectFiniteQuat(nodes[name]!.quaternion);
          maxAngleMid = Math.max(
            maxAngleMid,
            nodes[name]!.quaternion.angleTo(initialQuats[name]!),
          );
        }
      }
      expect(maxAngleMid).toBeGreaterThan(0.05);

      // Advance well past end of gesture
      const remainingSteps = Math.ceil((durationSec * 0.7) / (1 / 60)) + 5;
      for (let i = 0; i < remainingSteps; i += 1) {
        controller.update(1 / 60, false, settings);
      }

      expect(controller.currentGesture).toBeNull();
      for (const name of VRM_MOTION_BONE_NAMES) {
        expect(nodes[name]!.quaternion.angleTo(initialQuats[name]!)).toBeLessThan(
          1e-5,
        );
      }
    }
  });

  it('handles missing optional bones safely and respects intensity=0', () => {
    const { humanoid, nodes, initialQuats } = createMockHumanoid([
      'head',
      'spine',
    ]);
    const controller = new VrmMotionController(humanoid);
    expect(controller.trackedBoneCount).toBe(2);

    controller.triggerGesture('wave', 1);
    controller.update(0.2, true, {
      breathingEnabled: true,
      idleSwayEnabled: true,
      gesturesEnabled: true,
      intensity: 0,
    });

    expect(controller.currentGesture).toBeNull();
    expect(nodes.head!.quaternion.angleTo(initialQuats.head!)).toBeLessThan(1e-5);
    expect(nodes.spine!.quaternion.angleTo(initialQuats.spine!)).toBeLessThan(1e-5);
  });

  it('conjugates (x, z) quaternions for VRM 0.x relative to VRM 1.0 and returns slerp arm poses to base', () => {
    const sample = new Quaternion().setFromEuler(
      new Euler(-1.35, 0.25, 0.2, 'XYZ'),
    );
    const vrm1 = convertVrm1QuaternionForVersion(sample.clone(), '1');
    const vrm0 = convertVrm1QuaternionForVersion(sample.clone(), '0');

    expect(vrm1.x).toBeCloseTo(sample.x, 6);
    expect(vrm1.y).toBeCloseTo(sample.y, 6);
    expect(vrm1.z).toBeCloseTo(sample.z, 6);
    expect(vrm1.w).toBeCloseTo(sample.w, 6);

    expect(vrm0.x).toBeCloseTo(-sample.x, 6);
    expect(vrm0.y).toBeCloseTo(sample.y, 6);
    expect(vrm0.z).toBeCloseTo(-sample.z, 6);
    expect(vrm0.w).toBeCloseTo(sample.w, 6);

    for (const gesture of ['wave', 'cheer'] as const) {
      const rig1 = createMockHumanoid();
      const rig0 = createMockHumanoid();
      // Start both from identity so comparing vrm1 vs vrm0 directly isolates the axis flip
      for (const name of VRM_MOTION_BONE_NAMES) {
        rig1.nodes[name]!.quaternion.identity();
        rig1.initialQuats[name]!.identity();
        rig0.nodes[name]!.quaternion.identity();
        rig0.initialQuats[name]!.identity();
      }

      const c1 = new VrmMotionController(rig1.humanoid, '1');
      const c0 = new VrmMotionController(rig0.humanoid, '0');
      const settings = {
        breathingEnabled: false,
        idleSwayEnabled: false,
        gesturesEnabled: true,
        intensity: 1,
      };

      c1.triggerGesture(gesture, 1);
      c0.triggerGesture(gesture, 1);

      const durationSec = GESTURE_DEFINITIONS[gesture].durationMs / 1000;
      const midSteps = Math.floor((durationSec * 0.5) / (1 / 60));
      for (let i = 0; i < midSteps; i += 1) {
        c1.update(1 / 60, false, settings);
        c0.update(1 / 60, false, settings);
      }

      const q1 = rig1.nodes.rightUpperArm!.quaternion;
      const q0 = rig0.nodes.rightUpperArm!.quaternion;
      expect(q0.x).toBeCloseTo(-q1.x, 5);
      expect(q0.y).toBeCloseTo(q1.y, 5);
      expect(q0.z).toBeCloseTo(-q1.z, 5);
      expect(q0.w).toBeCloseTo(q1.w, 5);

      const endSteps = Math.ceil((durationSec * 0.65) / (1 / 60)) + 5;
      for (let i = 0; i < endSteps; i += 1) {
        c1.update(1 / 60, false, settings);
        c0.update(1 / 60, false, settings);
      }
      expect(c1.currentGesture).toBeNull();
      expect(c0.currentGesture).toBeNull();
      for (const name of VRM_MOTION_BONE_NAMES) {
        expect(
          rig1.nodes[name]!.quaternion.angleTo(rig1.initialQuats[name]!),
        ).toBeLessThan(1e-5);
        expect(
          rig0.nodes[name]!.quaternion.angleTo(rig0.initialQuats[name]!),
        ).toBeLessThan(1e-5);
      }
    }
  });

  it('syncs motionReaction and motionSettings in stageSync snapshots', () => {
    const initial = createInitialStageSnapshot();
    const merged = mergeStageSyncSnapshot(initial, {
      seq: 2,
      motionReaction: { id: 7, gesture: 'wave' },
      motionSettings: {
        breathingEnabled: false,
        idleSwayEnabled: true,
        gesturesEnabled: true,
        intensity: 1.25,
      },
    });
    expect(merged.motionReaction).toEqual({ id: 7, gesture: 'wave' });
    expect(merged.motionSettings).toEqual({
      breathingEnabled: false,
      idleSwayEnabled: true,
      gesturesEnabled: true,
      intensity: 1.25,
    });
  });
});
