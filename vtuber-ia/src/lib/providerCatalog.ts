import {
  getVoiceEngineVoiceList,
  resolveOpenAICompatibleEndpoint,
} from '@aituber-onair/core';
import { sanitizeErrorSecrets } from './errorMessages';
import {
  groupKokoroVoices,
  parseKokoroVoicesResponse,
  resolveKokoroVoicesUrl,
} from './kokoroVoices';
import { GEMINI_PREDEFINED_VOICES } from './personalityStorage';
import {
  getDefaultLlmModel,
  getDefaultTtsModel,
  type LlmFallbackProviderConfig,
  type LlmFallbackProviderId,
  type TtsFallbackProviderConfig,
  type TtsFallbackProviderId,
} from './providerFallback';

export const CUSTOM_OPTION_VALUE = '__custom__';

export interface SelectOptionItem {
  id: string;
  label: string;
  isPtBr?: boolean;
  group?: string;
}

export interface CatalogFetchResult {
  options: SelectOptionItem[];
  source: 'live' | 'fallback';
  warning?: string;
}

/**
 * Verified suggested LLM models from official provider documentation (16/12/2026).
 */
export const SUGGESTED_LLM_MODELS: Record<
  LlmFallbackProviderId,
  ReadonlyArray<SelectOptionItem>
