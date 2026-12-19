import {
  ChatServiceFactory,
  resolveOpenAICompatibleEndpoint,
  type ChatProviderName,
  type Message,
} from '@aituber-onair/core';
import {
  DEFAULT_LLM_TIMEOUT_MS,
  classifyProviderError,
  computeCooldownUntil,
  formatCooldownUntilTime,
  formatSwitchReason,
  getDefaultLlmModel,
  getEarliestCooldownExpiry,
  isLlmProviderReady,
  isProviderOnCooldown,
  withTimeout,
  type LlmFallbackProviderConfig,
  type LlmFallbackProviderId,
  type ProviderCooldownMap,
} from './providerFallback';

export interface LlmExecutionRequest {
  provider: LlmFallbackProviderConfig;
  messages: Message[];
  systemPrompt: string;
  onPartial?: (partialText: string) => void;
}

export type LlmProviderExecutor = (
  request: LlmExecutionRequest,
) => Promise<string>;

export interface RunLlmWithFallbackParams {
  providers: LlmFallbackProviderConfig[];
  cooldowns: ProviderCooldownMap;
  messages: Message[];
  systemPrompt: string;
  timeoutMs?: number;
  nowMs?: number;
  onPartial?: (partialText: string) => void;
  onProviderAttempt?: (provider: LlmFallbackProviderConfig) => void;
  onProviderSwitch?: (reason: string, failedProvider: LlmFallbackProviderConfig) => void;
  executeProvider?: LlmProviderExecutor;
}

export interface RunLlmWithFallbackResult {
  text: string;
  providerId: LlmFallbackProviderId;
  providerLabel: string;
  switchedReason: string | null;
  cooldowns: ProviderCooldownMap;
}

export class AllLlmProvidersExhaustedError extends Error {
  readonly nextRetryAt: number | null;
  readonly cooldowns: ProviderCooldownMap;
  readonly lastReason: string | null;

  constructor(
    message: string,
    cooldowns: ProviderCooldownMap,
    nextRetryAt: number | null,
    lastReason: string | null,
  ) {
    super(message);
    this.name = 'AllLlmProvidersExhaustedError';
    this.cooldowns = cooldowns;
    this.nextRetryAt = nextRetryAt;
    this.lastReason = lastReason;
  }
}

function buildChatMessages(systemPrompt: string, history: Message[]): Message[] {
  const result: Message[] = [];
  if (systemPrompt.trim()) {
    result.push({ role: 'system', content: systemPrompt.trim() });
  }
  for (const msg of history) {
    if (msg.role === 'user' || msg.role === 'assistant') {
      result.push({ role: msg.role, content: msg.content });
    }
  }
  return result;
}

function resolveChatServiceProvider(
  provider: LlmFallbackProviderConfig,
): { chatProvider: ChatProviderName; options: Record<string, unknown> } {
  const apiKey = provider.apiKey.trim();
  const model = provider.model.trim();

  if (provider.id === 'gemini') {
    return {
      chatProvider: 'gemini',
      options: { apiKey, model },
    };
  }
  if (provider.id === 'mistral') {
    return {
      chatProvider: 'mistral',
      options: { apiKey, model },
    };
  }
  if (provider.id === 'openrouter') {
    return {
      chatProvider: 'openrouter',
      options: { apiKey, model },
    };
  }

  // groq, cerebras, openai-compatible all use the official OpenAI-compatible chat completions API
  const rawEndpoint =
    provider.endpoint?.trim() ||
    (provider.id === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : provider.id === 'cerebras'
        ? 'https://api.cerebras.ai/v1/chat/completions'
        : 'http://localhost:11434/v1/chat/completions');

  let endpoint = rawEndpoint;
  try {
    endpoint = resolveOpenAICompatibleEndpoint(rawEndpoint).chatCompletionsUrl;
  } catch {
    endpoint = rawEndpoint;
  }

  return {
    chatProvider: 'openai-compatible',
    options: {
      apiKey,
      model: model || 'local-model',
      endpoint,
    },
  };
}

export const defaultExecuteLlmProvider: LlmProviderExecutor = async ({
  provider,
  messages,
  systemPrompt,
  onPartial,
}) => {
  const { chatProvider, options } = resolveChatServiceProvider(provider);
  const service = ChatServiceFactory.createChatService(
    chatProvider,
    options as Parameters<typeof ChatServiceFactory.createChatService>[1],
  );
  const fullMessages = buildChatMessages(systemPrompt, messages);

  let finalText = '';
  try {
    await service.processChat(
      fullMessages,
      (partial) => {
        onPartial?.(partial);
      },
      async (complete) => {
        finalText = complete;
      },
    );
  } finally {
    service.dispose?.();
  }

  if (!finalText.trim()) {
    throw new Error(`${provider.label} retornou uma resposta vazia.`);
  }

  return finalText;
};

