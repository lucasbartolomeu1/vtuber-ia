export type LlmFallbackProviderId =
  | 'gemini'
  | 'groq'
  | 'cerebras'
  | 'mistral'
  | 'openrouter'
  | 'anthropic'
  | 'openai'
  | 'xai'
  | 'deepseek'
  | 'openai-compatible';

export type TtsFallbackProviderId =
  | 'geminiTts'
  | 'inworld'
  | 'cartesia'
  | 'elevenLabs'
  | 'azureSpeech'
  | 'kokoro';

export type FallbackErrorKind =
  | 'quota_429'
  | 'server_5xx'
  | 'timeout'
  | 'network'
  | 'auth'
  | 'other';

export interface LlmFallbackProviderConfig {
  id: LlmFallbackProviderId;
  label: string;
  enabled: boolean;
  model: string;
  apiKey: string;
  endpoint?: string;
  tier?: 'free' | 'paid' | 'local';
  supportsPromptCaching?: boolean;
  supportsVision?: boolean;
  requiresBillingOrCard?: boolean;
  notice?: string;
}

export interface TtsFallbackProviderConfig {
  id: TtsFallbackProviderId;
  label: string;
  enabled: boolean;
  apiKey: string;
  voice: string;
  model?: string;
  endpoint?: string;
  region?: string;
  requiresBillingOrCard?: boolean;
  notice?: string;
  lockedLast?: boolean;
}

export interface ProviderCooldownEntry {
  until: number;
  reason: string;
  errorKind: FallbackErrorKind;
  exhaustedAt: number;
}

export type ProviderCooldownMap = Partial<Record<string, ProviderCooldownEntry>>;

export interface ProviderRuntimeStatus {
  activeProviderId: string | null;
  activeProviderLabel: string;
  lastSwitchReason: string | null;
  allExhausted: boolean;
  nextRetryAt: number | null;
}

export const DEFAULT_LLM_TIMEOUT_MS = 25_000;
export const DEFAULT_TTS_TIMEOUT_MS = 15_000;
export const DEFAULT_QUOTA_COOLDOWN_MS = 15 * 60 * 1000;
export const DEFAULT_TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000;
export const DEFAULT_AUTH_COOLDOWN_MS = 30 * 60 * 1000;

export const CATALOG_VERIFIED_DATE = '16/12/2026';

