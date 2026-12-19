import { useEffect, useRef } from 'react';
import type { useScreenVisionController } from '../hooks/useScreenVisionController';
import {
  PRIVACY_MASK_PRESETS,
  SCREEN_VISION_MODE_LABELS,
  SCREEN_VISION_SENSITIVITY_LABELS,
  SCREEN_VISION_SOURCE_LABELS,
  type PrivacyMask,
  type ScreenVisionMode,
  type ScreenVisionSensitivity,
  type ScreenVisionSettings,
  type ScreenVisionSource,
} from '../lib/screenVision';
import type { HardwareRecommendation } from '../lib/hardwareProfile';
import { IconAlertTriangle, IconEye, IconEyeOff, IconTrash } from './StudioIcons';

type ScreenVisionController = ReturnType<typeof useScreenVisionController>;

interface ScreenVisionPanelProps {
  disabled?: boolean;
  settings: ScreenVisionSettings;
  controller: ScreenVisionController;
  visionCallsToday: number;
  hardwareRecommendation?: HardwareRecommendation | null;
  onUpdateSettings: (patch: Partial<ScreenVisionSettings>) => void;
  onDeviceIdChange: (deviceId: string) => void;
  onPromptChange: (prompt: string) => void;
}

export function ScreenVisionPanel({
  disabled = false,
  settings,
  controller,
  visionCallsToday,
  hardwareRecommendation,
  onUpdateSettings,
  onDeviceIdChange,
  onPromptChange,
}: ScreenVisionPanelProps) {
  const previewRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = previewRef.current;
    if (!video) {
      return;
    }

    video.srcObject = controller.stream;
    if (controller.stream) {
      void video.play();
    }

    return () => {
      video.srcObject = null;
    };
  }, [controller.stream]);

  const handleAddPresetMask = (preset: PrivacyMask) => {
    const exists = settings.privacyMasks.some((mask) => mask.id === preset.id);
    if (exists) return;
    onUpdateSettings({
      privacyMasks: [...settings.privacyMasks, { ...preset }],
    });
  };

  const handleRemoveMask = (id: string) => {
    onUpdateSettings({
      privacyMasks: settings.privacyMasks.filter((mask) => mask.id !== id),
    });
  };

  const limitReached = visionCallsToday >= settings.dailyLimit;

  return (
    <div className="screen-vision-panel">
      <div
        className="settings-field"
        style={{
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '10px 12px',
          borderRadius: 8,
          background: '#18191d',
          border: controller.isCapturing
            ? '1px solid rgba(31, 181, 163, 0.45)'
            : '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div>
          <strong style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
            {controller.isCapturing ? (
              <IconEye size={15} style={{ color: '#1fb5a3' }} />
            ) : (
              <IconEyeOff size={15} style={{ color: '#9ba1ad' }} />
            )}
            {controller.isCapturing ? 'Vendo tela agora' : 'Visão de tela desligada'}
          </strong>
          <p className="settings-field-hint" style={{ marginTop: 4 }}>
            Uso hoje: <strong>{visionCallsToday} / {settings.dailyLimit}</strong> capturas enviadas à IA
            {limitReached ? ' (limite diário atingido)' : ''}.
          </p>
        </div>
        <div className="screen-vision-actions" style={{ margin: 0 }}>
          <button
            type="button"
            className="settings-action-button"
            onClick={controller.toggleCapture}
            disabled={disabled}
          >
            {controller.isCapturing ? 'Parar visão' : 'Iniciar visão'}
          </button>
          <button
            type="button"
            className="settings-action-button"
            onClick={() => void controller.captureAndSend()}
            disabled={disabled || !controller.isCapturing || limitReached}
          >
            Comentar tela
          </button>
        </div>
      </div>

      {controller.statusMessage && (
        <p className="settings-field-hint">{controller.statusMessage}</p>
      )}

      {controller.isCapturing && controller.stream && (
        <video
          ref={previewRef}
          className="screen-vision-preview"
          muted
          playsInline
        />
      )}

      {controller.isCapturing && !controller.stream && controller.obsPreviewUrl && (
        <img
          src={controller.obsPreviewUrl}
          alt="Prévia da fonte do OBS"
          className="screen-vision-preview"
        />
      )}

      <div className="settings-field">
        <label htmlFor="screen-vision-source">Fonte de captura</label>
        <select
          id="screen-vision-source"
          value={settings.source}
          onChange={(event) =>
            onUpdateSettings({
              source: event.target.value as ScreenVisionSource,
            })
          }
          disabled={disabled || controller.isCapturing}
        >
          {(Object.keys(SCREEN_VISION_SOURCE_LABELS) as ScreenVisionSource[]).map(
            (sourceKey) => (
              <option key={sourceKey} value={sourceKey}>
                {SCREEN_VISION_SOURCE_LABELS[sourceKey]}
              </option>
            ),
          )}
        </select>
        <p className="settings-field-hint">
          Recomendado: escolha apenas a janela do jogo ou navegador (evite compartilhar a tela inteira).
        </p>
      </div>

      {settings.source === 'camera' && (
        <div className="settings-field">
          <label htmlFor="screen-vision-device">Câmera Virtual</label>
          <select
            id="screen-vision-device"
            value={settings.deviceId}
            onChange={(event) => onDeviceIdChange(event.target.value)}
            disabled={disabled || controller.isCapturing}
          >
            {controller.devices.length === 0 && (
              <option value="">Detectando câmeras...</option>
            )}
            {controller.devices.map((device, index) => (
              <option key={device.deviceId || index} value={device.deviceId}>
                {device.label || `Câmera ${index + 1}`}
              </option>
            ))}
          </select>
          <p className="settings-field-hint">
            Selecione a OBS Virtual Camera e clique em Iniciar visão.
          </p>
        </div>
      )}

      {settings.source === 'obs_source' && (
        <p className="settings-field-hint">
          Configure e conecte o OBS WebSocket v5 (e escolha a fonte desejada) na aba <strong>Palco (OBS)</strong>. As máscaras de privacidade abaixo também são aplicadas antes do envio.
        </p>
      )}

      <div className="settings-field">
        <label htmlFor="screen-vision-mode">Modo de operação</label>
        <select
          id="screen-vision-mode"
          value={settings.mode}
          onChange={(event) =>
            onUpdateSettings({ mode: event.target.value as ScreenVisionMode })
          }
          disabled={disabled}
        >
          {(Object.keys(SCREEN_VISION_MODE_LABELS) as ScreenVisionMode[]).map(
            (modeKey) => (
              <option key={modeKey} value={modeKey}>
                {SCREEN_VISION_MODE_LABELS[modeKey]}
              </option>
            ),
          )}
        </select>
        <p className="settings-field-hint">
          No modo Passivo a IA só olha a tela quando você pergunta ou fala algo como &ldquo;olha isso&rdquo; — economiza cota e evita interrupções.
        </p>
      </div>

      <div className="settings-field">
        <label className="settings-checkbox-label">
          <input
            type="checkbox"
            checked={settings.attachToStreamerVoice}
            onChange={(event) =>
              onUpdateSettings({ attachToStreamerVoice: event.target.checked })
            }
            disabled={disabled}
          />
          <span>
            Anexar quadro automaticamente quando eu falar sobre a tela no microfone
          </span>
        </label>
      </div>

      {settings.mode === 'proactive' && (
        <>
          <div className="settings-field">
            <label htmlFor="screen-vision-sensitivity">
              Sensibilidade de mudança visual
            </label>
            <select
              id="screen-vision-sensitivity"
              value={settings.sensitivity}
              onChange={(event) =>
                onUpdateSettings({
                  sensitivity: event.target.value as ScreenVisionSensitivity,
                })
              }
              disabled={disabled}
            >
              {(
                Object.keys(
                  SCREEN_VISION_SENSITIVITY_LABELS,
                ) as ScreenVisionSensitivity[]
              ).map((sensKey) => (
                <option key={sensKey} value={sensKey}>
                  {SCREEN_VISION_SENSITIVITY_LABELS[sensKey]}
                </option>
              ))}
            </select>
          </div>

          <div className="settings-field">
            <label htmlFor="screen-vision-interval">
              Intervalo mínimo entre comentários ({settings.intervalSeconds} s)
            </label>
            <input
              id="screen-vision-interval"
              type="range"
              min={15}
              max={300}
              step={5}
              value={settings.intervalSeconds}
              onChange={(event) =>
                onUpdateSettings({ intervalSeconds: Number(event.target.value) })
              }
              disabled={disabled}
            />
          </div>
        </>
      )}

      <div className="settings-field">
        <label htmlFor="screen-vision-daily-limit">
          Limite diário de capturas ({settings.dailyLimit} por dia)
        </label>
        <input
          id="screen-vision-daily-limit"
          type="number"
          min={5}
          max={500}
          value={settings.dailyLimit}
          onChange={(event) =>
            onUpdateSettings({
              dailyLimit: Math.min(
                Math.max(Number(event.target.value) || 40, 5),
                500,
              ),
            })
          }
          disabled={disabled}
        />
      </div>

      <div className="settings-field">
        <label>Máscaras de privacidade (pintadas de preto antes do envio)</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          {PRIVACY_MASK_PRESETS.map((preset) => {
            const active = settings.privacyMasks.some((m) => m.id === preset.id);
            return (
              <button
                key={preset.id}
                type="button"
                className="settings-action-button"
                onClick={() => handleAddPresetMask(preset)}
                disabled={disabled || active}
              >
                + {preset.label}
              </button>
            );
          })}
        </div>
        {settings.privacyMasks.length > 0 && (
          <ul
            style={{
              listStyle: 'none',
              padding: 0,
              margin: '8px 0 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {settings.privacyMasks.map((mask) => (
              <li
                key={mask.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 10px',
                  borderRadius: 6,
                  background: '#202228',
                  fontSize: 12,
                }}
              >
                <span>{mask.label}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveMask(mask.id)}
                  disabled={disabled}
                  aria-label={`Remover máscara ${mask.label}`}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#f87171',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <IconTrash size={13} />
                  Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="settings-field">
        <label htmlFor="screen-vision-prompt">Instrução de comentário</label>
        <textarea
          id="screen-vision-prompt"
          rows={3}
          value={settings.prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          disabled={disabled}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          padding: '10px 12px',
          borderRadius: 8,
          background: 'rgba(245, 158, 11, 0.08)',
          border: '1px solid rgba(245, 158, 11, 0.28)',
          fontSize: 12,
          color: '#fde68a',
          lineHeight: 1.45,
        }}
      >
        <IconAlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Aviso de privacidade:</strong> na camada gratuita de provedores na nuvem (como Gemini AI Studio), quadros enviados podem ser usados pelo provedor para melhoria de modelos. Compartilhe apenas a janela do jogo/app desejado e use as máscaras acima para ocultar notificações, chat ou senhas.
        </div>
      </div>

      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
          Avançado: VLM local em 2 estágios (privacidade total)
        </summary>
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {hardwareRecommendation && (
            <p className="settings-field-hint" style={{ margin: 0 }}>
              <strong>Recomendação do seu PC ({hardwareRecommendation.label}):</strong>{' '}
              {hardwareRecommendation.tier === 'cloud_lite' ||
              hardwareRecommendation.tier === 'cpu_local'
                ? 'GPU/RAM limitada — prefira visão na nuvem (Gemini) para não pesar o jogo.'
                : 'Seu PC consegue rodar um VLM local leve (como moondream no Ollama) para descrever a tela localmente antes de enviar só texto ao LLM.'}
            </p>
          )}
          <label className="settings-checkbox-label">
            <input
              type="checkbox"
              checked={settings.localVlmTwoStage.enabled}
              onChange={(event) =>
                onUpdateSettings({
                  localVlmTwoStage: {
                    ...settings.localVlmTwoStage,
                    enabled: event.target.checked,
                  },
                })
              }
              disabled={disabled}
            />
            <span>Descrever a imagem localmente antes de chamar o LLM de conversa</span>
          </label>
          <div className="settings-field">
            <label htmlFor="screen-vision-local-endpoint">Endpoint OpenAI-compatível local</label>
            <input
              id="screen-vision-local-endpoint"
              type="text"
              value={settings.localVlmTwoStage.endpoint}
              onChange={(event) =>
                onUpdateSettings({
                  localVlmTwoStage: {
                    ...settings.localVlmTwoStage,
                    endpoint: event.target.value,
                  },
                })
              }
              disabled={disabled}
              placeholder="http://127.0.0.1:11434/v1"
            />
          </div>
          <div className="settings-field">
            <label htmlFor="screen-vision-local-model">Modelo VLM local</label>
            <input
              id="screen-vision-local-model"
              type="text"
              value={settings.localVlmTwoStage.model}
              onChange={(event) =>
                onUpdateSettings({
                  localVlmTwoStage: {
                    ...settings.localVlmTwoStage,
                    model: event.target.value,
                  },
                })
              }
              disabled={disabled}
              placeholder="moondream"
            />
          </div>
        </div>
      </details>
    </div>
  );
}
