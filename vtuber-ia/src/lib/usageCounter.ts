const USAGE_STORAGE_KEY = 'vtuber-ia-daily-usage';

export interface DailyUsageCounts {
  date: string;
  llmCalls: number;
  visionCalls: number;
  geminiTtsCalls: number;
  kokoroFallbackCalls: number;
  byLlmProvider: Record<string, number>;
  byTtsProvider: Record<string, number>;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeCountMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
    if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
      result[key] = Math.floor(count);
    }
  }
  return result;
}

export function createEmptyUsage(date = getTodayKey()): DailyUsageCounts {
  return {
    date,
    llmCalls: 0,
    visionCalls: 0,
    geminiTtsCalls: 0,
    kokoroFallbackCalls: 0,
    byLlmProvider: {},
    byTtsProvider: {},
  };
}

export function loadDailyUsage(): DailyUsageCounts {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(USAGE_STORAGE_KEY);
    if (!raw) return createEmptyUsage(today);
    const parsed = JSON.parse(raw) as Partial<DailyUsageCounts>;
    if (parsed.date !== today) {
      return createEmptyUsage(today);
    }
    return {
      date: today,
      llmCalls: typeof parsed.llmCalls === 'number' ? parsed.llmCalls : 0,
      visionCalls:
        typeof parsed.visionCalls === 'number' ? parsed.visionCalls : 0,
      geminiTtsCalls:
        typeof parsed.geminiTtsCalls === 'number' ? parsed.geminiTtsCalls : 0,
      kokoroFallbackCalls:
        typeof parsed.kokoroFallbackCalls === 'number'
          ? parsed.kokoroFallbackCalls
          : 0,
      byLlmProvider: normalizeCountMap(parsed.byLlmProvider),
      byTtsProvider: normalizeCountMap(parsed.byTtsProvider),
    };
  } catch {
    return createEmptyUsage(today);
  }
}

export function saveDailyUsage(counts: DailyUsageCounts): void {
  try {
    localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify(counts));
  } catch {
    // ignore storage errors
  }
}

export function incrementDailyUsage(
  field: 'llmCalls' | 'visionCalls' | 'geminiTtsCalls' | 'kokoroFallbackCalls',
): DailyUsageCounts {
  const current = loadDailyUsage();
  const next: DailyUsageCounts = {
    ...current,
    [field]: current[field] + 1,
    byLlmProvider: { ...current.byLlmProvider },
    byTtsProvider: { ...current.byTtsProvider },
  };
  if (field === 'geminiTtsCalls') {
    next.byTtsProvider.geminiTts = (next.byTtsProvider.geminiTts ?? 0) + 1;
  } else if (field === 'kokoroFallbackCalls') {
    next.byTtsProvider.kokoro = (next.byTtsProvider.kokoro ?? 0) + 1;
  }
  saveDailyUsage(next);
  return next;
}

export function incrementProviderUsage(
  kind: 'llm' | 'tts',
  providerId: string,
): DailyUsageCounts {
  const current = loadDailyUsage();
  const next: DailyUsageCounts = {
    ...current,
    byLlmProvider: { ...current.byLlmProvider },
    byTtsProvider: { ...current.byTtsProvider },
  };
  if (kind === 'llm') {
    next.llmCalls += 1;
    next.byLlmProvider[providerId] = (next.byLlmProvider[providerId] ?? 0) + 1;
  } else {
    next.byTtsProvider[providerId] = (next.byTtsProvider[providerId] ?? 0) + 1;
    if (providerId === 'geminiTts') {
      next.geminiTtsCalls += 1;
    } else if (providerId === 'kokoro') {
      next.kokoroFallbackCalls += 1;
    }
  }
  saveDailyUsage(next);
  return next;
}
