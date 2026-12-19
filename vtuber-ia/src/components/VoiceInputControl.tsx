import { resolveOpenAICompatibleTranscriptionEndpoint } from '@aituber-onair/transcription';
import { useEffect, useId, useRef, useState } from 'react';
import {
  type CloudVoiceInputService,
  type LocalVoiceInputSettings,
  type VoiceInputMode,
  type VoiceInputPhase,
  type VoiceInputService,
  isCloudVoiceInputService,
  voiceInputServiceLabel,
} from '../lib/voiceInput';
import { IconCheck, IconMic, IconPause } from './StudioIcons';

interface VoiceInputControlProps {
  phase: VoiceInputPhase;
  /** Continuous mode is on and waiting for the reply to finish. */
  standby: boolean;
  micDisabled: boolean;
  onMicClick: () => void;
  mode: VoiceInputMode;
  onModeChange: (mode: VoiceInputMode) => void;
  service: VoiceInputService;
  onServiceChange: (service: VoiceInputService) => void;
  apiKeys: Record<CloudVoiceInputService, string>;
  onApiKeyChange: (service: CloudVoiceInputService, key: string) => void;
  local: LocalVoiceInputSettings;
  onLocalChange: (settings: LocalVoiceInputSettings) => void;
}

const MODE_OPTIONS: {
  value: VoiceInputMode;
  label: string;
  description: string;
}[] = [
  {
    value: 'once',
    label: 'Uma vez',
    description: 'Fala uma vez, envia e para de ouvir',
  },
  {
    value: 'continuous',
    label: 'Conversa contínua',
    description: 'Volta a ouvir assim que a resposta terminar',
  },
];

const SERVICE_OPTIONS: {
  value: VoiceInputService;
  description: string;
}[] = [
  { value: 'browser', description: 'Usa o reconhecimento de voz do navegador' },
  { value: 'openai', description: 'Usa a chave de API da OpenAI' },
  { value: 'gemini', description: 'Usa a chave de API do Gemini' },
  { value: 'local', description: 'Envia cada fala para o servidor configurado' },
];

const SPEECH_CPP_URL = 'http://127.0.0.1:8080';

function LocalVoiceInputFields({
  settings,
  onChange,
}: {
  settings: LocalVoiceInputSettings;
  onChange: (settings: LocalVoiceInputSettings) => void;
}) {
  const id = useId();
  let endpoint = 'Informe a URL do servidor';
  if (settings.baseUrl.trim()) {
    try {
      endpoint = resolveOpenAICompatibleTranscriptionEndpoint(settings.baseUrl);
    } catch {
      endpoint = 'URL inválida (use http:// ou https://)';
    }
  }
  return (
    <div className="voice-menu-key voice-menu-local">
      <label htmlFor={`${id}-preset`}>Predefinição</label>
      <select
        id={`${id}-preset`}
        value={settings.baseUrl === SPEECH_CPP_URL ? SPEECH_CPP_URL : ''}
        onChange={(event) =>
          onChange({ ...settings, baseUrl: event.target.value })
        }
      >
        <option value="">Manual</option>
        <option value={SPEECH_CPP_URL}>speech.cpp</option>
      </select>
      <p className="voice-menu-note">
        Apenas servidores verificados são listados aqui.
      </p>
      <label htmlFor={`${id}-url`}>URL do servidor</label>
      <input
        id={`${id}-url`}
        type="url"
        placeholder={SPEECH_CPP_URL}
        value={settings.baseUrl}
        onChange={(event) =>
          onChange({ ...settings, baseUrl: event.target.value })
        }
      />
      <p className="voice-menu-note">
        Aceita origem, /v1 ou URL completa. Destino: {endpoint}
      </p>
      <label htmlFor={`${id}-model`}>Modelo (opcional)</label>
      <input
        id={`${id}-model`}
        placeholder="Deixe vazio para o padrão do servidor"
        value={settings.model}
        onChange={(event) =>
          onChange({ ...settings, model: event.target.value })
        }
      />
      <label htmlFor={`${id}-key`}>Chave de API (opcional)</label>
      <input
        id={`${id}-key`}
        type="password"
        autoComplete="off"
        spellCheck={false}
        value={settings.apiKey}
        onChange={(event) =>
          onChange({ ...settings, apiKey: event.target.value })
        }
      />
      <p className="voice-menu-note">
        Origem para permitir no CORS: {window.location.origin}
      </p>
      <p className="voice-menu-note">
        As configurações e a chave ficam salvas neste navegador. Use apenas um servidor confiável. O envio ocorre após a fala ser finalizada.
      </p>
    </div>
  );
}

