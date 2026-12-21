import { useEffect, useState } from 'react';
import type { ChatMessage } from '../types/chat';
import { stripEmotionTags } from '../lib/emotionParser';
import type { VisualSettings } from '../types/settings';
import type { EmotionEffectAnchor } from '../lib/emotionEffectAnchor';
import type { VoicePlaybackStatus } from '../lib/speechPipeline';
import type { ProviderRuntimeStatus } from '../lib/providerFallback';
import type { TwitchConnectionStatus } from '../services/twitch/twitchService';
import {
  ARBITRATOR_MODE_LABELS,
  type ArbitratorMode,
} from '../lib/arbitrator';
import type {
  AvatarLookAtMode,
  AvatarMotionSettings,
  VrmMotionReaction,
} from '../lib/avatarMotion';
import type { VisemeWeights } from '../lib/visemeLipsync';
import type { VrmaTestRequest } from '../lib/vrmaLoader';
import type {
  VrmAvatarReaction,
  VrmEmotionEffectReaction,
  VrmEmotionEffectMap,
  VrmReactionControlMode,
} from '../lib/vrmReactions';
import type { SettingsTab } from './SettingsPanel';
import { AvatarBackground } from './AvatarPanel';
import { ChatLog } from './ChatLog';
import { ChatInput, type ChatVoiceInputProps } from './ChatInput';
import {
  IconBrain,
  IconEye,
  IconEyeOff,
  IconFileText,
  IconKeyboard,
  IconLoader,
  IconMessageSquare,
  IconPanelRight,
  IconPlay,
  IconSettings,
  IconShield,
  IconSkipForward,
  IconStage,
  IconStop,
  IconTrash,
  IconVolume,
  IconVolumeOff,
  IconX,
} from './StudioIcons';

export type AssistantStatus =
  | 'ready'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'paused'
  | 'error';

const ASSISTANT_STATUS_LABELS: Record<AssistantStatus, string> = {
  ready: 'Pronta',
  listening: 'Ouvindo...',
  thinking: 'Pensando...',
  speaking: 'Falando...',
  paused: 'Pausada',
  error: 'Erro',
};

interface ChatPanelProps {
  voiceInput: ChatVoiceInputProps;
  messages: ChatMessage[];
  partialResponse: string;
  isProcessing: boolean;
  assistantStatus: AssistantStatus;
  statusError?: string | null;
  onClearError?: () => void;
  warningMessage?: string | null;
  onClearWarning?: () => void;
  voiceStatus?: VoicePlaybackStatus;
  llmStatus?: ProviderRuntimeStatus;
  configuredLlmLabel?: string;
  configuredVoiceLabel?: string;
  twitchStatus?: TwitchConnectionStatus;
  twitchChannel?: string;
  onOpenTwitchSettings?: () => void;
  onOpenSettingsTab?: (tab: SettingsTab) => void;
  arbitratorMode?: ArbitratorMode;
  onArbitratorModeChange?: (mode: ArbitratorMode) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  isVisionActive?: boolean;
  onToggleVision?: () => void;
  onSkipSpeech?: () => void;
  emergencyStopped?: boolean;
  onEmergencyStop?: () => void;
  onResumeFromEmergency?: () => void;
  safetyLogCount?: number;
  safetyNotice?: string | null;
  onClearSafetyNotice?: () => void;
  onOpenSafetySettings?: () => void;
  onEndSession?: () => void;
  onOpenStage?: () => void;
  onOpenShortcutsHelp?: () => void;
  isSummarizingSession?: boolean;
  sessionTurnCount?: number;
  pendingSummariesCount?: number;
  memoryStatusMessage?: string | null;
  onClearMemoryStatus?: () => void;
  onOpenMemorySettings?: () => void;
  arbitratorQueueCount?: number;
  onClearChat?: () => void;
  switchNoticeDurationMs?: number;
  onSend: (text: string) => void;
  onToggleSettings: () => void;
  avatarId?: string;
  avatarUrl?: string;
  onAvatarLoadError?: (message: string) => void;
  mouthLevel?: number;
  mouthLevelRef?: { readonly current: number };
  visemesRef?: { readonly current: VisemeWeights };
  subscribeBreath?: (listener: () => void) => () => void;
  isSpeaking: boolean;
  isThinking?: boolean;
  lookAtMode?: AvatarLookAtMode;
  vrmaTestRequest?: VrmaTestRequest | null;
  avatarReaction?: VrmAvatarReaction | null;
  emotionEffectReaction?: VrmEmotionEffectReaction | null;
  motionReaction?: VrmMotionReaction | null;
  motionSettings?: AvatarMotionSettings;
  vrmFpsCap?: 30 | 60;
  vrmPixelRatioScale?: number;
  reactionControlMode: VrmReactionControlMode;
  emotionEffectMap: VrmEmotionEffectMap;
  effectAnchor: EmotionEffectAnchor;
  onEffectAnchorChange: (anchor: EmotionEffectAnchor) => void;
  onEffectAnchorReset: () => void;
  onAvailableExpressionsChange?: (expressions: string[]) => void;
  backgroundImageUrl?: string | null;
  visual: VisualSettings;
}

