import { useCallback, useEffect, useRef, useState } from 'react';
import type { TTSSettings } from '../types/settings';
import {
  CATALOG_VERIFIED_DATE,
  formatCooldownUntilTime,
  getActiveCooldown,
  isLlmProviderMissingKey,
  isTtsProviderMissingKey,
  moveProviderInList,
  type LlmFallbackProviderConfig,
  type ProviderCooldownMap,
  type ProviderRuntimeStatus,
  type TtsFallbackProviderConfig,
} from '../lib/providerFallback';
import {
  CUSTOM_OPTION_VALUE,
  SUGGESTED_LLM_MODELS,
  SUGGESTED_TTS_MODELS,
  SUGGESTED_TTS_VOICES,
  fetchLlmProviderModels,
  fetchTtsProviderVoices,
  resolveLiveModelOrDefault,
  type SelectOptionItem,
} from '../lib/providerCatalog';
import {
  defaultSynthesizeTtsProvider,
  type VoicePlaybackStatus,
} from '../lib/speechPipeline';
import { formatErrorInPortuguese } from '../lib/errorMessages';
import {
  IconAlertTriangle,
  IconCheck,
  IconInfo,
  IconLoader,
  IconPlay,
  IconRefresh,
} from './StudioIcons';

const SAMPLE_TEXT_PT_BR =
  'Olá! Esta é uma amostra de voz em português do Brasil.';

interface SelectWithCustomProps {
  label: string;
  value: string;
  options: ReadonlyArray<SelectOptionItem>;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  onRefresh?: () => void;
  isLoading?: boolean;
  sourceLabel?: string;
}

function SelectWithCustom({
  label,
  value,
  options,
  onChange,
  placeholder,
  onRefresh,
  isLoading,
  sourceLabel,
}: SelectWithCustomProps) {
  const isKnownOption = options.some((o) => o.id === value);
  const [customMode, setCustomMode] = useState(
    Boolean(value.trim()) && !isKnownOption,
  );
  const [prevSelection, setPrevSelection] = useState({ options, value });
  if (prevSelection.options !== options || prevSelection.value !== value) {
    setPrevSelection({ options, value });
    if (isKnownOption && customMode) {
      setCustomMode(false);
    }
  }

  const selectValue = customMode || (Boolean(value.trim()) && !isKnownOption)
    ? CUSTOM_OPTION_VALUE
    : value || options[0]?.id || CUSTOM_OPTION_VALUE;

  const ptBrOptions = options.filter((o) => o.isPtBr);
  const otherOptions = options.filter((o) => !o.isPtBr);
  const hasGroups = ptBrOptions.length > 0 && otherOptions.length > 0;

  return (
    <div className="provider-inline-field">
      <div className="provider-field-label-row">
        <span>
          {label}
          {sourceLabel ? <em className="provider-source-tag"> ({sourceLabel})</em> : null}
        </span>
        {onRefresh && (
          <button
            type="button"
            className="provider-refresh-btn"
            onClick={onRefresh}
            disabled={isLoading}
            title="Atualizar lista do provedor"
          >
            {isLoading ? (
              <>
                <IconLoader size={12} /> Carregando...
              </>
            ) : (
              <>
                <IconRefresh size={12} /> Atualizar
              </>
            )}
          </button>
        )}
      </div>
      <select
        aria-label={label}
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === CUSTOM_OPTION_VALUE) {
            setCustomMode(true);
          } else {
            setCustomMode(false);
            onChange(next);
          }
        }}
      >
        {hasGroups ? (
          <>
            <optgroup label="Português (BR)">
              {ptBrOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Outros idiomas">
              {otherOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          </>
        ) : (
          options.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))
        )}
        <option value={CUSTOM_OPTION_VALUE}>Outro (digitar)...</option>
      </select>
      {(customMode || (Boolean(value.trim()) && !isKnownOption)) && (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || 'Digite o ID manualmente'}
          className="provider-custom-input"
        />
      )}
    </div>
  );
}

