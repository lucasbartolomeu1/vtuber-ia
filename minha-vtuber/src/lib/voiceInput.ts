import {
  type RealtimeTranscriptionSession,
  createRealtimeTranscriptionSession,
} from '@aituber-onair/transcription';

export const VOICE_INPUT_MODES = ['once', 'continuous'] as const;
export type VoiceInputMode = (typeof VOICE_INPUT_MODES)[number];

export const VOICE_INPUT_SERVICES = [
  'browser',
  'openai',
  'gemini',
  'local',
] as const;
export type VoiceInputService = (typeof VOICE_INPUT_SERVICES)[number];
export type CloudVoiceInputService = 'openai' | 'gemini';

export interface LocalVoiceInputSettings {
  baseUrl: string;
  model: string;
  apiKey: string;
}

export const DEFAULT_LOCAL_VOICE_INPUT: LocalVoiceInputSettings = {
  baseUrl: '',
  model: '',
  apiKey: '',
};

export const normalizeLocalVoiceInputSettings = (
  value: unknown,
): LocalVoiceInputSettings => {
  const saved = value as Partial<LocalVoiceInputSettings> | null | undefined;
  return {
    baseUrl: typeof saved?.baseUrl === 'string' ? saved.baseUrl : '',
    model: typeof saved?.model === 'string' ? saved.model : '',
    apiKey: typeof saved?.apiKey === 'string' ? saved.apiKey : '',
  };
};

/**
 * `connecting` covers the time between pressing the mic and the service
 * accepting audio. Cloud services need a network handshake first, so speech
 * during this phase is not transcribed.
 */
export type VoiceInputPhase = 'idle' | 'connecting' | 'listening';

export type VoiceInputNotice =
  | { type: 'missing-key'; service: CloudVoiceInputService }
  | { type: 'permission'; detail?: string }
  | { type: 'auth'; service: Exclude<VoiceInputService, 'browser'> }
  | { type: 'unsupported'; detail?: string }
  | { type: 'insecure-context' }
  | { type: 'device'; detail?: string }
  | { type: 'network' }
  | { type: 'language-unsupported' }
  | { type: 'configuration' }
  | { type: 'connection'; service?: 'local'; detail?: string };

/** Wait before listening again so the tail of the reply is not picked up. */
export const VOICE_INPUT_RESTART_DELAY_MS = 800;

/** Continuous mode reconnects this many times after a dropped connection. */
export const VOICE_INPUT_RETRY_LIMIT = 2;

const FATAL_ERROR_CODES = new Set([
  'unsupported-provider',
  'insecure-context',
  'permission-denied',
  'authentication-failed',
  'client-secret-failed',
  'ephemeral-token-failed',
  'invalid-configuration',
  'session-disposed',
  'audio-capture',
  'language-not-supported',
]);

export const isVoiceInputMode = (value: unknown): value is VoiceInputMode =>
  value === 'once' || value === 'continuous';

export const isVoiceInputService = (
  value: unknown,
): value is VoiceInputService =>
  value === 'browser' ||
  value === 'openai' ||
  value === 'gemini' ||
  value === 'local';

export const isCloudVoiceInputService = (
  service: VoiceInputService,
): service is CloudVoiceInputService =>
  service === 'openai' || service === 'gemini';

export const voiceInputServiceLabel = (service: VoiceInputService): string =>
  service === 'openai'
    ? 'OpenAI'
    : service === 'gemini'
      ? 'Gemini'
      : service === 'local'
        ? 'Servidor local (OpenAI-Compatível)'
        : 'Navegador (Web Speech pt-BR)';

/**
 * Checks whether the current browser exposes the Web Speech API (Chrome / Edge).
 */
export function isWebSpeechSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const browser = window as Window & {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(browser.SpeechRecognition ?? browser.webkitSpeechRecognition);
}

/**
 * Checks whether the current page runs in a secure context (HTTPS or localhost).
 */
export function isSecureBrowserContext(): boolean {
  if (typeof window === 'undefined') return false;
  return window.isSecureContext !== false;
}

