// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VRM } from '@pixiv/three-vrm';
import { describe, expect, it } from 'vitest';
import { PERSONALITIES } from '../personalities';
import {
  BUILT_IN_AVATARS,
  DEFAULT_AVATAR_ID,
  getBuiltInAvatarById,
  getBuiltInAvatarUrl,
  isBuiltInAvatarId,
} from './defaultAvatars';
import {
  inspectVrmExpressionCapabilities,
  VrmExpressionController,
} from './vrmExpressionController';

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const AVATAR_DIR = path.resolve(CURRENT_DIR, '../../public/avatar');

function readGlbExpressionsFromDisk(fileName: string): {
  version: '0.x' | '1.0';
  names: string[];
  rawJson: Record<string, unknown>;
} {
  const fullPath = path.join(AVATAR_DIR, fileName);
  const buffer = fs.readFileSync(fullPath);
  expect(buffer.subarray(0, 4).toString('ascii')).toBe('glTF');

  const jsonChunkLength = buffer.readUInt32LE(12);
  const jsonChunkType = buffer.readUInt32LE(16);
  expect(jsonChunkType).toBe(0x4e4f534a); // "JSON"

  const rawJson = JSON.parse(
    buffer.subarray(20, 20 + jsonChunkLength).toString('utf8'),
  ) as {
    extensions?: {
      VRMC_vrm?: {
        expressions?: {
          preset?: Record<string, unknown>;
          custom?: Record<string, unknown>;
        };
      };
      VRM?: {
        blendShapeMaster?: {
          blendShapeGroups?: Array<{ name?: string; presetName?: string }>;
        };
      };
    };
  };

  const vrm1 = rawJson.extensions?.VRMC_vrm;
  if (vrm1) {
    const presets = Object.keys(vrm1.expressions?.preset ?? {});
    const customs = Object.keys(vrm1.expressions?.custom ?? {});
    return { version: '1.0', names: [...presets, ...customs], rawJson };
  }

  const vrm0 = rawJson.extensions?.VRM;
  const groups = vrm0?.blendShapeMaster?.blendShapeGroups ?? [];
  const names = new Set<string>();
  for (const group of groups) {
    if (group.name) names.add(group.name);
    if (group.presetName && group.presetName !== 'unknown') {
      names.add(group.presetName);
    }
  }
  return { version: '0.x', names: [...names], rawJson };
}

function createMockVrm(expressionNames: string[]): {
  vrm: VRM;
  values: Map<string, number>;
} {
  const values = new Map<string, number>();
  const mockVrm = {
    expressionManager: {
      expressions: expressionNames.map((expressionName) => ({
        expressionName,
      })),
      setValue(name: string, value: number) {
        values.set(name, value);
      },
    },
  } as unknown as VRM;
  return { vrm: mockVrm, values };
}

describe('defaultAvatars catalog', () => {
  it('contém entre 3 e 5 avatares padrão com pelo menos 1 masculino e metadados completos', () => {
    expect(BUILT_IN_AVATARS.length).toBeGreaterThanOrEqual(3);
    expect(BUILT_IN_AVATARS.length).toBeLessThanOrEqual(5);
    expect(BUILT_IN_AVATARS.some((a) => a.gender === 'Masculino')).toBe(true);
    expect(BUILT_IN_AVATARS[0].id).toBe(DEFAULT_AVATAR_ID);

    for (const avatar of BUILT_IN_AVATARS) {
      expect(avatar.id.length).toBeGreaterThan(0);
      expect(avatar.name.length).toBeGreaterThan(0);
      expect(avatar.author.length).toBeGreaterThan(0);
      expect(avatar.licenseName.length).toBeGreaterThan(0);
      expect(avatar.licenseUrl).toMatch(/^https:\/\//);
      expect(avatar.sourceUrl).toMatch(/^https:\/\//);
      expect(avatar.verifiedAt).toBe('18/12/2026');
      expect(getBuiltInAvatarUrl(avatar.id)).toContain(`avatar/${avatar.fileName}`);
      expect(isBuiltInAvatarId(avatar.id)).toBe(true);
      expect(getBuiltInAvatarById(avatar.id)?.fileName).toBe(avatar.fileName);
    }

    expect(isBuiltInAvatarId('vrm-custom-123')).toBe(false);
    expect(getBuiltInAvatarById('default-seed-san')?.creditRequired).toBe(true);
    expect(getBuiltInAvatarById('default-arthur-rocketbox')?.creditRequired).toBe(
      true,
    );
  });

  it('associa cada personalidade padrão a um avatar padrão válido', () => {
    expect(PERSONALITIES.length).toBe(BUILT_IN_AVATARS.length);
    for (const personality of PERSONALITIES) {
      expect(personality.defaultAvatarId).toBeDefined();
      expect(isBuiltInAvatarId(personality.defaultAvatarId)).toBe(true);
    }
    const ren = PERSONALITIES.find((p) => p.id === 'ren-descontraido');
    expect(ren).toBeDefined();
    expect(ren?.defaultAvatarId).toBe('default-sakurada-fumiriya');
    expect(ren?.defaultGeminiVoice).toBe('Puck');
    expect(ren?.defaultKokoroVoice).toBe('pm_alex');

    const arthur = PERSONALITIES.find((p) => p.id === 'arthur-veterano');
    expect(arthur).toBeDefined();
    expect(arthur?.defaultAvatarId).toBe('default-arthur-rocketbox');
    expect(arthur?.defaultGeminiVoice).toBe('Charon');
    expect(arthur?.defaultKokoroVoice).toBe('pm_santa');
  });

  it.each(BUILT_IN_AVATARS)(
    'valida arquivo GLB/VRM real em public/avatar/$fileName com todas as expressões obrigatórias',
    (avatar) => {
      const parsed = readGlbExpressionsFromDisk(avatar.fileName);
      expect(parsed.version).toBe(avatar.vrmVersion);

      const capabilities = inspectVrmExpressionCapabilities(parsed.names);
      const missing = capabilities.filter((cap) => !cap.supported);
      expect(missing).toEqual([]);

      const { vrm } = createMockVrm(parsed.names);
      const controller = new VrmExpressionController(vrm);
      expect(controller.resolveExpressionName('happy')).not.toBeNull();
      expect(controller.resolveExpressionName('sad')).not.toBeNull();
      expect(controller.resolveExpressionName('angry')).not.toBeNull();
      expect(controller.resolveExpressionName('surprised')).not.toBeNull();
      expect(controller.resolveExpressionName('relaxed')).not.toBeNull();
      expect(controller.resolveExpressionName('blink')).not.toBeNull();
      expect(controller.resolveExpressionName('aa')).not.toBeNull();
    },
  );

  it('resolve nomes case-insensitive e suprime auto-blink durante sorriso joy/happy em VRM 0.x', () => {
    const parsed = readGlbExpressionsFromDisk('sakurada-fumiriya.vrm');
    const { vrm, values } = createMockVrm(parsed.names);
    const controller = new VrmExpressionController(vrm);

    expect(controller.resolveExpressionName('surprised')).toBe('Surprised');
    expect(controller.resolveExpressionName('happy')).toBe('joy');
    expect(controller.resolveExpressionName('aa')).toBe('a');

    expect(controller.set('happy', 0.9, 10)).toBe(true);
    controller.update(0.1, 0);
    expect(values.get('joy')).toBeGreaterThan(0.8);
    expect(values.get('blink')).toBe(0);
  });
});
