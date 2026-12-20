import { useMemo, useState } from 'react';
import { DEFAULT_SYSTEM_PROMPT } from '../../constants/prompts';
import type { useKokoroVoices } from '../../hooks/useKokoroVoices';
import {
  DEFAULT_AVATAR_ID,
  formatAvatarFileSize,
} from '../../lib/avatarStorage';
import {
  BUILT_IN_AVATARS,
  getBuiltInAvatarById,
  getBuiltInAvatarSelectLabel,
  isBuiltInAvatarId,
} from '../../lib/defaultAvatars';
import {
  DEFAULT_GEMINI_VOICE,
  DEFAULT_KOKORO_VOICE,
  GEMINI_PREDEFINED_VOICES,
  isCustomGeminiVoiceId,
  isPredefinedGeminiVoice,
  type PersonalityDraft,
  type PersonalityItem,
} from '../../lib/personalityStorage';
import {
  CUSTOM_PERSONALITY_ID,
  PERSONALITIES,
  getPersonalityById,
} from '../../personalities';
import { KokoroVoicePicker } from '../KokoroVoicePicker';
import type {
  AvatarLibraryController,
  PersonalitiesController,
  SettingsHook,
} from './settingsTypes';

export interface PersonalityTabProps {
  isActive: boolean;
  disabled: boolean;
  settings: SettingsHook['settings'];
  updateLLMPersonalityId: SettingsHook['updateLLMPersonalityId'];
  updateLLMSystemPrompt: SettingsHook['updateLLMSystemPrompt'];
  updateKizunaEnabled: SettingsHook['updateKizunaEnabled'];
  onResetKizunaData: () => Promise<void>;
  personalitiesManager?: PersonalitiesController;
  avatarLibrary?: AvatarLibraryController;
  kokoroVoices: ReturnType<typeof useKokoroVoices>;
  onTestKokoro: (voiceOverride?: string) => Promise<void>;
  isTestingKokoro: boolean;
  kokoroTestStatus: string;
}

