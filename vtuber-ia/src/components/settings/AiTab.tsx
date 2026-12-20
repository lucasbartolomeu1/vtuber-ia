import {
  AITuberOnAirCore,
  OPENROUTER_DEPRECATED_MODELS,
  type XaiReasoningEffort,
  getDefaultXaiReasoningEffort,
  getXaiSupportedReasoningEfforts,
  isOpenAIReasoningModel,
  isXaiReasoningEffortModel,
  normalizeXaiReasoningEffort,
} from '@aituber-onair/core';
import { useState } from 'react';
import { useGeminiNanoStatus } from '../../hooks/useGeminiNanoStatus';
import type { UseHardwareProfileResult } from '../../hooks/useHardwareProfile';
import {
  BUDGET_PRESETS,
  estimateMonthlyCostUsd,
  type BudgetPresetId,
} from '../../lib/budgetPresets';
import type { MoodState } from '../../lib/cognitiveEngine';
import { buildHardwareRecommendation } from '../../lib/hardwareProfile';
import { getLlmModelLabel } from '../../lib/llmModels';
import {
  createDefaultLlmFallbackProviders,
  type ProviderCooldownMap,
  type ProviderRuntimeStatus,
} from '../../lib/providerFallback';
import type { DailyUsageCounts } from '../../lib/usageCounter';
import { OpenRouterModelPicker } from '../../openrouterCatalog';
import type { ChatProviderOption } from '../../types/settings';
import { LocalLlmSetup } from '../LocalLlmSetup';
import { LlmFallbackEditor } from '../ProviderFallbackEditor';
import { ScreenVisionPanel } from '../ScreenVisionPanel';
import { StreamSettings } from '../StreamSettings';
import { PROVIDERS } from './settingsConstants';
import type {
  ScreenVisionController,
  SettingsHook,
} from './settingsTypes';

