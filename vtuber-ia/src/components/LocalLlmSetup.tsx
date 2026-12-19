import { Fragment, useRef } from 'react';
import { OPENAI_COMPATIBLE_LOCAL_PRESETS } from '@aituber-onair/core';
import {
  MANUAL_MODEL_OPTION,
  useLocalLlmSetup,
} from '../hooks/useLocalLlmSetup';

const guideUrl =
  'https://github.com/shinshin86/aituber-onair/blob/main/docs/local-llm.md';

interface LocalLlmSetupProps {
  endpoint: string;
  onEndpointChange: (endpoint: string) => void;
  onEndpointCommit: (endpoint: string) => void;
  model: string;
  onModelChange: (model: string) => void;
  apiKey: string;
  disabled?: boolean;
}

export function LocalLlmSetup({
  endpoint,
  onEndpointChange,
  onEndpointCommit,
  model,
  onModelChange,
  apiKey,
  disabled,
}: LocalLlmSetupProps) {
  const endpointInputRef = useRef<HTMLInputElement>(null);
  const {
    busy,
    fetchModels,
    hasModelList,
    manualModel,
    modelListed,
    models,
    requestState,
    resolved,
    selectedPreset,
    setManualModel,
    testConnection,
  } = useLocalLlmSetup({ endpoint, model, apiKey, onModelChange });

  const commitValidEndpoint = () => {
    if (resolved.value) onEndpointCommit(endpoint.trim());
  };

  return (
    <div className="local-llm-setup">
      <fieldset className="local-llm-fieldset">
        <legend className="settings-field-label">Servidor local</legend>
        <div className="local-llm-presets">
          {OPENAI_COMPATIBLE_LOCAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`settings-action-button${selectedPreset?.id === preset.id ? ' local-llm-preset-active' : ''}`}
              aria-pressed={selectedPreset?.id === preset.id}
              disabled={disabled}
              onClick={() => {
                onEndpointChange(preset.baseUrl);
                onEndpointCommit(preset.baseUrl);
              }}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className={`settings-action-button${!selectedPreset ? ' local-llm-preset-active' : ''}`}
            aria-pressed={!selectedPreset}
            disabled={disabled}
            onClick={() => {
              onEndpointChange('');
              endpointInputRef.current?.focus();
            }}
          >
            Personalizado
          </button>
        </div>
      </fieldset>

      <div className="settings-field local-llm-field">
        <label htmlFor="llm-endpoint">URL do endpoint</label>
        <input
          ref={endpointInputRef}
          id="llm-endpoint"
          type="text"
          value={endpoint}
          onChange={(event) => onEndpointChange(event.target.value)}
          onBlur={commitValidEndpoint}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          aria-invalid={Boolean(endpoint && resolved.error)}
          aria-describedby={
            endpoint && resolved.error ? 'llm-endpoint-error' : undefined
          }
          placeholder="http://localhost:11434/v1"
          disabled={disabled}
        />
        <p className="settings-field-hint">
          Informe a origem do servidor, a URL base (/v1) ou a URL completa de Chat Completions.
        </p>
        {endpoint && resolved.error && (
          <p
            id="llm-endpoint-error"
            className="settings-field-error"
            role="alert"
          >
            {resolved.error}
          </p>
        )}
        {resolved.value && (
          <p className="settings-field-hint local-llm-preview">
            Requisições serão enviadas para:{' '}
            <code>
              {resolved.value.chatCompletionsUrl
                .split('/')
                .map((part, index, parts) => (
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
          </p>
        )}
      </div>

      <div className="settings-field local-llm-field">
        <label htmlFor="llm-model">Modelo</label>
        {hasModelList && (
          <select
            id="llm-model"
            value={
              manualModel
                ? MANUAL_MODEL_OPTION
                : models.includes(model)
                  ? model
                  : ''
            }
            onChange={(event) => {
              if (event.target.value === MANUAL_MODEL_OPTION) {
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
            <option value={MANUAL_MODEL_OPTION}>Outro (digitar manualmente)</option>
          </select>
        )}
        {(!hasModelList || manualModel) && (
          <input
            id={hasModelList ? 'llm-model-manual' : 'llm-model'}
            type="text"
            value={model}
            onChange={(event) => onModelChange(event.target.value)}
            placeholder="seu-modelo-local"
            disabled={disabled}
            aria-label={hasModelList ? 'Modelo (manual)' : undefined}
          />
        )}
        {hasModelList && manualModel && model.trim() && !modelListed && (
          <p className="settings-field-hint">
            Este ID de modelo não está na lista retornada pelo servidor.
          </p>
        )}
        <p className="settings-field-hint">
          {hasModelList
            ? 'Escolha um modelo do servidor ou selecione Outro para digitar o ID.'
            : 'Digite o ID exato do modelo ou busque a lista no servidor.'}
        </p>
      </div>

      <div className="local-llm-actions">
        <button
          type="button"
          className="settings-action-button"
          onClick={fetchModels}
          disabled={disabled || !resolved.value || busy}
        >
          {requestState.kind === 'loading-models'
            ? 'Buscando…'
            : 'Buscar modelos'}
        </button>
        <button
          type="button"
          className="settings-action-button"
          onClick={testConnection}
          disabled={disabled || !resolved.value || busy}
        >
          {requestState.kind === 'testing' ? 'Testando…' : 'Testar conexão'}
        </button>
      </div>

      {requestState.kind === 'models-loaded' && (
        <output className="local-llm-status">
          {requestState.count} modelo{requestState.count === 1 ? '' : 's'} encontrado{requestState.count === 1 ? '' : 's'}.
        </output>
      )}
      {requestState.kind === 'connected' && (
        <output className="local-llm-status local-llm-status-ok">
          Conectado em {requestState.result.latencyMs} ms.
          {requestState.result.modelFound !== undefined &&
            (requestState.result.modelFound
              ? ' Modelo encontrado.'
              : ' Modelo não encontrado.')}
        </output>
      )}
      {requestState.kind === 'error' &&
        requestState.error.code !== 'aborted' && (
          <div className="settings-field-error" role="alert">
            {requestState.error.message}
            {requestState.error.code === 'network' && (
              <p className="local-llm-error-help">
                {selectedPreset?.corsHint && (
                  <span>{selectedPreset.corsHint} </span>
                )}
                <a href={guideUrl} target="_blank" rel="noreferrer">
                  Guia de configuração de LLM local
                </a>
              </p>
            )}
          </div>
        )}
    </div>
  );
}