> = {
  gemini: [
    { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite (padrão rápido)' },
    { id: 'gemini-3.5-flash', label: 'gemini-3.5-flash' },
    { id: 'gemini-2.5-flash-lite', label: 'gemini-2.5-flash-lite' },
    { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' },
    { id: 'gemini-2.5-pro', label: 'gemini-2.5-pro' },
  ],
  groq: [
    { id: 'llama-3.1-8b-instant', label: 'llama-3.1-8b-instant (padrão produção)' },
    { id: 'llama-3.3-70b-versatile', label: 'llama-3.3-70b-versatile (produção)' },
    { id: 'openai/gpt-oss-20b', label: 'openai/gpt-oss-20b' },
    { id: 'openai/gpt-oss-120b', label: 'openai/gpt-oss-120b' },
    { id: 'qwen/qwen3.8-27b', label: 'qwen/qwen3.8-27b' },
  ],
  openrouter: [
    { id: 'openrouter/free', label: 'openrouter/free (roteador automático grátis)' },
    { id: 'google/gemma-4-31b-it:free', label: 'google/gemma-4-31b-it:free' },
    { id: 'openai/gpt-oss-20b:free', label: 'openai/gpt-oss-20b:free' },
    { id: 'z-ai/glm-4.5-air:free', label: 'z-ai/glm-4.5-air:free' },
  ],
  cerebras: [
    { id: 'qwen-3.8-27b', label: 'qwen-3.8-27b (padrão Shared Inference)' },
    { id: 'gpt-oss-120b', label: 'gpt-oss-120b (Shared Inference)' },
  ],
  mistral: [
    { id: 'mistral-small-latest', label: 'mistral-small-latest (padrão)' },
    { id: 'ministral-8b-2512', label: 'ministral-8b-2512' },
    { id: 'ministral-3b-2512', label: 'ministral-3b-2512' },
    { id: 'mistral-large-latest', label: 'mistral-large-latest' },
  ],
  anthropic: [
    { id: 'claude-3-5-haiku-latest', label: 'claude-3-5-haiku-latest (rápido e econômico)' },
    { id: 'claude-sonnet-4-20250514', label: 'claude-sonnet-4-20250514 (alta qualidade)' },
    { id: 'claude-3-7-sonnet-latest', label: 'claude-3-7-sonnet-latest' },
  ],
  openai: [
    { id: 'gpt-4o-mini', label: 'gpt-4o-mini (econômico e multimodal)' },
    { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
    { id: 'gpt-4o', label: 'gpt-4o (alta qualidade)' },
  ],
  xai: [
    { id: 'grok-3-mini', label: 'grok-3-mini (econômico)' },
    { id: 'grok-3', label: 'grok-3' },
    { id: 'grok-4', label: 'grok-4 (multimodal)' },
    { id: 'grok-2-vision-1212', label: 'grok-2-vision-1212 (visão)' },
  ],
  deepseek: [
    { id: 'deepseek-chat', label: 'deepseek-chat (padrão econômico)' },
    { id: 'deepseek-reasoner', label: 'deepseek-reasoner' },
  ],
  'openai-compatible': [
    { id: 'local-model', label: 'local-model (padrão)' },
    { id: 'llama3.2', label: 'llama3.2 (Ollama)' },
    { id: 'qwen2.5:7b', label: 'qwen2.5:7b (Ollama)' },
    { id: 'gemma3:4b', label: 'gemma3:4b (Ollama)' },
  ],
};

/**
 * Verified suggested TTS models from official documentation (16/12/2026).
 */
export const SUGGESTED_TTS_MODELS: Record<
  TtsFallbackProviderId,
  ReadonlyArray<SelectOptionItem>
> = {
  geminiTts: [
    { id: 'gemini-3.8-flash-lite-tts', label: 'gemini-3.8-flash-lite-tts (padrão)' },
    { id: 'gemini-3.8-flash-tts', label: 'gemini-3.8-flash-tts' },
    { id: 'gemini-2.5-flash-preview-tts', label: 'gemini-2.5-flash-preview-tts' },
    { id: 'gemini-2.5-pro-preview-tts', label: 'gemini-2.5-pro-preview-tts' },
  ],
  azureSpeech: [
    { id: 'neural', label: 'Azure Neural Voices (Tier F0 — padrão)' },
  ],
  cartesia: [
    { id: 'sonic-3.6', label: 'sonic-3.6 (padrão, multilíngue pt)' },
    { id: 'sonic-3.5', label: 'sonic-3.5' },
  ],
  elevenLabs: [
    { id: 'eleven_flash_v2_5', label: 'eleven_flash_v2_5 (padrão, baixa latência)' },
    { id: 'eleven_multilingual_v2', label: 'eleven_multilingual_v2 (alta fidelidade)' },
    { id: 'eleven_v3', label: 'eleven_v3' },
  ],
  inworld: [
    { id: 'inworld-tts-2-flash', label: 'inworld-tts-2-flash (padrão, rápido)' },
    { id: 'inworld-tts-2', label: 'inworld-tts-2 (alta fidelidade)' },
  ],
  kokoro: [
    { id: 'kokoro', label: 'kokoro (padrão local)' },
  ],
};

/**
 * Verified suggested TTS voices, with Brazilian Portuguese (pt-BR) always listed first (16/12/2026).
 */
export const SUGGESTED_TTS_VOICES: Record<
  TtsFallbackProviderId,
  ReadonlyArray<SelectOptionItem>
> = {
  geminiTts: GEMINI_PREDEFINED_VOICES.map((voice) => ({
    id: voice,
    label: `${voice} (suporta pt-BR)`,
    isPtBr: true,
    group: 'Português (BR) / Multilíngue',
  })),
  azureSpeech: [
    { id: 'pt-BR-FranciscaNeural', label: 'Francisca (pt-BR, feminina — padrão)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-ThalitaMultilingualNeural', label: 'Thalita Multilíngue (pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-GiovannaNeural', label: 'Giovanna (pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-BrendaNeural', label: 'Brenda (pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-LeticiaNeural', label: 'Letícia (pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-YaraNeural', label: 'Yara (pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-AntonioNeural', label: 'Antônio (pt-BR, masculina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pt-BR-FabioNeural', label: 'Fábio (pt-BR, masculina)', isPtBr: true, group: 'Português (BR)' },
  ],
  cartesia: [
    { id: '5063f45b-d9e0-4095-b056-8f3ee055d411', label: 'Voz multilíngue pt-BR (clique em Atualizar com sua chave para listar)', isPtBr: true, group: 'Português (BR)' },
  ],
  elevenLabs: [
    { id: '21m00Tcm4TlvDq8ikWAM', label: 'Rachel (multilíngue pt-BR — padrão)', isPtBr: true, group: 'Português (BR) / Multilíngue' },
    { id: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah (multilíngue pt-BR)', isPtBr: true, group: 'Português (BR) / Multilíngue' },
    { id: 'pNInz6obpgDQGcFmaJgB', label: 'Adam (multilíngue pt-BR)', isPtBr: true, group: 'Português (BR) / Multilíngue' },
  ],
  inworld: [
    { id: 'Davi', label: 'Davi (pt-BR — padrão)', isPtBr: true, group: 'Português (BR)' },
    { id: 'Caio', label: 'Caio (pt-BR)', isPtBr: true, group: 'Português (BR)' },
  ],
  kokoro: [
    { id: 'pf_dora', label: 'Dora (pf_dora — pt-BR, feminina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pm_alex', label: 'Alex (pm_alex — pt-BR, masculina)', isPtBr: true, group: 'Português (BR)' },
    { id: 'pm_santa', label: 'Santa (pm_santa — pt-BR, masculina)', isPtBr: true, group: 'Português (BR)' },
  ],
};

function isPortugueseVoiceText(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('pt-br') ||
    lower.includes('pt_br') ||
    lower.includes('portuguese') ||
    lower.includes('português') ||
    lower.includes('brazil') ||
    lower.includes('brasil') ||
    /\bpt\b/.test(lower)
  );
}

export function sortVoicesPtBrFirst(
  voices: SelectOptionItem[],
): SelectOptionItem[] {
  return [...voices].sort((a, b) => {
    const aPt = a.isPtBr ? 0 : 1;
    const bPt = b.isPtBr ? 0 : 1;
    if (aPt !== bPt) return aPt - bPt;
    return a.label.localeCompare(b.label, 'pt-BR');
  });
}

function resolveModelsEndpoint(provider: LlmFallbackProviderConfig): string {
  if (provider.id === 'groq') return 'https://api.groq.com/openai/v1/models';
  if (provider.id === 'cerebras') return 'https://api.cerebras.ai/v1/models';
  if (provider.id === 'mistral') return 'https://api.mistral.ai/v1/models';
  if (provider.id === 'openrouter') return 'https://openrouter.ai/api/v1/models';
  if (provider.id === 'openai') return 'https://api.openai.com/v1/models';
  if (provider.id === 'xai') return 'https://api.x.ai/v1/models';
  if (provider.id === 'deepseek') return 'https://api.deepseek.com/v1/models';

  const raw = provider.endpoint?.trim() || 'http://localhost:11434/v1/chat/completions';
  try {
    return resolveOpenAICompatibleEndpoint(raw).modelsUrl;
  } catch {
    return raw.replace(/\/chat\/completions\/?$/, '/models');
  }
}

export async function fetchLlmProviderModels(
  provider: LlmFallbackProviderConfig,
): Promise<CatalogFetchResult> {
  const fallback = [...SUGGESTED_LLM_MODELS[provider.id]];
  const apiKey = provider.apiKey.trim();

  if (provider.id === 'anthropic') {
    return { options: fallback, source: 'fallback' };
  }

  if (provider.id !== 'openai-compatible' && !apiKey) {
    return { options: fallback, source: 'fallback' };
  }

  try {
    if (provider.id === 'gemini') {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models';
      const response = await fetch(url, {
        headers: { 'x-goog-api-key': apiKey },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const items: SelectOptionItem[] = (data.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => {
          const id = (m.name || '').replace(/^models\//, '');
          return {
            id,
            label: m.displayName ? `${id} — ${m.displayName}` : id,
          };
        })
        .filter((m) => Boolean(m.id));
      if (items.length === 0) {
        return { options: fallback, source: 'fallback' };
      }
      return { options: items, source: 'live' };
    }

    const url = resolveModelsEndpoint(provider);
    const headers: Record<string, string> = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      data?: Array<{ id?: string; name?: string }>;
    };
    let items: SelectOptionItem[] = (data.data ?? [])
      .map((m) => ({
        id: m.id?.trim() || '',
        label: m.name && m.name !== m.id ? `${m.id} — ${m.name}` : m.id?.trim() || '',
      }))
      .filter((m) => Boolean(m.id));

    if (provider.id === 'openrouter') {
      // Prioritize free models and openrouter/free at the top
      const freeItems = items.filter(
        (m) => m.id === 'openrouter/free' || m.id.endsWith(':free'),
      );
      const otherItems = items.filter(
        (m) => m.id !== 'openrouter/free' && !m.id.endsWith(':free'),
      );
      items = [
        ...(freeItems.some((m) => m.id === 'openrouter/free')
          ? []
          : [{ id: 'openrouter/free', label: 'openrouter/free (roteador automático grátis)' }]),
        ...freeItems,
        ...otherItems.slice(0, 60),
      ];
    }

    if (items.length === 0) {
      return { options: fallback, source: 'fallback' };
    }
    return { options: items, source: 'live' };
  } catch (error) {
    const detail = sanitizeErrorSecrets(
      error instanceof Error ? error.message : String(error),
    );
    return {
      options: fallback,
      source: 'fallback',
      warning: `Não foi possível listar modelos ao vivo (${detail}). Exibindo lista sugerida.`,
    };
  }
}

export async function fetchTtsProviderVoices(
  provider: TtsFallbackProviderConfig,
  _geminiApiKey = '',
): Promise<CatalogFetchResult> {
  const fallback = [...SUGGESTED_TTS_VOICES[provider.id]];

  if (provider.id === 'geminiTts') {
    return { options: fallback, source: 'fallback' };
  }

  if (provider.id === 'kokoro') {
    try {
      const url = resolveKokoroVoicesUrl(provider.endpoint);
      const headers: Record<string, string> = {};
      if (provider.apiKey.trim()) {
        headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
      }
      const response = await fetch(url, { headers });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as unknown;
      const ids = parseKokoroVoicesResponse(payload);
      if (ids.length === 0) {
        return { options: fallback, source: 'fallback' };
      }
      const groups = groupKokoroVoices(ids);
      const items: SelectOptionItem[] = groups.flatMap((g) =>
        g.voices.map((v) => ({
          id: v.id,
          label: v.label,
          isPtBr: v.isPortuguese,
          group: v.group,
        })),
      );
      return {
        options: sortVoicesPtBrFirst(items),
        source: 'live',
      };
    } catch {
      return {
        options: fallback,
        source: 'fallback',
        warning:
          'Kokoro local offline ou inacessível. Exibindo vozes pt-BR padrão.',
      };
    }
  }

  const apiKey = provider.apiKey.trim();
  if (!apiKey) {
    return { options: fallback, source: 'fallback' };
  }

  try {
    if (provider.id === 'azureSpeech') {
      const rawRegion = provider.region?.trim() || 'brazilsouth';
      const region = /^[a-z0-9-]+$/i.test(rawRegion) ? rawRegion : 'brazilsouth';
      const url = `https://${region}.tts.speech.microsoft.com/cognitiveservices/voices/list`;
      const response = await fetch(url, {
        headers: { 'Ocp-Apim-Subscription-Key': apiKey },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as Array<{
        ShortName?: string;
        LocalName?: string;
        Locale?: string;
        Gender?: string;
      }>;
      const items: SelectOptionItem[] = data
        .filter((v) => Boolean(v.ShortName))
        .map((v) => {
          const locale = v.Locale || '';
          const isPtBr = locale.toLowerCase() === 'pt-br';
          return {
            id: v.ShortName!,
            label: `${v.LocalName || v.ShortName} (${locale}${v.Gender ? `, ${v.Gender}` : ''})`,
            isPtBr,
            group: isPtBr ? 'Português (BR)' : 'Outros idiomas',
          };
        });
      const ptBrOnly = items.filter((v) => v.isPtBr);
      const others = items.filter((v) => !v.isPtBr).slice(0, 40);
      return {
        options: [...ptBrOnly, ...others],
        source: 'live',
      };
    }

    if (provider.id === 'inworld') {
      const voices = await getVoiceEngineVoiceList('inworld', {
        apiKey,
        voiceListApiUrl: '/api/inworld/tts/v1/voices',
      });
      const mapped: SelectOptionItem[] = voices.map((v) => {
        const meta = JSON.stringify(v.metadata ?? {});
        const isPtBr = isPortugueseVoiceText(`${v.id} ${v.label} ${meta}`);
        return {
          id: v.id,
          label: isPtBr ? `${v.label} (pt-BR)` : v.label,
          isPtBr,
          group: isPtBr ? 'Português (BR)' : 'Outros idiomas',
        };
      });
      return {
        options: mapped.length > 0 ? sortVoicesPtBrFirst(mapped) : fallback,
        source: mapped.length > 0 ? 'live' : 'fallback',
      };
    }

    if (provider.id === 'cartesia') {
      const voices = await getVoiceEngineVoiceList('cartesia', {
        apiKey,
        voiceListApiUrl: '/api/cartesia/voices',
      });
      const mapped: SelectOptionItem[] = voices.map((v) => {
        const meta = JSON.stringify(v.metadata ?? {});
        const isPtBr = isPortugueseVoiceText(`${v.id} ${v.label} ${meta}`);
        return {
          id: v.id,
          label: isPtBr ? `${v.label} (pt)` : v.label,
          isPtBr,
          group: isPtBr ? 'Português (BR)' : 'Outros idiomas',
        };
      });
      return {
        options: mapped.length > 0 ? sortVoicesPtBrFirst(mapped) : fallback,
        source: mapped.length > 0 ? 'live' : 'fallback',
      };
    }

    if (provider.id === 'elevenLabs') {
      const voices = await getVoiceEngineVoiceList('elevenLabs', {
        apiKey,
        voiceListApiUrl: '/api/elevenlabs/v1/voices',
      });
      const mapped: SelectOptionItem[] = voices.map((v) => {
        const meta = JSON.stringify(v.metadata ?? {});
        const isPtBr = isPortugueseVoiceText(`${v.id} ${v.label} ${meta}`);
        return {
          id: v.id,
          label: isPtBr ? `${v.label} (pt-BR)` : v.label,
          isPtBr,
          group: isPtBr ? 'Português (BR)' : 'Outros idiomas',
        };
      });
      return {
        options: mapped.length > 0 ? sortVoicesPtBrFirst(mapped) : fallback,
        source: mapped.length > 0 ? 'live' : 'fallback',
      };
    }

    return { options: fallback, source: 'fallback' };
  } catch (error) {
    const detail = sanitizeErrorSecrets(
      error instanceof Error ? error.message : String(error),
    );
    return {
      options: fallback,
      source: 'fallback',
      warning: `Não foi possível listar vozes ao vivo (${detail}). Exibindo lista sugerida.`,
    };
  }
}

/**
 * Checks if the selected model is present in a live list; if removed by the provider,
 * returns the safe verified default model and a clear Portuguese warning.
 */
export function resolveLiveModelOrDefault(
  kind: 'llm' | 'tts',
  providerId: string,
  currentModel: string,
  liveOptions: SelectOptionItem[],
): { model: string; warning: string | null } {
  const trimmed = currentModel.trim();
  if (liveOptions.length === 0) {
    return { model: trimmed, warning: null };
  }
  const exists = liveOptions.some((o) => o.id === trimmed);
  if (exists) {
    return { model: trimmed, warning: null };
  }
  const defaultModel =
    kind === 'llm'
      ? getDefaultLlmModel(providerId as LlmFallbackProviderId)
      : getDefaultTtsModel(providerId as TtsFallbackProviderId);
  const safeFallback = liveOptions.some((o) => o.id === defaultModel)
    ? defaultModel
    : liveOptions[0].id;
  return {
    model: safeFallback,
    warning: `O modelo "${trimmed || '(vazio)'}" não está mais disponível neste provedor. Usando o padrão "${safeFallback}".`,
  };
}
