import type {
  LlmFallbackProviderConfig,
  LlmFallbackProviderId,
} from './providerFallback';
import type { DailyUsageCounts } from './usageCounter';

export type BudgetPresetId =
  | 'free'
  | 'economic'
  | 'intermediate'
  | 'local_hybrid';

export interface BudgetPresetDefinition {
  id: BudgetPresetId;
  label: string;
  priceRangeLabel: string;
  description: string;
  recommendedOrder: ReadonlyArray<LlmFallbackProviderId>;
  enabledIds: ReadonlyArray<LlmFallbackProviderId>;
  recommendedModels?: Partial<Record<LlmFallbackProviderId, string>>;
}

export const BUDGET_PRESETS: ReadonlyArray<BudgetPresetDefinition> = [
  {
    id: 'free',
    label: 'Grátis (Padrão)',
    priceRangeLabel: 'US$ 0/mês',
    description:
      '100% grátis sem cartão: usa Gemini + Groq + OpenRouter (:free) e voz Gemini TTS / Kokoro local.',
    recommendedOrder: [
      'gemini',
      'groq',
      'openrouter',
      'openai-compatible',
      'cerebras',
      'mistral',
      'anthropic',
      'openai',
      'xai',
      'deepseek',
    ],
    enabledIds: ['gemini', 'groq', 'openrouter'],
  },
  {
    id: 'economic',
    label: 'Econômico (BYOK)',
    priceRangeLabel: '~US$ 5–15/mês',
    description:
      'Combina provedores grátis com reserva paga de baixíssimo custo (DeepSeek / GPT-4o mini / Claude Haiku com Prompt Cache).',
    recommendedOrder: [
      'gemini',
      'groq',
      'deepseek',
      'openai',
      'anthropic',
      'openrouter',
      'openai-compatible',
      'cerebras',
      'mistral',
      'xai',
    ],
    enabledIds: ['gemini', 'groq', 'deepseek', 'openai', 'anthropic'],
    recommendedModels: {
      deepseek: 'deepseek-chat',
      openai: 'gpt-4o-mini',
      anthropic: 'claude-3-5-haiku-latest',
    },
  },
  {
    id: 'intermediate',
    label: 'Intermediário (BYOK)',
    priceRangeLabel: '~US$ 25–50/mês',
    description:
      'Prioriza Claude Sonnet (com Prompt Caching) e GPT-4o para máxima naturalidade em lives longas, com fallback grátis.',
    recommendedOrder: [
      'anthropic',
      'openai',
      'xai',
      'gemini',
      'groq',
      'deepseek',
      'openrouter',
      'openai-compatible',
      'cerebras',
      'mistral',
    ],
    enabledIds: ['anthropic', 'openai', 'gemini', 'groq'],
    recommendedModels: {
      anthropic: 'claude-sonnet-4-20250514',
      openai: 'gpt-4o',
      xai: 'grok-3',
    },
  },
  {
    id: 'local_hybrid',
    label: 'Local Híbrido',
    priceRangeLabel: 'US$ 0/mês (PC local)',
    description:
      'Prioriza modelo local (Ollama / LM Studio) sem limites de cota, com fallback automático para Gemini e Groq.',
    recommendedOrder: [
      'openai-compatible',
      'gemini',
      'groq',
      'openrouter',
      'cerebras',
      'mistral',
      'anthropic',
      'openai',
      'xai',
      'deepseek',
    ],
    enabledIds: ['openai-compatible', 'gemini', 'groq'],
  },
];

export function getBudgetPreset(id: BudgetPresetId): BudgetPresetDefinition {
  return (
    BUDGET_PRESETS.find((preset) => preset.id === id) ?? BUDGET_PRESETS[0]
  );
}

/**
 * Applies a budget preset to the current LLM fallback providers list,
 * strictly preserving all API keys and endpoints already entered by the user.
 */