export interface AiTabProps {
  isActive: boolean;
  disabled: boolean;
  settings: SettingsHook['settings'];
  availableModels: SettingsHook['availableModels'];
  getApiKeyForProvider: SettingsHook['getApiKeyForProvider'];
  applyBudgetPreset: SettingsHook['applyBudgetPreset'];
  updateLlmFallbackProviders: SettingsHook['updateLlmFallbackProviders'];
  updateCognitive: SettingsHook['updateCognitive'];
  updateLLMProvider: SettingsHook['updateLLMProvider'];
  updateLLMModel: SettingsHook['updateLLMModel'];
  updateLLMApiKey: SettingsHook['updateLLMApiKey'];
  updateLLMEndpoint: SettingsHook['updateLLMEndpoint'];
  updateXaiReasoningEffort: SettingsHook['updateXaiReasoningEffort'];
  updateScreenVisionDeviceId: SettingsHook['updateScreenVisionDeviceId'];
  updateScreenVisionPrompt: SettingsHook['updateScreenVisionPrompt'];
  updateScreenVisionSettings: SettingsHook['updateScreenVisionSettings'];
  updateStreamPlatform: SettingsHook['updateStreamPlatform'];
  updateYoutubeApiKey: SettingsHook['updateYoutubeApiKey'];
  updateYoutubeLiveId: SettingsHook['updateYoutubeLiveId'];
  updateYoutubeEnabled: SettingsHook['updateYoutubeEnabled'];
  updateYoutubeCommentIntervalMs: SettingsHook['updateYoutubeCommentIntervalMs'];
  updateTwitchClientId: SettingsHook['updateTwitchClientId'];
  updateTwitchAccessToken: SettingsHook['updateTwitchAccessToken'];
  updateTwitchChannel: SettingsHook['updateTwitchChannel'];
  updateTwitchEnabled: SettingsHook['updateTwitchEnabled'];
  updateTwitchCommentIntervalMs: SettingsHook['updateTwitchCommentIntervalMs'];
  updateCommentIntelligenceEnabled: SettingsHook['updateCommentIntelligenceEnabled'];
  updateCommentIntelligenceMode: SettingsHook['updateCommentIntelligenceMode'];
  updateCommentIntelligenceJev: SettingsHook['updateCommentIntelligenceJev'];
  updateCommentIntelligenceStreamTopic: SettingsHook['updateCommentIntelligenceStreamTopic'];
  updateCommentIntelligenceStreamTitle: SettingsHook['updateCommentIntelligenceStreamTitle'];
  updateCommentIntelligenceTopicFilter: SettingsHook['updateCommentIntelligenceTopicFilter'];
  updateCommentIntelligenceAnalysisIntervalMs: SettingsHook['updateCommentIntelligenceAnalysisIntervalMs'];
  updateCommentIntelligenceMaxCommentsPerBatch: SettingsHook['updateCommentIntelligenceMaxCommentsPerBatch'];
  updateCommentIntelligenceMinCommentsForLLMAnalysis: SettingsHook['updateCommentIntelligenceMinCommentsForLLMAnalysis'];
  updateCommentIntelligenceBlockHighRiskViewers: SettingsHook['updateCommentIntelligenceBlockHighRiskViewers'];
  updateCommentIntelligenceViewerBlockDurationMs: SettingsHook['updateCommentIntelligenceViewerBlockDurationMs'];
  updateManneriEnabled: SettingsHook['updateManneriEnabled'];
  updateManneriSimilarityThreshold: SettingsHook['updateManneriSimilarityThreshold'];
  updateManneriLookbackWindow: SettingsHook['updateManneriLookbackWindow'];
  updateManneriInterventionCooldownMs: SettingsHook['updateManneriInterventionCooldownMs'];
  updateManneriMinMessageLength: SettingsHook['updateManneriMinMessageLength'];
  llmStatus?: ProviderRuntimeStatus;
  llmCooldowns?: ProviderCooldownMap;
  onResetProviderCooldowns?: () => void;
  dailyUsage?: DailyUsageCounts;
  moodState?: MoodState;
  onResetMood?: () => void;
  screenVisionController: ScreenVisionController;
  hardwareProfile?: UseHardwareProfileResult;
  streamErrorMessage?: string;
}