export const DEFAULT_LLM_FALLBACK_PROVIDERS: ReadonlyArray<LlmFallbackProviderConfig> =
  [
    {
      id: 'gemini',
      label: 'Gemini (Google AI Studio)',
      enabled: true,
      model: 'gemini-3.5-flash-lite',
      apiKey: '',
      notice:
        'Sem cartão. Cota diária (RPD) reinicia à meia-noite do horário do Pacífico (verificado em 16/12/2026).',
    },
    {
      id: 'groq',
      label: 'Groq',
      enabled: true,
      model: 'llama-3.1-8b-instant',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: '',
      notice:
        'Camada grátis sem cartão (limites por modelo no console Groq; verificado em 16/12/2026).',
    },
    {
      id: 'openrouter',
      label: 'OpenRouter (:free)',
      enabled: true,
      model: 'openrouter/free',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: '',
      notice:
        'Sem cartão: 20 RPM e 50 RPD grátis em modelos :free; reinicia às 00:00 UTC (verificado em 16/12/2026).',
    },
    {
      id: 'cerebras',
      label: 'Cerebras',
      enabled: false,
      model: 'qwen-3.8-27b',
      endpoint: 'https://api.cerebras.ai/v1/chat/completions',
      apiKey: '',
      requiresBillingOrCard: true,
      notice:
        'Desligado por padrão: trial de US$ 5 por 30 dias (cota única de teste) exige verificação de pagamento (verificado em 16/12/2026).',
    },
    {
      id: 'mistral',
      label: 'Mistral',
      enabled: false,
      model: 'mistral-small-latest',
      endpoint: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: '',
      requiresBillingOrCard: true,
      notice:
        'Desligado por padrão: conta Free no Mistral Studio pode exigir créditos pré-pagos na API (verificado em 16/12/2026).',
    },
    {
      id: 'anthropic',
      label: 'Anthropic (Claude — BYOK)',
      enabled: false,
      model: 'claude-3-5-haiku-latest',
      endpoint: '/api/anthropic/v1/messages',
      apiKey: '',
      tier: 'paid',
      supportsPromptCaching: true,
      supportsVision: true,
      requiresBillingOrCard: true,
      notice:
        'Pago (BYOK) — desligado por padrão. Usa sua própria chave via proxy local com Prompt Caching (reduz custo do prompt fixo em até ~90%).',
    },
    {
      id: 'openai',
      label: 'OpenAI (GPT — BYOK)',
      enabled: false,
      model: 'gpt-4o-mini',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey: '',
      tier: 'paid',
      supportsVision: true,
      requiresBillingOrCard: true,
      notice:
        'Pago (BYOK) — desligado por padrão. Usa sua própria chave OpenAI com cobrança por uso (gpt-4o-mini é a opção mais econômica).',
    },
    {
      id: 'xai',
      label: 'xAI (Grok — BYOK)',
      enabled: false,
      model: 'grok-3-mini',
      endpoint: 'https://api.x.ai/v1/chat/completions',
      apiKey: '',
      tier: 'paid',
      requiresBillingOrCard: true,
      notice:
        'Pago (BYOK) — desligado por padrão. Usa sua própria chave xAI com cobrança por uso.',
    },
    {
      id: 'deepseek',
      label: 'DeepSeek (BYOK)',
      enabled: false,
      model: 'deepseek-chat',
      endpoint: 'https://api.deepseek.com/v1/chat/completions',
      apiKey: '',
      tier: 'paid',
      supportsVision: false,
      requiresBillingOrCard: true,
      notice:
        'Pago (BYOK) — desligado por padrão. Baixo custo por token; não suporta entrada de imagem (visão).',
    },
    {
      id: 'openai-compatible',
      label: 'OpenAI-compatível (genérico)',
      enabled: false,
      model: 'local-model',
      endpoint: 'http://localhost:11434/v1/chat/completions',
      apiKey: '',
      tier: 'local',
      notice:
        'Endpoint genérico compatível com OpenAI (URL, modelo e chave opcional — ex.: Ollama/LM Studio).',
    },
  ];

export const DEFAULT_TTS_FALLBACK_PROVIDERS: ReadonlyArray<TtsFallbackProviderConfig> =
  [
    {
      id: 'geminiTts',
      label: 'Gemini TTS',
      enabled: true,
      model: 'gemini-3.8-flash-lite-tts',
      voice: 'Zephyr',
      apiKey: '',
      notice:
        'Usa a chave do Gemini. Cota diária reinicia à meia-noite do horário do Pacífico (verificado em 16/12/2026).',
    },
    {
      id: 'azureSpeech',
      label: 'Azure AI Speech (F0)',
      enabled: false,
      model: 'neural',
      voice: 'pt-BR-FranciscaNeural',
      region: 'brazilsouth',
      apiKey: '',
      requiresBillingOrCard: true,
      notice:
        'Desligado por padrão: exige cartão para criar conta Azure. No tier F0 (500 mil caracteres/mês recorrentes, uso comercial/live permitido) trava em 429 sem cobrar excedente (verificado em 16/12/2026).',
    },
    {
      id: 'cartesia',
      label: 'Cartesia (Sonic)',
      enabled: false,
      model: 'sonic-3.6',
      voice: '',
      endpoint: '/api/cartesia/tts/bytes',
      apiKey: '',
      notice:
        'Desligado por padrão: 20 mil créditos/mês recorrentes (sem cartão), mas o plano grátis NÃO permite uso comercial/live monetizada (verificado em 16/12/2026).',
    },
    {
      id: 'elevenLabs',
      label: 'ElevenLabs',
      enabled: false,
      model: 'eleven_flash_v2_5',
      voice: '21m00Tcm4TlvDq8ikWAM',
      endpoint: '/api/elevenlabs/v1/text-to-speech',
      apiKey: '',
      notice:
        'Desligado por padrão: 10 mil créditos/mês recorrentes (sem cartão), mas o plano grátis NÃO permite uso comercial e exige atribuição (verificado em 16/12/2026).',
    },
    {
      id: 'inworld',
      label: 'Inworld TTS',
      enabled: false,
      model: 'inworld-tts-2-flash',
      voice: 'Davi',
      endpoint: '/api/inworld/tts/v1/voice',
      apiKey: '',
      notice:
        'Desligado por padrão: cota única de teste (até ~70 min de TTS, sem renovação mensal no plano grátis; licença comercial incluída). Verificado em 16/12/2026.',
    },
    {
      id: 'kokoro',
      label: 'Kokoro local (reserva final)',
      enabled: true,
      model: 'kokoro',
      voice: 'pf_dora',
      endpoint: 'http://localhost:8880/v1',
      apiKey: '',
      lockedLast: true,
      notice:
        'Sempre o último recurso da voz: ilimitado, local, grátis, sem cota e uso comercial liberado (Apache 2.0).',
    },
  ];

