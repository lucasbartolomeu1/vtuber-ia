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
import { isLlmProviderVisionCapable } from './screenVision';

export interface LlmExecutionRequest {
  provider: LlmFallbackProviderConfig;
  messages: Message[];
  systemPrompt: string;
  imageDataUrl?: string;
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
  imageDataUrl?: string;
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

  // groq, cerebras, openai, xai, deepseek, openai-compatible all use OpenAI-compatible chat completions API
  const rawEndpoint =
    provider.endpoint?.trim() ||
    (provider.id === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : provider.id === 'cerebras'
        ? 'https://api.cerebras.ai/v1/chat/completions'
        : provider.id === 'openai'
          ? 'https://api.openai.com/v1/chat/completions'
          : provider.id === 'xai'
            ? 'https://api.x.ai/v1/chat/completions'
            : provider.id === 'deepseek'
              ? 'https://api.deepseek.com/v1/chat/completions'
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

function parseImageDataUrl(imageDataUrl: string): {
  mimeType: string;
  base64Data: string;
} {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(
    imageDataUrl.trim(),
  );
  if (!match) {
    throw new Error('Formato de imagem inválido para envio multimodal.');
  }
  return {
    mimeType: match[1],
    base64Data: match[2],
  };
}

async function executeAnthropicProvider(
  provider: LlmFallbackProviderConfig,
  messages: Message[],
  systemPrompt: string,
  imageDataUrl?: string,
): Promise<string> {
  const apiKey = provider.apiKey.trim();
  const model = provider.model.trim() || getDefaultLlmModel('anthropic');
  const endpoint = provider.endpoint?.trim() || '/api/anthropic/v1/messages';

  const validHistory = messages.filter(
    (msg) => msg.role === 'user' || msg.role === 'assistant',
  );
  const lastUserIndex = (() => {
    for (let i = validHistory.length - 1; i >= 0; i -= 1) {
      if (validHistory[i].role === 'user') return i;
    }
    return -1;
  })();

  const parsedImage = imageDataUrl ? parseImageDataUrl(imageDataUrl) : null;

  const anthropicMessages: Array<{
    role: 'user' | 'assistant';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | {
              type: 'image';
              source: {
                type: 'base64';
                media_type: string;
                data: string;
              };
            }
        >;
  }> = validHistory.map((msg, index) => {
    const text = typeof msg.content === 'string' ? msg.content : '';
    if (parsedImage && index === lastUserIndex) {
      return {
        role: 'user',
        content: [
          { type: 'text', text: text || 'Comente brevemente a imagem.' },
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: parsedImage.mimeType,
              data: parsedImage.base64Data,
            },
          },
        ],
      };
    }
    return {
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: text,
    };
  });

