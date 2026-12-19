import { Fragment } from 'react';
import { MANUAL_TTS_OPTION, useLocalTtsSetup } from '../hooks/useLocalTtsSetup';

const guideUrl =
  'https://github.com/shinshin86/aituber-onair/blob/main/docs/local-tts.md';

interface LocalTtsSetupProps {
  endpoint: string;
  onEndpointChange: (endpoint: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  voice: string;
  onVoiceChange: (voice: string) => void;
  instructions: string;
  onInstructionsChange: (instructions: string) => void;
  speed: string;
  apiKey: string;
  disabled?: boolean;
}

function BreakableUrl({ url }: { url: string }) {
  return (
    <code>
      {url.split('/').map((part, index, parts) => (
        <Fragment key={parts.slice(0, index + 1).join('/')}>
          {part}
          {index < parts.length - 1 && (
            <>
              /<wbr />
            </>
          )}
        </Fragment>
      ))}
    </code>
  );
}

export function LocalTtsSetup({
  endpoint,
  onEndpointChange,
  model,
  onModelChange,
  voice,
  onVoiceChange,
  instructions,
  onInstructionsChange,
  speed,
  apiKey,
  disabled,
}: LocalTtsSetupProps) {
  const {
    busy,
    detectServer,
    discovery,
    engineHint,
    manualModel,
    manualVoice,
    requestState,
    resolved,
    setManualModel,
    setManualVoice,
    testSpeech,
  } = useLocalTtsSetup({
    endpoint,
    model,
    voice,
    instructions,
    speed,
    apiKey,
    onModelChange,
    onVoiceChange,
  });
  const { models, voices, serverInfo } = discovery;
  const hasModelList = models.length > 0;
  const hasVoiceList = voices.length > 0;
  const voiceListed = voices.some((item) => item.id === voice);

  return (
    <div className="local-tts-setup">
      <div className="settings-field local-tts-field">
        <label htmlFor="tts-openai-compatible-url">URL do endpoint</label>
        <input
          id="tts-openai-compatible-url"
          type="text"
          value={endpoint}
          onChange={(event) => onEndpointChange(event.target.value)}
          aria-invalid={Boolean(endpoint && resolved.error)}
          aria-describedby={
            endpoint && resolved.error
              ? 'tts-openai-compatible-url-error'
              : undefined
          }
          placeholder="http://localhost:8880/v1"
          disabled={disabled}
        />
        <p className="settings-field-hint">
          Informe a origem do servidor, a URL base (…/v1) ou a URL completa /v1/audio/speech.
        </p>
        {endpoint && resolved.error && (
          <p
            id="tts-openai-compatible-url-error"
            className="settings-field-error"
            role="alert"
          >
            {resolved.error}
          </p>
        )}
        {resolved.value && (
          <p className="settings-field-hint local-tts-preview">
            Requisições serão enviadas para: <BreakableUrl url={resolved.value.speechUrl} />
          </p>
        )}
      </div>

      <div className="local-tts-actions">
        <button
          type="button"
          className="settings-action-button"
          onClick={detectServer}
          disabled={disabled || !resolved.value || busy}
        >
          {requestState.kind === 'detecting' ? 'Detectando…' : 'Detectar servidor'}
        </button>
        <button
          type="button"
          className="settings-action-button"
          onClick={testSpeech}
          disabled={disabled || !resolved.value || !model.trim() || busy}
        >
          {requestState.kind === 'testing' ? 'Falando…' : 'Testar voz'}
        </button>
      </div>

      {requestState.kind === 'detected' && (
        <output className="local-tts-status local-tts-status-ok">
          {serverInfo
            ? `Motor detectado: ${serverInfo.engine}.`
            : 'Servidor acessível.'}{' '}
          {requestState.modelCount === null
            ? 'Sem lista de modelos.'
            : `${requestState.modelCount} modelo${requestState.modelCount === 1 ? '' : 's'} encontrado${requestState.modelCount === 1 ? '' : 's'}.`}{' '}
          {requestState.voiceCount === null
            ? 'Sem lista de vozes; digite a voz manualmente.'
            : `${requestState.voiceCount} voz${requestState.voiceCount === 1 ? '' : 'es'} encontrada${requestState.voiceCount === 1 ? '' : 's'}.`}
        </output>
      )}
      {requestState.kind === 'played' && (
        <output className="local-tts-status local-tts-status-ok">
          Áudio gerado em {requestState.latencyMs} ms.
        </output>
      )}
      {requestState.kind === 'error' &&
        requestState.error.code !== 'aborted' && (
          <div className="settings-field-error local-tts-error" role="alert">
            {requestState.error.message}
            {requestState.error.code === 'network' && (
              <p className="local-tts-error-help">
                Verifique se o servidor está rodando e permite requisições desta página (CORS).{' '}
                <a href={guideUrl} target="_blank" rel="noreferrer">
                  Guia de configuração de TTS local
                </a>
              </p>
            )}
          </div>
        )}

      <div className="settings-field local-tts-field">
        <label htmlFor="tts-openai-compatible-model">Modelo</label>
        {hasModelList && (
          <select
            id="tts-openai-compatible-model"
            value={
              manualModel
                ? MANUAL_TTS_OPTION
                : models.includes(model)
                  ? model
                  : ''
            }
            onChange={(event) => {
              if (event.target.value === MANUAL_TTS_OPTION) {
                setManualModel(true);
                return;
              }
              setManualModel(false);
              onModelChange(event.target.value);
            }}
            disabled={disabled}
          >
            {!manualModel && !models.includes(model) && (
              <option value="">Escolha um modelo</option>
            )}
            {models.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
            <option value={MANUAL_TTS_OPTION}>Outro (digitar manualmente)</option>
          </select>
        )}
        {(!hasModelList || manualModel) && (
          <input
            id={
              hasModelList
                ? 'tts-openai-compatible-model-manual'
                : 'tts-openai-compatible-model'
            }
            type="text"
            value={model}
            onChange={(event) => onModelChange(event.target.value)}
            placeholder="seu-modelo-tts"
            disabled={disabled}
            aria-label={hasModelList ? 'Modelo (manual)' : undefined}
          />
        )}
        <p className="settings-field-hint">
          {hasModelList
            ? 'Escolha um modelo do servidor ou selecione Outro para digitar o ID.'
            : 'Digite o ID do modelo esperado pelo servidor ou clique em Detectar servidor.'}
        </p>
      </div>

      <div className="settings-field local-tts-field">
        <label htmlFor="tts-openai-compatible-speaker">Voz (opcional)</label>
        {hasVoiceList && (
          <select
            id="tts-openai-compatible-speaker"
            value={manualVoice ? MANUAL_TTS_OPTION : voiceListed ? voice : ''}
            onChange={(event) => {
              if (event.target.value === MANUAL_TTS_OPTION) {
                setManualVoice(true);
                return;
              }
              setManualVoice(false);
              onVoiceChange(event.target.value);
            }}
            disabled={disabled}
          >
            {!manualVoice && !voiceListed && (
              <option value="">Padrão do servidor</option>
            )}
            {voices.map((item) => (
              <option key={item.id} value={item.id}>
                {item.metadata?.description
                  ? `${item.label} — ${item.metadata.description}`
                  : item.label}
              </option>
            ))}
            <option value={MANUAL_TTS_OPTION}>Outro (digitar manualmente)</option>
          </select>
        )}
        {(!hasVoiceList || manualVoice) && (
          <input
            id={
              hasVoiceList
                ? 'tts-openai-compatible-speaker-manual'
                : 'tts-openai-compatible-speaker'
            }
            type="text"
            value={voice}
            onChange={(event) => onVoiceChange(event.target.value)}
            placeholder="Deixe vazio para usar o padrão do servidor"
            disabled={disabled}
            aria-label={hasVoiceList ? 'Voz (manual)' : undefined}
          />
        )}
        <p className="settings-field-hint">
          {engineHint?.voice ??
            'Nome ou ID da voz aceito pelo servidor. Deixe vazio para omitir o campo.'}
        </p>
      </div>

      <div className="settings-field local-tts-field">
        <label htmlFor="tts-openai-compatible-instructions">
          Instruções (opcional)
        </label>
        <textarea
          id="tts-openai-compatible-instructions"
          value={instructions}
          onChange={(event) => onInstructionsChange(event.target.value)}
          rows={2}
          placeholder={
            engineHint?.instructionsSupported === false
              ? 'Não suportado por este motor'
              : 'Ex.: Voz feminina calma e simpática'
          }
          disabled={disabled}
        />
        <p className="settings-field-hint">
          {engineHint?.instructions ??
            'Enviado no campo instructions. Servidores compatíveis costumam usar como estilo de voz; deixe vazio se não for aceito.'}
        </p>
      </div>
    </div>
  );
}
