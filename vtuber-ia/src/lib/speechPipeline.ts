import {
  CartesiaEngine,
  ElevenLabsEngine,
  GeminiTtsEngine,
  InworldEngine,
  OpenAiCompatibleEngine,
  VoiceEngineAdapter,
  resolveOpenAICompatibleSpeechEndpoint,
  type CartesiaLanguage,
  type InworldModel,
  type VoiceServiceOptions,
} from '@aituber-onair/core';
import type { TTSSettings } from '../types/settings';
import {
  DEFAULT_TTS_TIMEOUT_MS,
  classifyProviderError,
  computeCooldownUntil,
  formatSwitchReason,
  isProviderOnCooldown,
  isTtsProviderReady,
  withTimeout,
  type ProviderCooldownMap,
  type TtsFallbackProviderConfig,
  type TtsFallbackProviderId,
} from './providerFallback';
import { coalesceShortSpeechChunks } from './audioProsody';
import { sanitizeErrorSecrets } from './errorMessages';
import { extractEmotionAndCleanText } from './emotionParser';
import { splitIntoSentences } from './sentenceSplitter';

export interface SpeechChunkMeta {
  text?: string;
  sentenceIndex?: number;
  hasMore?: boolean;
}

export interface VoicePlaybackStatus {
  activeSource: 'gemini' | 'kokoro' | 'other' | 'none';
  activeProviderId?: TtsFallbackProviderId | 'other' | 'none';
  activeProviderLabel?: string;
  fallbackReason: string | null;
}

export type TtsProviderSynthesizer = (params: {
  provider: TtsFallbackProviderConfig;
  text: string;
  tts: TTSSettings;
  geminiApiKey: string;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
}) => Promise<ArrayBuffer>;

export interface SpeakWithFallbackParams {
  text: string;
  emotion?: string;
  tts: TTSSettings;
  geminiApiKey: string;
  fallbackVoiceOptions: VoiceServiceOptions;
  onAudioPlay: (buffer: ArrayBuffer, meta?: SpeechChunkMeta) => Promise<void>;
  onAudioPreload?: (buffer: ArrayBuffer) => void;
  onStatusChange?: (status: VoicePlaybackStatus) => void;
  onGeminiTtsCall?: () => void;
  onKokoroCall?: () => void;
  onProviderCall?: (providerId: TtsFallbackProviderId) => void;
  cooldowns?: ProviderCooldownMap;
  onCooldownsChange?: (cooldowns: ProviderCooldownMap) => void;
  timeoutMs?: number;
  nowMs?: number;
  synthesizeProvider?: TtsProviderSynthesizer;
  isCancelled?: () => boolean;
}

