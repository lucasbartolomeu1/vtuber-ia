export type SystemOs = 'windows' | 'linux' | 'macos';
export type GpuVendor = 'nvidia' | 'amd' | 'intel' | 'apple' | 'unknown';

export interface SystemGpuInfo {
  vendor: GpuVendor;
  name: string;
  vramGb: number;
  cudaSupported: boolean;
}

export interface SystemProfile {
  os: SystemOs;
  detectedAt: string;
  cpu: {
    model: string;
    cores: number;
    threads: number;
  };
  ram: {
    totalGb: number;
    availableGb: number;
  };
  diskFreeGb: number;
  gpus: SystemGpuInfo[];
  installedModules: {
    kokoro: boolean;
    whisper: boolean;
    chatterbox: boolean;
  };
}

export interface LocalServicesStatus {
  kokoro: boolean;
  ollama: boolean;
  lmStudio: boolean;
  whisper: boolean;
}

export interface SystemProfileResponse {
  profile: SystemProfile;
  services: LocalServicesStatus;
}

export type HardwareTier =
  | 'cloud_lite'
  | 'cpu_local'
  | 'gpu_entry_4_6'
  | 'gpu_mid_8_12'
  | 'gpu_high_16_plus';

export interface SystemSettings {
  concurrentGaming: boolean;
  onboardingDismissed: boolean;
  profileMode: 'recommended' | 'custom';
  vrmFpsCap: 30 | 60;
  vrmPixelRatioScale: number;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettings = {
  concurrentGaming: false,
  onboardingDismissed: false,
  profileMode: 'recommended',
  vrmFpsCap: 60,
  vrmPixelRatioScale: 1,
};

export const VRM_PIXEL_RATIO_OPTIONS = [0.75, 0.85, 1] as const;

export function normalizeSystemSettings(
  value: Partial<SystemSettings> | undefined,
): SystemSettings {
  const vrmFpsCap: 30 | 60 = value?.vrmFpsCap === 30 ? 30 : 60;
  const rawScale =
    typeof value?.vrmPixelRatioScale === 'number' &&
    Number.isFinite(value.vrmPixelRatioScale)
      ? value.vrmPixelRatioScale
      : DEFAULT_SYSTEM_SETTINGS.vrmPixelRatioScale;
  const vrmPixelRatioScale =
    rawScale <= 0.8 ? 0.75 : rawScale <= 0.92 ? 0.85 : 1;

  return {
    concurrentGaming:
      typeof value?.concurrentGaming === 'boolean'
        ? value.concurrentGaming
        : DEFAULT_SYSTEM_SETTINGS.concurrentGaming,
    onboardingDismissed:
      typeof value?.onboardingDismissed === 'boolean'
        ? value.onboardingDismissed
        : DEFAULT_SYSTEM_SETTINGS.onboardingDismissed,
    profileMode:
      value?.profileMode === 'custom' || value?.profileMode === 'recommended'
        ? value.profileMode
        : DEFAULT_SYSTEM_SETTINGS.profileMode,
    vrmFpsCap,
    vrmPixelRatioScale,
  };
}

export const HARDWARE_TIER_LABELS: Record<HardwareTier, string> = {
  cloud_lite: 'Ultra-Leve / Nuvem',
  cpu_local: 'CPU Local',
  gpu_entry_4_6: 'GPU Entrada (4–6 GB)',
  gpu_mid_8_12: 'GPU Intermediária (8–12 GB)',
  gpu_high_16_plus: 'GPU Avançada (16 GB+)',
};

export interface HardwareRecommendation {
  tier: HardwareTier;
  label: string;
  summary: string;
  stt: string;
  llm: string;
  tts: string;
  vision: string;
  vrmFpsCap: 30 | 60;
  vrmPixelRatioScale: 0.75 | 0.85 | 1;
  preferLocalKokoro: boolean;
  preferLocalLlm: boolean;
  reasons: string[];
}

export interface ResourceBudgetSelection {
  vrmFpsCap: 30 | 60;
  vrmPixelRatioScale: number;
  useLocalKokoro: boolean;
  useLocalLlm: boolean;
  useLocalWhisper?: boolean;
  useScreenVision?: boolean;
}

export interface ResourceBudgetEstimate {
  estimatedVramGb: number;
  availableVramGb: number;
  reservedGamingVramGb: number;
  vramUsageRatio: number;
  estimatedRamGb: number;
  availableRamGb: number;
  ramUsageRatio: number;
  warnings: string[];
}

export function getBestCudaGpu(profile: SystemProfile): SystemGpuInfo | null {
  const cudaGpus = profile.gpus.filter(
    (gpu) => gpu.vendor === 'nvidia' && gpu.cudaSupported && gpu.vramGb > 0,
  );
  if (cudaGpus.length === 0) return null;
  return cudaGpus.reduce((best, current) =>
    current.vramGb > best.vramGb ? current : best,
  );
}

export function getPrimaryGpu(profile: SystemProfile): SystemGpuInfo | null {
  const cuda = getBestCudaGpu(profile);
  if (cuda) return cuda;
  if (profile.gpus.length === 0) return null;
  return profile.gpus.reduce((best, current) =>
    current.vramGb > best.vramGb ? current : best,
  );
}

export function hasNonCudaDedicatedGpuOnWindows(profile: SystemProfile): boolean {
  if (profile.os !== 'windows') return false;
  if (getBestCudaGpu(profile)) return false;
  return profile.gpus.some(
    (gpu) => gpu.vendor === 'amd' || gpu.vendor === 'intel',
  );
}

export function classifyHardwareTier(
  profile: SystemProfile,
  concurrentGaming: boolean,
): HardwareTier {
  const cudaGpu = getBestCudaGpu(profile);

  if (cudaGpu) {
    if (cudaGpu.vramGb >= 16) {
      return concurrentGaming ? 'gpu_mid_8_12' : 'gpu_high_16_plus';
    }
    if (cudaGpu.vramGb >= 8) {
      return concurrentGaming ? 'gpu_entry_4_6' : 'gpu_mid_8_12';
    }
    if (cudaGpu.vramGb >= 4) {
      return concurrentGaming ? 'cpu_local' : 'gpu_entry_4_6';
    }
  }

  // AMD/Intel no Windows ou ausencia de CUDA: inferencia Python cai para CPU Local
  // quando ha RAM/CPU suficientes, ou Ultra-Leve / Nuvem em maquinas modestas.
  if (profile.ram.totalGb >= 12 && profile.cpu.threads >= 8) {
    return 'cpu_local';
  }

  return 'cloud_lite';
}

export function buildHardwareRecommendation(
  profile: SystemProfile,
  concurrentGaming: boolean,
  services?: Partial<LocalServicesStatus>,
): HardwareRecommendation {
  const tier = classifyHardwareTier(profile, concurrentGaming);
  const cudaGpu = getBestCudaGpu(profile);
  const primaryGpu = getPrimaryGpu(profile);
  const nonCudaWindows = hasNonCudaDedicatedGpuOnWindows(profile);
  const hasLocalLlmService = Boolean(services?.ollama || services?.lmStudio);

  const reasons: string[] = [];

  if (cudaGpu) {
    reasons.push(
      `GPU NVIDIA ${cudaGpu.name} (${cudaGpu.vramGb.toFixed(1)} GB VRAM) com CUDA pronta para aceleração local.`,
    );
  } else if (nonCudaWindows && primaryGpu) {
    reasons.push(
      `GPU ${primaryGpu.name} no Windows: ótima para o avatar 3D em 60 FPS, mas inferência Python local usa CPU para máxima estabilidade.`,
    );
  } else {
    reasons.push(
      `Nenhuma GPU CUDA dedicada detectada (${profile.cpu.threads} threads de CPU e ${profile.ram.totalGb.toFixed(1)} GB de RAM).`,
    );
  }

  if (concurrentGaming) {
    reasons.push(
      'Modo de jogos pesados ativado: reservamos ~6 GB de VRAM e aliviamos a carga local para evitar quedas de FPS na live.',
    );
  }

  if (profile.diskFreeGb > 0 && profile.diskFreeGb < 5) {
    reasons.push(
      `Espaço livre em disco baixo (${profile.diskFreeGb.toFixed(1)} GB): prefira serviços em nuvem em vez de baixar modelos grandes.`,
    );
  }

  switch (tier) {
    case 'gpu_high_16_plus':
      reasons.push(
        'Folga ampla de VRAM permite rodar LLM local (Ollama/LM Studio), Kokoro em GPU e avatar 3D em qualidade máxima.',
      );
      return {
        tier,
        label: HARDWARE_TIER_LABELS[tier],
        summary: 'Desempenho máximo local com folga para IA, voz e avatar 3D em 60 FPS.',
        stt: 'Navegador ou Whisper local (módulo opcional)',
        llm: hasLocalLlmService
          ? 'LLM local detectado (Ollama / LM Studio) ou nuvem'
          : 'Ollama / LM Studio (modelos 8B–14B) ou API em nuvem',
        tts: 'Kokoro-FastAPI local (GPU CUDA)',
        vision: 'Visão de tela habilitável sem impacto relevante',
        vrmFpsCap: 60,
        vrmPixelRatioScale: 1,
        preferLocalKokoro: true,
        preferLocalLlm: hasLocalLlmService,
        reasons,
      };

    case 'gpu_mid_8_12':
      reasons.push(
        'VRAM equilibrada para Kokoro local em GPU + avatar 3D fluido, com LLM em nuvem ou modelo local compacto (7B–8B).',
      );
      return {
        tier,
        label: HARDWARE_TIER_LABELS[tier],
        summary: 'Equilíbrio ideal entre voz local rápida e avatar 3D em 60 FPS.',
        stt: 'Navegador (Web Speech) para economizar VRAM',
        llm: concurrentGaming
          ? 'API em nuvem (Gemini / OpenRouter) para não competir com o jogo'
          : hasLocalLlmService
            ? 'Ollama / LM Studio (7B–8B Q4) ou API em nuvem'
            : 'API em nuvem (Gemini / OpenRouter) ou Ollama 7B–8B',
        tts: 'Kokoro-FastAPI local (GPU CUDA)',
        vision: 'Sob demanda (captura manual recomendada)',
        vrmFpsCap: 60,
        vrmPixelRatioScale: concurrentGaming ? 0.85 : 1,
        preferLocalKokoro: true,
        preferLocalLlm: !concurrentGaming && hasLocalLlmService,
        reasons,
      };

    case 'gpu_entry_4_6':
      reasons.push(
        'Com 4–6 GB de VRAM disponíveis, manter o LLM na nuvem evita gargalos enquanto o Kokoro e o VRM rodam com folga.',
      );
      return {
        tier,
        label: HARDWARE_TIER_LABELS[tier],
        summary: 'Voz local leve (Kokoro) combinada com IA na nuvem e 3D otimizado.',
        stt: 'Navegador (Web Speech)',
        llm: 'API em nuvem (Gemini / OpenRouter / OpenAI)',
        tts: 'Kokoro-FastAPI local (GPU/CPU) ou Gemini TTS',
        vision: 'Sob demanda (intervalo automático desligado)',
        vrmFpsCap: concurrentGaming ? 30 : 60,
        vrmPixelRatioScale: 0.85,
        preferLocalKokoro: true,
        preferLocalLlm: false,
        reasons,
      };

    case 'cpu_local':
      reasons.push(
        'Perfil CPU Local mantém o cérebro na nuvem para respostas rápidas e preserva a fluidez do avatar 3D.',
      );
      return {
        tier,
        label: HARDWARE_TIER_LABELS[tier],
        summary: 'IA em nuvem + Kokoro em CPU + avatar 3D estável.',
        stt: 'Navegador (Web Speech)',
        llm: 'API em nuvem (Gemini / OpenRouter / OpenAI)',
        tts: 'Kokoro-FastAPI local (CPU) ou Gemini TTS',
        vision: 'Sob demanda (captura manual)',
        vrmFpsCap: nonCudaWindows ? 60 : concurrentGaming ? 30 : 60,
        vrmPixelRatioScale: nonCudaWindows ? (concurrentGaming ? 0.85 : 1) : 0.85,
        preferLocalKokoro: profile.installedModules.kokoro || Boolean(services?.kokoro),
        preferLocalLlm: false,
        reasons,
      };

    case 'cloud_lite':
    default:
      reasons.push(
        'Hardware enxuto: priorizar nuvem + 30 FPS e escala 75% garante áudio sem engasgos e baixo uso de RAM.',
      );
      return {
        tier: 'cloud_lite',
        label: HARDWARE_TIER_LABELS.cloud_lite,
        summary: 'Máxima leveza: processamento em nuvem e renderização 3D econômica.',
        stt: 'Navegador (Web Speech)',
        llm: 'API em nuvem (Gemini / OpenRouter)',
        tts: 'Gemini TTS / nuvem (ou Kokoro apenas se necessário)',
        vision: 'Desligada por padrão (use captura manual)',
        vrmFpsCap: 30,
        vrmPixelRatioScale: 0.75,
        preferLocalKokoro: false,
        preferLocalLlm: false,
        reasons,
      };
  }
}

export function estimateResourceBudget(
  profile: SystemProfile,
  selections: ResourceBudgetSelection,
  concurrentGaming: boolean,
): ResourceBudgetEstimate {
  const cudaGpu = getBestCudaGpu(profile);
  const primaryGpu = getPrimaryGpu(profile);
  const totalVramGb = primaryGpu?.vramGb ?? 0;
  const reservedGamingVramGb = concurrentGaming ? 6.0 : 0;

  // Estimativa de VRAM (GB)
  let estimatedVramGb = 0.6; // VRM + cena Three.js base
  if (selections.vrmFpsCap === 60 && selections.vrmPixelRatioScale >= 1) {
    estimatedVramGb += 0.3;
  }
  if (selections.useLocalKokoro && cudaGpu) {
    estimatedVramGb += 1.2;
  }
  if (selections.useLocalLlm && cudaGpu) {
    estimatedVramGb += 5.5;
  }
  if (selections.useLocalWhisper && cudaGpu) {
    estimatedVramGb += 1.5;
  }
  estimatedVramGb = Math.round((estimatedVramGb + reservedGamingVramGb) * 10) / 10;

  // Estimativa de RAM (GB)
  let estimatedRamGb = 2.2; // SO/navegador + app React/VRM
  if (selections.useLocalKokoro) {
    estimatedRamGb += cudaGpu ? 1.0 : 2.0;
  }
  if (selections.useLocalLlm) {
    estimatedRamGb += cudaGpu ? 2.5 : 6.0;
  }
  if (selections.useLocalWhisper) {
    estimatedRamGb += 1.5;
  }
  if (selections.useScreenVision) {
    estimatedRamGb += 0.4;
  }
  if (concurrentGaming) {
    estimatedRamGb += 6.0;
  }
  estimatedRamGb = Math.round(estimatedRamGb * 10) / 10;

  const availableVramGb = Math.round(totalVramGb * 10) / 10;
  const availableRamGb = Math.round(profile.ram.totalGb * 10) / 10;

  const vramUsageRatio =
    availableVramGb > 0 ? estimatedVramGb / availableVramGb : 0;
  const ramUsageRatio =
    availableRamGb > 0 ? estimatedRamGb / availableRamGb : 0;

  const warnings: string[] = [];

  if (availableVramGb > 0 && vramUsageRatio >= 0.85) {
    warnings.push(
      `Uso estimado de VRAM (${estimatedVramGb.toFixed(1)} GB de ${availableVramGb.toFixed(1)} GB) acima de 85%. Considere usar LLM em nuvem ou reduzir a escala 3D.`,
    );
  }

  if (availableRamGb > 0 && ramUsageRatio >= 0.85) {
    warnings.push(
      `Uso estimado de RAM (${estimatedRamGb.toFixed(1)} GB de ${availableRamGb.toFixed(1)} GB) acima de 85%. Feche abas pesadas ou prefira serviços em nuvem.`,
    );
  }

  return {
    estimatedVramGb,
    availableVramGb,
    reservedGamingVramGb,
    vramUsageRatio,
    estimatedRamGb,
    availableRamGb,
    ramUsageRatio,
    warnings,
  };
}