export interface MicrophoneDiagnosticResult {
  ok: boolean;
  notice?: VoiceInputNotice;
  deviceCount?: number;
  deviceLabels?: string[];
}

/**
 * Checks browser support, secure context, and available audio input devices
 * before or after a Web Speech failure so we can display the exact root cause.
 */
export async function checkMicrophoneAvailability(): Promise<MicrophoneDiagnosticResult> {
  if (!isSecureBrowserContext()) {
    return { ok: false, notice: { type: 'insecure-context' } };
  }
  if (!isWebSpeechSupported()) {
    return { ok: false, notice: { type: 'unsupported' } };
  }

  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((d) => d.kind === 'audioinput');
      if (audioInputs.length === 0) {
        return {
          ok: false,
          deviceCount: 0,
          notice: {
            type: 'device',
            detail: 'Nenhum microfone foi detectado pelo navegador.',
          },
        };
      }
      return {
        ok: true,
        deviceCount: audioInputs.length,
        deviceLabels: audioInputs
          .map((d) => d.label.trim())
          .filter(Boolean),
      };
    } catch {
      // enumerateDevices may fail in restricted contexts; let Web Speech try.
    }
  }

  return { ok: true };
}

/**
 * Creates a transcription session for the selected service. Cloud services
 * use the end user's own API key directly from the browser.
 */
export const createVoiceInputSession = (
  service: VoiceInputService,
  getApiKey: () => Promise<string>,
  local: LocalVoiceInputSettings = DEFAULT_LOCAL_VOICE_INPUT,
): RealtimeTranscriptionSession => {
  if (service === 'local') {
    return createRealtimeTranscriptionSession({
      provider: 'openai-compatible',
      baseUrl: local.baseUrl.trim(),
      model: local.model.trim() || undefined,
      language: 'pt-BR',
      ...(local.apiKey.trim()
        ? {
            auth: {
              type: 'browser-api-key' as const,
              getApiKey: async () => local.apiKey.trim(),
              acknowledgeBrowserKeyRisk: true as const,
            },
          }
        : {}),
    });
  }
  if (service === 'openai') {
    return createRealtimeTranscriptionSession({
      provider: 'openai-realtime',
      auth: {
        type: 'browser-api-key',
        getApiKey,
        acknowledgeBrowserKeyRisk: true,
      },
      languages: ['pt'],
      delay: 'low',
    });
  }
  if (service === 'gemini') {
    return createRealtimeTranscriptionSession({
      provider: 'gemini-live',
      auth: {
        type: 'browser-api-key',
        getApiKey,
        acknowledgeBrowserKeyRisk: true,
      },
      languages: ['pt-BR'],
      mode: 'verbatim',
    });
  }
  return createRealtimeTranscriptionSession({
    provider: 'web-speech',
    language: 'pt-BR',
    // Stop after one utterance so the reply can be generated and spoken without echo.
    continuous: false,
  });
};

/**
 * Extracts the underlying Web Speech error reason from @aituber-onair/transcription
 * error messages (e.g. "Web Speech recognition failed: audio-capture.").
 */
export function extractWebSpeechReason(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(/Web Speech recognition failed:\s*([a-z-]+)/i);
  if (match?.[1]) {
    return match[1].toLowerCase();
  }
  const lower = message.toLowerCase();
  if (
    lower.includes('notfounderror') ||
    lower.includes('notreadableerror') ||
    lower.includes('audio-capture') ||
    lower.includes('no microphone')
  ) {
    return 'audio-capture';
  }
  if (lower.includes('notallowederror') || lower.includes('permission')) {
    return 'not-allowed';
  }
  if (lower.includes('language-not-supported')) {
    return 'language-not-supported';
  }
  if (lower.includes('network')) {
    return 'network';
  }
  return null;
}

/**
 * Only a continuous session that is still waiting for speech retries.
 * Permission, device, key, and browser support errors stop listening instead.
 */
