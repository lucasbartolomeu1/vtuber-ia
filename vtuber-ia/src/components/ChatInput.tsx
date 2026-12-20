import { useCallback, useEffect, useRef, useState } from 'react';
import { useVoiceInput } from '../hooks/useVoiceInput';
import {
  type CloudVoiceInputService,
  type LocalVoiceInputSettings,
  type SttProvider,
  type VoiceInputMode,
  type VoiceInputService,
  voiceInputNoticeText,
} from '../lib/voiceInput';
import {
  VoiceInputControl,
  VoiceLevelBars,
  VoiceSpinner,
} from './VoiceInputControl';

export interface ChatVoiceInputProps {
  mode: VoiceInputMode;
  service: VoiceInputService;
  onModeChange: (mode: VoiceInputMode) => void;
  onServiceChange: (service: VoiceInputService) => void;
  apiKeys: Record<CloudVoiceInputService, string>;
  onApiKeyChange: (service: CloudVoiceInputService, key: string) => void;
  local: LocalVoiceInputSettings;
  onLocalChange: (settings: LocalVoiceInputSettings) => void;
  sttProvider?: SttProvider;
  sttApiKey?: string;
  localWhisperUrl?: string;
  bargeInEnabled?: boolean;
  onBargeIn?: () => void;
  /** True while the avatar is speaking the reply. */
  isSpeaking: boolean;
  /** True when the arbitrator mode ignores microphone input (chat-only or paused). */
  disabledByMode?: boolean;
  /** Called when a final streamer voice utterance is recognized (routes to arbitrator). */
  onVoiceTranscript?: (text: string) => void;
  /** Notifies the arbitrator while the streamer is actively speaking. */
  onUserSpeakingChange?: (speaking: boolean) => void;
  /** Notifies the app status indicator while the microphone is listening. */
  onListeningChange?: (listening: boolean) => void;
}

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled: boolean;
  emergencyStopped?: boolean;
  voice: ChatVoiceInputProps;
}

export function ChatInput({
  onSend,
  disabled,
  emergencyStopped = false,
  voice,
}: ChatInputProps) {
  const [text, setText] = useState('');
  const composingRef = useRef(false);
  const {
    apiKeys,
    onVoiceTranscript,
    onUserSpeakingChange,
    onListeningChange,
  } = voice;

  const handleFinalTranscript = useCallback(
    (recognizedText: string) => {
      setText('');
      if (onVoiceTranscript) {
        onVoiceTranscript(recognizedText);
      } else {
        onSend(recognizedText);
      }
    },
    [onSend, onVoiceTranscript],
  );
  const getApiKey = useCallback(
    (service: VoiceInputService) =>
      service === 'browser' || service === 'local' ? '' : apiKeys[service],
    [apiKeys],
  );

  const speech = useVoiceInput({
    mode: voice.mode,
    service: voice.service,
    local: voice.local,
    sttProvider: voice.sttProvider,
    sttApiKey: voice.sttApiKey,
    localWhisperUrl: voice.localWhisperUrl,
    bargeInEnabled: voice.bargeInEnabled,
    isAiSpeaking: voice.isSpeaking,
    onBargeIn: voice.onBargeIn,
    getApiKey,
    busy: disabled || voice.isSpeaking || emergencyStopped,
    disabledByMode: Boolean(voice.disabledByMode) || emergencyStopped,
    onInterimTranscript: setText,
    onFinalTranscript: handleFinalTranscript,
    onUserSpeakingChange,
  });

  useEffect(() => {
    onListeningChange?.(speech.phase === 'listening');
  }, [onListeningChange, speech.phase]);

  const { reset: resetSpeech } = speech;
  useEffect(() => {
    if (emergencyStopped) {
      resetSpeech();
    }
  }, [emergencyStopped, resetSpeech]);

  const handleSend = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText('');
    speech.stop();
  }, [text, disabled, onSend, speech]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !composingRef.current) {
      e.preventDefault();
      handleSend();
    }
  };

  const statusText = emergencyStopped
    ? 'Parada de emergência ativa — microfone e respostas pausados.'
    : voice.disabledByMode
      ? 'Microfone desativado no modo atual (altere para "Os dois" ou "Só streamer").'
    : speech.phase === 'connecting'
      ? 'Conectando microfone (pt-BR)... aguarde um instante'
      : speech.phase === 'listening'
        ? speech.interimTranscript.trim()
          ? `Ouvindo (pt-BR): "${speech.interimTranscript.trim()}"`
          : 'Ouvindo (pt-BR)... pode falar'
        : speech.continuousActive
          ? voice.isSpeaking
            ? 'Escuta pausada enquanto a IA fala (evitando eco)...'
            : 'Voltando a ouvir assim que a resposta terminar...'
          : speech.lastTranscript
            ? `Última fala reconhecida (pt-BR): "${speech.lastTranscript}"`
            : null;

  return (
    <div className="chat-input">
      {speech.notice && (
        <div className="voice-input-notice" role="alert">
          <span>{voiceInputNoticeText(speech.notice)}</span>
          <button
            type="button"
            className="voice-input-notice-close"
            onClick={speech.clearNotice}
            aria-label="Fechar erro do microfone"
          >
            &times;
          </button>
        </div>
      )}
      {statusText && (
        <output
          className="voice-input-status"
          data-phase={speech.phase}
          aria-live="polite"
        >
          <span className="voice-input-status-icon">
            {speech.phase === 'connecting' ? (
              <VoiceSpinner />
            ) : speech.phase === 'listening' ? (
              <VoiceLevelBars />
            ) : (
              <span className="voice-input-status-dot" aria-hidden="true" />
            )}
          </span>
          <span>{statusText}</span>
        </output>
      )}
      <div className="input-row">
        <VoiceInputControl
          phase={speech.phase}
          standby={speech.continuousActive && speech.phase === 'idle'}
          micDisabled={
            Boolean(voice.disabledByMode) ||
            (disabled && !speech.continuousActive)
          }
          onMicClick={speech.toggle}
          mode={voice.mode}
          onModeChange={(mode) => {
            if (mode === voice.mode) return;
            speech.reset();
            voice.onModeChange(mode);
          }}
          service={voice.service}
          onServiceChange={(service) => {
            if (service === voice.service) return;
            speech.reset();
            voice.onServiceChange(service);
          }}
          apiKeys={apiKeys}
          onApiKeyChange={voice.onApiKeyChange}
          local={voice.local}
          onLocalChange={(settings) => {
            speech.reset();
            voice.onLocalChange(settings);
          }}
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            emergencyStopped
              ? 'Parada de emergência ativa — clique em Retomar no topo para continuar'
              : speech.phase === 'listening'
                ? 'O que você falar aparecerá aqui'
                : 'Digite uma mensagem (Enter para enviar)'
          }
          disabled={disabled || emergencyStopped}
          rows={2}
        />
        <button
          type="button"
          onClick={handleSend}
          className="send-button"
          disabled={disabled || emergencyStopped || !text.trim()}
        >
          Enviar
        </button>
      </div>
    </div>
  );
}
