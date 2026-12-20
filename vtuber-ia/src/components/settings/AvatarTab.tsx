import { useMemo } from 'react';
import {
  GESTURE_DEFINITIONS,
  PLAYABLE_GESTURES,
  type PlayableGesture,
} from '../../lib/avatarMotion';
import {
  DEFAULT_AVATAR_ID,
  DEFAULT_AVATAR_NAME,
  formatAvatarFileSize,
} from '../../lib/avatarStorage';
import {
  BUILT_IN_AVATARS,
  getBuiltInAvatarById,
  getBuiltInAvatarSelectLabel,
} from '../../lib/defaultAvatars';
import {
  EMOTION_MAPPING_AUTO,
  EMOTION_MAPPING_NONE,
  getAvatarEmotionExpressionMap,
  isCustomEmotionExpressionMap,
} from '../../lib/emotionMapping';
import {
  EMOTION_DEFINITIONS,
  FIXED_EMOTIONS,
  type FixedEmotion,
} from '../../lib/emotionParser';
import { inspectVrmExpressionCapabilities } from '../../lib/vrmExpressionController';
import type {
  VrmEmotionEffect,
  VrmReactionControlMode,
} from '../../lib/vrmReactions';
import { IconCheck, IconInfo, IconPlay, IconRefresh } from '../StudioIcons';
import {
  VRM_EFFECT_OPTIONS,
  VRM_REACTION_EMOTION_OPTIONS,
} from './settingsConstants';
import type { AvatarLibraryController, SettingsHook } from './settingsTypes';

export interface AvatarTabProps {
  isActive: boolean;
  disabled: boolean;
  settings: SettingsHook['settings'];
  avatarLibrary?: AvatarLibraryController;
  availableExpressions: string[];
  backgroundImageUrl: string | null;
  onBackgroundImageChange: (file: File | null) => void;
  onTestEmotion?: (emotion: FixedEmotion) => void;
  onTestGesture?: (gesture: PlayableGesture) => void;
  onTestVrmaFile?: (file: File) => void;
  updateVisualLipSyncGain: SettingsHook['updateVisualLipSyncGain'];
  updateVisualExpressionIntensity: SettingsHook['updateVisualExpressionIntensity'];
  updateVisualEmotionExpressionMapping: SettingsHook['updateVisualEmotionExpressionMapping'];
  resetVisualEmotionExpressionMapping: SettingsHook['resetVisualEmotionExpressionMapping'];
  updateVisualMotionSettings: SettingsHook['updateVisualMotionSettings'];
  updateVisualBackgroundMode: SettingsHook['updateVisualBackgroundMode'];
  updateVisualLayoutMode: SettingsHook['updateVisualLayoutMode'];
  updateVisualShowInputInBroadcast: SettingsHook['updateVisualShowInputInBroadcast'];
  updateVisualVrmReactionControlMode: SettingsHook['updateVisualVrmReactionControlMode'];
  updateVisualVrmEmotionEffect: SettingsHook['updateVisualVrmEmotionEffect'];
  resetVisualVrmEmotionEffectMap: SettingsHook['resetVisualVrmEmotionEffectMap'];
}

