import { useMemo } from 'react';
import {
  DEFAULT_KOKORO_VOICE_ID,
  formatKokoroVoiceSpec,
  parseKokoroVoiceSpec,
  type KokoroVoiceGroup,
} from '../lib/kokoroVoices';

interface KokoroVoicePickerProps {
  idPrefix: string;
  label?: string;
  value: string;
  onChange: (nextValue: string) => void;
  voiceGroups: KokoroVoiceGroup[];
  voiceIds: string[];
  isLoadingVoices: boolean;
  isOnline: boolean;
  voicesError?: string | null;
  onRefreshVoices: () => void;
  onPreviewVoice?: (voiceSpec: string) => void;
  isPreviewing?: boolean;
  previewStatus?: string;
  disabled?: boolean;
}

export function KokoroVoicePicker({
  idPrefix,
  label = 'Voz do Kokoro',
  value,
  onChange,
  voiceGroups,
  voiceIds,
  isLoadingVoices,
  isOnline,
  voicesError,
  onRefreshVoices,
  onPreviewVoice,
  isPreviewing = false,
  previewStatus = '',
  disabled = false,
}: KokoroVoicePickerProps) {
  const parsed = useMemo(() => parseKokoroVoiceSpec(value), [value]);
  const voiceIdSet = useMemo(() => new Set(voiceIds), [voiceIds]);

  const pickDifferentVoice = (excludeId: string): string => {
    const candidate = voiceIds.find((id) => id !== excludeId);
    if (candidate) return candidate;
    return excludeId === DEFAULT_KOKORO_VOICE_ID
      ? 'pm_alex'
      : DEFAULT_KOKORO_VOICE_ID;
  };

  const handlePrimaryChange = (nextPrimary: string) => {
    const nextSecondary =
      parsed.mixEnabled && parsed.secondaryVoice === nextPrimary
        ? pickDifferentVoice(nextPrimary)
        : parsed.secondaryVoice;
    onChange(
      formatKokoroVoiceSpec({
        ...parsed,
        primaryVoice: nextPrimary,
        secondaryVoice: nextSecondary,
      }),
    );
  };

  const handleToggleMix = (enabled: boolean) => {
    if (!enabled) {
      onChange(
        formatKokoroVoiceSpec({
          ...parsed,
          mixEnabled: false,
        }),
      );
      return;
    }
    const nextSecondary =
      parsed.secondaryVoice && parsed.secondaryVoice !== parsed.primaryVoice
        ? parsed.secondaryVoice
        : pickDifferentVoice(parsed.primaryVoice);
    onChange(
      formatKokoroVoiceSpec({
        ...parsed,
        mixEnabled: true,
        secondaryVoice: nextSecondary,
      }),
    );
  };

  const handleSecondaryChange = (nextSecondary: string) => {
    onChange(
      formatKokoroVoiceSpec({
        ...parsed,
        mixEnabled: true,
        secondaryVoice: nextSecondary,
      }),
    );
  };

  const handleRatioChange = (primaryPercent: number) => {
    onChange(
      formatKokoroVoiceSpec({
        ...parsed,
        mixEnabled: true,
        primaryRatio: primaryPercent / 100,
      }),
    );
  };

  const activeSpec = formatKokoroVoiceSpec(parsed);
  const primaryPercent = Math.round(parsed.primaryRatio * 100);
  const secondaryPercent = 100 - primaryPercent;

  const renderVoiceOptions = (selectedVoice: string) => (
    <>
      {selectedVoice && !voiceIdSet.has(selectedVoice) && (
        <option value={selectedVoice}>
          {selectedVoice} (não encontrada na lista atual)
        </option>
      )}
      {voiceGroups.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.voices.map((voice) => (
            <option key={voice.id} value={voice.id}>
              {voice.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );

  return (
    <div className="kokoro-voice-picker">
      <label htmlFor={`${idPrefix}-primary`}>{label}</label>
      <div className="kokoro-voice-row">
        <select
          id={`${idPrefix}-primary`}
          value={parsed.primaryVoice}
          onChange={(e) => handlePrimaryChange(e.target.value)}
          disabled={disabled}
        >
          {renderVoiceOptions(parsed.primaryVoice)}
        </select>
        {onPreviewVoice && (
          <button
            type="button"
            className="settings-action-button settings-inline-button"
            disabled={disabled || isPreviewing}
            onClick={() => onPreviewVoice(activeSpec)}
          >
            {isPreviewing ? 'Ouvindo...' : 'Ouvir'}
          </button>
        )}
        <button
          type="button"
          className="settings-action-button settings-inline-button"
          disabled={disabled || isLoadingVoices}
          onClick={onRefreshVoices}
          title="Atualizar lista de vozes de /v1/audio/voices"
          aria-label="Atualizar lista de vozes do Kokoro"
        >
          {isLoadingVoices ? '...' : '↻'}
        </button>
      </div>

      <label className="kokoro-mix-toggle" htmlFor={`${idPrefix}-mix-toggle`}>
        <input
          id={`${idPrefix}-mix-toggle`}
          type="checkbox"
          checked={parsed.mixEnabled}
          onChange={(e) => handleToggleMix(e.target.checked)}
          disabled={disabled}
        />
        <span>Misturar duas vozes</span>
      </label>

      {parsed.mixEnabled && (
        <div className="kokoro-mix-panel">
          <div className="settings-field" style={{ marginBottom: 8 }}>
            <label htmlFor={`${idPrefix}-secondary`}>Segunda voz</label>
            <select
              id={`${idPrefix}-secondary`}
              value={parsed.secondaryVoice}
              onChange={(e) => handleSecondaryChange(e.target.value)}
              disabled={disabled}
            >
              {renderVoiceOptions(parsed.secondaryVoice)}
            </select>
          </div>
          <div className="settings-field" style={{ marginBottom: 4 }}>
            <label htmlFor={`${idPrefix}-ratio`}>
              Proporção: {primaryPercent}% {parsed.primaryVoice} +{' '}
              {secondaryPercent}% {parsed.secondaryVoice}
            </label>
            <input
              id={`${idPrefix}-ratio`}
              type="range"
              min="10"
              max="90"
              step="10"
              value={primaryPercent}
              onChange={(e) => handleRatioChange(Number(e.target.value))}
              disabled={disabled}
            />
          </div>
          <p className="settings-field-hint" style={{ margin: 0 }}>
            Combinação enviada ao Kokoro: <code>{activeSpec}</code>
          </p>
        </div>
      )}

      {previewStatus && (
        <p className="settings-field-hint" style={{ marginTop: 6 }}>
          {previewStatus}
        </p>
      )}

      <p className="settings-field-hint" style={{ marginTop: 4 }}>
        {isLoadingVoices
          ? 'Carregando vozes de /v1/audio/voices...'
          : isOnline
            ? `${voiceIds.length} vozes carregadas do Kokoro (português primeiro).`
            : voicesError ||
              'Kokoro offline — mostrando vozes padrão em português.'}
      </p>
    </div>
  );
}