export function getDefaultLlmModel(id: LlmFallbackProviderId): string {
  return (
    DEFAULT_LLM_FALLBACK_PROVIDERS.find((p) => p.id === id)?.model ||
    'gemini-3.5-flash-lite'
  );
}

export function getDefaultTtsModel(id: TtsFallbackProviderId): string {
  return (
    DEFAULT_TTS_FALLBACK_PROVIDERS.find((p) => p.id === id)?.model || ''
  );
}

export function isLlmProviderMissingKey(
  entry: LlmFallbackProviderConfig,
): boolean {
  if (entry.id === 'openai-compatible') {
    return !entry.endpoint?.trim();
  }
  return !entry.apiKey.trim();
}

export function isTtsProviderMissingKey(
  entry: TtsFallbackProviderConfig,
  geminiApiKey = '',
): boolean {
  if (entry.id === 'kokoro') return false;
  if (entry.id === 'geminiTts') {
    return !(entry.apiKey.trim() || geminiApiKey.trim());
  }
  return !entry.apiKey.trim();
}

export function createDefaultLlmFallbackProviders(): LlmFallbackProviderConfig[] {
  return DEFAULT_LLM_FALLBACK_PROVIDERS.map((item) => ({ ...item }));
}

export function createDefaultTtsFallbackProviders(): TtsFallbackProviderConfig[] {
  return DEFAULT_TTS_FALLBACK_PROVIDERS.map((item) => ({ ...item }));
}

/**
 * Returns the UTC timestamp (ms) of the next midnight in America/Los_Angeles (Pacific Time),
 * handling PST/PDT transitions accurately.
 */
export function getNextMidnightPacificMs(nowMs = Date.now()): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const getParts = (ms: number) => {
    const parts = formatter.formatToParts(new Date(ms));
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        map[part.type] = Number.parseInt(part.value, 10);
      }
    }
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour: map.hour === 24 ? 0 : map.hour,
      minute: map.minute,
      second: map.second,
    };
  };

  const current = getParts(nowMs);
  const secondsElapsedToday =
    current.hour * 3600 + current.minute * 60 + current.second;
  const remainingSecApprox = 86400 - secondsElapsedToday;
  // Estimate next midnight, then refine to exact 00:00:00 PT (handles DST +/- 1h)
  let candidate = nowMs + remainingSecApprox * 1000;
  candidate -= candidate % 1000;

  for (let i = 0; i < 4; i += 1) {
    const p = getParts(candidate);
    if (p.hour === 0 && p.minute === 0 && p.second === 0) {
      if (candidate > nowMs) return candidate;
      candidate += 86400 * 1000;
      continue;
    }
    // If we landed at 23:xx (spring forward) or 01:xx (fall back), adjust
    const offsetSec =
      p.hour >= 12
        ? 86400 - (p.hour * 3600 + p.minute * 60 + p.second)
        : -(p.hour * 3600 + p.minute * 60 + p.second);
    candidate += offsetSec * 1000;
  }

  return candidate > nowMs ? candidate : nowMs + 60 * 60 * 1000;
}