export function AvatarTab({
  isActive,
  disabled,
  settings,
  avatarLibrary,
  availableExpressions,
  backgroundImageUrl,
  onBackgroundImageChange,
  onTestEmotion,
  onTestGesture,
  onTestVrmaFile,
  updateVisualLipSyncGain,
  updateVisualExpressionIntensity,
  updateVisualEmotionExpressionMapping,
  resetVisualEmotionExpressionMapping,
  updateVisualMotionSettings,
  updateVisualBackgroundMode,
  updateVisualLayoutMode,
  updateVisualShowInputInBroadcast,
  updateVisualVrmReactionControlMode,
  updateVisualVrmEmotionEffect,
  resetVisualVrmEmotionEffectMap,
}: AvatarTabProps) {
  const storedAvatars = avatarLibrary?.storedAvatars ?? [];
  const activeBuiltInAvatar = useMemo(
    () =>
      avatarLibrary?.activeBuiltInAvatar ??
      getBuiltInAvatarById(avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID) ??
      null,
    [avatarLibrary?.activeAvatarId, avatarLibrary?.activeBuiltInAvatar],
  );
  const expressionCapabilities = useMemo(
    () => inspectVrmExpressionCapabilities(availableExpressions),
    [availableExpressions],
  );
  const activeAvatarId =
    avatarLibrary?.activeAvatarId || settings.visual.avatarId || DEFAULT_AVATAR_ID;
  const activeAvatarEmotionMap = useMemo(
    () =>
      getAvatarEmotionExpressionMap(
        settings.visual.vrmEmotionExpressionMaps,
        activeAvatarId,
      ),
    [activeAvatarId, settings.visual.vrmEmotionExpressionMaps],
  );
  const hasCustomEmotionMapping = useMemo(
    () => isCustomEmotionExpressionMap(activeAvatarEmotionMap),
    [activeAvatarEmotionMap],
  );
  const sortedAvailableExpressions = useMemo(
    () =>
      [...new Set(availableExpressions)].sort((a, b) =>
        a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }),
      ),
    [availableExpressions],
  );

  return (
    <div
      id="settings-tabpanel-avatar"
      role="tabpanel"
      aria-labelledby="settings-tab-avatar"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Importe modelos 3D (.vrm), ajuste a abertura da boca, teste expressões
          faciais e escolha o fundo da tela.
        </p>
        <div className="settings-field">
          <label htmlFor="avatar-model-select">Avatar atual (.vrm)</label>
          <select
            id="avatar-model-select"
            value={avatarLibrary?.activeAvatarId || DEFAULT_AVATAR_ID}
            onChange={(e) => avatarLibrary?.selectAvatar(e.target.value)}
            disabled={disabled || !avatarLibrary}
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
          </select>

          <div className="settings-file-picker-row" style={{ marginTop: 8 }}>
            <input
              id="avatar-vrm-upload"
              className="settings-file-input-hidden"
              type="file"
              accept=".vrm"
              disabled={disabled || !avatarLibrary || avatarLibrary.isImporting}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.currentTarget.value = '';
                if (file && avatarLibrary) {
                  void avatarLibrary.importAvatar(file);
                }
              }}
            />
            <label
              htmlFor="avatar-vrm-upload"
              className={`settings-file-trigger${
                disabled || !avatarLibrary || avatarLibrary.isImporting
                  ? ' is-disabled'
                  : ''
              }`}
            >
              {avatarLibrary?.isImporting
                ? 'Importando...'
                : 'Importar arquivo .vrm'}
            </label>

            {avatarLibrary && !avatarLibrary.isDefaultAvatar && (
              <button
                type="button"
                className="settings-action-button settings-inline-button"
                disabled={disabled}
                onClick={avatarLibrary.resetToDefaultAvatar}
              >
                Voltar ao padrão
              </button>
            )}
            {avatarLibrary && !avatarLibrary.isBuiltInAvatar && (
              <button
                type="button"
                className="settings-action-button settings-inline-button is-danger"
                disabled={disabled}
                onClick={() =>
                  void avatarLibrary.removeAvatar(avatarLibrary.activeAvatarId)
                }
              >
                Remover
              </button>
            )}
          </div>

          <p className="settings-field-hint">
            Em uso:{' '}
            <strong>
              {avatarLibrary?.activeAvatarName || DEFAULT_AVATAR_NAME}
            </strong>
            . Os arquivos .vrm importados ficam salvos localmente no navegador.
          </p>

          <div
            className="avatar-credit-card"
            aria-label="Créditos e licença do avatar atual"
          >
            <div className="avatar-credit-card-header">
              <span className="avatar-credit-card-title">
                <IconInfo size={14} />
                <span>Créditos e licença do avatar</span>
              </span>
              {activeBuiltInAvatar && (
                <div className="avatar-credit-badges">
                  <span className="avatar-credit-badge">
                    {activeBuiltInAvatar.gender}
                  </span>
                  <span className="avatar-credit-badge is-mono">
                    VRM {activeBuiltInAvatar.vrmVersion}
                  </span>
                  {activeBuiltInAvatar.creditRequired && (
                    <span className="avatar-credit-badge is-required">
                      Crédito obrigatório
                    </span>
                  )}
                </div>
              )}
            </div>

            {activeBuiltInAvatar ? (
              <div className="avatar-credit-body">
                <p className="avatar-credit-desc">
                  {activeBuiltInAvatar.description}
                </p>
                <p className="avatar-credit-meta">
                  <strong>Autor:</strong> {activeBuiltInAvatar.author}
                  <br />
                  <strong>Licença:</strong> {activeBuiltInAvatar.licenseName}
                  {' · '}
                  <span className="avatar-credit-verified">
                    Verificado em {activeBuiltInAvatar.verifiedAt}
                  </span>
                </p>
                <div className="avatar-credit-links">
                  <a
                    href={activeBuiltInAvatar.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Fonte oficial
                  </a>
                  {activeBuiltInAvatar.licenseUrl !==
                    activeBuiltInAvatar.sourceUrl && (
                    <a
                      href={activeBuiltInAvatar.licenseUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Texto da licença
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="avatar-credit-body">
                <p className="avatar-credit-desc">
                  Avatar importado localmente pelo usuário (
                  {avatarLibrary?.activeAvatarName || 'Avatar importado'}).
                  Certifique-se de respeitar a licença e os créditos definidos
                  pelo autor original em suas transmissões.
                </p>
              </div>
            )}

            <details className="avatar-credits-all">
              <summary>
                Ver créditos de todos os avatares padrão (
                {BUILT_IN_AVATARS.length})
              </summary>
              <ul className="avatar-credits-list">
                {BUILT_IN_AVATARS.map((avatar) => (
                  <li key={avatar.id} className="avatar-credits-list-item">
                    <div className="avatar-credits-item-top">
                      <strong>{avatar.name}</strong>
                      <span className="avatar-credit-badge is-mono">
                        VRM {avatar.vrmVersion}
                      </span>
                      {avatar.creditRequired && (
                        <span className="avatar-credit-badge is-required">
                          Crédito obrigatório
                        </span>
                      )}
                    </div>
                    <p className="avatar-credits-item-meta">
                      {avatar.author} · {avatar.licenseName}
                    </p>
                    <div className="avatar-credit-links">
                      <a
                        href={avatar.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Fonte oficial
                      </a>
                      {avatar.licenseUrl !== avatar.sourceUrl && (
                        <a
                          href={avatar.licenseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Licença
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </div>

          {avatarLibrary?.avatarWarning && (
            <div className="settings-warning-box" role="status">
              <span>{avatarLibrary.avatarWarning}</span>
              <button
                type="button"
                className="assistant-error-close"
                onClick={avatarLibrary.clearAvatarWarning}
                aria-label="Fechar aviso"
              >
                &times;
              </button>
            </div>
          )}
        </div>

        <div className="settings-field">
          <label htmlFor="visual-lipsync-gain">
            Abertura da boca ({Math.round(settings.visual.lipSyncGain * 100)}%)
          </label>
          <input
            id="visual-lipsync-gain"
            type="range"
            min="0.2"
            max="2.0"
            step="0.05"
            value={settings.visual.lipSyncGain}
            onChange={(e) => updateVisualLipSyncGain(Number(e.target.value))}
            disabled={disabled}
          />
          <p className="settings-field-hint">
            Ajusta o quanto a boca abre enquanto ela fala (padrão: 100%).
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="visual-expression-intensity">
            Intensidade das expressões (
            {Math.round(settings.visual.expressionIntensity * 100)}%)
          </label>
          <input
            id="visual-expression-intensity"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={settings.visual.expressionIntensity}
            onChange={(e) =>
              updateVisualExpressionIntensity(Number(e.target.value))
            }
            disabled={disabled}
          />
          <p className="settings-field-hint">
            Controla o quanto o rosto reage às emoções da fala (padrão: 80%).
            Arraste esta janela para o lado se quiser ver o avatar ao testar.
          </p>
        </div>

        <div className="settings-field avatar-mapping-section">
          <div className="avatar-section-header">
            <span className="settings-field-label">
              Mapeamento de emoções do modelo carregado
            </span>
            <button
              type="button"
              className="settings-action-button avatar-section-reset-btn"
              disabled={disabled || !hasCustomEmotionMapping}
              onClick={() =>
                resetVisualEmotionExpressionMapping(activeAvatarId)
              }
              title="Voltar todas as emoções para o modo automático e intensidade 100%"
            >
              <IconRefresh size={13} />
              <span>Restaurar mapeamento padrão</span>
            </button>
          </div>
          <p className="settings-field-hint">
            Salvo separadamente para{' '}
            <strong>
              {avatarLibrary?.activeAvatarName ||
                activeBuiltInAvatar?.name ||
                'este avatar'}
            </strong>
            . Escolha <em>Automático</em> para usar a expressão inteligente
            padrão, <em>Desativada</em> para manter o rosto neutro ou qualquer
            expressão detectada no arquivo VRM.
          </p>
          <div
            className="avatar-emotion-mapping-list"
            role="group"
            aria-label="Mapeamento de emoções para expressões do modelo VRM"
          >
            {FIXED_EMOTIONS.map((emotion) => {
              const entry = activeAvatarEmotionMap[emotion];
              const label = EMOTION_DEFINITIONS[emotion].labelPt;
              const savedMissingFromModel =
                entry.expression !== EMOTION_MAPPING_AUTO &&
                entry.expression !== EMOTION_MAPPING_NONE &&
                !sortedAvailableExpressions.includes(entry.expression);
              return (
                <div key={emotion} className="avatar-emotion-mapping-row">
                  <span className="avatar-emotion-mapping-name">{label}</span>
                  <select
                    aria-label={`Expressão VRM para emoção ${label}`}
                    value={entry.expression}
                    onChange={(e) =>
                      updateVisualEmotionExpressionMapping(
                        activeAvatarId,
                        emotion,
                        { expression: e.target.value },
                      )
                    }
                    disabled={disabled}
                  >
                    <option value={EMOTION_MAPPING_AUTO}>
                      Automático (padrão)
                    </option>
                    <option value={EMOTION_MAPPING_NONE}>Desativada</option>
                    {savedMissingFromModel && (
                      <option value={entry.expression}>
                        {entry.expression} (não detectada)
                      </option>
                    )}
                    {sortedAvailableExpressions.length > 0 && (
                      <optgroup label="Expressões do modelo VRM">
                        {sortedAvailableExpressions.map((exprName) => (
                          <option key={exprName} value={exprName}>
                            {exprName}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <div className="avatar-emotion-mapping-intensity">
                    <input
                      type="range"
                      aria-label={`Intensidade da emoção ${label}`}
                      min="0"
                      max="1"
                      step="0.05"
                      value={entry.intensity}
                      onChange={(e) =>
                        updateVisualEmotionExpressionMapping(
                          activeAvatarId,
                          emotion,
                          { intensity: Number(e.target.value) },
                        )
                      }
                      disabled={
                        disabled || entry.expression === EMOTION_MAPPING_NONE
                      }
                    />
                    <output className="avatar-mapping-output">
                      {Math.round(entry.intensity * 100)}%
                    </output>
                  </div>
                  <button
                    type="button"
                    className="settings-action-button avatar-mapping-test-btn"
                    disabled={!onTestEmotion}
                    onClick={() => onTestEmotion?.(emotion)}
                    title={`Testar emoção ${label} no avatar`}
                  >
                    <IconPlay size={12} />
                    <span>Testar</span>
                  </button>
                </div>
              );
            })}
          </div>
          {availableExpressions.length > 0 && (
            <div
              className="avatar-expression-status"
              aria-label="Expressões verificadas no modelo carregado"
            >
              <span className="avatar-expression-status-label">
                Expressões verificadas no modelo carregado (
                {sortedAvailableExpressions.length} no total)
              </span>
              <div className="avatar-expression-pills">
                {expressionCapabilities.map((cap) => (
                  <span
                    key={cap.id}
                    className={`avatar-expression-pill${
                      cap.supported ? ' is-supported' : ' is-missing'
                    }`}
                    title={
                      cap.supported && cap.matchedName
                        ? `Ativa — detectada como "${cap.matchedName}" no arquivo VRM`
                        : 'Não detectada neste modelo VRM'
                    }
                  >
                    {cap.supported && <IconCheck size={11} />}
                    <span>{cap.label}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="settings-field avatar-motion-section">
          <span className="settings-field-label">
            Movimentos e gestos sem câmera
          </span>
          <p className="settings-field-hint">
            Aplica respiração, balanço sutil em repouso e gestos escolhidos pela
            IA na mesma resposta (sem chamada extra e sem webcam), com
            transições suaves e sincronização no Modo Palco OBS.
          </p>
          <div className="avatar-motion-toggles">
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.breathingEnabled}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    breathingEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>Respiração suave</span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.idleSwayEnabled}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    idleSwayEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>Balanço em repouso</span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.gesturesEnabled}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    gesturesEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>Gestos automáticos nas falas</span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.thinkingPoseEnabled !== false}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    thinkingPoseEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>
                Thinking Pose (pose pensativa enquanto a IA responde)
              </span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.lookAtEnabled !== false}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    lookAtEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>
                Olhar dinâmico (acompanha câmera, chat e pensamento)
              </span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.speakingMotionEnabled !== false}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    speakingMotionEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>
                Movimentos expressivos na fala (balanço corporal e gesticulação
                de mãos)
              </span>
            </label>
            <label className="settings-checkbox-label">
              <input
                type="checkbox"
                checked={settings.visual.motion.idlePresetsEnabled !== false}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    idlePresetsEnabled: e.target.checked,
                  })
                }
                disabled={disabled}
              />
              <span>
                Ações espontâneas em repouso (coçar cabeça, olhar para trás,
                alongar)
              </span>
            </label>
          </div>
          <div className="avatar-motion-intensity-row">
            <label htmlFor="visual-motion-intensity">
              Intensidade dos movimentos
            </label>
            <div className="avatar-motion-slider-group">
              <input
                id="visual-motion-intensity"
                type="range"
                min="0"
                max="1.5"
                step="0.05"
                value={settings.visual.motion.intensity}
                onChange={(e) =>
                  updateVisualMotionSettings({
                    intensity: Number(e.target.value),
                  })
                }
                disabled={disabled}
              />
              <output className="avatar-mapping-output">
                {Math.round(settings.visual.motion.intensity * 100)}%
              </output>
            </div>
          </div>
          <div className="settings-emotion-test-grid avatar-gesture-test-grid">
            {PLAYABLE_GESTURES.map((gesture) => (
              <button
                key={gesture}
                type="button"
                className="settings-action-button settings-emotion-test-button"
                disabled={!onTestGesture}
                onClick={() => onTestGesture?.(gesture)}
              >
                {GESTURE_DEFINITIONS[gesture].shortLabelPt}
              </button>
            ))}
          </div>
          {onTestVrmaFile && (
            <div style={{ marginTop: 10 }}>
              <label
                className="settings-secondary-button"
                style={{ display: 'inline-flex', cursor: 'pointer' }}
              >
                Testar animação .vrma
                <input
                  type="file"
                  accept=".vrma"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onTestVrmaFile(file);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              <p className="settings-field-hint" style={{ marginTop: 4 }}>
                Reproduz um arquivo .vrma opcional uma vez e retorna suavemente
                ao movimento procedural.
              </p>
            </div>
          )}
        </div>

        <div className="settings-field">
          <label htmlFor="visual-background-mode">Fundo da cena</label>
          <select
            id="visual-background-mode"
            value={settings.visual.backgroundMode}
            onChange={(e) =>
              updateVisualBackgroundMode(
                e.target.value as 'default' | 'green',
              )
            }
            disabled={disabled}
          >
            <option value="default">Fundo padrão</option>
            <option value="green">Fundo verde (Chroma Key)</option>
          </select>
          <p className="settings-field-hint">
            Use Fundo verde se quiser recortar o avatar no OBS.
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="visual-layout-mode">Modo de exibição</label>
          <select
            id="visual-layout-mode"
            value={settings.visual.layoutMode}
            onChange={(e) =>
              updateVisualLayoutMode(e.target.value as 'chat' | 'broadcast')
            }
            disabled={disabled}
          >
            <option value="chat">Chat normal</option>
            <option value="broadcast">Transmissão (OBS)</option>
          </select>
          <p className="settings-field-hint">
            Transmissão (OBS) esconde o chat e deixa só o avatar com legenda.
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="background-image">Imagem de fundo</label>
          <div className="settings-file-picker-row">
            <input
              id="background-image"
              className="settings-file-input-hidden"
              type="file"
              accept="image/*"
              disabled={disabled}
              onChange={(e) => {
                onBackgroundImageChange(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
            <label
              htmlFor="background-image"
              className={`settings-file-trigger${disabled ? ' is-disabled' : ''}`}
            >
              Escolher imagem
            </label>
            <span className="settings-file-hint">PNG / JPG</span>
          </div>
          <div className="settings-file-actions">
            <span className="settings-file-status">
              {backgroundImageUrl ? 'Configurada' : 'Não definida'}
            </span>
            {backgroundImageUrl && (
              <button
                type="button"
                className="settings-clear-button"
                onClick={() => onBackgroundImageChange(null)}
                disabled={disabled}
              >
                Limpar
              </button>
            )}
          </div>
        </div>

        <details className="settings-advanced">
          <summary>Opções avançadas do avatar</summary>
          <div className="settings-advanced-body">
            <label className="settings-checkbox-field">
              <input
                type="checkbox"
                checked={settings.visual.showInputInBroadcast}
                onChange={(e) =>
                  updateVisualShowInputInBroadcast(e.target.checked)
                }
                disabled={
                  disabled || settings.visual.layoutMode !== 'broadcast'
                }
              />
              <span>Mostrar campo de texto no modo transmissão</span>
            </label>

            <div className="settings-field" style={{ marginTop: 10 }}>
              <label htmlFor="vrm-reaction-control-mode">
                Efeitos visuais de emoção
              </label>
              <select
                id="vrm-reaction-control-mode"
                value={settings.visual.vrmReactionControlMode}
                onChange={(event) =>
                  updateVisualVrmReactionControlMode(
                    event.target.value as VrmReactionControlMode,
                  )
                }
                disabled={disabled}
              >
                <option value="none">Desativado</option>
                <option value="manual">Botões manuais</option>
                <option value="linked">
                  Sincronizado com a emoção da fala
                </option>
              </select>
              <p className="settings-field-hint">
                {settings.visual.vrmReactionControlMode === 'none'
                  ? 'Não exibe efeitos gráficos ao redor do avatar.'
                  : settings.visual.vrmReactionControlMode === 'manual'
                    ? 'Exibe botões sobre o avatar para testar efeitos visuais.'
                    : 'Exibe efeitos visuais conforme a emoção da resposta.'}
              </p>
            </div>

            <div className="settings-field">
              <span className="settings-field-label">
                Mapeamento de emoções e efeitos
              </span>
              <div className="settings-emotion-mapping-list">
                {VRM_REACTION_EMOTION_OPTIONS.map((emotionOption) => (
                  <label
                    key={emotionOption.value}
                    className="settings-emotion-mapping-row"
                    htmlFor={`vrm-effect-${emotionOption.value}`}
                  >
                    <span>{emotionOption.label}</span>
                    <select
                      id={`vrm-effect-${emotionOption.value}`}
                      value={
                        settings.visual.vrmEmotionEffectMap[
                          emotionOption.value
                        ] || 'none'
                      }
                      onChange={(event) => {
                        const effect = event.target.value;
                        updateVisualVrmEmotionEffect(
                          emotionOption.value,
                          effect === 'none'
                            ? null
                            : (effect as VrmEmotionEffect),
                        );
                      }}
                      disabled={disabled}
                    >
                      {VRM_EFFECT_OPTIONS.map((effectOption) => (
                        <option
                          key={effectOption.value}
                          value={effectOption.value}
                        >
                          {effectOption.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="settings-clear-button settings-inline-button"
                onClick={resetVisualVrmEmotionEffectMap}
                disabled={disabled}
              >
                Restaurar mapeamento padrão
              </button>
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