  if (parsedImage && lastUserIndex === -1) {
    anthropicMessages.push({
      role: 'user',
      content: [
        { type: 'text', text: 'Comente brevemente a imagem.' },
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: parsedImage.mimeType,
            data: parsedImage.base64Data,
          },
        },
      ],
    });
  }

  const payload: Record<string, unknown> = {
    model,
    max_tokens: 512,
    messages: anthropicMessages,
  };

  if (systemPrompt.trim()) {
    payload.system = [
      {
        type: 'text',
        text: systemPrompt.trim(),
        cache_control: { type: 'ephemeral' },
      },
    ];
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Anthropic HTTP ${response.status}: ${errorText.slice(0, 240)}`,
    );
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const finalText =
    data.content
      ?.filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('')
      .trim() ?? '';

  if (!finalText) {
    throw new Error(`${provider.label} retornou uma resposta vazia.`);
  }
  return finalText;
}

async function executeMultimodalLlmProvider(
  provider: LlmFallbackProviderConfig,
  messages: Message[],
  systemPrompt: string,
  imageDataUrl: string,
): Promise<string> {
  const apiKey = provider.apiKey.trim();
  const model = provider.model.trim() || getDefaultLlmModel(provider.id);

  if (provider.id === 'anthropic') {
    return executeAnthropicProvider(provider, messages, systemPrompt, imageDataUrl);
  }

  if (provider.id === 'gemini') {
    const { mimeType, base64Data } = parseImageDataUrl(imageDataUrl);
    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<
        | { text: string }
        | { inline_data: { mime_type: string; data: string } }
      >;
    }> = [];

    const validHistory = messages.filter(
      (msg) => msg.role === 'user' || msg.role === 'assistant',
    );
    const lastUserIndex = (() => {
      for (let i = validHistory.length - 1; i >= 0; i -= 1) {
        if (validHistory[i].role === 'user') return i;
      }
      return -1;
    })();

    for (let i = 0; i < validHistory.length; i += 1) {
      const msg = validHistory[i];
      const text = typeof msg.content === 'string' ? msg.content : '';
      const parts: Array<
        | { text: string }
        | { inline_data: { mime_type: string; data: string } }
      > = [{ text }];
      if (i === lastUserIndex) {
        parts.push({
          inline_data: {
            mime_type: mimeType,
            data: base64Data,
          },
        });
      }
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      });
    }

    if (lastUserIndex === -1) {
      contents.push({
        role: 'user',
        parts: [
          { text: 'Descreva e comente brevemente a imagem.' },
          { inline_data: { mime_type: mimeType, data: base64Data } },
        ],
      });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        ...(systemPrompt.trim()
          ? { system_instruction: { parts: [{ text: systemPrompt.trim() }] } }
          : {}),
        contents,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Gemini Vision HTTP ${response.status}: ${errorText.slice(0, 240)}`,
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const finalText =
      data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim() ?? '';
    if (!finalText) {
      throw new Error(`${provider.label} retornou uma resposta vazia.`);
    }
    return finalText;
  }

  // OpenAI-compatible multimodal endpoint (Groq Vision, Mistral Pixtral, OpenRouter, OpenAI, xAI, Ollama/LM Studio)
  const rawEndpoint =
    provider.endpoint?.trim() ||
    (provider.id === 'groq'
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : provider.id === 'mistral'
        ? 'https://api.mistral.ai/v1/chat/completions'
        : provider.id === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : provider.id === 'openai'
            ? 'https://api.openai.com/v1/chat/completions'
            : provider.id === 'xai'
              ? 'https://api.x.ai/v1/chat/completions'
              : 'http://localhost:11434/v1/chat/completions');

  let endpoint = rawEndpoint;
  try {
    endpoint = resolveOpenAICompatibleEndpoint(rawEndpoint).chatCompletionsUrl;
  } catch {
    endpoint = rawEndpoint;
  }

  const fullMessages = buildChatMessages(systemPrompt, messages);
  const lastUserIndex = (() => {
    for (let i = fullMessages.length - 1; i >= 0; i -= 1) {
      if (fullMessages[i].role === 'user') return i;
    }
    return -1;
  })();

  const payloadMessages = fullMessages.map((msg, index) => {
    const text = typeof msg.content === 'string' ? msg.content : '';
    if (index === lastUserIndex) {
      return {
        role: msg.role,
        content: [
          { type: 'text', text },
          {
            type: 'image_url',
            image_url: {
              url: imageDataUrl,
              detail: 'low',
            },
          },
        ],
      };
    }
    return { role: msg.role, content: text };
  });

  if (lastUserIndex === -1) {
    payloadMessages.push({
      role: 'user',
      content: [
        { type: 'text', text: 'Comente brevemente a imagem.' },
        {
          type: 'image_url',
          image_url: {
            url: imageDataUrl,
            detail: 'low',
          },
        },
      ],
    });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: model || 'local-model',
      messages: payloadMessages,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `${provider.label} Vision HTTP ${response.status}: ${errorText.slice(0, 240)}`,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const finalText = data.choices?.[0]?.message?.content?.trim() ?? '';
  if (!finalText) {
    throw new Error(`${provider.label} retornou uma resposta vazia.`);
  }
  return finalText;
}