export function classifyProviderError(error: unknown): FallbackErrorKind {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const lower = message.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('402') ||
    lower.includes('payment required') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit')
  ) {
    return 'quota_429';
  }

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('demorou demais') ||
    lower.includes('aborted') ||
    lower.includes('aborterror')
  ) {
    return 'timeout';
  }

  if (
    /\b50[0-9]\b/.test(lower) ||
    lower.includes('internal server error') ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('gateway timeout') ||
    lower.includes('overloaded')
  ) {
    return 'server_5xx';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('econnrefused') ||
    lower.includes('err_connection_refused') ||
    lower.includes('load failed') ||
    lower.includes('offline')
  ) {
    return 'network';
  }

  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission denied')
  ) {
    return 'auth';
  }

  return 'other';
}

export function computeCooldownUntil(
  providerId: string,
  errorKind: FallbackErrorKind,
  nowMs = Date.now(),
): number {
  if (
    (providerId === 'gemini' || providerId === 'geminiTts') &&
    errorKind === 'quota_429'
  ) {
    return getNextMidnightPacificMs(nowMs);
  }
  if (errorKind === 'quota_429') {
    return nowMs + DEFAULT_QUOTA_COOLDOWN_MS;
  }
  if (errorKind === 'auth') {
    return nowMs + DEFAULT_AUTH_COOLDOWN_MS;
  }
  return nowMs + DEFAULT_TRANSIENT_COOLDOWN_MS;
}

export function formatSwitchReason(
  providerLabel: string,
  errorKind: FallbackErrorKind,
): string {
  switch (errorKind) {
    case 'quota_429':
      return `${providerLabel}: cota atingida (429)`;
    case 'server_5xx':
      return `${providerLabel}: erro no servidor (5xx)`;
    case 'timeout':
      return `${providerLabel}: demorou demais (timeout)`;
    case 'network':
      return `${providerLabel}: falha de conexão/rede`;
    case 'auth':
      return `${providerLabel}: chave inválida ou sem permissão`;
    default:
      return `${providerLabel}: erro ao responder`;
  }
}

export function getActiveCooldown(
  cooldowns: ProviderCooldownMap,
  providerId: string,
  nowMs = Date.now(),
): ProviderCooldownEntry | null {
  const entry = cooldowns[providerId];
  if (!entry) return null;
  if (entry.until <= nowMs) return null;
  return entry;
}

export function isProviderOnCooldown(
  cooldowns: ProviderCooldownMap,
  providerId: string,
  nowMs = Date.now(),
): boolean {
  return getActiveCooldown(cooldowns, providerId, nowMs) !== null;
}

export function getEarliestCooldownExpiry(
  cooldowns: ProviderCooldownMap,
  providerIds: string[],
  nowMs = Date.now(),
): number | null {
  let earliest: number | null = null;
  for (const id of providerIds) {
    const entry = getActiveCooldown(cooldowns, id, nowMs);
    if (entry && (earliest === null || entry.until < earliest)) {
      earliest = entry.until;
    }
  }
  return earliest;
}

export function formatCooldownUntilTime(untilMs: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(untilMs));
  } catch {
    return '';
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label = 'Provedor',
): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`${label} demorou demais (timeout de ${Math.round(timeoutMs / 1000)}s).`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

export function isLlmProviderReady(entry: LlmFallbackProviderConfig): boolean {
  if (!entry.enabled) return false;
  if (entry.id === 'openai-compatible') {
    return Boolean(entry.endpoint?.trim());
  }
  return Boolean(entry.apiKey.trim());
}

export function isTtsProviderReady(
  entry: TtsFallbackProviderConfig,
  geminiApiKey = '',
): boolean {
  if (!entry.enabled) return false;
  if (entry.id === 'kokoro') return true;
  if (entry.id === 'geminiTts') {
    return Boolean((entry.apiKey.trim() || geminiApiKey.trim()));
  }
  if (entry.id === 'azureSpeech') {
    return Boolean(entry.apiKey.trim() && entry.region?.trim());
  }
  if (entry.id === 'cartesia') {
    return Boolean(entry.apiKey.trim() && entry.voice.trim());
  }
  return Boolean(entry.apiKey.trim());
}