export const shouldRetryVoiceInput = (input: {
  code: string;
  message?: string;
  mode: VoiceInputMode;
  sessionActive: boolean;
  awaitingReply: boolean;
  retryCount: number;
}): boolean => {
  const webSpeechReason = extractWebSpeechReason(input.message);
  if (
    webSpeechReason === 'audio-capture' ||
    webSpeechReason === 'not-allowed' ||
    webSpeechReason === 'service-not-allowed' ||
    webSpeechReason === 'language-not-supported'
  ) {
    return false;
  }
  return (
    !FATAL_ERROR_CODES.has(input.code) &&
    input.mode === 'continuous' &&
    input.sessionActive &&
    !input.awaitingReply &&
    input.retryCount < VOICE_INPUT_RETRY_LIMIT
  );
};

export const voiceInputNoticeForError = (
  code: string,
  service: VoiceInputService,
  message?: string,
): VoiceInputNotice => {
  const reason = extractWebSpeechReason(message);

  if (
    code === 'permission-denied' ||
    reason === 'not-allowed' ||
    reason === 'service-not-allowed'
  ) {
    return { type: 'permission' };
  }
  if (code === 'insecure-context') {
    return { type: 'insecure-context' };
  }
  if (code === 'unsupported-provider') {
    return { type: 'unsupported' };
  }
  if (code === 'audio-capture' || reason === 'audio-capture') {
    return { type: 'device' };
  }
  if (code === 'language-not-supported' || reason === 'language-not-supported') {
    return { type: 'language-unsupported' };
  }
  if (service === 'browser' && reason === 'network') {
    return { type: 'network' };
  }
  if (service === 'local') {
    if (code === 'invalid-configuration') return { type: 'configuration' };
    if (code === 'authentication-failed') return { type: 'auth', service };
    return { type: 'connection', service };
  }
  if (
    isCloudVoiceInputService(service) &&
    (code === 'authentication-failed' ||
      code === 'client-secret-failed' ||
      code === 'ephemeral-token-failed' ||
      code === 'invalid-configuration')
  ) {
    return { type: 'auth', service };
  }
  return {
    type: 'connection',
    ...(reason && reason !== 'aborted' ? { detail: reason } : {}),
  };
};

export const voiceInputNoticeText = (notice: VoiceInputNotice): string => {
  switch (notice.type) {
    case 'missing-key':
      return `Chave de API do ${voiceInputServiceLabel(notice.service)} não configurada. Informe-a nas opções de entrada de voz.`;
    case 'permission':
      return 'Permissão do microfone negada. Clique no ícone de cadeado/microfone na barra de endereços do Chrome, permita o microfone para este site e tente novamente.';
    case 'insecure-context':
      return 'O microfone exige contexto seguro (localhost ou HTTPS). Abra o app em http://localhost:5173 no Google Chrome.';
    case 'unsupported':
      return 'Este navegador não suporta reconhecimento de voz (Web Speech API). Abra o app no Google Chrome ou Microsoft Edge.';
    case 'device':
      return (
        notice.detail ||
        'Microfone não encontrado, desconectado ou em uso por outro app (erro audio-capture). Verifique o dispositivo padrão no Windows e nas configurações de microfone do Chrome.'
      );
    case 'network':
      return 'Falha de rede no reconhecimento de voz do navegador (Web Speech). Verifique sua conexão com a internet ou se algum bloqueador está barrando o serviço do Chrome.';
    case 'language-unsupported':
      return 'O idioma Português (pt-BR) não está disponível no reconhecimento de voz deste navegador.';
    case 'auth':
      if (notice.service === 'local') {
        return 'Não foi possível conectar ao servidor local. Verifique a chave de API e se o CORS permite a origem desta página.';
      }
      return `Não foi possível conectar ao ${voiceInputServiceLabel(notice.service)}. Verifique a chave de API.`;
    case 'connection':
      if (notice.service === 'local') {
        return 'Falha ao conectar ao servidor local. Verifique se está rodando, a URL e o CORS.';
      }
      return notice.detail
        ? `A escuta do microfone foi interrompida (${notice.detail}). Verifique o microfone padrão no Chrome e tente novamente.`
        : 'A escuta do microfone foi interrompida. Verifique o microfone padrão no Chrome e tente novamente.';
    case 'configuration':
      return 'Informe uma URL de servidor válida (http:// ou https://) nas opções de entrada de voz.';
  }
};