export const defaultExecuteLlmProvider: LlmProviderExecutor = async ({
  provider,
  messages,
  systemPrompt,
  imageDataUrl,
  onPartial,
}) => {
  if (provider.id === 'anthropic') {
    const text = await executeAnthropicProvider(
      provider,
      messages,
      systemPrompt,
      imageDataUrl,
    );
    onPartial?.(text);
    return text;
  }

  if (imageDataUrl) {
    const text = await executeMultimodalLlmProvider(
      provider,
      messages,
      systemPrompt,
      imageDataUrl,
    );
    onPartial?.(text);
    return text;
  }

  const { chatProvider, options } = resolveChatServiceProvider(provider);
  const service = ChatServiceFactory.createChatService(
    chatProvider,
    options as Parameters<typeof ChatServiceFactory.createChatService>[1],
  );
  const fullMessages = buildChatMessages(systemPrompt, messages);

  let accumulatedPartial = '';
  let finalText = '';
  try {
    await service.processChat(
      fullMessages,
      (partial) => {
        if (!partial) return;
        // @aituber-onair/chat emits incremental token deltas, while streaming TTS expects cumulative text.
        // Keep idempotent guard in case a provider ever sends cumulative text directly.
        if (accumulatedPartial && partial.startsWith(accumulatedPartial)) {
          accumulatedPartial = partial;
        } else {
          accumulatedPartial += partial;
        }
        onPartial?.(accumulatedPartial);
      },
      async (complete) => {
        finalText = complete;
      },
    );
  } finally {
    service.dispose?.();
  }

  if (!finalText.trim() && accumulatedPartial.trim()) {
    finalText = accumulatedPartial;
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
  imageDataUrl,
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

  const candidateProviders = imageDataUrl
    ? readyProviders.filter(isLlmProviderVisionCapable)
    : readyProviders;

  if (imageDataUrl && candidateProviders.length === 0) {
    throw new AllLlmProvidersExhaustedError(
      'Nenhum provedor de IA ativo suporta envio de imagem (visão). Ative o Gemini, um modelo multimodal no Groq/Mistral/OpenRouter, ou habilite o VLM local em 2 estágios em Configurações → Visão.',
      nextCooldowns,
      null,
      'Nenhum provedor com suporte a visão disponível',
    );
  }

  let lastSwitchReason: string | null = null;

  for (const provider of candidateProviders) {
    if (isProviderOnCooldown(nextCooldowns, provider.id, nowMs)) {
      const entry = nextCooldowns[provider.id];
      if (entry && !lastSwitchReason) {
        lastSwitchReason = entry.reason;
      }
      continue;
    }

    onProviderAttempt?.(provider);
    let primaryAttemptActive = true;
    const guardedPrimaryPartial = onPartial
      ? (partial: string) => {
          if (primaryAttemptActive) {
            onPartial(partial);
          }
        }
      : undefined;
    try {
      const text = await withTimeout(
        executeProvider({
          provider,
          messages,
          systemPrompt,
          imageDataUrl,
          onPartial: guardedPrimaryPartial,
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
      primaryAttemptActive = false;
      let finalError: unknown = error;
      // If the chosen model was removed/deprecated, try once with the provider's safe default model
      const defaultModel = getDefaultLlmModel(provider.id);
      if (
        isModelRemovedOrNotFoundError(error) &&
        provider.model.trim() !== defaultModel
      ) {
        const modelFallbackReason = `Modelo "${provider.model}" indisponível em ${provider.label} — usando padrão (${defaultModel})`;
        onProviderSwitch?.(modelFallbackReason, provider);
        let fallbackAttemptActive = true;
        const guardedFallbackPartial = onPartial
          ? (partial: string) => {
              if (fallbackAttemptActive) {
                onPartial(partial);
              }
            }
          : undefined;
        try {
          const fallbackProvider = { ...provider, model: defaultModel };
          const text = await withTimeout(
            executeProvider({
              provider: fallbackProvider,
              messages,
              systemPrompt,
              imageDataUrl,
              onPartial: guardedFallbackPartial,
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
          fallbackAttemptActive = false;
          finalError = fallbackErr;
        }
      }

      const errorKind = classifyProviderError(finalError);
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
    candidateProviders.map((p) => p.id),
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