export function moveProviderInList<T extends object>(
  list: T[],
  index: number,
  direction: 'up' | 'down',
): T[] {
  if (index < 0 || index >= list.length) return list;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return list;
  const currentLocked = (list[index] as { lockedLast?: boolean })?.lockedLast;
  const targetLocked = (list[targetIndex] as { lockedLast?: boolean })
    ?.lockedLast;
  if (currentLocked || targetLocked) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function normalizeLlmFallbackProviders(
  saved: Partial<LlmFallbackProviderConfig>[] | undefined,
  legacy?: {
    geminiApiKey?: string;
    geminiModel?: string;
    mistralApiKey?: string;
    openrouterApiKey?: string;
    openAiCompatibleApiKey?: string;
    openAiCompatibleEndpoint?: string;
    openAiCompatibleModel?: string;
  },
): LlmFallbackProviderConfig[] {
  const defaultsById = new Map<LlmFallbackProviderId, LlmFallbackProviderConfig>(
    DEFAULT_LLM_FALLBACK_PROVIDERS.map((item) => [item.id, item]),
  );

  const result: LlmFallbackProviderConfig[] = [];
  const seen = new Set<LlmFallbackProviderId>();

  if (Array.isArray(saved)) {
    for (const raw of saved) {
      if (!raw || typeof raw.id !== 'string') continue;
      const base = defaultsById.get(raw.id as LlmFallbackProviderId);
      if (!base || seen.has(base.id)) continue;
      seen.add(base.id);
      result.push({
        ...base,
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
        model:
          typeof raw.model === 'string' && raw.model.trim()
            ? raw.model.trim()
            : base.model,
        apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : base.apiKey,
        endpoint:
          typeof raw.endpoint === 'string' && raw.endpoint.trim()
            ? raw.endpoint.trim()
            : base.endpoint,
        ...(typeof raw.supportsVision === 'boolean'
          ? { supportsVision: raw.supportsVision }
          : {}),
      });
    }
  }

  for (const base of DEFAULT_LLM_FALLBACK_PROVIDERS) {
    if (!seen.has(base.id)) {
      result.push({ ...base });
    }
  }

  // Sync legacy keys/models if the fallback entry is still empty
  if (legacy) {
    for (const entry of result) {
      if (entry.id === 'gemini') {
        if (!entry.apiKey.trim() && legacy.geminiApiKey?.trim()) {
          entry.apiKey = legacy.geminiApiKey.trim();
        }
        if (
          entry.model === 'gemini-3.5-flash-lite' &&
          legacy.geminiModel?.trim()
        ) {
          entry.model = legacy.geminiModel.trim();
        }
      } else if (entry.id === 'mistral') {
        if (!entry.apiKey.trim() && legacy.mistralApiKey?.trim()) {
          entry.apiKey = legacy.mistralApiKey.trim();
        }
      } else if (entry.id === 'openrouter') {
        if (!entry.apiKey.trim() && legacy.openrouterApiKey?.trim()) {
          entry.apiKey = legacy.openrouterApiKey.trim();
        }
      } else if (entry.id === 'openai-compatible') {
        if (!entry.apiKey.trim() && legacy.openAiCompatibleApiKey?.trim()) {
          entry.apiKey = legacy.openAiCompatibleApiKey.trim();
        }
        if (legacy.openAiCompatibleEndpoint?.trim() && !saved) {
          entry.endpoint = legacy.openAiCompatibleEndpoint.trim();
        }
        if (legacy.openAiCompatibleModel?.trim() && !saved) {
          entry.model = legacy.openAiCompatibleModel.trim();
        }
      }
    }
  }

  return result;
}

export function normalizeTtsFallbackProviders(
  saved: Partial<TtsFallbackProviderConfig>[] | undefined,
  legacy?: {
    geminiTtsEnabled?: boolean;
    geminiTtsModel?: string;
    geminiSpeaker?: string;
    inworldApiKey?: string;
    cartesiaApiKey?: string;
    elevenLabsApiKey?: string;
    kokoroEnabled?: boolean;
    kokoroUrl?: string;
    kokoroModel?: string;
    kokoroVoice?: string;
    kokoroApiKey?: string;
  },
): TtsFallbackProviderConfig[] {
  const defaultsById = new Map<TtsFallbackProviderId, TtsFallbackProviderConfig>(
    DEFAULT_TTS_FALLBACK_PROVIDERS.map((item) => [item.id, item]),
  );

  const nonLocked: TtsFallbackProviderConfig[] = [];
  let kokoroEntry: TtsFallbackProviderConfig | null = null;
  const seen = new Set<TtsFallbackProviderId>();

  if (Array.isArray(saved)) {
    for (const raw of saved) {
      if (!raw || typeof raw.id !== 'string') continue;
      const base = defaultsById.get(raw.id as TtsFallbackProviderId);
      if (!base || seen.has(base.id)) continue;
      seen.add(base.id);
      const merged: TtsFallbackProviderConfig = {
        ...base,
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
        apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : base.apiKey,
        voice:
          typeof raw.voice === 'string' && raw.voice.trim()
            ? raw.voice.trim()
            : base.voice,
        model:
          typeof raw.model === 'string' && raw.model.trim()
            ? raw.model.trim()
            : base.model,
        endpoint:
          typeof raw.endpoint === 'string' && raw.endpoint.trim()
            ? raw.endpoint.trim()
            : base.endpoint,
        region:
          typeof raw.region === 'string' && raw.region.trim()
            ? raw.region.trim()
            : base.region,
        lockedLast: base.id === 'kokoro',
      };
      if (base.id === 'kokoro') {
        kokoroEntry = merged;
      } else {
        nonLocked.push(merged);
      }
    }
  }

  for (const base of DEFAULT_TTS_FALLBACK_PROVIDERS) {
    if (!seen.has(base.id)) {
      if (base.id === 'kokoro') {
        kokoroEntry = { ...base, lockedLast: true };
      } else {
        nonLocked.push({ ...base });
      }
    }
  }

  const finalKokoro: TtsFallbackProviderConfig = kokoroEntry ?? {
    ...(defaultsById.get('kokoro') as TtsFallbackProviderConfig),
    lockedLast: true,
  };

  // Kokoro is ALWAYS last
  const result = [...nonLocked, finalKokoro];

  if (legacy) {
    for (const entry of result) {
      if (entry.id === 'geminiTts') {
        if (!saved && typeof legacy.geminiTtsEnabled === 'boolean') {
          entry.enabled = legacy.geminiTtsEnabled;
        }
        if (!saved && legacy.geminiTtsModel?.trim()) {
          entry.model = legacy.geminiTtsModel.trim();
        }
        if (!saved && legacy.geminiSpeaker?.trim()) {
          entry.voice = legacy.geminiSpeaker.trim();
        }
      } else if (entry.id === 'inworld' && !entry.apiKey.trim() && legacy.inworldApiKey?.trim()) {
        entry.apiKey = legacy.inworldApiKey.trim();
      } else if (entry.id === 'cartesia' && !entry.apiKey.trim() && legacy.cartesiaApiKey?.trim()) {
        entry.apiKey = legacy.cartesiaApiKey.trim();
      } else if (entry.id === 'elevenLabs' && !entry.apiKey.trim() && legacy.elevenLabsApiKey?.trim()) {
        entry.apiKey = legacy.elevenLabsApiKey.trim();
      } else if (entry.id === 'kokoro') {
        if (!saved && typeof legacy.kokoroEnabled === 'boolean') {
          entry.enabled = legacy.kokoroEnabled;
        }
        if (!saved && legacy.kokoroUrl?.trim()) {
          entry.endpoint = legacy.kokoroUrl.trim();
        }
        if (!saved && legacy.kokoroModel?.trim()) {
          entry.model = legacy.kokoroModel.trim();
        }
        if (!saved && legacy.kokoroVoice?.trim()) {
          entry.voice = legacy.kokoroVoice.trim();
        }
        if (!entry.apiKey.trim() && legacy.kokoroApiKey?.trim()) {
          entry.apiKey = legacy.kokoroApiKey.trim();
        }
      }
    }
  }

  return result;
}
