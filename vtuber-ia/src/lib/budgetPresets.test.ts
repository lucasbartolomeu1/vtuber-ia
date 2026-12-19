import { describe, expect, it } from 'vitest';
import {
  BUDGET_PRESETS,
  applyBudgetPresetToProviders,
  estimateMonthlyCostUsd,
} from './budgetPresets';
import { createDefaultLlmFallbackProviders } from './providerFallback';
import { createEmptyUsage } from './usageCounter';

describe('budgetPresets', () => {
  it('exposes the 4 transparent presets with free as default', () => {
    expect(BUDGET_PRESETS.map((p) => p.id)).toEqual([
      'free',
      'economic',
      'intermediate',
      'local_hybrid',
    ]);
    expect(BUDGET_PRESETS[0].priceRangeLabel).toContain('0');
  });

  it('keeps all paid BYOK providers disabled by default', () => {
    const defaults = createDefaultLlmFallbackProviders();
    for (const id of ['anthropic', 'openai', 'xai', 'deepseek'] as const) {
      const entry = defaults.find((p) => p.id === id);
      expect(entry).toBeDefined();
      expect(entry?.enabled).toBe(false);
      expect(entry?.tier).toBe('paid');
    }
  });

  it('preserves existing API keys when switching budget presets', () => {
    const initial = createDefaultLlmFallbackProviders().map((p) =>
      p.id === 'anthropic' ? { ...p, apiKey: 'sk-ant-test-key-123456' } : p,
    );

    const intermediate = applyBudgetPresetToProviders('intermediate', initial);
    expect(intermediate[0].id).toBe('anthropic');
    expect(intermediate[0].enabled).toBe(true);
    expect(intermediate[0].apiKey).toBe('sk-ant-test-key-123456');

    const backToFree = applyBudgetPresetToProviders('free', intermediate);
    const anthropic = backToFree.find((p) => p.id === 'anthropic');
    expect(anthropic?.enabled).toBe(false);
    expect(anthropic?.apiKey).toBe('sk-ant-test-key-123456');
  });

  it('estimates $0 monthly cost for free and local providers', () => {
    const providers = createDefaultLlmFallbackProviders();
    const usage = createEmptyUsage('2026-12-19');
    usage.byLlmProvider = {
      gemini: 120,
      groq: 80,
      openrouter: 30,
      'openai-compatible': 50,
    };

    const estimate = estimateMonthlyCostUsd(usage, providers);
    expect(estimate.dailyUsd).toBe(0);
    expect(estimate.monthlyUsd).toBe(0);
    expect(estimate.hasPaidUsage).toBe(false);
  });

  it('estimates positive monthly cost when paid BYOK providers are used', () => {
    const providers = applyBudgetPresetToProviders(
      'intermediate',
      createDefaultLlmFallbackProviders().map((p) =>
        p.id === 'anthropic' ? { ...p, apiKey: 'sk-ant-test-123456' } : p,
      ),
    );
    const usage = createEmptyUsage('2026-12-19');
    usage.byLlmProvider = {
      anthropic: 100,
      deepseek: 200,
    };

    const estimate = estimateMonthlyCostUsd(usage, providers);
    expect(estimate.hasPaidUsage).toBe(true);
    expect(estimate.hasPaidEnabled).toBe(true);
    expect(estimate.monthlyUsd).toBeGreaterThan(0);
    expect(estimate.breakdownByProvider.anthropic).toBeGreaterThan(0);
    expect(estimate.breakdownByProvider.deepseek).toBeGreaterThan(0);
  });
});
