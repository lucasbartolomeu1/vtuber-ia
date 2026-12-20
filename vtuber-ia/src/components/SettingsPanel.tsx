import { useState } from 'react';
import { useKokoroVoices } from '../hooks/useKokoroVoices';
import { formatErrorInPortuguese } from '../lib/errorMessages';
import { buildHardwareRecommendation } from '../lib/hardwareProfile';
import { DEFAULT_KOKORO_VOICE } from '../lib/personalityStorage';
import { createKokoroEngine } from '../lib/speechPipeline';
import { MemoryPanel } from './MemoryPanel';
import { ScreenVisionPanel } from './ScreenVisionPanel';
import { SystemProfilePanel } from './SystemProfilePanel';
import { AiTab } from './settings/AiTab';
import { AvatarTab } from './settings/AvatarTab';
import { MicTab } from './settings/MicTab';
import { PersonalityTab } from './settings/PersonalityTab';
import { SafetyTab } from './settings/SafetyTab';
import { StageTab } from './settings/StageTab';
import { TwitchTab } from './settings/TwitchTab';
import { VoiceTab } from './settings/VoiceTab';
import {
  SETTINGS_TABS,
  SETTINGS_TAB_GROUPS,
  renderSettingsTabIcon,
} from './settings/settingsConstants';
import type {
  SettingsPanelProps,
  SettingsTab,
  TwitchChatStats,
} from './settings/settingsTypes';

export type { SettingsTab, TwitchChatStats, SettingsPanelProps };