export function VoiceLevelBars() {
  return (
    <span className="voice-level-bars" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

export function VoiceSpinner() {
  return <span className="voice-spinner" aria-hidden="true" />;
}

function MicGlyph({
  phase,
  standby,
}: {
  phase: VoiceInputPhase;
  standby: boolean;
}) {
  if (phase === 'listening') return <VoiceLevelBars />;
  if (phase === 'connecting') {
    return (
      <span className="voice-mic-connecting">
        <IconMic size={16} />
        <VoiceSpinner />
      </span>
    );
  }
  return standby ? <IconPause size={15} /> : <IconMic size={16} />;
}

function MenuRadio({
  checked,
  label,
  description,
  onSelect,
}: {
  checked: boolean;
  label: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className={`voice-menu-item${checked ? ' is-selected' : ''}`}
      onClick={onSelect}
    >
      <span className="voice-menu-item-text">
        <span className="voice-menu-item-label">{label}</span>
        <span className="voice-menu-item-description">{description}</span>
      </span>
      <span className="voice-menu-item-check" aria-hidden="true">
        {checked ? <IconCheck size={14} /> : null}
      </span>
    </button>
  );
}

/**
 * Split button: the left side toggles the microphone and the chevron opens
 * the listening options above the chat form.
 */
export function VoiceInputControl({
  phase,
  standby,
  micDisabled,
  onMicClick,
  mode,
  onModeChange,
  service,
  onServiceChange,
  apiKeys,
  onApiKeyChange,
  local,
  onLocalChange,
}: VoiceInputControlProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const keyInputId = useId();
  const active = phase !== 'idle' || standby;

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const micLabel = active ? 'Parar entrada de voz' : 'Entrada de voz';
  const optionsLabel = `Opções de entrada de voz (${voiceInputServiceLabel(service)})`;

  return (
    <div className="voice-input-control" ref={rootRef}>
      <div className="voice-split-button" data-phase={phase}>
        <button
          type="button"
          className="voice-split-mic"
          onClick={onMicClick}
          disabled={micDisabled}
          aria-label={micLabel}
          title={micLabel}
        >
          <MicGlyph phase={phase} standby={standby} />
        </button>
        <span className="voice-split-divider" aria-hidden="true" />
        <button
          type="button"
          className={`voice-split-options${menuOpen ? ' is-open' : ''}`}
          onClick={() => setMenuOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Opções de entrada de voz"
          title={optionsLabel}
        >
          <span className="voice-split-chevron" aria-hidden="true" />
        </button>
      </div>

      {menuOpen && (
        <div className="voice-menu" role="menu" aria-label="Opções de entrada de voz">
          <div className="voice-menu-section-label">Modo de escuta</div>
          {MODE_OPTIONS.map((option) => (
            <MenuRadio
              key={option.value}
              checked={mode === option.value}
              label={option.label}
              description={option.description}
              onSelect={() => onModeChange(option.value)}
            />
          ))}

          <div className="voice-menu-divider" aria-hidden="true" />

          <div className="voice-menu-section-label">Serviço</div>
          {SERVICE_OPTIONS.map((option) => (
            <div key={option.value}>
              <MenuRadio
                checked={service === option.value}
                label={voiceInputServiceLabel(option.value)}
                description={option.description}
                onSelect={() => onServiceChange(option.value)}
              />
              {service === option.value &&
                isCloudVoiceInputService(option.value) && (
                  <div className="voice-menu-key">
                    <div className="voice-menu-key-header">
                      <label htmlFor={keyInputId}>
                        Chave de API ({voiceInputServiceLabel(option.value)})
                      </label>
                      {apiKeys[option.value].trim() && (
                        <span className="voice-menu-key-saved">
                          <IconCheck size={12} /> Configurada
                        </span>
                      )}
                    </div>
                    <input
                      id={keyInputId}
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Cole a chave aqui"
                      value={apiKeys[option.value]}
                      onChange={(event) =>
                        onApiKeyChange(
                          option.value as CloudVoiceInputService,
                          event.target.value,
                        )
                      }
                    />
                  </div>
                )}
            </div>
          ))}
          {service === 'local' && (
            <LocalVoiceInputFields settings={local} onChange={onLocalChange} />
          )}
          <p className="voice-menu-note">
            OpenAI e Gemini podem consumir cota durante a escuta. As chaves ficam salvas apenas neste navegador e são compartilhadas com as configurações de LLM.
          </p>
        </div>
      )}
    </div>
  );
}
