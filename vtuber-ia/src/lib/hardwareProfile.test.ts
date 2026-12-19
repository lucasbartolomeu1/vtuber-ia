import { describe, expect, it } from 'vitest';
import {
  buildHardwareRecommendation,
  classifyHardwareTier,
  estimateResourceBudget,
  normalizeSystemSettings,
  type SystemProfile,
} from './hardwareProfile';

function makeProfile(overrides: Partial<SystemProfile> = {}): SystemProfile {
  return {
    os: 'windows',
    detectedAt: '2026-01-01T00:00:00.000Z',
    cpu: {
      model: 'AMD Ryzen 7 5700X',
      cores: 8,
      threads: 16,
    },
    ram: {
      totalGb: 16,
      availableGb: 10,
    },
    diskFreeGb: 80,
    gpus: [],
    installedModules: {
      kokoro: true,
      whisper: false,
      chatterbox: false,
    },
    ...overrides,
  };
}

describe('hardwareProfile', () => {
  it('classifica os 5 tiers corretamente sem jogos pesados', () => {
    const cloudLite = makeProfile({
      cpu: { model: 'Intel Core i3', cores: 2, threads: 4 },
      ram: { totalGb: 8, availableGb: 3 },
      gpus: [],
    });
    expect(classifyHardwareTier(cloudLite, false)).toBe('cloud_lite');

    const cpuLocal = makeProfile({
      ram: { totalGb: 16, availableGb: 10 },
      gpus: [],
    });
    expect(classifyHardwareTier(cpuLocal, false)).toBe('cpu_local');

    const gpuEntry = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'GTX 1660', vramGb: 6, cudaSupported: true }],
    });
    expect(classifyHardwareTier(gpuEntry, false)).toBe('gpu_entry_4_6');

    const gpuMid = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'RTX 3060', vramGb: 12, cudaSupported: true }],
    });
    expect(classifyHardwareTier(gpuMid, false)).toBe('gpu_mid_8_12');

    const gpuHigh = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'RTX 4090', vramGb: 24, cudaSupported: true }],
    });
    expect(classifyHardwareTier(gpuHigh, false)).toBe('gpu_high_16_plus');
  });

  it('rebaixa o tier de GPU CUDA quando concurrentGaming esta ativo', () => {
    const rtx4090 = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'RTX 4090', vramGb: 24, cudaSupported: true }],
    });
    expect(classifyHardwareTier(rtx4090, true)).toBe('gpu_mid_8_12');

    const rtx3060 = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'RTX 3060', vramGb: 12, cudaSupported: true }],
    });
    expect(classifyHardwareTier(rtx3060, true)).toBe('gpu_entry_4_6');

    const gtx1660 = makeProfile({
      gpus: [{ vendor: 'nvidia', name: 'GTX 1660', vramGb: 6, cudaSupported: true }],
    });
    expect(classifyHardwareTier(gtx1660, true)).toBe('cpu_local');
  });

  it('classifica GPU AMD/Intel no Windows em cpu_local mantendo 60 FPS no VRM', () => {
    const amdWindows = makeProfile({
      os: 'windows',
      gpus: [
        {
          vendor: 'amd',
          name: 'AMD Radeon RX 7800 XT',
          vramGb: 16,
          cudaSupported: false,
        },
      ],
    });

    expect(classifyHardwareTier(amdWindows, false)).toBe('cpu_local');
    const rec = buildHardwareRecommendation(amdWindows, false);
    expect(rec.tier).toBe('cpu_local');
    expect(rec.vrmFpsCap).toBe(60);
    expect(rec.vrmPixelRatioScale).toBe(1);
    expect(rec.reasons.some((r) => r.includes('60 FPS'))).toBe(true);
  });

  it('gera recomendacao economica para cloud_lite', () => {
    const weakPc = makeProfile({
      cpu: { model: 'Celeron', cores: 2, threads: 4 },
      ram: { totalGb: 8, availableGb: 2.5 },
      diskFreeGb: 3.2,
      gpus: [],
    });

    const rec = buildHardwareRecommendation(weakPc, false);
    expect(rec.tier).toBe('cloud_lite');
    expect(rec.vrmFpsCap).toBe(30);
    expect(rec.vrmPixelRatioScale).toBe(0.75);
    expect(rec.preferLocalKokoro).toBe(false);
    expect(rec.reasons.some((r) => r.includes('Espaço livre em disco baixo'))).toBe(true);
  });

  it('estima orcamento de VRAM/RAM e emite avisos suaves acima de 85%', () => {
    const rtx3060 = makeProfile({
      ram: { totalGb: 16, availableGb: 8 },
      gpus: [{ vendor: 'nvidia', name: 'RTX 3060', vramGb: 12, cudaSupported: true }],
    });

    const okBudget = estimateResourceBudget(
      rtx3060,
      {
        vrmFpsCap: 60,
        vrmPixelRatioScale: 1,
        useLocalKokoro: true,
        useLocalLlm: false,
      },
      false,
    );
    expect(okBudget.reservedGamingVramGb).toBe(0);
    expect(okBudget.warnings).toHaveLength(0);

    const heavyBudget = estimateResourceBudget(
      rtx3060,
      {
        vrmFpsCap: 60,
        vrmPixelRatioScale: 1,
        useLocalKokoro: true,
        useLocalLlm: true,
      },
      true,
    );
    expect(heavyBudget.reservedGamingVramGb).toBe(6);
    expect(heavyBudget.vramUsageRatio).toBeGreaterThanOrEqual(0.85);
    expect(heavyBudget.warnings.length).toBeGreaterThanOrEqual(1);
    expect(heavyBudget.warnings.some((w) => w.includes('VRAM'))).toBe(true);
  });

  it('normaliza SystemSettings com defaults seguros', () => {
    const defaults = normalizeSystemSettings(undefined);
    expect(defaults).toEqual({
      concurrentGaming: false,
      onboardingDismissed: false,
      profileMode: 'recommended',
      vrmFpsCap: 60,
      vrmPixelRatioScale: 1,
    });

    const normalized = normalizeSystemSettings({
      concurrentGaming: true,
      vrmFpsCap: 30,
      vrmPixelRatioScale: 0.72,
      profileMode: 'custom',
    });
    expect(normalized.vrmFpsCap).toBe(30);
    expect(normalized.vrmPixelRatioScale).toBe(0.75);
    expect(normalized.profileMode).toBe('custom');
  });
});
