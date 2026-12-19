import { useEffect, useRef } from 'react';
import type { useScreenVisionController } from '../hooks/useScreenVisionController';
import type { ScreenVisionSettings } from '../types/settings';

type ScreenVisionController = ReturnType<typeof useScreenVisionController>;

interface ScreenVisionPanelProps {
  disabled?: boolean;
  settings: ScreenVisionSettings;
  controller: ScreenVisionController;
  onDeviceIdChange: (deviceId: string) => void;
  onPromptChange: (prompt: string) => void;
  onAutoIntervalMsChange: (autoIntervalMs: number) => void;
}

const AUTO_CAPTURE_INTERVAL_OPTIONS = [
  { value: 0, label: 'Somente manual' },
  { value: 30_000, label: 'A cada 30 segundos' },
  { value: 60_000, label: 'A cada 1 minuto' },
  { value: 120_000, label: 'A cada 2 minutos' },
  { value: 300_000, label: 'A cada 5 minutos' },
] as const;

export function ScreenVisionPanel({
  disabled = false,
  settings,
  controller,
  onDeviceIdChange,
  onPromptChange,
  onAutoIntervalMsChange,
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

  return (
    <div className="screen-vision-panel">
      <div className="settings-field">
        <label htmlFor="screen-vision-device">Entrada de câmera</label>
        <select
          id="screen-vision-device"
          value={settings.deviceId}
          onChange={(event) => onDeviceIdChange(event.target.value)}
          disabled={disabled}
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
          Selecione a OBS Virtual Camera e inicie a prévia.
        </p>
      </div>

      <video
        ref={previewRef}
        className="screen-vision-preview"
        muted
        playsInline
      />

      <div className="settings-field">
        <label htmlFor="screen-vision-prompt">Instrução adicional de visão</label>
        <textarea
          id="screen-vision-prompt"
          rows={4}
          value={settings.prompt}
          onChange={(event) => onPromptChange(event.target.value)}
          disabled={disabled}
        />
        <p className="settings-field-hint">
          Enviada junto com a imagem, além do prompt de sistema configurado no LLM.
        </p>
      </div>

      <div className="settings-field">
        <label htmlFor="screen-vision-interval">Intervalo automático</label>
        <select
          id="screen-vision-interval"
          value={settings.autoIntervalMs}
          onChange={(event) =>
            onAutoIntervalMsChange(Number(event.target.value))
          }
          disabled={disabled}
        >
          {AUTO_CAPTURE_INTERVAL_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="settings-field-hint">
          Envia o quadro atual no intervalo escolhido enquanto a prévia estiver ativa, mesmo com as configurações fechadas.
        </p>
      </div>

      <div className="screen-vision-actions">
        <button
          type="button"
          className="settings-action-button"
          onClick={controller.isPreviewing ? controller.stop : controller.start}
          disabled={disabled}
        >
          {controller.isPreviewing ? 'Parar prévia' : 'Iniciar prévia'}
        </button>
        <button
          type="button"
          className="settings-action-button"
          onClick={() => void controller.captureAndSend()}
          disabled={disabled || !controller.isPreviewing}
        >
          Ver tela
        </button>
      </div>

      {controller.statusMessage && (
        <p className="settings-field-hint">{controller.statusMessage}</p>
      )}
    </div>
  );
}
