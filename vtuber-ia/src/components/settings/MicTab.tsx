import { useState } from 'react';
import {
  ARBITRATOR_MODE_LABELS,
  type ArbitratorMode,
} from '../../lib/arbitrator';
import {
  STT_PROVIDERS,
  checkMicrophoneAvailability,
  sttProviderLabel,
  voiceInputNoticeText,
  type SttProvider,
} from '../../lib/voiceInput';
import { IDLE_PROMPT_DELAY_OPTIONS } from './settingsConstants';
import type { SettingsHook } from './settingsTypes';

export interface MicTabProps {
  isActive: boolean;
  settings: SettingsHook['settings'];
  updateArbitratorMode: SettingsHook['updateArbitratorMode'];
  updateArbitratorMuted: SettingsHook['updateArbitratorMuted'];
  updateArbitratorIdlePromptEnabled: SettingsHook['updateArbitratorIdlePromptEnabled'];
  updateArbitratorIdlePromptDelaySec: SettingsHook['updateArbitratorIdlePromptDelaySec'];
  updateVoiceInputSttProvider: SettingsHook['updateVoiceInputSttProvider'];
  updateVoiceInputLocalWhisperUrl: SettingsHook['updateVoiceInputLocalWhisperUrl'];
  updateVoiceInputSttApiKey: SettingsHook['updateVoiceInputSttApiKey'];
  updateVoiceInputBargeInEnabled: SettingsHook['updateVoiceInputBargeInEnabled'];
}

