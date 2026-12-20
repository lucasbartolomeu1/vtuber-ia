import type { useKokoroVoices } from '../../hooks/useKokoroVoices';
import {
  createDefaultTtsFallbackProviders,
  type ProviderCooldownMap,
} from '../../lib/providerFallback';
import type { VoicePlaybackStatus } from '../../lib/speechPipeline';
import type { DailyUsageCounts } from '../../lib/usageCounter';
import { TtsFallbackEditor } from '../ProviderFallbackEditor';
import { LegacyTtsEnginesSection } from './LegacyTtsEnginesSection';
import type { SettingsHook } from './settingsTypes';

export interface VoiceTabProps {
  isActive: boolean;
  disabled: boolean;
  settings: SettingsHook['settings'];
  getApiKeyForProvider: SettingsHook['getApiKeyForProvider'];
  updateLLMApiKey: SettingsHook['updateLLMApiKey'];
  updateTtsFallbackProviders: SettingsHook['updateTtsFallbackProviders'];
  updateTTSEngine: SettingsHook['updateTTSEngine'];
  updateTTSSpeaker: SettingsHook['updateTTSSpeaker'];
  updateOpenAiCompatibleApiKey: SettingsHook['updateOpenAiCompatibleApiKey'];
  updateOpenAiCompatibleApiUrl: SettingsHook['updateOpenAiCompatibleApiUrl'];
  updateOpenAiCompatibleModel: SettingsHook['updateOpenAiCompatibleModel'];
  updateOpenAiCompatibleSpeed: SettingsHook['updateOpenAiCompatibleSpeed'];
  updateOpenAiCompatibleInstructions: SettingsHook['updateOpenAiCompatibleInstructions'];
  updateGeminiTtsEnabled: SettingsHook['updateGeminiTtsEnabled'];
  updateGeminiTtsCustomVoiceId: SettingsHook['updateGeminiTtsCustomVoiceId'];
  updateGeminiTtsModel: SettingsHook['updateGeminiTtsModel'];
  updateGeminiTtsLanguageCode: SettingsHook['updateGeminiTtsLanguageCode'];
  updateGeminiTtsPrompt: SettingsHook['updateGeminiTtsPrompt'];
  updateSpeechChunkMode: SettingsHook['updateSpeechChunkMode'];
  updateKokoroFallback: SettingsHook['updateKokoroFallback'];
  updateVoicevoxApiUrl: SettingsHook['updateVoicevoxApiUrl'];
  updateVoicepeakApiUrl: SettingsHook['updateVoicepeakApiUrl'];
  updateAivisSpeechApiUrl: SettingsHook['updateAivisSpeechApiUrl'];
  updateAivisCloudApiKey: SettingsHook['updateAivisCloudApiKey'];
  updateAivisCloudModelUuid: SettingsHook['updateAivisCloudModelUuid'];
  updateAivisCloudSpeakerUuid: SettingsHook['updateAivisCloudSpeakerUuid'];
  updateAivisCloudStyleId: SettingsHook['updateAivisCloudStyleId'];
  updateMinimaxApiKey: SettingsHook['updateMinimaxApiKey'];
  updateMinimaxGroupId: SettingsHook['updateMinimaxGroupId'];
  updateXaiLanguage: SettingsHook['updateXaiLanguage'];
  updateXaiCodec: SettingsHook['updateXaiCodec'];
  updateXaiSampleRate: SettingsHook['updateXaiSampleRate'];
  updateXaiBitRate: SettingsHook['updateXaiBitRate'];
  updateTtsField: SettingsHook['updateTtsField'];
  updateOpenRouterTtsModel: SettingsHook['updateOpenRouterTtsModel'];
  updatePiperPlusBasePath: SettingsHook['updatePiperPlusBasePath'];
  updatePiperPlusModelConfigFile: SettingsHook['updatePiperPlusModelConfigFile'];
  updatePiperPlusModelFile: SettingsHook['updatePiperPlusModelFile'];
  updatePiperPlusVoiceFile: SettingsHook['updatePiperPlusVoiceFile'];
  updatePiperPlusSpeed: SettingsHook['updatePiperPlusSpeed'];
  updatePiperPlusNoiseScale: SettingsHook['updatePiperPlusNoiseScale'];
  voiceStatus?: VoicePlaybackStatus;
  ttsCooldowns?: ProviderCooldownMap;
  dailyUsage?: DailyUsageCounts;
  onResetProviderCooldowns?: () => void;
  onTestAudioPlay?: (buffer: ArrayBuffer) => Promise<void>;
  kokoroVoices: ReturnType<typeof useKokoroVoices>;
  onTestKokoro: (voiceOverride?: string) => Promise<void>;
  isTestingKokoro: boolean;
  kokoroTestStatus: string;
}

export function VoiceTab({
  isActive,
  disabled,
  settings,
  getApiKeyForProvider,
  updateLLMApiKey,
  updateTtsFallbackProviders,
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
  voiceStatus,
  ttsCooldowns,
  dailyUsage,
  onResetProviderCooldowns,
  onTestAudioPlay,
  kokoroVoices,
  onTestKokoro,
  isTestingKokoro,
  kokoroTestStatus,
}: VoiceTabProps) {
  return (
    <div
      id="settings-tabpanel-voice"
      role="tabpanel"
      aria-labelledby="settings-tab-voice"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Configure a ordem das vozes com reserva automática. O Kokoro local
          fica sempre por último para garantir que a VTuber nunca fique muda.
        </p>

        <TtsFallbackEditor
          providers={
            settings.tts.fallbackProviders ??
            createDefaultTtsFallbackProviders()
          }
          onChange={updateTtsFallbackProviders}
          ttsSettings={settings.tts}
          geminiApiKey={getApiKeyForProvider('gemini')}
          voiceStatus={voiceStatus}
          cooldowns={ttsCooldowns}
          usageByProvider={dailyUsage?.byTtsProvider}
          onResetCooldowns={onResetProviderCooldowns}
          onTestAudioPlay={onTestAudioPlay}
        />

        {voiceStatus && voiceStatus.activeSource !== 'none' && (
          <div className="settings-mode-help" style={{ marginBottom: 10 }}>
            <p>
              <strong>Voz em uso:</strong>{' '}
              {voiceStatus.activeSource === 'gemini'
                ? 'Gemini TTS (principal)'
                : voiceStatus.activeSource === 'kokoro'
                  ? `Kokoro local (${voiceStatus.fallbackReason || 'reserva ativa'})`
                  : 'Outro motor'}
            </p>
          </div>
        )}

        <LegacyTtsEnginesSection
          disabled={disabled}
          settings={settings}
          getApiKeyForProvider={getApiKeyForProvider}
          updateLLMApiKey={updateLLMApiKey}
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
          kokoroVoices={kokoroVoices}
          onTestKokoro={onTestKokoro}
          isTestingKokoro={isTestingKokoro}
          kokoroTestStatus={kokoroTestStatus}
        />
      </div>
    </div>
  );
}