export function SettingsPanel({
  settings,
  updateCognitive,
  updateVoiceInputSttProvider,
  updateVoiceInputSttApiKey,
  updateVoiceInputLocalWhisperUrl,
  updateVoiceInputBargeInEnabled,
  applyBudgetPreset,
  moodState,
  onResetMood,
  availableModels,
  updateLLMProvider,
  updateLLMModel,
  updateLLMPersonalityId,
  updateLLMSystemPrompt,
  updateLLMApiKey,
  updateLLMEndpoint,
  updateLlmFallbackProviders,
  updateTtsFallbackProviders,
  updateXaiReasoningEffort,
  updateTTSEngine,
  updateTTSSpeaker,
  updateOpenAiCompatibleApiKey,
  updateOpenAiCompatibleApiUrl,
  updateOpenAiCompatibleModel,
  updateOpenAiCompatibleSpeed,
  updateOpenAiCompatibleInstructions,
  updateGeminiTtsEnabled,
  updateGeminiTtsCustomVoiceId,
  updateGeminiTtsModel,
  updateGeminiTtsLanguageCode,
  updateGeminiTtsPrompt,
  updateSpeechChunkMode,
  updateKokoroFallback,
  updateVoicevoxApiUrl,
  updateVoicepeakApiUrl,
  updateAivisSpeechApiUrl,
  updateAivisCloudApiKey,
  updateAivisCloudModelUuid,
  updateAivisCloudSpeakerUuid,
  updateAivisCloudStyleId,
  updateMinimaxApiKey,
  updateMinimaxGroupId,
  updateXaiLanguage,
  updateXaiCodec,
  updateXaiSampleRate,
  updateXaiBitRate,
  updateTtsField,
  updateOpenRouterTtsModel,
  updatePiperPlusBasePath,
  updatePiperPlusModelConfigFile,
  updatePiperPlusModelFile,
  updatePiperPlusVoiceFile,
  updatePiperPlusSpeed,
  updatePiperPlusNoiseScale,
  updateVisualBackgroundMode,
  updateVisualLayoutMode,
  updateVisualShowInputInBroadcast,
  updateVisualLipSyncGain,
  updateVisualExpressionIntensity,
  updateVisualVrmReactionControlMode,
  updateVisualVrmEmotionEffect,
  resetVisualVrmEmotionEffectMap,
  updateVisualEmotionExpressionMapping,
  resetVisualEmotionExpressionMapping,
  updateVisualMotionSettings,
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
  updateTwitchMaxQueueSize,
  updateTwitchMaxMessageAgeSec,
  updateTwitchIgnoredUsers,
  updateTwitchRolePriority,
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
  updateKizunaEnabled,
  updateArbitratorMode,
  updateArbitratorMuted,
  updateArbitratorIdlePromptEnabled,
  updateArbitratorIdlePromptDelaySec,
  updateSafety,
  resetSafetyBlockedTerms,
  updateStage,
  resetStage,
  updateSoundboard,
  updateObsWebsocket,
  updateSystemSettings,
  applyRecommendedSystemProfile,
  hardwareProfile,
  onOpenStage,
  onPreviewStageSubtitle,
  getApiKeyForProvider,
  initialTab = 'ai',
  isProcessing,
  backgroundImageUrl,
  streamErrorMessage,
  twitchStatus = 'disconnected',
  twitchConnectedChannel = '',
  twitchStats,
  onClearTwitchQueue,
  safetyLogs = [],
  onClearSafetyLogs,
  screenVisionController,
  voiceStatus,
  llmStatus,
  llmCooldowns,
  ttsCooldowns,
  onResetProviderCooldowns,
  dailyUsage,
  availableExpressions = [],
  avatarLibrary,
  personalitiesManager,
  memoryManager,
  activePersonalityName,
  onTestEmotion,
  onTestGesture,
  onTestVrmaFile,
  onTestSoundEffect,
  obsWebsocket,
  onTestAudioPlay,
  onBackgroundImageChange,
  onResetKizunaData,
}: SettingsPanelProps) {
  const disabled = isProcessing;
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState<SettingsTab>(initialTab);
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  const [kokoroTestStatus, setKokoroTestStatus] = useState<string>('');
  const [isTestingKokoro, setIsTestingKokoro] = useState(false);
  const kokoroVoices = useKokoroVoices(settings.tts.kokoroFallback.apiUrl, true);

  const handleTestKokoro = async (voiceOverride?: string) => {
    setIsTestingKokoro(true);
    setKokoroTestStatus('Testando Kokoro local...');
    try {
      const startedAt = performance.now();
      const engine = createKokoroEngine(settings.tts);
      const voice =
        (voiceOverride ?? settings.tts.kokoroFallback.voice).trim() ||
        DEFAULT_KOKORO_VOICE;
      let usedFallbackVoice = false;
      let buffer: ArrayBuffer;
      try {
        buffer = await engine.fetchAudio(
          {
            message: 'Olá! A voz reserva do Kokoro está funcionando.',
            style: 'talk',
          },
          voice,
          settings.tts.kokoroFallback.apiKey?.trim() || '',
        );
      } catch (voiceError) {
        if (voice !== DEFAULT_KOKORO_VOICE) {
          usedFallbackVoice = true;
          buffer = await engine.fetchAudio(
            {
              message: 'Olá! A voz reserva do Kokoro está funcionando.',
              style: 'talk',
            },
            DEFAULT_KOKORO_VOICE,
            settings.tts.kokoroFallback.apiKey?.trim() || '',
          );
        } else {
          throw voiceError;
        }
      }
      const elapsed = Math.round(performance.now() - startedAt);
      setKokoroTestStatus(
        usedFallbackVoice
          ? `Voz "${voice}" indisponível no Kokoro — usando padrão (${DEFAULT_KOKORO_VOICE}). Reproduzindo (${elapsed} ms)...`
          : `Kokoro OK (${elapsed} ms). Reproduzindo áudio...`,
      );
      if (onTestAudioPlay) {
        await onTestAudioPlay(buffer);
      }
      setKokoroTestStatus(
        usedFallbackVoice
          ? `Aviso: voz "${voice}" indisponível. Áudio reproduzido com a voz padrão (${DEFAULT_KOKORO_VOICE}) em ${elapsed} ms.`
          : `Kokoro OK! Áudio gerado em ${elapsed} ms.`,
      );
    } catch (error) {
      const friendly = formatErrorInPortuguese(error, 'kokoro');
      setKokoroTestStatus(
        `${friendly} Endereço atual: ${settings.tts.kokoroFallback.apiUrl || 'http://localhost:8880/v1'}.`,
      );
    } finally {
      setIsTestingKokoro(false);
    }
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % SETTINGS_TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex =
        (currentIndex - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = SETTINGS_TABS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = SETTINGS_TABS[nextIndex];
    setActiveTab(nextTab.id);
    const nextButton = document.getElementById(`settings-tab-${nextTab.id}`);
    nextButton?.focus();
  };

  return (
    <div className="settings-panel">
      <aside className="settings-sidebar">
        <div
          className="settings-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label="Categorias de configurações"
        >
          {SETTINGS_TAB_GROUPS.map((group) => (
            <div key={group.label} className="settings-nav-group">
              <div className="settings-nav-group-label" aria-hidden="true">
                {group.label}
              </div>
              {group.tabs.map((tabId) => {
                const index = SETTINGS_TABS.findIndex((t) => t.id === tabId);
                const tab = SETTINGS_TABS[index];
                if (!tab) return null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`settings-tab-${tab.id}`}
                    tabIndex={activeTab === tab.id ? 0 : -1}
                    aria-selected={activeTab === tab.id}
                    aria-controls={`settings-tabpanel-${tab.id}`}
                    className={`settings-tab-button${activeTab === tab.id ? ' is-active' : ''}`}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    <span className="settings-tab-icon">
                      {renderSettingsTabIcon(tab.id)}
                    </span>
                    <span className="settings-tab-label">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </aside>

      <div className="settings-content">
        <AiTab
          isActive={activeTab === 'ai'}
          disabled={disabled}
          settings={settings}
          availableModels={availableModels}
          getApiKeyForProvider={getApiKeyForProvider}
          applyBudgetPreset={applyBudgetPreset}
          updateLlmFallbackProviders={updateLlmFallbackProviders}
          updateCognitive={updateCognitive}
          updateLLMProvider={updateLLMProvider}
          updateLLMModel={updateLLMModel}
          updateLLMApiKey={updateLLMApiKey}
          updateLLMEndpoint={updateLLMEndpoint}
          updateXaiReasoningEffort={updateXaiReasoningEffort}
          updateScreenVisionDeviceId={updateScreenVisionDeviceId}
          updateScreenVisionPrompt={updateScreenVisionPrompt}
          updateScreenVisionSettings={updateScreenVisionSettings}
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
          updateCommentIntelligenceEnabled={updateCommentIntelligenceEnabled}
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
          updateManneriSimilarityThreshold={updateManneriSimilarityThreshold}
          updateManneriLookbackWindow={updateManneriLookbackWindow}
          updateManneriInterventionCooldownMs={
            updateManneriInterventionCooldownMs
          }
          updateManneriMinMessageLength={updateManneriMinMessageLength}
          llmStatus={llmStatus}
          llmCooldowns={llmCooldowns}
          onResetProviderCooldowns={onResetProviderCooldowns}
          dailyUsage={dailyUsage}
          moodState={moodState}
          onResetMood={onResetMood}
          screenVisionController={screenVisionController}
          hardwareProfile={hardwareProfile}
          streamErrorMessage={streamErrorMessage}
        />

        <PersonalityTab
          isActive={activeTab === 'personality'}
          disabled={disabled}
          settings={settings}
          updateLLMPersonalityId={updateLLMPersonalityId}
          updateLLMSystemPrompt={updateLLMSystemPrompt}
          updateKizunaEnabled={updateKizunaEnabled}
          onResetKizunaData={onResetKizunaData}
          personalitiesManager={personalitiesManager}
          avatarLibrary={avatarLibrary}
          kokoroVoices={kokoroVoices}
          onTestKokoro={handleTestKokoro}
          isTestingKokoro={isTestingKokoro}
          kokoroTestStatus={kokoroTestStatus}
        />

        <VoiceTab
          isActive={activeTab === 'voice'}
          disabled={disabled}
          settings={settings}
          getApiKeyForProvider={getApiKeyForProvider}
          updateLLMApiKey={updateLLMApiKey}
          updateTtsFallbackProviders={updateTtsFallbackProviders}
          updateTTSEngine={updateTTSEngine}
          updateTTSSpeaker={updateTTSSpeaker}
          updateOpenAiCompatibleApiKey={updateOpenAiCompatibleApiKey}
          updateOpenAiCompatibleApiUrl={updateOpenAiCompatibleApiUrl}
          updateOpenAiCompatibleModel={updateOpenAiCompatibleModel}
          updateOpenAiCompatibleSpeed={updateOpenAiCompatibleSpeed}
          updateOpenAiCompatibleInstructions={
            updateOpenAiCompatibleInstructions
          }
          updateGeminiTtsEnabled={updateGeminiTtsEnabled}
          updateGeminiTtsCustomVoiceId={updateGeminiTtsCustomVoiceId}
          updateGeminiTtsModel={updateGeminiTtsModel}
          updateGeminiTtsLanguageCode={updateGeminiTtsLanguageCode}
          updateGeminiTtsPrompt={updateGeminiTtsPrompt}
          updateSpeechChunkMode={updateSpeechChunkMode}
          updateKokoroFallback={updateKokoroFallback}
          updateVoicevoxApiUrl={updateVoicevoxApiUrl}
          updateVoicepeakApiUrl={updateVoicepeakApiUrl}
          updateAivisSpeechApiUrl={updateAivisSpeechApiUrl}
          updateAivisCloudApiKey={updateAivisCloudApiKey}
          updateAivisCloudModelUuid={updateAivisCloudModelUuid}
          updateAivisCloudSpeakerUuid={updateAivisCloudSpeakerUuid}
          updateAivisCloudStyleId={updateAivisCloudStyleId}
          updateMinimaxApiKey={updateMinimaxApiKey}
          updateMinimaxGroupId={updateMinimaxGroupId}
          updateXaiLanguage={updateXaiLanguage}
          updateXaiCodec={updateXaiCodec}
          updateXaiSampleRate={updateXaiSampleRate}
          updateXaiBitRate={updateXaiBitRate}
          updateTtsField={updateTtsField}
          updateOpenRouterTtsModel={updateOpenRouterTtsModel}
          updatePiperPlusBasePath={updatePiperPlusBasePath}
          updatePiperPlusModelConfigFile={updatePiperPlusModelConfigFile}
          updatePiperPlusModelFile={updatePiperPlusModelFile}
          updatePiperPlusVoiceFile={updatePiperPlusVoiceFile}
          updatePiperPlusSpeed={updatePiperPlusSpeed}
          updatePiperPlusNoiseScale={updatePiperPlusNoiseScale}
          voiceStatus={voiceStatus}
          ttsCooldowns={ttsCooldowns}
          dailyUsage={dailyUsage}
          onResetProviderCooldowns={onResetProviderCooldowns}
          onTestAudioPlay={onTestAudioPlay}
          kokoroVoices={kokoroVoices}
          onTestKokoro={handleTestKokoro}
          isTestingKokoro={isTestingKokoro}
          kokoroTestStatus={kokoroTestStatus}
        />

        <AvatarTab
          isActive={activeTab === 'avatar'}
          disabled={disabled}
          settings={settings}
          avatarLibrary={avatarLibrary}
          availableExpressions={availableExpressions}
          backgroundImageUrl={backgroundImageUrl}
          onBackgroundImageChange={onBackgroundImageChange}
          onTestEmotion={onTestEmotion}
          onTestGesture={onTestGesture}
          onTestVrmaFile={onTestVrmaFile}
          updateVisualLipSyncGain={updateVisualLipSyncGain}
          updateVisualExpressionIntensity={updateVisualExpressionIntensity}
          updateVisualEmotionExpressionMapping={
            updateVisualEmotionExpressionMapping
          }
          resetVisualEmotionExpressionMapping={
            resetVisualEmotionExpressionMapping
          }
          updateVisualMotionSettings={updateVisualMotionSettings}
          updateVisualBackgroundMode={updateVisualBackgroundMode}
          updateVisualLayoutMode={updateVisualLayoutMode}
          updateVisualShowInputInBroadcast={updateVisualShowInputInBroadcast}
          updateVisualVrmReactionControlMode={
            updateVisualVrmReactionControlMode
          }
          updateVisualVrmEmotionEffect={updateVisualVrmEmotionEffect}
          resetVisualVrmEmotionEffectMap={resetVisualVrmEmotionEffectMap}
        />

        <TwitchTab
          isActive={activeTab === 'twitch'}
          disabled={disabled}
          settings={settings}
          twitchStatus={twitchStatus}
          twitchConnectedChannel={twitchConnectedChannel}
          twitchStats={twitchStats}
          streamErrorMessage={streamErrorMessage}
          onClearTwitchQueue={onClearTwitchQueue}
          updateStreamPlatform={updateStreamPlatform}
          updateTwitchChannel={updateTwitchChannel}
          updateTwitchEnabled={updateTwitchEnabled}
          updateTwitchCommentIntervalMs={updateTwitchCommentIntervalMs}
          updateTwitchMaxQueueSize={updateTwitchMaxQueueSize}
          updateTwitchMaxMessageAgeSec={updateTwitchMaxMessageAgeSec}
          updateTwitchIgnoredUsers={updateTwitchIgnoredUsers}
          updateTwitchRolePriority={updateTwitchRolePriority}
          updateCommentIntelligenceEnabled={updateCommentIntelligenceEnabled}
          updateCommentIntelligenceStreamTopic={
            updateCommentIntelligenceStreamTopic
          }
        />

        <MicTab
          isActive={activeTab === 'mic'}
          settings={settings}
          updateArbitratorMode={updateArbitratorMode}
          updateArbitratorMuted={updateArbitratorMuted}
          updateArbitratorIdlePromptEnabled={updateArbitratorIdlePromptEnabled}
          updateArbitratorIdlePromptDelaySec={
            updateArbitratorIdlePromptDelaySec
          }
          updateVoiceInputSttProvider={updateVoiceInputSttProvider}
          updateVoiceInputLocalWhisperUrl={updateVoiceInputLocalWhisperUrl}
          updateVoiceInputSttApiKey={updateVoiceInputSttApiKey}
          updateVoiceInputBargeInEnabled={updateVoiceInputBargeInEnabled}
        />

        <SafetyTab
          isActive={activeTab === 'safety'}
          settings={settings}
          safetyLogs={safetyLogs}
          onClearSafetyLogs={onClearSafetyLogs}
          updateSafety={updateSafety}
          resetSafetyBlockedTerms={resetSafetyBlockedTerms}
        />

        <StageTab
          isActive={activeTab === 'stage'}
          settings={settings}
          updateStage={updateStage}
          resetStage={resetStage}
          updateSoundboard={updateSoundboard}
          updateObsWebsocket={updateObsWebsocket}
          obsWebsocket={obsWebsocket}
          onOpenStage={onOpenStage}
          onPreviewStageSubtitle={onPreviewStageSubtitle}
          onTestSoundEffect={onTestSoundEffect}
        />

        {activeTab === 'system' && (
          <div
            role="tabpanel"
            id="settings-tabpanel-system"
            aria-labelledby="settings-tab-system"
            className="settings-section"
          >
            <div className="settings-section-body">
              <SystemProfilePanel
                profile={hardwareProfile?.profile ?? null}
                services={
                  hardwareProfile?.services ?? {
                    kokoro: false,
                    ollama: false,
                    lmStudio: false,
                    whisper: false,
                  }
                }
                isLoading={hardwareProfile?.isLoading ?? false}
                isRefreshing={hardwareProfile?.isRefreshing ?? false}
                error={hardwareProfile?.error ?? null}
                onRefresh={() => {
                  void hardwareProfile?.refresh();
                }}
                systemSettings={settings.system}
                useLocalKokoro={settings.tts.kokoroFallback.enabled}
                useLocalLlm={
                  settings.llm.provider === 'openai-compatible' ||
                  Boolean(
                    settings.llm.fallbackProviders?.some(
                      (entry) =>
                        entry.id === 'openai-compatible' && entry.enabled,
                    ),
                  )
                }
                useScreenVision={settings.screenVision.enabled}
                onUpdateSystemSettings={updateSystemSettings}
                onApplyRecommendation={applyRecommendedSystemProfile}
              />
            </div>
          </div>
        )}

        {activeTab === 'vision' && (
          <div
            role="tabpanel"
            id="settings-tabpanel-vision"
            aria-labelledby="settings-tab-vision"
            className="settings-section"
          >
            <div className="settings-section-body">
              <h3 style={{ marginTop: 0 }}>Visão de tela</h3>
              <p className="settings-field-hint" style={{ marginBottom: 14 }}>
                Permite que a VTuber veja uma janela do jogo/app ou a Câmera
                Virtual do OBS para comentar quando você perguntar (Modo
                Passivo) ou quando a cena mudar (Modo Proativo).
              </p>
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
          </div>
        )}

        {activeTab === 'memory' && memoryManager && (
          <div
            role="tabpanel"
            id="settings-tabpanel-memory"
            aria-labelledby="settings-tab-memory"
            className="settings-section"
          >
            <div className="settings-section-body">
              <MemoryPanel
                memoryManager={memoryManager}
                personalityId={
                  personalitiesManager?.activePersonality?.id ||
                  settings.llm.personalityId ||
                  'default'
                }
                personalityName={
                  activePersonalityName ||
                  personalitiesManager?.activePersonality?.name ||
                  'Personalidade atual'
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