export function applyBudgetPresetToProviders(
  presetId: BudgetPresetId,
  currentProviders: readonly LlmFallbackProviderConfig[],
): LlmFallbackProviderConfig[] {
  const preset = getBudgetPreset(presetId);
  const byId = new Map<LlmFallbackProviderId, LlmFallbackProviderConfig>(
    currentProviders.map((item) => [item.id, item]),
  );
  const enabledSet = new Set<LlmFallbackProviderId>(preset.enabledIds);
  const result: LlmFallbackProviderConfig[] = [];
  const seen = new Set<LlmFallbackProviderId>();

  for (const id of preset.recommendedOrder) {
    const existing = byId.get(id);
    if (!existing) continue;
    seen.add(id);
    const recommendedModel = preset.recommendedModels?.[id];
    result.push({
      ...existing,
      enabled: enabledSet.has(id),
      ...(recommendedModel ? { model: recommendedModel } : {}),
    });
  }

  for (const existing of currentProviders) {
    if (!seen.has(existing.id)) {
      result.push({ ...existing });
    }
  }

  return result;
}

/**
 * Approximate USD cost per single chat turn (~900 input tokens with caching where supported + ~120 output tokens).
 * Free and local providers are always $0.00.
 */
const APPROX_USD_PER_CALL_BY_PROVIDER: Record<string, number> = {
  gemini: 0,
  groq: 0,
  openrouter: 0,
  cerebras: 0,
  mistral: 0,
  'openai-compatible': 0,
  deepseek: 0.00025,
  openai: 0.00045,
  anthropic: 0.0012,
  xai: 0.0009,
};

function getPerCallCostUsd(
  providerId: string,
  model?: string,
): number {
  const m = (model ?? '').toLowerCase();
  if (providerId === 'anthropic') {
    if (m.includes('sonnet')) return 0.0028;
    if (m.includes('opus')) return 0.012;
    return 0.0009; // haiku com prompt caching
  }
  if (providerId === 'openai') {
    if (m.includes('mini')) return 0.00035;
    return 0.0032; // gpt-4o / gpt-4.1
  }
  if (providerId === 'xai') {
    if (m.includes('mini')) return 0.0005;
    return 0.0025;
  }
  return APPROX_USD_PER_CALL_BY_PROVIDER[providerId] ?? 0;
}

export interface MonthlyCostEstimate {
  dailyUsd: number;
  monthlyUsd: number;
  hasPaidUsage: boolean;
  hasPaidEnabled: boolean;
  breakdownByProvider: Record<string, number>;
}

/**
 * Estimates transparent approximate monthly cost (USD) based on today's usage projected over 30 days.
 * Never requires a card or subscription; free/local providers always contribute $0.
 */
export function estimateMonthlyCostUsd(
  dailyUsage: DailyUsageCounts,
  providers: readonly LlmFallbackProviderConfig[],
  daysPerMonth = 30,
): MonthlyCostEstimate {
  const providerById = new Map<string, LlmFallbackProviderConfig>(
    providers.map((p) => [p.id, p]),
  );

  let dailyUsd = 0;
  const breakdownByProvider: Record<string, number> = {};

  for (const [providerId, calls] of Object.entries(dailyUsage.byLlmProvider)) {
    if (!calls || calls <= 0) continue;
    const config = providerById.get(providerId);
    const unitCost = getPerCallCostUsd(providerId, config?.model);
    const providerDaily = calls * unitCost;
    if (providerDaily > 0) {
      dailyUsd += providerDaily;
      breakdownByProvider[providerId] =
        Math.round(providerDaily * daysPerMonth * 100) / 100;
    }
  }

  const hasPaidEnabled = providers.some(
    (p) => p.enabled && p.tier === 'paid' && Boolean(p.apiKey.trim()),
  );

  return {
    dailyUsd: Math.round(dailyUsd * 1000) / 1000,
    monthlyUsd: Math.round(dailyUsd * daysPerMonth * 100) / 100,
    hasPaidUsage: dailyUsd > 0,
    hasPaidEnabled,
    breakdownByProvider,
  };
}