interface LlmFallbackEditorProps {
  providers: LlmFallbackProviderConfig[];
  onChange: (next: LlmFallbackProviderConfig[]) => void;
  status?: ProviderRuntimeStatus;
  cooldowns?: ProviderCooldownMap;
  usageByProvider?: Record<string, number>;
  onResetCooldowns?: () => void;
}

export function LlmFallbackEditor({
  providers,
  onChange,
  status,
  cooldowns = {},
  usageByProvider = {},
  onResetCooldowns,
}: LlmFallbackEditorProps) {
  const [now, setNow] = useState(() => Date.now());
  const hasAnyCooldown = providers.some(
    (p) => getActiveCooldown(cooldowns, p.id, now) !== null,
  );

  useEffect(() => {
    if (!hasAnyCooldown) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasAnyCooldown]);

  const [modelsByProvider, setModelsByProvider] = useState<
    Record<string, { options: SelectOptionItem[]; source: 'live' | 'fallback'; warning?: string }>
  >({});
  const [loadingByProvider, setLoadingByProvider] = useState<Record<string, boolean>>({});
  const fetchedKeyRef = useRef<Record<string, string>>({});
  const providersRef = useRef(providers);
  useEffect(() => {
    providersRef.current = providers;
  }, [providers]);

  const updateProvider = useCallback(
    (providerId: string, patch: Partial<LlmFallbackProviderConfig>) => {
      const next = providersRef.current.map((item) =>
        item.id === providerId ? { ...item, ...patch } : item,
      );
      onChange(next);
    },
    [onChange],
  );

  const loadModelsForProvider = useCallback(
    async (provider: LlmFallbackProviderConfig) => {
      setLoadingByProvider((prev) => ({ ...prev, [provider.id]: true }));
      try {
        const result = await fetchLlmProviderModels(provider);
        let warning = result.warning;
        if (result.source === 'live' && result.options.length > 0) {
          const check = resolveLiveModelOrDefault(
            'llm',
            provider.id,
            provider.model,
            result.options,
          );
          if (check.warning) {
            warning = check.warning;
            updateProvider(provider.id, { model: check.model });
          }
        }
        setModelsByProvider((prev) => ({
          ...prev,
          [provider.id]: {
            options: result.options,
            source: result.source,
            warning,
          },
        }));
      } finally {
        setLoadingByProvider((prev) => ({ ...prev, [provider.id]: false }));
      }
    },
    [updateProvider],
  );

  // Auto-load live models when an enabled provider has an API key (or endpoint for openai-compatible)
  useEffect(() => {
    for (const provider of providers) {
      if (!provider.enabled) continue;
      const cacheKey =
        provider.id === 'openai-compatible'
          ? `${provider.endpoint || ''}|${provider.apiKey.trim()}`
          : provider.apiKey.trim();
      if (!cacheKey) continue;
      if (fetchedKeyRef.current[provider.id] === cacheKey) continue;
      fetchedKeyRef.current[provider.id] = cacheKey;
      void loadModelsForProvider(provider);
    }
  }, [providers, loadModelsForProvider]);

  const activeProviders = providers
    .map((provider, index) => ({ provider, index }))
    .filter(({ provider }) => provider.enabled);
  const availableProviders = providers
    .map((provider, index) => ({ provider, index }))
    .filter(({ provider }) => !provider.enabled);

  const renderCard = (provider: LlmFallbackProviderConfig, index: number) => {
    const activeCooldown = getActiveCooldown(cooldowns, provider.id, now);
    const isActive = status?.activeProviderId === provider.id;
    const missingKey = isLlmProviderMissingKey(provider);
    const usageCount = usageByProvider[provider.id] ?? 0;
    const catalogEntry = modelsByProvider[provider.id];
    const modelOptions =
      catalogEntry?.options ?? SUGGESTED_LLM_MODELS[provider.id];
    const isLoading = Boolean(loadingByProvider[provider.id]);

    return (
      <div
        key={provider.id}
        className={`provider-fallback-card${!provider.enabled ? ' is-disabled' : ''}${
          activeCooldown ? ' is-exhausted' : ''
        }${isActive ? ' is-active' : ''}${provider.enabled && missingKey ? ' is-missing-key' : ''}`}
      >
        <div className="provider-card-top">
          <label className="provider-toggle-label">
            <input
              type="checkbox"
              checked={provider.enabled}
              onChange={(e) =>
                updateProvider(provider.id, { enabled: e.target.checked })
              }
            />
            {provider.enabled && (
              <span className="provider-order-badge">{index + 1}.</span>
            )}
            <strong>{provider.label}</strong>
          </label>

          <div className="provider-card-meta">
            <span className="provider-usage-pill" title="Chamadas hoje">
              Hoje: {usageCount}
            </span>
            {provider.enabled && missingKey && (
              <span className="provider-state-badge is-missing-key">
                {provider.id === 'openai-compatible'
                  ? 'Sem URL — será ignorado'
                  : 'Sem chave — será ignorado'}
              </span>
            )}
            {provider.tier === 'paid' && (
              <span
                className="provider-state-badge is-warning"
                title="Provedor pago com sua própria chave (BYOK)"
              >
                Pago (BYOK)
              </span>
            )}
            {provider.supportsPromptCaching && (
              <span
                className="provider-state-badge is-active"
                title="Prompt Caching ativo para reduzir custo de tokens fixos"
              >
                Prompt Cache
              </span>
            )}
            {isActive && (
              <span className="provider-state-badge is-active">Em uso</span>
            )}
            {activeCooldown && (
              <span
                className="provider-state-badge is-exhausted"
                title={activeCooldown.reason}
              >
                Esgotado até {formatCooldownUntilTime(activeCooldown.until)}
              </span>
            )}
            {provider.enabled && (
              <div className="provider-order-actions">
                <button
                  type="button"
                  className="provider-move-btn"
                  disabled={index === 0}
                  onClick={() =>
                    onChange(moveProviderInList(providers, index, 'up'))
                  }
                  aria-label={`Mover ${provider.label} para cima`}
                  title="Subir prioridade"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="provider-move-btn"
                  disabled={index === providers.length - 1}
                  onClick={() =>
                    onChange(moveProviderInList(providers, index, 'down'))
                  }
                  aria-label={`Mover ${provider.label} para baixo`}
                  title="Descer prioridade"
                >
                  ↓
                </button>
              </div>
            )}
          </div>
        </div>

        {provider.notice && (
          <p
            className={`provider-card-notice${
              provider.requiresBillingOrCard ? ' is-billing-warning' : ''
            }`}
          >
            <span className="studio-inline-icon">
              {provider.requiresBillingOrCard ? (
                <IconAlertTriangle size={13} />
              ) : (
                <IconInfo size={13} />
              )}
            </span>
            <span>{provider.notice}</span>
          </p>
        )}

        {provider.enabled && (
          <>
            <div className="provider-card-fields">
              <label className="provider-inline-field">
                <span>Chave de API</span>
                <input
                  type="password"
                  value={provider.apiKey}
                  onChange={(e) =>
                    updateProvider(provider.id, { apiKey: e.target.value })
                  }
                  placeholder={
                    provider.id === 'openai-compatible'
                      ? 'Opcional (servidores locais)'
                      : `Cole a chave do ${provider.label}`
                  }
                  autoComplete="off"
                />
              </label>

              <SelectWithCustom
                label="Modelo"
                value={provider.model}
                options={modelOptions}
                onChange={(model) => updateProvider(provider.id, { model })}
                placeholder="Digite o ID do modelo"
                onRefresh={() => void loadModelsForProvider(provider)}
                isLoading={isLoading}
                sourceLabel={
                  catalogEntry?.source === 'live' ? 'ao vivo' : 'sugeridos'
                }
              />

              {provider.id === 'openai-compatible' && (
                <label className="provider-inline-field provider-field-full">
                  <span>URL do endpoint (OpenAI-compatível)</span>
                  <input
                    type="url"
                    value={provider.endpoint ?? ''}
                    onChange={(e) =>
                      updateProvider(provider.id, { endpoint: e.target.value })
                    }
                    placeholder="http://localhost:11434/v1/chat/completions"
                  />
                </label>
              )}
            </div>
            {catalogEntry?.warning && (
              <p className="provider-card-notice is-billing-warning">
                <span className="studio-inline-icon">
                  <IconAlertTriangle size={13} />
                </span>
                <span>{catalogEntry.warning}</span>
              </p>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="provider-fallback-section">
      <div className="provider-fallback-header">
        <div>
          <strong>Provedores de IA com reserva automática</strong>
          <p className="field-hint">
            Se o provedor atual retornar 429, cota, erro 5xx ou timeout, o app
            passa automaticamente ao próximo da fila sem repetir em loop. Limites
            e modelos verificados em {CATALOG_VERIFIED_DATE}.
          </p>
        </div>
        {hasAnyCooldown && onResetCooldowns && (
          <button
            type="button"
            className="provider-reset-btn"
            onClick={onResetCooldowns}
          >
            Limpar esgotados
          </button>
        )}
      </div>

      {(status?.activeProviderLabel || status?.lastSwitchReason) && (
        <div className="provider-runtime-banner" role="status" aria-live="polite">
          <span>
            <strong>IA em uso:</strong>{' '}
            {status.activeProviderLabel || 'Aguardando primeira mensagem'}
          </span>
          {status.lastSwitchReason && (
            <span className="provider-switch-reason">
              Motivo da última troca: {status.lastSwitchReason}
            </span>
          )}
        </div>
      )}

      <div className="provider-group-block">
        <div className="provider-group-title">
          Ativos ({activeProviders.length})
        </div>
        <div className="provider-fallback-list">
          {activeProviders.length > 0 ? (
            activeProviders.map(({ provider, index }) =>
              renderCard(provider, index),
            )
          ) : (
            <p className="field-hint">
              Nenhum provedor ativo. Ative ao menos um abaixo.
            </p>
          )}
        </div>
      </div>

      {availableProviders.length > 0 && (
        <div className="provider-group-block">
          <div className="provider-group-title">
            Disponíveis ({availableProviders.length})
          </div>
          <div className="provider-fallback-list">
            {availableProviders.map(({ provider, index }) =>
              renderCard(provider, index),
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface TtsFallbackEditorProps {
  providers: TtsFallbackProviderConfig[];
  onChange: (next: TtsFallbackProviderConfig[]) => void;
  ttsSettings: TTSSettings;
  geminiApiKey: string;
  voiceStatus?: VoicePlaybackStatus;
  cooldowns?: ProviderCooldownMap;
  usageByProvider?: Record<string, number>;
  onResetCooldowns?: () => void;
  onTestAudioPlay?: (buffer: ArrayBuffer) => Promise<void>;
}

export function TtsFallbackEditor({
  providers,
  onChange,
  ttsSettings,
  geminiApiKey,
  voiceStatus,
  cooldowns = {},
  usageByProvider = {},
  onResetCooldowns,
  onTestAudioPlay,
}: TtsFallbackEditorProps) {
  const now = Date.now();
  const hasAnyCooldown = providers.some(
    (p) => !p.lockedLast && getActiveCooldown(cooldowns, p.id, now) !== null,
  );

  const [voicesByProvider, setVoicesByProvider] = useState<
    Record<string, { options: SelectOptionItem[]; source: 'live' | 'fallback'; warning?: string }>
  >({});
  const [loadingVoices, setLoadingVoices] = useState<Record<string, boolean>>({});
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [sampleFeedback, setSampleFeedback] = useState<
    Record<string, { type: 'ok' | 'error'; message: string }>
  >({});
  const fetchedVoiceKeyRef = useRef<Record<string, string>>({});
  const providersRef = useRef(providers);
  useEffect(() => {
    providersRef.current = providers;
  }, [providers]);

  const updateProvider = useCallback(
    (providerId: string, patch: Partial<TtsFallbackProviderConfig>) => {
      const next = providersRef.current.map((item) =>
        item.id === providerId ? { ...item, ...patch } : item,
      );
      onChange(next);
    },
    [onChange],
  );

  const loadVoicesForProvider = useCallback(
    async (provider: TtsFallbackProviderConfig) => {
      setLoadingVoices((prev) => ({ ...prev, [provider.id]: true }));
      try {
        const result = await fetchTtsProviderVoices(provider);
        setVoicesByProvider((prev) => ({
          ...prev,
          [provider.id]: {
            options: result.options,
            source: result.source,
            warning: result.warning,
          },
        }));
      } finally {
        setLoadingVoices((prev) => ({ ...prev, [provider.id]: false }));
      }
    },
    [],
  );

  // Auto-load Kokoro voices and live voices when an enabled TTS provider has a key
  useEffect(() => {
    for (const provider of providers) {
      if (!provider.enabled) continue;
      const cacheKey =
        provider.id === 'kokoro'
          ? `kokoro|${provider.endpoint || ''}`
          : provider.id === 'azureSpeech'
            ? `${provider.apiKey.trim()}|${provider.region || ''}`
            : provider.apiKey.trim();
      if (!cacheKey || cacheKey === '|') continue;
      if (fetchedVoiceKeyRef.current[provider.id] === cacheKey) continue;
      fetchedVoiceKeyRef.current[provider.id] = cacheKey;
      void loadVoicesForProvider(provider);
    }
  }, [providers, loadVoicesForProvider]);

  const handlePlaySample = useCallback(
    async (provider: TtsFallbackProviderConfig) => {
      if (!onTestAudioPlay) return;
      setTestingProviderId(provider.id);
      setSampleFeedback((prev) => {
        const next = { ...prev };
        delete next[provider.id];
        return next;
      });
      try {
        const buffer = await defaultSynthesizeTtsProvider({
          provider,
          text: SAMPLE_TEXT_PT_BR,
          tts: ttsSettings,
          geminiApiKey,
        });
        await onTestAudioPlay(buffer);
        setSampleFeedback((prev) => ({
          ...prev,
          [provider.id]: {
            type: 'ok',
            message: `Amostra reproduzida com ${provider.label}.`,
          },
        }));
      } catch (error) {
        setSampleFeedback((prev) => ({
          ...prev,
          [provider.id]: {
            type: 'error',
            message: formatErrorInPortuguese(
              error,
              provider.id === 'kokoro' ? 'kokoro' : 'tts',
            ),
          },
        }));
      } finally {
        setTestingProviderId(null);
      }
    },
    [geminiApiKey, onTestAudioPlay, ttsSettings],
  );

  const activeProviders = providers
    .map((provider, index) => ({ provider, index }))
    .filter(({ provider }) => provider.enabled);
  const availableProviders = providers
    .map((provider, index) => ({ provider, index }))
    .filter(({ provider }) => !provider.enabled);

  const renderCard = (provider: TtsFallbackProviderConfig, index: number) => {
    const activeCooldown = provider.lockedLast
      ? null
      : getActiveCooldown(cooldowns, provider.id, now);
    const isActive = voiceStatus?.activeProviderId === provider.id;
    const missingKey = isTtsProviderMissingKey(provider, geminiApiKey);
    const usageCount = usageByProvider[provider.id] ?? 0;
    const isLastMovable =
      provider.lockedLast || providers[index + 1]?.lockedLast;
    const voiceCatalog = voicesByProvider[provider.id];
    const voiceOptions =
      voiceCatalog?.options ?? SUGGESTED_TTS_VOICES[provider.id];
    const modelOptions = SUGGESTED_TTS_MODELS[provider.id];
    const isTesting = testingProviderId === provider.id;
    const feedback = sampleFeedback[provider.id];

    return (
      <div
        key={provider.id}
        className={`provider-fallback-card${!provider.enabled ? ' is-disabled' : ''}${
          activeCooldown ? ' is-exhausted' : ''
        }${isActive ? ' is-active' : ''}${provider.enabled && missingKey ? ' is-missing-key' : ''}`}
      >
        <div className="provider-card-top">
          <label className="provider-toggle-label">
            <input
              type="checkbox"
              checked={provider.enabled}
              onChange={(e) =>
                updateProvider(provider.id, { enabled: e.target.checked })
              }
            />
            {provider.enabled && (
              <span className="provider-order-badge">{index + 1}.</span>
            )}
            <strong>{provider.label}</strong>
          </label>

          <div className="provider-card-meta">
            <span className="provider-usage-pill" title="Chamadas hoje">
              Hoje: {usageCount}
            </span>
            {provider.lockedLast && (
              <span className="provider-state-badge is-locked">
                Sempre último
              </span>
            )}
            {provider.enabled && missingKey && (
              <span className="provider-state-badge is-missing-key">
                Sem chave — será ignorado
              </span>
            )}
            {isActive && (
              <span className="provider-state-badge is-active">Em uso</span>
            )}
            {activeCooldown && (
              <span
                className="provider-state-badge is-exhausted"
                title={activeCooldown.reason}
              >
                Esgotado até {formatCooldownUntilTime(activeCooldown.until)}
              </span>
            )}
            {provider.enabled && !provider.lockedLast && (
              <div className="provider-order-actions">
                <button
                  type="button"
                  className="provider-move-btn"
                  disabled={index === 0}
                  onClick={() =>
                    onChange(moveProviderInList(providers, index, 'up'))
                  }
                  aria-label={`Mover ${provider.label} para cima`}
                  title="Subir prioridade"
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="provider-move-btn"
                  disabled={Boolean(isLastMovable)}
                  onClick={() =>
                    onChange(moveProviderInList(providers, index, 'down'))
                  }
                  aria-label={`Mover ${provider.label} para baixo`}
                  title="Descer prioridade"
                >
                  ↓
                </button>
              </div>
            )}
          </div>
        </div>

        {provider.notice && (
          <p
            className={`provider-card-notice${
              provider.requiresBillingOrCard ? ' is-billing-warning' : ''
            }`}
          >
            <span className="studio-inline-icon">
              {provider.requiresBillingOrCard ? (
                <IconAlertTriangle size={13} />
              ) : (
                <IconInfo size={13} />
              )}
            </span>
            <span>{provider.notice}</span>
          </p>
        )}

        {provider.enabled && (
          <>
            <div className="provider-card-fields">
              {provider.id !== 'geminiTts' && provider.id !== 'kokoro' && (
                <label className="provider-inline-field">
                  <span>Chave de API</span>
                  <input
                    type="password"
                    value={provider.apiKey}
                    onChange={(e) =>
                      updateProvider(provider.id, { apiKey: e.target.value })
                    }
                    placeholder={`Cole a chave do ${provider.label}`}
                    autoComplete="off"
                  />
                </label>
              )}

              {provider.id === 'azureSpeech' && (
                <label className="provider-inline-field">
                  <span>Região Azure</span>
                  <input
                    type="text"
                    value={provider.region ?? 'brazilsouth'}
                    onChange={(e) =>
                      updateProvider(provider.id, { region: e.target.value })
                    }
                    placeholder="brazilsouth"
                  />
                </label>
              )}

              {modelOptions.length > 0 && provider.id !== 'azureSpeech' && (
                <SelectWithCustom
                  label="Modelo"
                  value={provider.model ?? modelOptions[0].id}
                  options={modelOptions}
                  onChange={(model) => updateProvider(provider.id, { model })}
                  placeholder="ID do modelo de voz"
                />
              )}

              <SelectWithCustom
                label="Voz (pt-BR primeiro)"
                value={provider.voice}
                options={voiceOptions}
                onChange={(voice) => updateProvider(provider.id, { voice })}
                placeholder="ID da voz (ex.: voice_...)"
                onRefresh={
                  provider.id !== 'geminiTts'
                    ? () => void loadVoicesForProvider(provider)
                    : undefined
                }
                isLoading={Boolean(loadingVoices[provider.id])}
                sourceLabel={
                  voiceCatalog?.source === 'live' ? 'ao vivo' : 'sugeridas'
                }
              />
            </div>

            {onTestAudioPlay && (
              <div className="provider-sample-row">
                <button
                  type="button"
                  className="provider-sample-btn"
                  disabled={isTesting || missingKey}
                  onClick={() => void handlePlaySample(provider)}
                  title={
                    missingKey
                      ? 'Configure uma chave de API para ouvir a amostra'
                      : 'Gera uma frase curta de teste (só consome cota ao clicar)'
                  }
                >
                  {isTesting ? (
                    <>
                      <IconLoader size={13} /> Gerando amostra...
                    </>
                  ) : (
                    <>
                      <IconPlay size={12} /> Ouvir amostra
                    </>
                  )}
                </button>
                <span className="provider-sample-hint">
                  {provider.id === 'kokoro'
                    ? 'Local e sem cota.'
                    : 'Só gasta cota quando você clicar.'}
                </span>
              </div>
            )}

            {voiceCatalog?.warning && (
              <p className="provider-card-notice is-billing-warning">
                <span className="studio-inline-icon">
                  <IconAlertTriangle size={13} />
                </span>
                <span>{voiceCatalog.warning}</span>
              </p>
            )}

            {feedback && (
              <p
                className={`provider-card-notice${
                  feedback.type === 'error' ? ' is-billing-warning' : ' is-success'
                }`}
              >
                <span className="studio-inline-icon">
                  {feedback.type === 'error' ? (
                    <IconAlertTriangle size={13} />
                  ) : (
                    <IconCheck size={13} />
                  )}
                </span>
                <span>{feedback.message}</span>
              </p>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="provider-fallback-section">
      <div className="provider-fallback-header">
        <div>
          <strong>Provedores de voz com reserva automática</strong>
          <p className="field-hint">
            Ordem padrão: Gemini TTS → reservas configuradas →{' '}
            <strong>Kokoro local</strong> (sempre por último). Limites e vozes
            verificados em {CATALOG_VERIFIED_DATE}.
          </p>
        </div>
        {hasAnyCooldown && onResetCooldowns && (
          <button
            type="button"
            className="provider-reset-btn"
            onClick={onResetCooldowns}
          >
            Limpar esgotados
          </button>
        )}
      </div>

      {(voiceStatus?.activeProviderLabel || voiceStatus?.fallbackReason) && (
        <div className="provider-runtime-banner" role="status" aria-live="polite">
          <span>
            <strong>Voz em uso:</strong>{' '}
            {voiceStatus.activeProviderLabel || 'Aguardando primeira fala'}
          </span>
          {voiceStatus.fallbackReason && (
            <span className="provider-switch-reason">
              Motivo da última troca: {voiceStatus.fallbackReason}
            </span>
          )}
        </div>
      )}

      <div className="provider-group-block">
        <div className="provider-group-title">
          Ativos ({activeProviders.length})
        </div>
        <div className="provider-fallback-list">
          {activeProviders.map(({ provider, index }) =>
            renderCard(provider, index),
          )}
        </div>
      </div>

      {availableProviders.length > 0 && (
        <div className="provider-group-block">
          <div className="provider-group-title">
            Disponíveis ({availableProviders.length})
          </div>
          <div className="provider-fallback-list">
            {availableProviders.map(({ provider, index }) =>
              renderCard(provider, index),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