export function ChatPanel({
  messages,
  partialResponse,
  isProcessing,
  assistantStatus,
  statusError,
  onClearError,
  warningMessage,
  onClearWarning,
  voiceStatus,
  llmStatus,
  configuredLlmLabel,
  configuredVoiceLabel,
  twitchStatus = 'disconnected',
  twitchChannel = '',
  onOpenTwitchSettings,
  onOpenSettingsTab,
  arbitratorMode = 'both',
  onArbitratorModeChange,
  isMuted = false,
  onToggleMute,
  isVisionActive = false,
  onToggleVision,
  onSkipSpeech,
  emergencyStopped = false,
  onEmergencyStop,
  onResumeFromEmergency,
  safetyLogCount = 0,
  safetyNotice,
  onClearSafetyNotice,
  onOpenSafetySettings,
  onEndSession,
  onOpenStage,
  onOpenShortcutsHelp,
  isSummarizingSession = false,
  sessionTurnCount = 0,
  pendingSummariesCount = 0,
  memoryStatusMessage,
  onClearMemoryStatus,
  onOpenMemorySettings,
  arbitratorQueueCount = 0,
  onClearChat,
  switchNoticeDurationMs = 8000,
  onSend,
  onToggleSettings,
  avatarId,
  avatarUrl,
  onAvatarLoadError,
  mouthLevel = 0,
  mouthLevelRef,
  visemesRef,
  subscribeBreath,
  isSpeaking,
  isThinking = false,
  lookAtMode = 'camera',
  vrmaTestRequest = null,
  avatarReaction,
  emotionEffectReaction,
  motionReaction,
  motionSettings,
  vrmFpsCap = 60,
  vrmPixelRatioScale = 1,
  reactionControlMode,
  emotionEffectMap,
  effectAnchor,
  onEffectAnchorChange,
  onEffectAnchorReset,
  onAvailableExpressionsChange,
  backgroundImageUrl,
  visual,
  voiceInput,
}: ChatPanelProps) {
  const [chatDockOpen, setChatDockOpen] = useState(true);
  const [dismissedSwitchKey, setDismissedSwitchKey] = useState<string | null>(
    null,
  );
  const [dismissedWarningKey, setDismissedWarningKey] = useState<string | null>(
    null,
  );
  const isBroadcast = visual.layoutMode === 'broadcast';
  const shouldShowInput = !isBroadcast || visual.showInputInBroadcast;
  const latestAssistantMessage = [...messages]
    .reverse()
    .find((message) => message.role === 'assistant');
  const broadcastCaption = stripEmotionTags(
    partialResponse || latestAssistantMessage?.content.trim() || '',
  );
  const viewportStyle =
    visual.backgroundMode === 'green'
      ? { backgroundColor: '#00ff00' }
      : backgroundImageUrl
        ? {
            backgroundImage: `url(${backgroundImageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }
        : undefined;

  const llmLabel = llmStatus?.allExhausted
    ? 'Esgotada'
    : llmStatus?.activeProviderLabel || configuredLlmLabel;
  const llmIsFallback = Boolean(
    llmStatus?.allExhausted || llmStatus?.lastSwitchReason,
  );
  const voiceLabel = voiceStatus?.activeProviderLabel
    ? voiceStatus.activeProviderLabel
    : voiceStatus?.activeSource === 'kokoro'
      ? 'Kokoro local'
      : voiceStatus?.activeSource === 'gemini'
        ? 'Gemini TTS'
        : configuredVoiceLabel;
  const voiceIsFallback = Boolean(
    voiceStatus?.activeSource === 'kokoro' || voiceStatus?.fallbackReason,
  );

  const switchNoticeKey = [
    llmStatus?.lastSwitchReason || '',
    voiceStatus?.fallbackReason || '',
  ].join('|');
  const hasSwitchNotice = Boolean(
    llmStatus?.lastSwitchReason || voiceStatus?.fallbackReason,
  );
  const showSwitchBanner =
    hasSwitchNotice && switchNoticeKey !== dismissedSwitchKey;

  const [prevHasSwitchNotice, setPrevHasSwitchNotice] = useState(hasSwitchNotice);
  if (hasSwitchNotice !== prevHasSwitchNotice) {
    setPrevHasSwitchNotice(hasSwitchNotice);
    if (!hasSwitchNotice && dismissedSwitchKey !== null) {
      setDismissedSwitchKey(null);
    }
  }

  useEffect(() => {
    if (!hasSwitchNotice || switchNoticeKey === dismissedSwitchKey) {
      return;
    }
    const timerId = window.setTimeout(() => {
      setDismissedSwitchKey(switchNoticeKey);
    }, switchNoticeDurationMs);
    return () => window.clearTimeout(timerId);
  }, [
    hasSwitchNotice,
    switchNoticeKey,
    dismissedSwitchKey,
    switchNoticeDurationMs,
  ]);

  const warningKey = warningMessage?.trim() || '';
  const showWarningBanner =
    Boolean(warningKey) && warningKey !== dismissedWarningKey;

  const [prevWarningKey, setPrevWarningKey] = useState(warningKey);
  if (warningKey !== prevWarningKey) {
    setPrevWarningKey(warningKey);
    if (!warningKey && dismissedWarningKey !== null) {
      setDismissedWarningKey(null);
    }
  }

  useEffect(() => {
    if (!warningKey || warningKey === dismissedWarningKey) {
      return;
    }
    const timerId = window.setTimeout(() => {
      setDismissedWarningKey(warningKey);
      onClearWarning?.();
    }, switchNoticeDurationMs);
    return () => window.clearTimeout(timerId);
  }, [warningKey, dismissedWarningKey, switchNoticeDurationMs, onClearWarning]);

  const hasBanners = Boolean(
    showSwitchBanner ||
      emergencyStopped ||
      memoryStatusMessage ||
      safetyNotice ||
      statusError ||
      showWarningBanner,
  );

  const handleOpenTab = (tab: SettingsTab) => {
    if (onOpenSettingsTab) {
      onOpenSettingsTab(tab);
      return;
    }
    if (tab === 'twitch' && onOpenTwitchSettings) {
      onOpenTwitchSettings();
      return;
    }
    if (tab === 'safety' && onOpenSafetySettings) {
      onOpenSafetySettings();
      return;
    }
    if (tab === 'memory' && onOpenMemorySettings) {
      onOpenMemorySettings();
      return;
    }
    onToggleSettings();
  };

  if (isBroadcast) {
    return (
      <div
        className={`chat-panel chat-panel-broadcast${
          shouldShowInput ? ' chat-panel-broadcast-input' : ''
        }`}
        style={viewportStyle}
      >
        <button
          type="button"
          className="settings-button chat-settings-button"
          onClick={onToggleSettings}
          aria-label="Abrir configurações"
          title="Abrir configurações"
        >
          <IconSettings size={15} />
          <span className="settings-button-label">Configurações</span>
        </button>
        <AvatarBackground
          avatarId={avatarId}
          avatarUrl={avatarUrl}
          onAvatarLoadError={onAvatarLoadError}
          mouthLevel={mouthLevel}
          mouthLevelRef={mouthLevelRef}
          visemesRef={visemesRef}
          subscribeBreath={subscribeBreath}
          isSpeaking={isSpeaking}
          isThinking={isThinking}
          lookAtMode={lookAtMode}
          vrmaTestRequest={vrmaTestRequest}
          reaction={avatarReaction}
          emotionEffectReaction={emotionEffectReaction}
          motionReaction={motionReaction}
          motionSettings={motionSettings ?? visual.motion}
          vrmFpsCap={vrmFpsCap}
          vrmPixelRatioScale={vrmPixelRatioScale}
          reactionControlMode={reactionControlMode}
          emotionEffectMap={emotionEffectMap}
          effectAnchor={effectAnchor}
          onEffectAnchorChange={onEffectAnchorChange}
          onEffectAnchorReset={onEffectAnchorReset}
          onAvailableExpressionsChange={onAvailableExpressionsChange}
        />
        {broadcastCaption && (
          <div className="broadcast-caption">{broadcastCaption}</div>
        )}
        {shouldShowInput && (
          <ChatInput
            onSend={onSend}
            disabled={isProcessing}
            emergencyStopped={emergencyStopped}
            voice={voiceInput}
          />
        )}
      </div>
    );
  }

  return (
    <div className="chat-panel studio-shell">
      <header className="studio-header">
        <div className="studio-header-left">
          <div className="studio-brand" aria-label="IA VTuber Estúdio">
            <span className="studio-brand-mark" aria-hidden="true" />
            <span className="studio-brand-name">IA VTUBER</span>
          </div>

          <span className="studio-header-divider" aria-hidden="true" />

          <div className="studio-telemetry" aria-label="Telemetria do estúdio">
            <div
              className={`assistant-status-pill is-${assistantStatus}`}
              role="status"
              aria-live="polite"
            >
              <span className="assistant-status-dot" aria-hidden="true" />
              <span className="assistant-status-label">
                {ASSISTANT_STATUS_LABELS[assistantStatus]}
              </span>
            </div>

            {llmLabel && (
              <button
                type="button"
                className={`studio-telemetry-item${llmIsFallback ? ' is-fallback' : ''}`}
                onClick={() => handleOpenTab('ai')}
                title={
                  llmStatus?.lastSwitchReason
                    ? `${llmStatus.lastSwitchReason} — clique para abrir IA`
                    : 'Clique para configurar provedores de IA'
                }
                aria-live="polite"
              >
                <span className="studio-telemetry-key">IA</span>
                <span className="studio-telemetry-val">{llmLabel}</span>
              </button>
            )}

            {voiceLabel && (
              <button
                type="button"
                className={`studio-telemetry-item${voiceIsFallback ? ' is-fallback' : ''}`}
                onClick={() => handleOpenTab('voice')}
                title={
                  voiceStatus?.fallbackReason
                    ? `${voiceStatus.fallbackReason} — clique para abrir Voz`
                    : 'Clique para configurar provedores de voz'
                }
                aria-live="polite"
              >
                <span className="studio-telemetry-key">VOZ</span>
                <span className="studio-telemetry-val">{voiceLabel}</span>
              </button>
            )}

            {isVisionActive && (
              <button
                type="button"
                className="studio-telemetry-item"
                onClick={() => handleOpenTab('vision')}
                title="Visão de tela ativa — clique para configurar em Configurações → Visão"
                aria-live="polite"
                style={{
                  borderColor: 'rgba(31, 181, 163, 0.55)',
                  color: '#5eead4',
                }}
              >
                <IconEye size={13} />
                <span className="studio-telemetry-val">Vendo tela</span>
              </button>
            )}

            <button
              type="button"
              className={`twitch-status-pill is-${twitchStatus}`}
              onClick={() => handleOpenTab('twitch')}
              title="Clique para configurar o chat da Twitch"
              aria-live="polite"
            >
              <span className="twitch-status-dot" aria-hidden="true" />
              <span className="studio-telemetry-val">
                {twitchStatus === 'connected'
                  ? `Twitch #${twitchChannel}`
                  : twitchStatus === 'connecting'
                    ? `Conectando${twitchChannel ? ` #${twitchChannel}` : '...'}`
                    : twitchStatus === 'reconnecting'
                      ? `Reconectando${twitchChannel ? ` #${twitchChannel}` : '...'}`
                      : twitchStatus === 'error'
                        ? 'Twitch: Erro'
                        : 'Twitch: Off'}
              </span>
            </button>
          </div>
        </div>

        <div className="studio-header-actions">
          {onOpenStage && (
            <button
              type="button"
              className="studio-header-btn stage-open-btn"
              onClick={onOpenStage}
              title="Abrir tela limpa do Modo Palco (?palco=1) para o OBS (Alt+O)"
            >
              <IconStage size={15} />
              <span className="studio-btn-label">Palco OBS</span>
            </button>
          )}
          {onOpenShortcutsHelp && (
            <button
              type="button"
              className="studio-header-btn"
              onClick={onOpenShortcutsHelp}
              title="Ver atalhos de teclado (? ou Alt+H)"
              aria-label="Atalhos de teclado"
            >
              <IconKeyboard size={15} />
              <span className="studio-btn-label">Atalhos</span>
            </button>
          )}
          <button
            type="button"
            className={`studio-header-btn studio-chat-toggle${chatDockOpen ? ' is-active' : ''}`}
            onClick={() => setChatDockOpen((open) => !open)}
            aria-expanded={chatDockOpen}
            aria-label={chatDockOpen ? 'Recolher painel de chat' : 'Expandir painel de chat'}
            title={chatDockOpen ? 'Recolher painel de chat' : 'Expandir painel de chat'}
          >
            <IconPanelRight size={15} />
          </button>
          <button
            type="button"
            className="studio-header-btn settings-button chat-settings-button"
            onClick={onToggleSettings}
            aria-label="Abrir configurações"
            title="Abrir configurações"
          >
            <IconSettings size={15} />
            <span className="settings-button-label">Configurações</span>
          </button>
        </div>
      </header>

      <div className="studio-workspace">
        <div className="studio-stage-column">
          <div
            className={`studio-viewport${
              visual.backgroundMode === 'default' ? ' is-bg-default' : ''
            }`}
            style={viewportStyle}
          >
            {hasBanners && (
              <div className="studio-viewport-banners">
                {emergencyStopped && (
                  <div className="emergency-stop-banner" role="alert">
                    <span>
                      <strong>Parada de emergência ativa:</strong> áudio,
                      microfone, chat e respostas estão pausados (modo preservado:{' '}
                      {ARBITRATOR_MODE_LABELS[arbitratorMode]}).
                    </span>
                    {onResumeFromEmergency && (
                      <button
                        type="button"
                        className="emergency-resume-btn"
                        onClick={onResumeFromEmergency}
                      >
                        Retomar
                      </button>
                    )}
                  </div>
                )}
                {showSwitchBanner && (
                  <div
                    className="provider-main-switch-banner"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="provider-switch-messages">
                      {llmStatus?.lastSwitchReason && (
                        <span>
                          <strong>Troca de IA:</strong>{' '}
                          {llmStatus.lastSwitchReason}
                        </span>
                      )}
                      {voiceStatus?.fallbackReason && (
                        <span>
                          <strong>
                            {voiceStatus.activeSource === 'kokoro'
                              ? 'Troca de voz (Kokoro):'
                              : 'Troca de voz:'}
                          </strong>{' '}
                          {voiceStatus.fallbackReason}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="assistant-error-close"
                      onClick={() => setDismissedSwitchKey(switchNoticeKey)}
                      aria-label="Fechar aviso de troca de modelo"
                      title="Fechar aviso"
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                )}
                {memoryStatusMessage && (
                  <div
                    className="safety-notice-banner memory-notice-banner"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="studio-banner-text">
                      <IconBrain size={14} />
                      <span>{memoryStatusMessage}</span>
                    </span>
                    <div className="safety-notice-actions">
                      {onOpenMemorySettings && (
                        <button
                          type="button"
                          className="safety-notice-link"
                          onClick={onOpenMemorySettings}
                        >
                          Ver memórias
                        </button>
                      )}
                      {onClearMemoryStatus && (
                        <button
                          type="button"
                          className="assistant-error-close"
                          onClick={onClearMemoryStatus}
                          aria-label="Fechar aviso de memória"
                        >
                          <IconX size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {safetyNotice && (
                  <div
                    className="safety-notice-banner"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="studio-banner-text">
                      <IconShield size={14} />
                      <span>{safetyNotice}</span>
                    </span>
                    <div className="safety-notice-actions">
                      {onOpenSafetySettings && (
                        <button
                          type="button"
                          className="safety-notice-link"
                          onClick={onOpenSafetySettings}
                        >
                          Ver registro
                        </button>
                      )}
                      {onClearSafetyNotice && (
                        <button
                          type="button"
                          className="assistant-error-close"
                          onClick={onClearSafetyNotice}
                          aria-label="Fechar aviso de segurança"
                        >
                          <IconX size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {statusError && (
                  <div className="assistant-error-banner" role="alert">
                    <span>{statusError}</span>
                    {onClearError && (
                      <button
                        type="button"
                        className="assistant-error-close"
                        onClick={onClearError}
                        aria-label="Fechar aviso de erro"
                      >
                        <IconX size={14} />
                      </button>
                    )}
                  </div>
                )}
                {showWarningBanner && warningMessage && (
                  <div
                    className="voice-fallback-banner app-warning-banner"
                    role="status"
                    aria-live="polite"
                  >
                    <span>{warningMessage}</span>
                    <button
                      type="button"
                      className="assistant-error-close"
                      onClick={() => {
                        setDismissedWarningKey(warningKey);
                        onClearWarning?.();
                      }}
                      aria-label="Fechar aviso"
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                )}
              </div>
            )}

            <AvatarBackground
              avatarId={avatarId}
              avatarUrl={avatarUrl}
              onAvatarLoadError={onAvatarLoadError}
              mouthLevel={mouthLevel}
          mouthLevelRef={mouthLevelRef}
              visemesRef={visemesRef}
              subscribeBreath={subscribeBreath}
              isSpeaking={isSpeaking}
              isThinking={isThinking}
              lookAtMode={lookAtMode}
              vrmaTestRequest={vrmaTestRequest}
              reaction={avatarReaction}
              emotionEffectReaction={emotionEffectReaction}
              motionReaction={motionReaction}
              motionSettings={motionSettings ?? visual.motion}
          vrmFpsCap={vrmFpsCap}
          vrmPixelRatioScale={vrmPixelRatioScale}
              reactionControlMode={reactionControlMode}
              emotionEffectMap={emotionEffectMap}
              effectAnchor={effectAnchor}
              onEffectAnchorChange={onEffectAnchorChange}
              onEffectAnchorReset={onEffectAnchorReset}
              onAvailableExpressionsChange={onAvailableExpressionsChange}
            />
          </div>

          <div
            className="arbitrator-controls-bar"
            role="toolbar"
            aria-label="Controles rápidos de voz e respostas"
          >
            <div className="arbitrator-controls-left">
              {onArbitratorModeChange && (
                <label className="arbitrator-mode-control">
                  <span className="arbitrator-mode-label">Modo:</span>
                  <select
                    aria-label="Modo de escuta e respostas"
                    value={arbitratorMode}
                    onChange={(e) =>
                      onArbitratorModeChange(e.target.value as ArbitratorMode)
                    }
                  >
                    {(['both', 'chat-only', 'streamer-only'] as const).map(
                      (modeOption) => (
                        <option key={modeOption} value={modeOption}>
                          {ARBITRATOR_MODE_LABELS[modeOption]}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              )}
              {onToggleMute && (
                <button
                  type="button"
                  className={`arbitrator-action-btn${isMuted ? ' is-active-warning' : ''}`}
                  onClick={onToggleMute}
                  aria-pressed={isMuted}
                  title={isMuted ? 'Ativar áudio da IA' : 'Mutar áudio da IA'}
                >
                  {isMuted ? <IconVolumeOff size={15} /> : <IconVolume size={15} />}
                  <span>{isMuted ? 'Mutado' : 'Som'}</span>
                </button>
              )}
              {onToggleVision && (
                <button
                  type="button"
                  className={`arbitrator-action-btn${isVisionActive ? ' is-active-accent' : ''}`}
                  onClick={onToggleVision}
                  aria-pressed={isVisionActive}
                  disabled={emergencyStopped}
                  title={
                    isVisionActive
                      ? 'Parar captura de tela da VTuber'
                      : 'Ativar visão de tela (escolher janela ou Câmera Virtual)'
                  }
                  style={
                    isVisionActive
                      ? {
                          borderColor: 'rgba(31, 181, 163, 0.6)',
                          color: '#5eead4',
                        }
                      : undefined
                  }
                >
                  {isVisionActive ? (
                    <IconEye size={15} />
                  ) : (
                    <IconEyeOff size={15} />
                  )}
                  <span>{isVisionActive ? 'Vendo tela' : 'Visão: Off'}</span>
                </button>
              )}
              {onSkipSpeech && (
                <button
                  type="button"
                  className="arbitrator-action-btn"
                  onClick={onSkipSpeech}
                  disabled={!isSpeaking}
                  title="Interromper apenas a fala atual da IA"
                >
                  <IconSkipForward size={15} />
                  <span>Pular fala</span>
                </button>
              )}
              {onEndSession && (
                <button
                  type="button"
                  className={`arbitrator-action-btn${pendingSummariesCount > 0 ? ' is-active-warning' : ''}`}
                  onClick={onEndSession}
                  disabled={isSummarizingSession}
                  title={
                    sessionTurnCount > 0
                      ? `Encerrar sessão atual e resumir ${sessionTurnCount} mensagem(ns) em memórias`
                      : 'Encerrar sessão e salvar resumo em memórias'
                  }
                >
                  {isSummarizingSession ? (
                    <IconLoader size={15} />
                  ) : (
                    <IconFileText size={15} />
                  )}
                  <span>
                    {isSummarizingSession
                      ? 'Resumindo...'
                      : pendingSummariesCount > 0
                        ? `Encerrar sessão (${pendingSummariesCount} pend.)`
                        : 'Encerrar sessão'}
                  </span>
                </button>
              )}
              {onOpenSafetySettings && safetyLogCount > 0 && (
                <button
                  type="button"
                  className="arbitrator-action-btn safety-log-pill"
                  onClick={onOpenSafetySettings}
                  title="Abrir registro de bloqueios em Configurações → Segurança"
                >
                  <IconShield size={14} />
                  <span>Bloqueios: {safetyLogCount}</span>
                </button>
              )}
            </div>

            <div className="arbitrator-controls-right">
              {onEmergencyStop && (
                <button
                  type="button"
                  className={`arbitrator-action-btn emergency-stop-btn${emergencyStopped ? ' is-emergency-active' : ''}`}
                  onClick={
                    emergencyStopped && onResumeFromEmergency
                      ? onResumeFromEmergency
                      : onEmergencyStop
                  }
                  aria-pressed={emergencyStopped}
                  title={
                    emergencyStopped
                      ? 'Sair da parada de emergência e retomar no modo atual'
                      : 'Parar imediatamente fala, microfone, chat e respostas'
                  }
                >
                  {emergencyStopped ? <IconPlay size={14} /> : <IconStop size={14} />}
                  <span>{emergencyStopped ? 'Retomar' : 'Parar tudo'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {chatDockOpen && (
          <aside className="studio-chat-dock" aria-label="Chat ao vivo e atividade">
            <div className="studio-dock-header">
              <div className="studio-dock-title">
                <IconMessageSquare size={14} />
                <span>Chat ao vivo</span>
              </div>
              <div className="studio-dock-actions">
                {arbitratorQueueCount > 0 && (
                  <span className="arbitrator-queue-pill" aria-live="polite">
                    Fila: {arbitratorQueueCount}
                  </span>
                )}
                {onClearChat && (
                  <button
                    type="button"
                    className="studio-dock-clear-btn"
                    onClick={onClearChat}
                    disabled={
                      isProcessing ||
                      (messages.length === 0 && !partialResponse.trim())
                    }
                    aria-label="Limpar chat atual"
                    title="Limpar histórico do chat atual (mantém memórias salvas)"
                  >
                    <IconTrash size={13} />
                    <span>Limpar</span>
                  </button>
                )}
              </div>
            </div>
            <ChatLog messages={messages} partialResponse={partialResponse} />
            {shouldShowInput && (
              <ChatInput
                onSend={onSend}
                disabled={isProcessing}
                emergencyStopped={emergencyStopped}
                voice={voiceInput}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