export function MicTab({
  isActive,
  settings,
  updateArbitratorMode,
  updateArbitratorMuted,
  updateArbitratorIdlePromptEnabled,
  updateArbitratorIdlePromptDelaySec,
  updateVoiceInputSttProvider,
  updateVoiceInputLocalWhisperUrl,
  updateVoiceInputSttApiKey,
  updateVoiceInputBargeInEnabled,
}: MicTabProps) {
  const [micDiagStatus, setMicDiagStatus] = useState<string>('');
  const [micDiagError, setMicDiagError] = useState<string>('');
  const [micDiagRunning, setMicDiagRunning] = useState(false);

  const handleRunMicDiagnostic = async () => {
    setMicDiagRunning(true);
    setMicDiagStatus('');
    setMicDiagError('');
    try {
      const result = await checkMicrophoneAvailability();
      if (!result.ok && result.notice) {
        setMicDiagError(voiceInputNoticeText(result.notice));
        return;
      }

      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const tracks = stream.getAudioTracks();
        const activeLabel = tracks[0]?.label || 'Microfone padrão do sistema';
        for (const track of tracks) {
          track.stop();
        }
        setMicDiagStatus(
          `Microfone OK! Dispositivo ativo: ${activeLabel} (Web Speech em pt-BR pronto).`,
        );
      } else {
        setMicDiagStatus(
          'Web Speech em pt-BR disponível neste navegador. Clique no botão de microfone no chat para começar a falar.',
        );
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicDiagError(voiceInputNoticeText({ type: 'permission' }));
      } else if (
        name === 'NotFoundError' ||
        name === 'NotReadableError' ||
        name === 'OverconstrainedError'
      ) {
        setMicDiagError(voiceInputNoticeText({ type: 'device' }));
      } else {
        setMicDiagError(
          `Falha ao testar o microfone (${error instanceof Error ? error.message : String(error)}).`,
        );
      }
    } finally {
      setMicDiagRunning(false);
    }
  };

  return (
    <div
      id="settings-tabpanel-mic"
      role="tabpanel"
      aria-labelledby="settings-tab-mic"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Controle como a IA alterna entre sua voz no microfone e o chat,
          configure o puxar assunto no silêncio e teste o microfone.
        </p>
        <div className="settings-field">
          <label htmlFor="arbitrator-mode-select">
            Modo de escuta e respostas (Árbitro)
          </label>
          <select
            id="arbitrator-mode-select"
            value={settings.arbitrator.mode}
            onChange={(e) =>
              updateArbitratorMode(e.target.value as ArbitratorMode)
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
          <p className="settings-field-hint">
            Prioridade automática: <strong>Voz do streamer</strong> &gt;{' '}
            <strong>Menção à IA no chat</strong> &gt;{' '}
            <strong>Outras mensagens (por cargo)</strong>. No modo{' '}
            <strong>Só streamer</strong>, a IA só responde quando você fala no
            microfone (não lê chat nem puxa assunto sozinha). Para pausar tudo,
            use o botão <strong>Parar tudo</strong> na tela principal.
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="arbitrator-muted-checkbox">
            <input
              id="arbitrator-muted-checkbox"
              type="checkbox"
              checked={settings.arbitrator.muted}
              onChange={(e) => updateArbitratorMuted(e.target.checked)}
              style={{ marginRight: 8 }}
            />
            Mutar voz da IA (responde apenas em texto, sem gastar cota de TTS)
          </label>
        </div>

        <div className="settings-field">
          <label htmlFor="arbitrator-idle-enabled">
            <input
              id="arbitrator-idle-enabled"
              type="checkbox"
              checked={settings.arbitrator.idlePromptEnabled}
              onChange={(e) =>
                updateArbitratorIdlePromptEnabled(e.target.checked)
              }
              style={{ marginRight: 8 }}
            />
            Puxar assunto automaticamente após silêncio (desligado por padrão)
          </label>
          <p className="settings-field-hint">
            Quando ativado, a IA faz um comentário curto se o chat ficar em
            silêncio pelo tempo abaixo.{' '}
            <strong>Nunca dispara no modo &ldquo;Só streamer&rdquo;</strong>{' '}
            nem durante a parada de emergência.
          </p>
        </div>

        {settings.arbitrator.idlePromptEnabled && (
          <div className="settings-field">
            <label htmlFor="arbitrator-idle-delay">
              Tempo de silêncio para puxar assunto
            </label>
            <select
              id="arbitrator-idle-delay"
              value={settings.arbitrator.idlePromptDelaySec}
              onChange={(e) =>
                updateArbitratorIdlePromptDelaySec(Number(e.target.value))
              }
            >
              {IDLE_PROMPT_DELAY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="settings-field" style={{ marginTop: 14 }}>
          <label htmlFor="stt-provider-select">Motor de Escuta (STT)</label>
          <select
            id="stt-provider-select"
            value={settings.voiceInput.sttProvider}
            onChange={(e) =>
              updateVoiceInputSttProvider(e.target.value as SttProvider)
            }
          >
            {STT_PROVIDERS.map((prov) => (
              <option key={prov} value={prov}>
                {sttProviderLabel(prov)}
              </option>
            ))}
          </select>
          <p className="settings-field-hint">
            O padrão <strong>Web Speech</strong> é 100% grátis e já funciona no Chrome/Edge.
            Os motores alternativos usam detecção de voz local (VAD) para enviar apenas sua fala em pt-BR.
          </p>
        </div>

        {settings.voiceInput.sttProvider === 'local_whisper' && (
          <div className="settings-field">
            <label htmlFor="stt-local-whisper-url">URL do Whisper local</label>
            <input
              id="stt-local-whisper-url"
              type="text"
              value={settings.voiceInput.localWhisperUrl ?? ''}
              onChange={(e) => updateVoiceInputLocalWhisperUrl(e.target.value)}
              placeholder="http://127.0.0.1:8881/v1/audio/transcriptions"
            />
          </div>
        )}

        {settings.voiceInput.sttProvider !== 'browser' && (
          <div className="settings-field">
            <label htmlFor="stt-api-key">
              Chave de API do STT{' '}
              {settings.voiceInput.sttProvider === 'groq_whisper'
                ? '(opcional — reutiliza a chave da Groq se vazio)'
                : settings.voiceInput.sttProvider === 'local_whisper'
                  ? '(opcional)'
                  : '(obrigatória)'}
            </label>
            <input
              id="stt-api-key"
              type="password"
              value={settings.voiceInput.sttApiKey ?? ''}
              onChange={(e) => updateVoiceInputSttApiKey(e.target.value)}
              placeholder="Cole a chave de API"
              autoComplete="off"
            />
          </div>
        )}

        <div className="settings-field">
          <label htmlFor="voice-barge-in-checkbox">
            <input
              id="voice-barge-in-checkbox"
              type="checkbox"
              checked={settings.voiceInput.bargeInEnabled}
              onChange={(e) =>
                updateVoiceInputBargeInEnabled(e.target.checked)
              }
              style={{ marginRight: 8 }}
            />
            Interrupção por voz (Barge-in) — interrompe a IA imediatamente quando você começa a falar
          </label>
          <p className="settings-field-hint" style={{ color: '#facc15' }}>
            Aviso: use <strong>fone de ouvido</strong> ao ativar o Barge-in, para que o áudio da própria IA nos alto-falantes não dispare interrupções falsas.
          </p>
        </div>

        <div className="settings-field" style={{ marginTop: 14 }}>
          <label>Diagnóstico do microfone (pt-BR)</label>
          <p className="settings-field-hint" style={{ marginTop: 0 }}>
            Verifica se o navegador suporta Web Speech API, se há microfone conectado e se a permissão foi concedida.
          </p>
          <div className="settings-file-actions">
            <button
              type="button"
              className="settings-file-trigger"
              onClick={() => void handleRunMicDiagnostic()}
              disabled={micDiagRunning}
            >
              {micDiagRunning ? 'Testando microfone...' : 'Testar microfone agora'}
            </button>
          </div>
          {micDiagStatus && (
            <p className="settings-field-hint" style={{ color: '#86efac', marginTop: 8 }}>
              {micDiagStatus}
            </p>
          )}
          {micDiagError && (
            <p className="settings-field-error" style={{ marginTop: 8 }}>
              {micDiagError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