export function PersonalityTab({
  isActive,
  disabled,
  settings,
  updateLLMPersonalityId,
  updateLLMSystemPrompt,
  updateKizunaEnabled,
  onResetKizunaData,
  personalitiesManager,
  avatarLibrary,
  kokoroVoices,
  onTestKokoro,
  isTestingKokoro,
  kokoroTestStatus,
}: PersonalityTabProps) {
  const personalitiesList: PersonalityItem[] = useMemo(() => {
    if (personalitiesManager) return personalitiesManager.personalities;
    return PERSONALITIES.map((p) => ({
      id: p.id,
      name: p.name,
      instructions: `${p.speakingStyle}\n\nLimites:\n${p.limits.map((l) => `- ${l}`).join('\n')}`,
      geminiVoice: p.defaultGeminiVoice || DEFAULT_GEMINI_VOICE,
      geminiStylePrompt: p.defaultGeminiStylePrompt || '',
      kokoroVoice: p.defaultKokoroVoice || DEFAULT_KOKORO_VOICE,
      avatarId: p.defaultAvatarId || DEFAULT_AVATAR_ID,
    }));
  }, [personalitiesManager]);

  const activePersonalityItem =
    personalitiesManager?.activePersonality ??
    personalitiesList.find((item) => item.id === settings.llm.personalityId);
  const activeBuiltInPersonality = getPersonalityById(settings.llm.personalityId);
  const storedAvatars = avatarLibrary?.storedAvatars ?? [];

  const [personalityEditorMode, setPersonalityEditorMode] = useState<
    'closed' | 'create' | 'edit'
  >('closed');
  const [editingPersonalityId, setEditingPersonalityId] = useState<
    string | null
  >(null);
  const [personalityFormName, setPersonalityFormName] = useState('');
  const [personalityFormInstructions, setPersonalityFormInstructions] =
    useState('');
  const [personalityFormGeminiPreset, setPersonalityFormGeminiPreset] =
    useState<string>(DEFAULT_GEMINI_VOICE);
  const [personalityFormGeminiCustom, setPersonalityFormGeminiCustom] =
    useState('');
  const [personalityFormKokoroVoice, setPersonalityFormKokoroVoice] =
    useState<string>(DEFAULT_KOKORO_VOICE);
  const [personalityFormAvatarId, setPersonalityFormAvatarId] =
    useState<string>(DEFAULT_AVATAR_ID);
  const [personalityFormError, setPersonalityFormError] = useState('');
  const [confirmingDeletePersonalityId, setConfirmingDeletePersonalityId] =
    useState<string | null>(null);

  const [systemPromptDraft, setSystemPromptDraft] = useState(
    settings.llm.systemPrompt,
  );
  const [kizunaResetState, setKizunaResetState] = useState<
    'idle' | 'confirming' | 'resetting' | 'success' | 'error'
  >('idle');

  const commitSystemPrompt = () => {
    if (systemPromptDraft !== settings.llm.systemPrompt) {
      updateLLMSystemPrompt(systemPromptDraft);
    }
  };

  const openCreatePersonalityForm = () => {
    setPersonalityEditorMode('create');
    setEditingPersonalityId(null);
    setPersonalityFormName('');
    setPersonalityFormInstructions('');
    setPersonalityFormGeminiPreset(DEFAULT_GEMINI_VOICE);
    setPersonalityFormGeminiCustom('');
    setPersonalityFormKokoroVoice(DEFAULT_KOKORO_VOICE);
    setPersonalityFormAvatarId(
      avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID,
    );
    setPersonalityFormError('');
    setConfirmingDeletePersonalityId(null);
  };

  const openEditPersonalityForm = (item: PersonalityItem) => {
    setPersonalityEditorMode('edit');
    setEditingPersonalityId(item.id);
    setPersonalityFormName(item.name);
    setPersonalityFormInstructions(item.instructions);
    if (isCustomGeminiVoiceId(item.geminiVoice)) {
      setPersonalityFormGeminiPreset('__custom__');
      setPersonalityFormGeminiCustom(item.geminiVoice);
    } else if (isPredefinedGeminiVoice(item.geminiVoice)) {
      setPersonalityFormGeminiPreset(item.geminiVoice);
      setPersonalityFormGeminiCustom('');
    } else {
      setPersonalityFormGeminiPreset('__custom__');
      setPersonalityFormGeminiCustom(item.geminiVoice);
    }
    setPersonalityFormKokoroVoice(item.kokoroVoice || DEFAULT_KOKORO_VOICE);
    setPersonalityFormAvatarId(item.avatarId || DEFAULT_AVATAR_ID);
    setPersonalityFormError('');
    setConfirmingDeletePersonalityId(null);
  };

  const closePersonalityForm = () => {
    setPersonalityEditorMode('closed');
    setEditingPersonalityId(null);
    setPersonalityFormError('');
  };

  const handleSavePersonalityForm = () => {
    if (!personalitiesManager) return;
    const trimmedName = personalityFormName.trim();
    if (!trimmedName) {
      setPersonalityFormError('Digite um nome para a personalidade.');
      return;
    }

    const geminiVoice =
      personalityFormGeminiPreset === '__custom__'
        ? personalityFormGeminiCustom.trim() || DEFAULT_GEMINI_VOICE
        : personalityFormGeminiPreset;
    const draft: PersonalityDraft = {
      name: trimmedName,
      instructions: personalityFormInstructions.trim(),
      geminiVoice,
      kokoroVoice: personalityFormKokoroVoice.trim() || DEFAULT_KOKORO_VOICE,
      avatarId: personalityFormAvatarId || DEFAULT_AVATAR_ID,
    };

    if (personalityEditorMode === 'create') {
      personalitiesManager.createNewPersonality(draft);
    } else if (personalityEditorMode === 'edit' && editingPersonalityId) {
      personalitiesManager.editPersonality(editingPersonalityId, draft);
    }
    closePersonalityForm();
  };

  const getAvatarLabelById = (avatarId: string): string => {
    const builtIn = getBuiltInAvatarById(avatarId || DEFAULT_AVATAR_ID);
    if (builtIn) {
      return builtIn.name;
    }
    const found = storedAvatars.find((avatar) => avatar.id === avatarId);
    return found ? found.name : 'Avatar indisponível (usará o padrão)';
  };

  const handleConfirmKizunaReset = async () => {
    setKizunaResetState('resetting');
    try {
      await onResetKizunaData();
      setKizunaResetState('success');
    } catch {
      setKizunaResetState('error');
    }
  };

  return (
    <div
      id="settings-tabpanel-personality"
      role="tabpanel"
      aria-labelledby="settings-tab-personality"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Crie, edite ou troque a personalidade da VTuber. Cada perfil guarda
          jeito de falar, voz principal, voz reserva e avatar.
        </p>
        <div className="settings-field">
          <label htmlFor="llm-personality">Personalidade ativa</label>
          <select
            id="llm-personality"
            value={settings.llm.personalityId}
            onChange={(e) => {
              setConfirmingDeletePersonalityId(null);
              closePersonalityForm();
              if (personalitiesManager) {
                personalitiesManager.selectPersonality(e.target.value);
              } else {
                updateLLMPersonalityId(e.target.value);
              }
            }}
            disabled={disabled}
          >
            {personalitiesList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            <option value={CUSTOM_PERSONALITY_ID}>
              Personalizado (prompt manual)
            </option>
          </select>
          <p className="settings-field-hint">
            Ao trocar de personalidade, as vozes (Gemini e Kokoro) e o avatar
            vinculados são aplicados automaticamente.
          </p>

          {personalitiesManager && (
            <div className="settings-personality-actions">
              <button
                type="button"
                className="settings-action-button"
                disabled={disabled}
                onClick={openCreatePersonalityForm}
              >
                Nova
              </button>
              <button
                type="button"
                className="settings-action-button"
                disabled={disabled || !activePersonalityItem}
                onClick={() => {
                  if (activePersonalityItem) {
                    openEditPersonalityForm(activePersonalityItem);
                  }
                }}
              >
                Editar
              </button>
              <button
                type="button"
                className="settings-action-button"
                disabled={disabled || !activePersonalityItem}
                onClick={() => {
                  if (activePersonalityItem) {
                    setConfirmingDeletePersonalityId(null);
                    closePersonalityForm();
                    personalitiesManager.duplicateExistingPersonality(
                      activePersonalityItem.id,
                    );
                  }
                }}
              >
                Duplicar
              </button>
              {confirmingDeletePersonalityId === activePersonalityItem?.id &&
              activePersonalityItem ? (
                <>
                  <button
                    type="button"
                    className="settings-action-button is-danger"
                    disabled={disabled}
                    onClick={() => {
                      personalitiesManager.removePersonality(
                        activePersonalityItem.id,
                      );
                      setConfirmingDeletePersonalityId(null);
                      closePersonalityForm();
                    }}
                  >
                    Confirmar exclusão
                  </button>
                  <button
                    type="button"
                    className="settings-action-button"
                    disabled={disabled}
                    onClick={() => setConfirmingDeletePersonalityId(null)}
                  >
                    Cancelar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="settings-action-button is-danger"
                  disabled={
                    disabled ||
                    !activePersonalityItem ||
                    personalitiesList.length <= 1
                  }
                  title={
                    personalitiesList.length <= 1
                      ? 'É necessário manter pelo menos uma personalidade.'
                      : undefined
                  }
                  onClick={() => {
                    if (activePersonalityItem) {
                      setConfirmingDeletePersonalityId(
                        activePersonalityItem.id,
                      );
                    }
                  }}
                >
                  Apagar
                </button>
              )}
            </div>
          )}

          {personalitiesManager?.personalityWarning && (
            <div className="settings-warning-box" role="status">
              <span>{personalitiesManager.personalityWarning}</span>
              <button
                type="button"
                className="assistant-error-close"
                onClick={personalitiesManager.clearPersonalityWarning}
                aria-label="Fechar aviso"
              >
                &times;
              </button>
            </div>
          )}

          {personalityEditorMode !== 'closed' && personalitiesManager && (
            <div className="settings-personality-editor">
              <h4 className="settings-personality-editor-title">
                {personalityEditorMode === 'create'
                  ? 'Nova personalidade'
                  : 'Editar personalidade'}
              </h4>

              <div className="settings-field">
                <label htmlFor="personality-editor-name">Nome</label>
                <input
                  id="personality-editor-name"
                  type="text"
                  value={personalityFormName}
                  onChange={(e) => {
                    setPersonalityFormName(e.target.value);
                    if (personalityFormError) setPersonalityFormError('');
                  }}
                  placeholder="Ex.: Miko (Animada)"
                  disabled={disabled}
                />
              </div>

              <div className="settings-field">
                <label htmlFor="personality-editor-instructions">
                  Instruções
                </label>
                <textarea
                  id="personality-editor-instructions"
                  rows={4}
                  value={personalityFormInstructions}
                  onChange={(e) =>
                    setPersonalityFormInstructions(e.target.value)
                  }
                  placeholder="Descreva o jeito de falar, personalidade e limites..."
                  disabled={disabled}
                />
              </div>

              <div className="settings-field">
                <label htmlFor="personality-editor-gemini-voice">
                  Voz do Gemini
                </label>
                <select
                  id="personality-editor-gemini-voice"
                  value={personalityFormGeminiPreset}
                  onChange={(e) =>
                    setPersonalityFormGeminiPreset(e.target.value)
                  }
                  disabled={disabled}
                >
                  {GEMINI_PREDEFINED_VOICES.map((voice) => (
                    <option key={voice} value={voice}>
                      {voice}
                    </option>
                  ))}
                  <option value="__custom__">
                    ID personalizado (voice_...)
                  </option>
                </select>
                {personalityFormGeminiPreset === '__custom__' && (
                  <input
                    id="personality-editor-gemini-custom"
                    type="text"
                    style={{ marginTop: 6 }}
                    value={personalityFormGeminiCustom}
                    onChange={(e) =>
                      setPersonalityFormGeminiCustom(e.target.value)
                    }
                    placeholder="voice_..."
                    disabled={disabled}
                  />
                )}
              </div>

              <div className="settings-field">
                <KokoroVoicePicker
                  idPrefix="personality-editor-kokoro"
                  label="Voz do Kokoro (reserva local)"
                  value={personalityFormKokoroVoice}
                  onChange={setPersonalityFormKokoroVoice}
                  voiceGroups={kokoroVoices.voiceGroups}
                  voiceIds={kokoroVoices.voiceIds}
                  isLoadingVoices={kokoroVoices.isLoading}
                  isOnline={kokoroVoices.isOnline}
                  voicesError={kokoroVoices.error}
                  onRefreshVoices={kokoroVoices.refresh}
                  onPreviewVoice={(voiceSpec) => void onTestKokoro(voiceSpec)}
                  isPreviewing={isTestingKokoro}
                  previewStatus={kokoroTestStatus}
                  disabled={disabled}
                />
              </div>

              <div className="settings-field">
                <label htmlFor="personality-editor-avatar">Avatar</label>
                <select
                  id="personality-editor-avatar"
                  value={personalityFormAvatarId}
                  onChange={(e) => setPersonalityFormAvatarId(e.target.value)}
                  disabled={disabled}
                >
                  <optgroup label="Avatares padrão (inclusos)">
                    {BUILT_IN_AVATARS.map((avatar) => (
                      <option key={avatar.id} value={avatar.id}>
                        {getBuiltInAvatarSelectLabel(avatar)}
                      </option>
                    ))}
                  </optgroup>
                  {storedAvatars.length > 0 && (
                    <optgroup label="Avatares importados (.vrm)">
                      {storedAvatars.map((avatar) => (
                        <option key={avatar.id} value={avatar.id}>
                          {avatar.name} ({formatAvatarFileSize(avatar.size)})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {!isBuiltInAvatarId(personalityFormAvatarId) &&
                    !storedAvatars.some(
                      (a) => a.id === personalityFormAvatarId,
                    ) && (
                      <option value={personalityFormAvatarId}>
                        Avatar indisponível (usará o padrão)
                      </option>
                    )}
                </select>
              </div>

              {personalityFormError && (
                <p className="settings-field-error">{personalityFormError}</p>
              )}

              <div className="settings-personality-editor-buttons">
                <button
                  type="button"
                  className="settings-action-button is-primary"
                  disabled={disabled}
                  onClick={handleSavePersonalityForm}
                >
                  Salvar
                </button>
                <button
                  type="button"
                  className="settings-action-button"
                  disabled={disabled}
                  onClick={closePersonalityForm}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {personalityEditorMode === 'closed' && activePersonalityItem && (
            <div className="settings-mode-help">
              <p>
                <strong>{activePersonalityItem.name}</strong>
              </p>
              {activePersonalityItem.instructions && (
                <p style={{ whiteSpace: 'pre-line' }}>
                  {activePersonalityItem.instructions}
                </p>
              )}
              <p>
                <strong>Voz do Gemini:</strong>{' '}
                {activePersonalityItem.geminiVoice || DEFAULT_GEMINI_VOICE} ·{' '}
                <strong>Kokoro:</strong>{' '}
                {activePersonalityItem.kokoroVoice || DEFAULT_KOKORO_VOICE}
              </p>
              <p>
                <strong>Avatar:</strong>{' '}
                {getAvatarLabelById(activePersonalityItem.avatarId)}
              </p>
            </div>
          )}
        </div>

        <div className="settings-field">
          <label htmlFor="llm-system-prompt">
            {activePersonalityItem || activeBuiltInPersonality
              ? 'Instruções extras (opcional)'
              : 'Prompt de sistema'}
          </label>
          <textarea
            id="llm-system-prompt"
            rows={activePersonalityItem || activeBuiltInPersonality ? 3 : 6}
            value={systemPromptDraft}
            onChange={(event) => setSystemPromptDraft(event.target.value)}
            onBlur={commitSystemPrompt}
            placeholder={
              activePersonalityItem || activeBuiltInPersonality
                ? 'Ex.: nome do seu canal, jogos que você joga ou apelidos internos'
                : DEFAULT_SYSTEM_PROMPT
            }
            disabled={disabled}
          />
          <p className="settings-field-hint">
            Salvo automaticamente ao sair do campo.
          </p>
        </div>

        <details className="settings-advanced">
          <summary>Opções avançadas de personalidade</summary>
          <div className="settings-advanced-body">
            <div className="settings-field settings-kizuna-field">
              <label htmlFor="kizuna-enabled">
                <input
                  id="kizuna-enabled"
                  type="checkbox"
                  checked={settings.kizuna.enabled}
                  onChange={(event) =>
                    updateKizunaEnabled(event.target.checked)
                  }
                  disabled={disabled}
                />
                Registrar afinidade por espectador (Kizuna)
              </label>
              <p className="settings-field-hint">
                Lembra quantas vezes cada pessoa conversou e ajusta o tom de
                proximidade.
              </p>
              <div className="settings-kizuna-reset">
                {kizunaResetState === 'confirming' ? (
                  <div
                    className="settings-kizuna-reset-confirmation"
                    role="group"
                    aria-label="Confirmação para limpar dados do Kizuna"
                  >
                    <p>
                      Tem certeza que deseja apagar os dados de afinidade?
                    </p>
                    <div className="settings-kizuna-reset-actions">
                      <button
                        type="button"
                        className="settings-action-button settings-kizuna-reset-button"
                        onClick={() => void handleConfirmKizunaReset()}
                        disabled={disabled}
                      >
                        Confirmar limpeza
                      </button>
                      <button
                        type="button"
                        className="settings-clear-button"
                        onClick={() => setKizunaResetState('idle')}
                        disabled={disabled}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="settings-action-button settings-kizuna-reset-button"
                    onClick={() => setKizunaResetState('confirming')}
                    disabled={disabled || kizunaResetState === 'resetting'}
                  >
                    {kizunaResetState === 'resetting'
                      ? 'Limpando...'
                      : 'Limpar dados de afinidade'}
                  </button>
                )}
                {kizunaResetState === 'success' && (
                  <p
                    className="settings-kizuna-reset-status is-success"
                    role="status"
                    aria-live="polite"
                  >
                    Dados de afinidade apagados.
                  </p>
                )}
                {kizunaResetState === 'error' && (
                  <p
                    className="settings-kizuna-reset-status is-error"
                    role="status"
                    aria-live="polite"
                  >
                    Não foi possível apagar os dados salvos. Verifique as
                    permissões do navegador.
                  </p>
                )}
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
