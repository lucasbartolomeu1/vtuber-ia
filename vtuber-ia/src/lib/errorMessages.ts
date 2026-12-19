/**
 * Masks API keys, bearer tokens, and sensitive query parameters before displaying any error in the UI.
 */
export function sanitizeErrorSecrets(text: string): string {
  return text
    .replace(/([?&](?:key|api_key|apikey|token|access_token)=)[^&\s]+/gi, '$1[chave-oculta]')
    .replace(/\b(Bearer|Token)\s+\S+/gi, '$1 [chave-oculta]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[chave-oculta]')
    .replace(/\b(?:sk|gsk|csk|xai|el|ghp)_[0-9A-Za-z_-]{12,}\b/g, '[chave-oculta]')
    .replace(/\b(?:sk|xai)-[0-9A-Za-z_-]{16,}\b/g, '[chave-oculta]')
    .replace(/\boauth:[a-z0-9]{12,}\b/gi, '[chave-oculta]');
}

/**
 * Translates raw API, network, and TTS errors into clear Portuguese messages.
 */
export function formatErrorInPortuguese(
  error: unknown,
  context: 'llm' | 'tts' | 'kokoro' | 'general' = 'general',
): string {
  const raw = sanitizeErrorSecrets(
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '',
  );
  const normalized = raw.trim();
  const lower = normalized.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    if (context === 'tts') {
      return 'Limite de cota da voz atingido (erro 429). Aguarde um momento ou use a voz reserva do Kokoro.';
    }
    return 'Limite da camada grátis atingido (erro 429). Aguarde alguns instantes antes de enviar outra mensagem.';
  }

  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthorized') ||
    lower.includes('permission denied')
  ) {
    return 'Chave de API inválida ou sem permissão. Confira sua chave em Configurações → IA.';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('econnrefused') ||
    lower.includes('err_connection_refused') ||
    lower.includes('load failed')
  ) {
    if (context === 'kokoro') {
      return 'Não foi possível conectar ao Kokoro local. Verifique se o Kokoro-FastAPI está rodando (inicie pelo iniciar.bat ou ./iniciar.sh).';
    }
    return 'Sem conexão com o servidor. Verifique sua internet ou se o serviço local está ativo e tente novamente.';
  }

  if (lower.includes('404') && lower.includes('model')) {
    return 'Modelo de IA não encontrado. Escolha outro modelo em Configurações → IA.';
  }

  if (lower.includes('timeout') || lower.includes('aborted')) {
    return 'A resposta demorou demais e foi cancelada. Tente novamente.';
  }

  if (!normalized) {
    if (context === 'tts') {
      return 'Não foi possível gerar o áudio da resposta. Confira as opções em Configurações → Voz.';
    }
    if (context === 'kokoro') {
      return 'Não foi possível testar a voz reserva do Kokoro. Confirme se o servidor local está rodando.';
    }
    return 'Ocorreu um erro inesperado ao responder. Tente enviar novamente.';
  }

  // Already in Portuguese
  if (
    /[áàâãéêíóôõúç]/i.test(normalized) ||
    lower.startsWith('cota ') ||
    lower.startsWith('chave ') ||
    lower.startsWith('configure ') ||
    lower.startsWith('falha ') ||
    lower.startsWith('erro ')
  ) {
    return normalized;
  }

  if (context === 'tts') {
    return `Não foi possível gerar o áudio da resposta (${normalized}).`;
  }
  if (context === 'kokoro') {
    return `Erro ao conectar no Kokoro (${normalized}).`;
  }
  return `Erro ao gerar resposta (${normalized}).`;
}