export function resolveGeminiSpeaker(tts: TTSSettings): string {
  const customId = tts.geminiTtsCustomVoiceId?.trim();
  if (customId) return customId;
  return tts.speaker.trim() || 'Zephyr';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function fetchAzureSpeechAudio(params: {
  text: string;
  apiKey: string;
  region: string;
  voice: string;
}): Promise<ArrayBuffer> {
  const rawRegion = params.region.trim() || 'brazilsouth';
  const region = /^[a-z0-9-]+$/i.test(rawRegion) ? rawRegion : 'brazilsouth';
  const voice = params.voice.trim() || 'pt-BR-FranciscaNeural';
  const url = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const ssml = `<speak version='1.0' xml:lang='pt-BR'><voice xml:lang='pt-BR' name='${escapeXml(voice)}'>${escapeXml(params.text)}</voice></speak>`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': params.apiKey.trim(),
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
    },
    body: ssml,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Azure Speech HTTP ${response.status}${detail ? `: ${detail.slice(0, 120)}` : ''}`,
    );
  }

  return response.arrayBuffer();
}

function createGeminiEngine(
  tts: TTSSettings,
  provider?: TtsFallbackProviderConfig,
): GeminiTtsEngine {
  const engine = new GeminiTtsEngine();
  const model = provider?.model?.trim() || tts.geminiTtsModel?.trim();
  if (model) {
    engine.setModel(model);
  }
  if (tts.geminiTtsLanguageCode?.trim()) {
    engine.setLanguageCode(tts.geminiTtsLanguageCode.trim());
  }
  if (tts.geminiTtsPrompt?.trim()) {
    engine.setPrompt(tts.geminiTtsPrompt.trim());
  }
  return engine;
}

export function createKokoroEngine(
  tts: TTSSettings,
  provider?: TtsFallbackProviderConfig,
): OpenAiCompatibleEngine {
  const engine = new OpenAiCompatibleEngine();
  const fallback = tts.kokoroFallback;
  const rawUrl =
    provider?.endpoint?.trim() ||
    fallback.apiUrl.trim() ||
    'http://localhost:8880/v1';
  try {
    engine.setApiEndpoint(resolveOpenAICompatibleSpeechEndpoint(rawUrl).speechUrl);
  } catch {
    engine.setApiEndpoint(rawUrl);
  }
  engine.setModel(provider?.model?.trim() || fallback.model.trim() || 'kokoro');
  const speed = Number.parseFloat(fallback.speed || '1');
  if (Number.isFinite(speed) && speed > 0) {
    engine.setSpeed(speed);
  }
  return engine;
}

function createInworldEngine(provider: TtsFallbackProviderConfig): InworldEngine {
  const engine = new InworldEngine();
  if (provider.endpoint?.trim()) {
    engine.setApiEndpoint(provider.endpoint.trim());
  }
  engine.setModel((provider.model?.trim() || 'inworld-tts-2-flash') as InworldModel);
  engine.setLanguage('pt-BR');
  engine.setAudioEncoding('MP3');
  return engine;
}

function createCartesiaEngine(
  provider: TtsFallbackProviderConfig,
): CartesiaEngine {
  const engine = new CartesiaEngine();
  if (provider.endpoint?.trim()) {
    engine.setApiEndpoint(provider.endpoint.trim());
  }
  engine.setModel(provider.model?.trim() || 'sonic-3.6');
  engine.setLanguage('pt' as CartesiaLanguage);
  engine.setOutputContainer('mp3');
  return engine;
}

function createElevenLabsEngine(
  provider: TtsFallbackProviderConfig,
): ElevenLabsEngine {
  const engine = new ElevenLabsEngine();
  if (provider.endpoint?.trim()) {
    engine.setApiEndpoint(provider.endpoint.trim());
  }
  engine.setModel(provider.model?.trim() || 'eleven_flash_v2_5');
  engine.setOutputFormat('mp3_44100_128');
  engine.setLanguageCode('pt');
  return engine;
}

export const defaultSynthesizeTtsProvider: TtsProviderSynthesizer = async ({
  provider,
  text,
  tts,
  geminiApiKey,
  onStatusChange,
}) => {
  const cleanText = extractEmotionAndCleanText(text).cleanText;
  if (!cleanText) {
    return new ArrayBuffer(0);
  }
  switch (provider.id) {
    case 'geminiTts': {
      const engine = createGeminiEngine(tts, provider);
      const speaker =
        tts.geminiTtsCustomVoiceId?.trim() ||
        provider.voice.trim() ||
        resolveGeminiSpeaker(tts);
      const key = provider.apiKey.trim() || geminiApiKey.trim();
      return engine.fetchAudio({ message: cleanText, style: 'talk' }, speaker, key);
    }
    case 'inworld': {
      const engine = createInworldEngine(provider);
      const speaker = provider.voice.trim() || 'Davi';
      return engine.fetchAudio(
        { message: cleanText, style: 'talk' },
        speaker,
        provider.apiKey.trim(),
      );
    }
    case 'cartesia': {
      const engine = createCartesiaEngine(provider);
      return engine.fetchAudio(
        { message: cleanText, style: 'talk' },
        provider.voice.trim(),
        provider.apiKey.trim(),
      );
    }
    case 'elevenLabs': {
      const engine = createElevenLabsEngine(provider);
      const speaker = provider.voice.trim() || '21m00Tcm4TlvDq8ikWAM';
      return engine.fetchAudio(
        { message: cleanText, style: 'talk' },
        speaker,
        provider.apiKey.trim(),
      );
    }
    case 'azureSpeech': {
      return fetchAzureSpeechAudio({
        text: cleanText,
        apiKey: provider.apiKey.trim(),
        region: provider.region?.trim() || 'brazilsouth',
        voice: provider.voice.trim() || 'pt-BR-FranciscaNeural',
      });
    }
    case 'kokoro': {
      const kokoroEngine = createKokoroEngine(tts, provider);
      const kokoroVoice =
        tts.kokoroFallback.voice.trim() || provider.voice.trim() || 'pf_dora';
      const kokoroApiKey =
        provider.apiKey.trim() || tts.kokoroFallback.apiKey?.trim() || '';
      try {
        return await kokoroEngine.fetchAudio(
          { message: cleanText, style: 'talk' },
          kokoroVoice,
          kokoroApiKey,
        );
      } catch (kokoroError) {
        if (kokoroVoice !== 'pf_dora') {
          const defaultVoiceReason = `Voz "${kokoroVoice}" indisponível no Kokoro — usando padrão (pf_dora).`;
          console.warn(
            defaultVoiceReason,
            sanitizeErrorSecrets(
              kokoroError instanceof Error
                ? kokoroError.message
                : String(kokoroError),
            ),
          );
          onStatusChange?.({
            activeSource: 'kokoro',
            activeProviderId: 'kokoro',
            activeProviderLabel: provider.label,
            fallbackReason: defaultVoiceReason,
          });
          return kokoroEngine.fetchAudio(
            { message: cleanText, style: 'talk' },
            'pf_dora',
            kokoroApiKey,
          );
        }
        throw kokoroError;
      }
    }
  }
};

function resolveOrderedTtsProviders(tts: TTSSettings): TtsFallbackProviderConfig[] {
  if (Array.isArray(tts.fallbackProviders) && tts.fallbackProviders.length > 0) {
    const nonKokoro = tts.fallbackProviders.filter((p) => p.id !== 'kokoro');
    const kokoro = tts.fallbackProviders.find((p) => p.id === 'kokoro');
    return kokoro ? [...nonKokoro, { ...kokoro, lockedLast: true }] : nonKokoro;
  }

  // Legacy fallback chain (Gemini TTS -> Kokoro)
  return [
    {
      id: 'geminiTts',
      label: 'Gemini TTS',
      enabled: tts.geminiTtsEnabled,
      apiKey: '',
      voice: resolveGeminiSpeaker(tts),
      model: tts.geminiTtsModel,
    },
    {
      id: 'kokoro',
      label: 'Kokoro local (reserva final)',
      enabled: tts.kokoroFallback.enabled,
      apiKey: tts.kokoroFallback.apiKey || '',
      voice: tts.kokoroFallback.voice || 'pf_dora',
      model: tts.kokoroFallback.model || 'kokoro',
      endpoint: tts.kokoroFallback.apiUrl || 'http://localhost:8880/v1',
      lockedLast: true,
    },
  ];
}

function mapProviderToLegacySource(
  providerId: TtsFallbackProviderId,
): 'gemini' | 'kokoro' | 'other' {
  if (providerId === 'geminiTts') return 'gemini';
  if (providerId === 'kokoro') return 'kokoro';
  return 'other';
}

/**
 * Speaks a response using the ordered TTS fallback list (Gemini TTS -> configured cloud backups -> Kokoro local always last),
 * with sentence splitting or single audio, cooldown on 429/5xx/timeout/network errors, and zero retry loops.
 */
export async function speakResponseWithFallback({
  text,
  emotion,
  tts,
  geminiApiKey,
  fallbackVoiceOptions,
  onAudioPlay,
  onAudioPreload,
  onStatusChange,
  onGeminiTtsCall,
  onKokoroCall,
  onProviderCall,
  cooldowns = {},
  onCooldownsChange,
  timeoutMs = DEFAULT_TTS_TIMEOUT_MS,
  nowMs = Date.now(),
  synthesizeProvider = defaultSynthesizeTtsProvider,
  isCancelled,
}: SpeakWithFallbackParams): Promise<void> {
  const trimmed = extractEmotionAndCleanText(text).cleanText;
  if (!trimmed) return;

  if (tts.engine === 'none') {
    onStatusChange?.({
      activeSource: 'none',
      activeProviderId: 'none',
      activeProviderLabel: 'Desativada',
      fallbackReason: null,
    });
    return;
  }

  // Non-Gemini engines without fallback list delegate directly to VoiceEngineAdapter from @aituber-onair/core
  if (
    tts.engine !== 'geminiTts' &&
    (!Array.isArray(tts.fallbackProviders) || tts.fallbackProviders.length === 0)
  ) {
    onStatusChange?.({
      activeSource: 'other',
      activeProviderId: 'other',
      activeProviderLabel: tts.engine,
      fallbackReason: null,
    });
    const adapter = new VoiceEngineAdapter(fallbackVoiceOptions);
    await adapter.speak(emotion ? { emotion, text: trimmed } : { text: trimmed }, {
      enableAnimation: true,
    });
    return;
  }

  const rawChunks =
    tts.speechChunkMode === 'sentence' ? splitIntoSentences(trimmed) : [trimmed];
  const chunks =
    tts.speechChunkMode === 'sentence'
      ? coalesceShortSpeechChunks(rawChunks, 8, 160)
      : rawChunks;
  if (chunks.length === 0) return;

  const orderedProviders = resolveOrderedTtsProviders(tts);
  const workingCooldowns: ProviderCooldownMap = { ...cooldowns };
  const skippedForThisResponse = new Set<TtsFallbackProviderId>();
  let fallbackReason: string | null = null;

  // Preserve clear initial reason when Gemini TTS is disabled or missing key
  const geminiEntry = orderedProviders.find((p) => p.id === 'geminiTts');
  if (geminiEntry && !geminiEntry.enabled) {
    fallbackReason = 'Gemini TTS desligado manualmente';
  } else if (
    geminiEntry &&
    geminiEntry.enabled &&
    !geminiEntry.apiKey.trim() &&
    !geminiApiKey.trim()
  ) {
    fallbackReason = 'Chave de API do Gemini não configurada';
  }

  const synthesizeChunk = async (
    chunkText: string,
  ): Promise<{ buffer: ArrayBuffer; providerId: TtsFallbackProviderId } | null> => {
    if (isCancelled?.()) return null;

    let lastError: unknown = null;

    for (const provider of orderedProviders) {
      if (isCancelled?.()) return null;
      if (skippedForThisResponse.has(provider.id)) continue;
      if (!isTtsProviderReady(provider, geminiApiKey)) continue;

      // Never put Kokoro on cooldown blocking last resort; cloud providers respect cooldown
      if (
        provider.id !== 'kokoro' &&
        isProviderOnCooldown(workingCooldowns, provider.id, nowMs)
      ) {
        const entry = workingCooldowns[provider.id];
        if (entry && !fallbackReason) {
          fallbackReason = entry.reason;
        }
        continue;
      }

      try {
        if (provider.id === 'geminiTts') {
          onGeminiTtsCall?.();
        } else if (provider.id === 'kokoro') {
          onKokoroCall?.();
        }
        onProviderCall?.(provider.id);

        const isLocal = provider.id === 'kokoro';
        let synthOverrideReason: string | null = null;
        const wrappedStatusChange = (status: VoicePlaybackStatus) => {
          if (status.fallbackReason) {
            synthOverrideReason = status.fallbackReason;
          }
          onStatusChange?.(status);
        };
        const synthPromise = synthesizeProvider({
          provider,
          text: chunkText,
          tts,
          geminiApiKey,
          onStatusChange: wrappedStatusChange,
        });
        const buffer = isLocal
          ? await synthPromise
          : await withTimeout(synthPromise, timeoutMs, provider.label);

        onStatusChange?.({
          activeSource: mapProviderToLegacySource(provider.id),
          activeProviderId: provider.id,
          activeProviderLabel: provider.label,
          fallbackReason:
            synthOverrideReason ??
            (provider.id === orderedProviders[0]?.id ? null : fallbackReason),
        });
        return { buffer, providerId: provider.id };
      } catch (error) {
        lastError = error;
        skippedForThisResponse.add(provider.id);

        if (provider.id !== 'kokoro') {
          const errorKind = classifyProviderError(error);
          const reason = formatSwitchReason(provider.label, errorKind);
          const until = computeCooldownUntil(provider.id, errorKind, nowMs);
          workingCooldowns[provider.id] = {
            until,
            reason,
            errorKind,
            exhaustedAt: nowMs,
          };
          fallbackReason = reason;
          onCooldownsChange?.({ ...workingCooldowns });
          console.warn(
            `${provider.label} falhou, tentando próximo provedor de voz:`,
            sanitizeErrorSecrets(
              error instanceof Error ? error.message : String(error),
            ),
          );
        } else {
          console.warn(
            'Kokoro (reserva final) falhou:',
            sanitizeErrorSecrets(
              error instanceof Error ? error.message : String(error),
            ),
          );
        }
      }
    }

    onStatusChange?.({
      activeSource: 'none',
      activeProviderId: 'none',
      activeProviderLabel: 'Indisponível',
      fallbackReason:
        fallbackReason || 'Nenhum provedor de voz disponível no momento.',
    });
    throw lastError instanceof Error
      ? lastError
      : new Error(
          fallbackReason || 'Nenhum provedor de voz disponível no momento.',
        );
  };

  // Sequential ordered playback with 1-sentence lookahead prefetch + early audio pre-decoding
  let pendingPromise: Promise<{
    buffer: ArrayBuffer;
    providerId: TtsFallbackProviderId;
  } | null> | null = synthesizeChunk(chunks[0]);

  for (let i = 0; i < chunks.length; i += 1) {
    if (isCancelled?.()) return;
    const current = pendingPromise ? await pendingPromise : null;
    if (!current || isCancelled?.()) return;

    const hasMore = i + 1 < chunks.length;
    if (hasMore) {
      pendingPromise = synthesizeChunk(chunks[i + 1]).then((nextRes) => {
        if (nextRes && nextRes.buffer.byteLength > 0 && !isCancelled?.()) {
          onAudioPreload?.(nextRes.buffer);
        }
        return nextRes;
      });
    } else {
      pendingPromise = null;
    }

    await onAudioPlay(current.buffer, {
      text: chunks[i],
      sentenceIndex: i,
      hasMore,
    });
  }
}

export interface StreamingSpeechSession {
  enqueueSentence: (sentence: string) => void;
  finish: () => Promise<void>;
  cancel: () => void;
  hasEnqueued: () => boolean;
}

export type CreateStreamingSpeechSessionParams = Omit<
  SpeakWithFallbackParams,
  'text'
>;

/**
 * Creates a streaming TTS session that accepts sentences incrementally from LLM `onPartial`,
 * synthesizes with 1-sentence lookahead prefetch, plays audio strictly in order, and supports
 * immediate cancellation (e.g. when output moderation blocks a sentence or the final text).
 */
export function createStreamingSpeechSession({
  emotion,
  tts,
  geminiApiKey,
  fallbackVoiceOptions,
  onAudioPlay,
  onAudioPreload,
  onStatusChange,
  onGeminiTtsCall,
  onKokoroCall,
  onProviderCall,
  cooldowns = {},
  onCooldownsChange,
  timeoutMs = DEFAULT_TTS_TIMEOUT_MS,
  nowMs = Date.now(),
  synthesizeProvider = defaultSynthesizeTtsProvider,
  isCancelled,
}: CreateStreamingSpeechSessionParams): StreamingSpeechSession {
  let locallyCancelled = false;
  let finished = false;
  let enqueuedCount = 0;
  let playbackRunning = false;
  let firstError: unknown = null;

  const isAborted = () => locallyCancelled || Boolean(isCancelled?.());

  const orderedProviders = resolveOrderedTtsProviders(tts);
  const workingCooldowns: ProviderCooldownMap = { ...cooldowns };
  const skippedForThisResponse = new Set<TtsFallbackProviderId>();
  let fallbackReason: string | null = null;

  const geminiEntry = orderedProviders.find((p) => p.id === 'geminiTts');
  if (geminiEntry && !geminiEntry.enabled) {
    fallbackReason = 'Gemini TTS desligado manualmente';
  } else if (
    geminiEntry &&
    geminiEntry.enabled &&
    !geminiEntry.apiKey.trim() &&
    !geminiApiKey.trim()
  ) {
    fallbackReason = 'Chave de API do Gemini não configurada';
  }

  const synthesizeChunk = async (
    chunkText: string,
  ): Promise<{ buffer: ArrayBuffer; providerId: TtsFallbackProviderId } | null> => {
    if (isAborted()) return null;

    if (tts.engine === 'none') {
      onStatusChange?.({
        activeSource: 'none',
        activeProviderId: 'none',
        activeProviderLabel: 'Desativada',
        fallbackReason: null,
      });
      return null;
    }

    if (
      tts.engine !== 'geminiTts' &&
      (!Array.isArray(tts.fallbackProviders) || tts.fallbackProviders.length === 0)
    ) {
      onStatusChange?.({
        activeSource: 'other',
        activeProviderId: 'other',
        activeProviderLabel: tts.engine,
        fallbackReason: null,
      });
      const adapter = new VoiceEngineAdapter(fallbackVoiceOptions);
      await adapter.speak(
        emotion ? { emotion, text: chunkText } : { text: chunkText },
        { enableAnimation: true },
      );
      return null;
    }

    let lastError: unknown = null;

    for (const provider of orderedProviders) {
      if (isAborted()) return null;
      if (skippedForThisResponse.has(provider.id)) continue;
      if (!isTtsProviderReady(provider, geminiApiKey)) continue;

      if (
        provider.id !== 'kokoro' &&
        isProviderOnCooldown(workingCooldowns, provider.id, nowMs)
      ) {
        const entry = workingCooldowns[provider.id];
        if (entry && !fallbackReason) {
          fallbackReason = entry.reason;
        }
        continue;
      }

      try {
        if (provider.id === 'geminiTts') {
          onGeminiTtsCall?.();
        } else if (provider.id === 'kokoro') {
          onKokoroCall?.();
        }
        onProviderCall?.(provider.id);

        const isLocal = provider.id === 'kokoro';
        let synthOverrideReason: string | null = null;
        const wrappedStatusChange = (status: VoicePlaybackStatus) => {
          if (status.fallbackReason) {
            synthOverrideReason = status.fallbackReason;
          }
          onStatusChange?.(status);
        };
        const synthPromise = synthesizeProvider({
          provider,
          text: chunkText,
          tts,
          geminiApiKey,
          onStatusChange: wrappedStatusChange,
        });
        const buffer = isLocal
          ? await synthPromise
          : await withTimeout(synthPromise, timeoutMs, provider.label);

        if (isAborted()) return null;

        onStatusChange?.({
          activeSource: mapProviderToLegacySource(provider.id),
          activeProviderId: provider.id,
          activeProviderLabel: provider.label,
          fallbackReason:
            synthOverrideReason ??
            (provider.id === orderedProviders[0]?.id ? null : fallbackReason),
        });
        return { buffer, providerId: provider.id };
      } catch (error) {
        lastError = error;
        skippedForThisResponse.add(provider.id);

        if (provider.id !== 'kokoro') {
          const errorKind = classifyProviderError(error);
          const reason = formatSwitchReason(provider.label, errorKind);
          const until = computeCooldownUntil(provider.id, errorKind, nowMs);
          workingCooldowns[provider.id] = {
            until,
            reason,
            errorKind,
            exhaustedAt: nowMs,
          };
          fallbackReason = reason;
          onCooldownsChange?.({ ...workingCooldowns });
          console.warn(
            `${provider.label} falhou no streaming de voz, tentando próximo provedor:`,
            sanitizeErrorSecrets(
              error instanceof Error ? error.message : String(error),
            ),
          );
        } else {
          console.warn(
            'Kokoro (reserva final) falhou no streaming de voz:',
            sanitizeErrorSecrets(
              error instanceof Error ? error.message : String(error),
            ),
          );
        }
      }
    }

    onStatusChange?.({
      activeSource: 'none',
      activeProviderId: 'none',
      activeProviderLabel: 'Indisponível',
      fallbackReason:
        fallbackReason || 'Nenhum provedor de voz disponível no momento.',
    });
    throw lastError instanceof Error
      ? lastError
      : new Error(
          fallbackReason || 'Nenhum provedor de voz disponível no momento.',
        );
  };

  type SettledSynthResult =
    | {
        ok: true;
        value: {
          buffer: ArrayBuffer;
          providerId: TtsFallbackProviderId;
        } | null;
      }
    | { ok: false; error: unknown };

  interface QueueEntry {
    text: string;
    synthPromise: Promise<SettledSynthResult> | null;
  }

  const startPrefetch = (entry: QueueEntry) => {
    if (entry.synthPromise) return;
    entry.synthPromise = synthesizeChunk(entry.text).then(
      (value): SettledSynthResult => {
        if (value && value.buffer.byteLength > 0 && !isAborted()) {
          onAudioPreload?.(value.buffer);
        }
        return { ok: true, value };
      },
      (error): SettledSynthResult => ({ ok: false, error }),
    );
  };

  const queue: QueueEntry[] = [];
  let finishResolvers: Array<{
    resolve: () => void;
    reject: (err: unknown) => void;
  }> = [];

  const settleFinishers = () => {
    const pending = finishResolvers;
    finishResolvers = [];
    for (const item of pending) {
      if (firstError && !isAborted()) {
        item.reject(firstError);
      } else {
        item.resolve();
      }
    }
  };

  const ensurePrefetch = () => {
    if (isAborted()) return;
    // Prefetch up to the first 2 entries in queue (current + 1 lookahead)
    for (let i = 0; i < Math.min(queue.length, 2); i += 1) {
      startPrefetch(queue[i]);
    }
  };

  let playedIndex = 0;

  const pump = async () => {
    if (playbackRunning) return;
    playbackRunning = true;
    try {
      while (queue.length > 0 && !isAborted()) {
        ensurePrefetch();
        const current = queue[0];
        const settled = current.synthPromise
          ? await current.synthPromise
          : null;
        if (isAborted()) {
          queue.length = 0;
          break;
        }
        if (settled && !settled.ok) {
          throw settled.error;
        }
        const synthResult = settled ? settled.value : null;
        // Start prefetching next sentence before playing current audio
        if (queue.length > 1) {
          startPrefetch(queue[1]);
        }
        const hasMore = queue.length > 1 || !finished;
        if (synthResult && synthResult.buffer.byteLength > 0) {
          const sentenceIndex = playedIndex;
          playedIndex += 1;
          await onAudioPlay(synthResult.buffer, {
            text: current.text,
            sentenceIndex,
            hasMore,
          });
        }
        queue.shift();
      }
    } catch (error) {
      if (!firstError) {
        firstError = error;
      }
      queue.length = 0;
    } finally {
      playbackRunning = false;
      if (isAborted() || (finished && queue.length === 0)) {
        settleFinishers();
      } else if (queue.length > 0) {
        void pump();
      }
    }
  };

  return {
    enqueueSentence(sentence: string) {
      if (isAborted() || finished) return;
      const clean = extractEmotionAndCleanText(sentence).cleanText;
      if (!clean) return;
      enqueuedCount += 1;
      queue.push({ text: clean, synthPromise: null });
      ensurePrefetch();
      void pump();
    },

    finish(): Promise<void> {
      finished = true;
      if (isAborted() || (!playbackRunning && queue.length === 0)) {
        if (firstError && !isAborted()) {
          return Promise.reject(firstError);
        }
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        finishResolvers.push({ resolve, reject });
      });
    },

    cancel() {
      locallyCancelled = true;
      queue.length = 0;
      settleFinishers();
    },

    hasEnqueued() {
      return enqueuedCount > 0;
    },
  };
}