export function AiTab({
  isActive,
  disabled,
  settings,
  availableModels,
  getApiKeyForProvider,
  applyBudgetPreset,
  updateLlmFallbackProviders,
  updateCognitive,
  updateLLMProvider,
  updateLLMModel,
  updateLLMApiKey,
  updateLLMEndpoint,
  updateXaiReasoningEffort,
  updateScreenVisionDeviceId,
  updateScreenVisionPrompt,
  updateScreenVisionSettings,
  updateStreamPlatform,
  updateYoutubeApiKey,
  updateYoutubeLiveId,
  updateYoutubeEnabled,
  updateYoutubeCommentIntervalMs,
  updateTwitchClientId,
  updateTwitchAccessToken,
  updateTwitchChannel,
  updateTwitchEnabled,
  updateTwitchCommentIntervalMs,
  updateCommentIntelligenceEnabled,
  updateCommentIntelligenceMode,
  updateCommentIntelligenceJev,
  updateCommentIntelligenceStreamTopic,
  updateCommentIntelligenceStreamTitle,
  updateCommentIntelligenceTopicFilter,
  updateCommentIntelligenceAnalysisIntervalMs,
  updateCommentIntelligenceMaxCommentsPerBatch,
  updateCommentIntelligenceMinCommentsForLLMAnalysis,
  updateCommentIntelligenceBlockHighRiskViewers,
  updateCommentIntelligenceViewerBlockDurationMs,
  updateManneriEnabled,
  updateManneriSimilarityThreshold,
  updateManneriLookbackWindow,
  updateManneriInterventionCooldownMs,
  updateManneriMinMessageLength,
  llmStatus,
  llmCooldowns,
  onResetProviderCooldowns,
  dailyUsage,
  moodState,
  onResetMood,
  screenVisionController,
  hardwareProfile,
  streamErrorMessage,
}: AiTabProps) {
  const committedEndpoint = settings.llm.endpoint || '';
  const [endpointDraft, setEndpointDraft] = useState(committedEndpoint);
  const [streamSections, setStreamSections] = useState({
    stream: true,
    commentIntelligence: true,
    manneri: true,
  });

  const toggleStreamSection = (
    key: 'stream' | 'commentIntelligence' | 'manneri',
  ) => {
    setStreamSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const commitEndpoint = (endpoint: string) => {
    setEndpointDraft(endpoint);
    if (endpoint !== committedEndpoint) {
      updateLLMEndpoint(endpoint);
    }
  };

  const isOpenAIGPT5Model =
    settings.llm.provider === 'openai' &&
    isOpenAIReasoningModel(settings.llm.model);
  const isXaiReasoningEffortModelSelected =
    settings.llm.provider === 'xai' &&
    isXaiReasoningEffortModel(settings.llm.model);
  const xaiReasoningEffortValue: XaiReasoningEffort =
    isXaiReasoningEffortModelSelected
      ? normalizeXaiReasoningEffort(
          settings.llm.model,
          settings.llm.xaiReasoningEffort ||
            getDefaultXaiReasoningEffort(settings.llm.model),
        ) || 'none'
      : 'none';
  const xaiSupportedReasoningEfforts =
    settings.llm.provider === 'xai'
      ? getXaiSupportedReasoningEfforts(settings.llm.model)
      : [];
  const geminiNano = useGeminiNanoStatus(
    settings.llm.provider === 'gemini-nano',
  );

  return (
    <div
      id="settings-tabpanel-ai"
      role="tabpanel"
      aria-labelledby="settings-tab-ai"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Configure a ordem dos provedores de IA com reserva automática (chaves
          salvas apenas localmente no seu navegador).
        </p>

        {/* Phase 9: Budget Preset Selector + Transparent Cost Estimate */}
        {(() => {
          const activePresetId: BudgetPresetId =
            settings.llm.budgetPreset ?? 'free';
          const activePreset =
            BUDGET_PRESETS.find((p) => p.id === activePresetId) ??
            BUDGET_PRESETS[0];
          const llmProviders =
            settings.llm.fallbackProviders ??
            createDefaultLlmFallbackProviders();
          const costEstimate = dailyUsage
            ? estimateMonthlyCostUsd(dailyUsage, llmProviders)
            : null;
          return (
            <div className="settings-field" style={{ marginBottom: 14 }}>
              <label htmlFor="budget-preset-select">
                Preset de Orçamento (100% opcional — sem assinatura)
              </label>
              <select
                id="budget-preset-select"
                value={activePresetId}
                onChange={(e) =>
                  applyBudgetPreset(e.target.value as BudgetPresetId)
                }
              >
                {BUDGET_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} — {preset.priceRangeLabel}
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">{activePreset.description}</p>
              {costEstimate && (
                <p
                  className="settings-field-hint"
                  style={{
                    color: costEstimate.hasPaidUsage ? '#facc15' : '#86efac',
                    marginTop: 4,
                  }}
                >
                  Estimativa aproximada com o uso de hoje:{' '}
                  <strong>
                    {costEstimate.monthlyUsd <= 0
                      ? 'US$ 0,00/mês (100% grátis)'
                      : `~US$ ${costEstimate.monthlyUsd.toFixed(2)}/mês (hoje: ~US$ ${costEstimate.dailyUsd.toFixed(3)})`}
                  </strong>
                </p>
              )}
            </div>
          );
        })()}

        <LlmFallbackEditor
          providers={
            settings.llm.fallbackProviders ??
            createDefaultLlmFallbackProviders()
          }
          onChange={updateLlmFallbackProviders}
          status={llmStatus}
          cooldowns={llmCooldowns}
          usageByProvider={dailyUsage?.byLlmProvider}
          onResetCooldowns={onResetProviderCooldowns}
        />

        {/* Phase 9: Inteligência & Humor (Arquitetura Cognitiva) */}
        <div
          className="settings-field"
          style={{
            marginTop: 16,
            padding: 12,
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.08)',
            background: 'rgba(255,255,255,0.02)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <label style={{ margin: 0 }}>
              Inteligência &amp; Humor (Camadas Cognitivas)
            </label>
            {onResetMood && (
              <button
                type="button"
                className="settings-file-trigger"
                onClick={onResetMood}
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                Resetar humor
              </button>
            )}
          </div>

          <label
            htmlFor="cognitive-mood-decay"
            style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
          >
            <input
              id="cognitive-mood-decay"
              type="checkbox"
              checked={settings.cognitive.moodDecayEnabled}
              onChange={(e) =>
                updateCognitive({ moodDecayEnabled: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Humor dinâmico (Mood Decay contínuo que retorna ao padrão da
            personalidade)
          </label>

          <label
            htmlFor="cognitive-anti-repetition"
            style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
          >
            <input
              id="cognitive-anti-repetition"
              type="checkbox"
              checked={settings.cognitive.antiRepetitionEnabled}
              onChange={(e) =>
                updateCognitive({ antiRepetitionEnabled: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Anti-repetição nativo em pt-BR (evita repetir aberturas e bordões
            recentes)
          </label>

          <label
            htmlFor="cognitive-rolling-summary"
            style={{ display: 'block', marginBottom: 6, fontWeight: 400 }}
          >
            <input
              id="cognitive-rolling-summary"
              type="checkbox"
              checked={settings.cognitive.rollingSummaryEnabled}
              onChange={(e) =>
                updateCognitive({ rollingSummaryEnabled: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Resumo rolling da live atual (desligado por padrão para economizar
            cota grátis)
          </label>

          {moodState && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                gap: 8,
                marginTop: 10,
              }}
            >
              {(
                [
                  ['Humor', moodState.humor],
                  ['Energia', moodState.energia],
                  ['Carinho', moodState.carinho],
                  ['Caos', moodState.caos],
                  ['Irritação', moodState.irritacao],
                ] as const
              ).map(([label, value]) => (
                <div key={label} style={{ fontSize: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 3,
                      color: 'var(--studio-text-muted, #9ea3ae)',
                    }}
                  >
                    <span>{label}</span>
                    <span>{value}%</span>
                  </div>
                  <div
                    style={{
                      height: 5,
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.08)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, Math.max(0, value))}%`,
                        height: '100%',
                        background: '#1fb5a3',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <details className="settings-advanced">
          <summary>Compatibilidade legada (motor único)</summary>
          <div className="settings-advanced-body">
            <div className="settings-field">
              <label htmlFor="llm-provider">Serviço de IA</label>
              <select
                id="llm-provider"
                value={settings.llm.provider}
                onChange={(e) =>
                  updateLLMProvider(e.target.value as ChatProviderOption)
                }
                disabled={disabled}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value} disabled={p.disabled}>
                    {p.label}
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">
                Serviço que pensa e gera as respostas da VTuber. Recomendado:
                Gemini (camada grátis).
              </p>
            </div>

            {settings.llm.provider !== 'gemini-nano' && (
              <div className="settings-field">
                <label htmlFor="llm-apikey">
                  Chave de API ({settings.llm.provider})
                  {settings.llm.provider === 'openai-compatible'
                    ? ' (opcional)'
                    : ''}
                </label>
                <input
                  id="llm-apikey"
                  type="password"
                  value={getApiKeyForProvider(settings.llm.provider)}
                  onChange={(e) =>
                    updateLLMApiKey(settings.llm.provider, e.target.value)
                  }
                  placeholder={
                    settings.llm.provider === 'openai-compatible'
                      ? 'Informe apenas se necessário'
                      : 'Cole sua chave aqui'
                  }
                  disabled={disabled}
                />
                <p className="settings-field-hint">
                  Fica salva apenas no seu navegador e nunca é enviada para o
                  Git.
                </p>
              </div>
            )}

            {settings.llm.provider === 'openai-compatible' ? (
              <LocalLlmSetup
                endpoint={endpointDraft}
                onEndpointChange={setEndpointDraft}
                onEndpointCommit={commitEndpoint}
                model={settings.llm.model}
                onModelChange={updateLLMModel}
                apiKey={getApiKeyForProvider(settings.llm.provider)}
                disabled={disabled}
              />
            ) : settings.llm.provider === 'openrouter' ? (
              <div className="settings-field">
                <OpenRouterModelPicker
                  hiddenModelIds={OPENROUTER_DEPRECATED_MODELS}
                  value={settings.llm.model}
                  legacyModels={
                    settings.llm.openRouterDynamicFreeModels?.models
                  }
                  onChange={updateLLMModel}
                  curatedModels={AITuberOnAirCore.getSupportedModels(
                    'openrouter',
                  ).map((id) => ({ id }))}
                  disabled={disabled}
                  locale="ja"
                />
              </div>
            ) : (
              <div className="settings-field">
                <label htmlFor="llm-model">Modelo de IA</label>
                <select
                  id="llm-model"
                  value={settings.llm.model}
                  onChange={(e) => updateLLMModel(e.target.value)}
                  disabled={disabled}
                >
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {settings.llm.provider === 'deepseek' &&
                      m === 'deepseek-flash'
                        ? 'DeepSeek V4.1 Flash 1017 (deepseek-flash)'
                        : getLlmModelLabel(settings.llm.provider, m)}
                    </option>
                  ))}
                </select>
                <p className="settings-field-hint">
                  Modelo usado para responder. Padrão gratuito recomendado:
                  gemini-3.5-flash-lite.
                </p>
              </div>
            )}
          </div>
        </details>

        {dailyUsage && (
          <div className="settings-mode-help" style={{ marginTop: 12 }}>
            <p>
              <strong>Uso hoje ({dailyUsage.date}):</strong> IA:{' '}
              {dailyUsage.llmCalls} · Voz Gemini: {dailyUsage.geminiTtsCalls} ·
              Kokoro reserva: {dailyUsage.kokoroFallbackCalls}
            </p>
            <p>
              Acompanhe para não ultrapassar a cota diária da camada grátis.
            </p>
          </div>
        )}

        <details className="settings-advanced">
          <summary>Opções avançadas de IA e live</summary>
          <div className="settings-advanced-body">
            {isOpenAIGPT5Model && (
              <p className="settings-field-hint">
                Modelos de raciocínio da OpenAI usam respostas bem curtas neste
                app.
              </p>
            )}

            {settings.llm.provider === 'xai' && (
              <div className="settings-field">
                <label htmlFor="xai-reasoning-effort">
                  Esforço de raciocínio (xAI)
                </label>
                <select
                  id="xai-reasoning-effort"
                  value={xaiReasoningEffortValue}
                  onChange={(e) =>
                    updateXaiReasoningEffort(
                      e.target.value as XaiReasoningEffort,
                    )
                  }
                  disabled={disabled || !isXaiReasoningEffortModelSelected}
                >
                  {xaiSupportedReasoningEfforts.map((effort) => (
                    <option key={effort} value={effort}>
                      {effort === 'none'
                        ? 'Nenhum'
                        : effort === 'xhigh'
                          ? 'Muito alto'
                          : `${effort[0].toUpperCase()}${effort.slice(1)}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {settings.llm.provider === 'gemini-nano' && (
              <div className="settings-field">
                <small>
                  O Gemini Nano roda localmente no Chrome (não precisa de chave
                  de API).
                </small>
                <small>{geminiNano.statusText}</small>
                {geminiNano.downloadProgress != null && (
                  <small>{geminiNano.downloadProgress}%</small>
                )}
                {geminiNano.status === 'downloadable' && (
                  <button
                    type="button"
                    className="settings-action-button"
                    onClick={() => geminiNano.prepareModel()}
                    disabled={disabled || geminiNano.isPreparing}
                  >
                    {geminiNano.isPreparing
                      ? 'Preparando...'
                      : 'Preparar modelo'}
                  </button>
                )}
              </div>
            )}

            <div className="settings-section" style={{ marginTop: 10 }}>
              <h3>Visão de tela</h3>
              <ScreenVisionPanel
                disabled={disabled}
                settings={settings.screenVision}
                controller={screenVisionController}
                visionCallsToday={dailyUsage?.visionCalls ?? 0}
                hardwareRecommendation={
                  hardwareProfile?.profile
                    ? buildHardwareRecommendation(
                        hardwareProfile.profile,
                        settings.system.concurrentGaming,
                        hardwareProfile.services,
                      )
                    : null
                }
                onUpdateSettings={updateScreenVisionSettings}
                onDeviceIdChange={updateScreenVisionDeviceId}
                onPromptChange={updateScreenVisionPrompt}
              />
            </div>

            <StreamSettings
              stream={settings.stream}
              commentIntelligence={settings.commentIntelligence}
              manneri={settings.manneri}
              disabled={disabled}
              isExpanded={streamSections.stream}
              isCommentIntelligenceExpanded={streamSections.commentIntelligence}
              isManneriExpanded={streamSections.manneri}
              onToggleExpand={() => toggleStreamSection('stream')}
              onToggleCommentIntelligence={() =>
                toggleStreamSection('commentIntelligence')
              }
              onToggleManneri={() => toggleStreamSection('manneri')}
              streamErrorMessage={streamErrorMessage}
              updateStreamPlatform={updateStreamPlatform}
              updateYoutubeApiKey={updateYoutubeApiKey}
              updateYoutubeLiveId={updateYoutubeLiveId}
              updateYoutubeEnabled={updateYoutubeEnabled}
              updateYoutubeCommentIntervalMs={updateYoutubeCommentIntervalMs}
              updateTwitchClientId={updateTwitchClientId}
              updateTwitchAccessToken={updateTwitchAccessToken}
              updateTwitchChannel={updateTwitchChannel}
              updateTwitchEnabled={updateTwitchEnabled}
              updateTwitchCommentIntervalMs={updateTwitchCommentIntervalMs}
              updateCommentIntelligenceEnabled={
                updateCommentIntelligenceEnabled
              }
              updateCommentIntelligenceMode={updateCommentIntelligenceMode}
              updateCommentIntelligenceJev={updateCommentIntelligenceJev}
              updateCommentIntelligenceStreamTopic={
                updateCommentIntelligenceStreamTopic
              }
              updateCommentIntelligenceStreamTitle={
                updateCommentIntelligenceStreamTitle
              }
              updateCommentIntelligenceTopicFilter={
                updateCommentIntelligenceTopicFilter
              }
              updateCommentIntelligenceAnalysisIntervalMs={
                updateCommentIntelligenceAnalysisIntervalMs
              }
              updateCommentIntelligenceMaxCommentsPerBatch={
                updateCommentIntelligenceMaxCommentsPerBatch
              }
              updateCommentIntelligenceMinCommentsForLLMAnalysis={
                updateCommentIntelligenceMinCommentsForLLMAnalysis
              }
              updateCommentIntelligenceBlockHighRiskViewers={
                updateCommentIntelligenceBlockHighRiskViewers
              }
              updateCommentIntelligenceViewerBlockDurationMs={
                updateCommentIntelligenceViewerBlockDurationMs
              }
              updateManneriEnabled={updateManneriEnabled}
              updateManneriSimilarityThreshold={
                updateManneriSimilarityThreshold
              }
              updateManneriLookbackWindow={updateManneriLookbackWindow}
              updateManneriInterventionCooldownMs={
                updateManneriInterventionCooldownMs
              }
              updateManneriMinMessageLength={updateManneriMinMessageLength}
            />
          </div>
        </details>
      </div>
    </div>
  );
}