function isModelRemovedOrNotFoundError(error: unknown): boolean {
  const msg = (
    error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  ).toLowerCase();
  return (
    (msg.includes('model') &&
      (msg.includes('not found') ||
        msg.includes('does not exist') ||
        msg.includes('decommissioned') ||
        msg.includes('deprecated') ||
        msg.includes('invalid') ||
        msg.includes('404'))) ||
    msg.includes('model_not_found')
  );
}

/**
 * Executes an LLM request through the ordered fallback list.
 * Never retries a failed provider in a loop: on 429, quota, 5xx, timeout, network, or auth errors,
 * marks that provider in cooldown (Pacific midnight for Gemini) and immediately tries the next one.
 * If a provider reports its configured model was removed/not found, retries once with the verified default model.
 */
export async function runLlmWithFallback({
  providers,
  cooldowns,
  messages,
  systemPrompt,
  timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
  nowMs = Date.now(),
  onPartial,
  onProviderAttempt,
  onProviderSwitch,
  executeProvider = defaultExecuteLlmProvider,
}: RunLlmWithFallbackParams): Promise<RunLlmWithFallbackResult> {
  const nextCooldowns: ProviderCooldownMap = { ...cooldowns };
  const readyProviders = providers.filter(isLlmProviderReady);

  if (readyProviders.length === 0) {
    throw new AllLlmProvidersExhaustedError(
      'Nenhum provedor de IA está ativo e configurado. Abra Configurações → IA e informe ao menos uma chave de API (ou um endpoint OpenAI-compatível).',
      nextCooldowns,
      null,
      null,
    );
  }

  let lastSwitchReason: string | null = null;

  for (const provider of readyProviders) {
    if (isProviderOnCooldown(nextCooldowns, provider.id, nowMs)) {
      const entry = nextCooldowns[provider.id];
      if (entry && !lastSwitchReason) {
        lastSwitchReason = entry.reason;
      }
      continue;
    }

    onProviderAttempt?.(provider);
    try {
      const text = await withTimeout(
        executeProvider({
          provider,
          messages,
          systemPrompt,
          onPartial,
        }),
        timeoutMs,
        provider.label,
      );
      return {
        text,
        providerId: provider.id,
        providerLabel: provider.label,
        switchedReason: lastSwitchReason,
        cooldowns: nextCooldowns,
      };
    } catch (error) {
      // If the chosen model was removed/deprecated, try once with the provider's safe default model
      const defaultModel = getDefaultLlmModel(provider.id);
      if (
        isModelRemovedOrNotFoundError(error) &&
        provider.model.trim() !== defaultModel
      ) {
        const modelFallbackReason = `Modelo "${provider.model}" indisponível em ${provider.label} — usando padrão (${defaultModel})`;
        onProviderSwitch?.(modelFallbackReason, provider);
        try {
          const fallbackProvider = { ...provider, model: defaultModel };
          const text = await withTimeout(
            executeProvider({
              provider: fallbackProvider,
              messages,
              systemPrompt,
              onPartial,
            }),
            timeoutMs,
            provider.label,
          );
          return {
            text,
            providerId: provider.id,
            providerLabel: provider.label,
            switchedReason: modelFallbackReason,
            cooldowns: nextCooldowns,
          };
        } catch (fallbackErr) {
          error = fallbackErr;
        }
      }

      const errorKind = classifyProviderError(error);
      const reason = formatSwitchReason(provider.label, errorKind);
      const until = computeCooldownUntil(provider.id, errorKind, nowMs);
      nextCooldowns[provider.id] = {
        until,
        reason,
        errorKind,
        exhaustedAt: nowMs,
      };
      lastSwitchReason = reason;
      onProviderSwitch?.(reason, provider);
    }
  }

  const nextRetryAt = getEarliestCooldownExpiry(
    nextCooldowns,
    readyProviders.map((p) => p.id),
    nowMs,
  );
  const retryTimeText = nextRetryAt ? formatCooldownUntilTime(nextRetryAt) : '';
  const message = retryTimeText
    ? `Todos os provedores de IA estão esgotados ou indisponíveis no momento (${lastSwitchReason ?? 'erro de cota/conexão'}). O app voltará a tentar automaticamente a partir das ${retryTimeText}.`
    : `Todos os provedores de IA estão esgotados ou indisponíveis no momento (${lastSwitchReason ?? 'erro de cota/conexão'}). O app tentará novamente em breve.`;

  throw new AllLlmProvidersExhaustedError(
    message,
    nextCooldowns,
    nextRetryAt,
    lastSwitchReason,
  );
}
