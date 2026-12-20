import { useMemo, useState } from 'react';
import {
  SOUND_EFFECT_IDS,
  SOUND_EFFECT_LABELS,
  type SoundEffectId,
} from '../../lib/soundboard';
import {
  STAGE_BACKGROUND_LABELS,
  SUBTITLE_FONT_LABELS,
  SUBTITLE_POSITION_LABELS,
  buildStageModeUrl,
  type StageBackgroundMode,
  type SubtitleFontOption,
  type SubtitlePositionOption,
} from '../../lib/stageMode';
import {
  IconCheck,
  IconCopy,
  IconMessageSquare,
  IconStage,
} from '../StudioIcons';
import type { ObsWebsocketController, SettingsHook } from './settingsTypes';

export interface StageTabProps {
  isActive: boolean;
  settings: SettingsHook['settings'];
  updateStage: SettingsHook['updateStage'];
  resetStage: SettingsHook['resetStage'];
  updateSoundboard: SettingsHook['updateSoundboard'];
  updateObsWebsocket: SettingsHook['updateObsWebsocket'];
  obsWebsocket?: ObsWebsocketController;
  onOpenStage?: () => void;
  onPreviewStageSubtitle?: (text: string) => void;
  onTestSoundEffect?: (id: SoundEffectId) => void;
}

export function StageTab({
  isActive,
  settings,
  updateStage,
  resetStage,
  updateSoundboard,
  updateObsWebsocket,
  obsWebsocket,
  onOpenStage,
  onPreviewStageSubtitle,
  onTestSoundEffect,
}: StageTabProps) {
  const [stageUrlCopied, setStageUrlCopied] = useState(false);
  const stageUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'http://localhost:5173/?palco=1';
    return buildStageModeUrl(window.location);
  }, []);

  return (
    <div
      role="tabpanel"
      id="settings-tabpanel-stage"
      aria-labelledby="settings-tab-stage"
      className="settings-section"
      hidden={!isActive}
    >
      <div className="settings-section-body">
        <p className="settings-tab-intro">
          Configure a tela limpa do <strong>Modo Palco</strong> para o OBS (só
          avatar e legendas, sem controles, chaves ou erros). Mantenha este
          painel aberto no Google Chrome para usar o microfone.
        </p>

        <div className="settings-field">
          <label htmlFor="stage-url-input">Endereço do Modo Palco</label>
          <div className="stage-url-row">
            <input
              id="stage-url-input"
              type="text"
              readOnly
              value={stageUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className="settings-secondary-button"
              onClick={() => {
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(stageUrl).then(() => {
                    setStageUrlCopied(true);
                    window.setTimeout(() => setStageUrlCopied(false), 2000);
                  });
                }
              }}
            >
              {stageUrlCopied ? (
                <>
                  <IconCheck size={14} /> Copiado
                </>
              ) : (
                <>
                  <IconCopy size={14} /> Copiar URL
                </>
              )}
            </button>
            {onOpenStage && (
              <button
                type="button"
                className="settings-primary-button"
                onClick={onOpenStage}
              >
                <IconStage size={14} /> Abrir janela do palco
              </button>
            )}
          </div>
          <p className="settings-field-hint">
            Recomendado com microfone: deixe este painel no Chrome e abra o
            palco em outra janela do Chrome para capturar no OBS (Captura de
            Janela + Chroma Key verde), ou cole a URL em uma Fonte de
            Navegador do OBS para fundo transparente.
          </p>
        </div>

        <div className="settings-field">
          <label htmlFor="stage-background-mode">Fundo do palco</label>
          <select
            id="stage-background-mode"
            value={settings.stage.backgroundMode}
            onChange={(e) =>
              updateStage({
                backgroundMode: e.target.value as StageBackgroundMode,
              })
            }
          >
            {(
              ['green', 'solid', 'transparent'] as StageBackgroundMode[]
            ).map((modeOption) => (
              <option key={modeOption} value={modeOption}>
                {STAGE_BACKGROUND_LABELS[modeOption]}
              </option>
            ))}
          </select>
        </div>

        {settings.stage.backgroundMode === 'solid' && (
          <div className="settings-field">
            <label htmlFor="stage-background-color">Cor de fundo sólida</label>
            <div className="stage-color-row">
              <input
                id="stage-background-color"
                type="color"
                value={settings.stage.backgroundColor}
                onChange={(e) =>
                  updateStage({ backgroundColor: e.target.value })
                }
              />
              <span className="stage-color-hex">
                {settings.stage.backgroundColor}
              </span>
              {(['#111827', '#000000', '#1e1b4b', '#0000ff'] as const).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="stage-color-swatch"
                    style={{ backgroundColor: preset }}
                    aria-label={`Usar cor ${preset}`}
                    title={preset}
                    onClick={() => updateStage({ backgroundColor: preset })}
                  />
                ),
              )}
            </div>
          </div>
        )}

        <div className="settings-field">
          <label htmlFor="stage-avatar-scale">
            Tamanho do avatar ({Math.round(settings.stage.avatarScale * 100)}
            %)
          </label>
          <input
            id="stage-avatar-scale"
            type="range"
            min={50}
            max={200}
            step={5}
            value={Math.round(settings.stage.avatarScale * 100)}
            onChange={(e) =>
              updateStage({ avatarScale: Number(e.target.value) / 100 })
            }
          />
        </div>

        <div className="settings-field">
          <label htmlFor="stage-avatar-offset-x">
            Posição horizontal (Esq ← → Dir): {settings.stage.avatarOffsetX}%
          </label>
          <input
            id="stage-avatar-offset-x"
            type="range"
            min={-50}
            max={50}
            step={1}
            value={settings.stage.avatarOffsetX}
            onChange={(e) =>
              updateStage({ avatarOffsetX: Number(e.target.value) })
            }
          />
        </div>

        <div className="settings-field">
          <label htmlFor="stage-avatar-offset-y">
            Posição vertical (Baixo ← → Cima): {settings.stage.avatarOffsetY}%
          </label>
          <input
            id="stage-avatar-offset-y"
            type="range"
            min={-50}
            max={50}
            step={1}
            value={settings.stage.avatarOffsetY}
            onChange={(e) =>
              updateStage({ avatarOffsetY: Number(e.target.value) })
            }
          />
        </div>

        <div className="settings-field">
          <button
            type="button"
            className="settings-secondary-button"
            onClick={() =>
              updateStage({
                avatarScale: 1.0,
                avatarOffsetX: 0,
                avatarOffsetY: 0,
              })
            }
          >
            Centralizar avatar (padrão)
          </button>
        </div>

        <hr className="settings-divider" />

        <div className="settings-field">
          <label className="settings-checkbox-field">
            <input
              type="checkbox"
              checked={settings.stage.subtitleEnabled}
              onChange={(e) =>
                updateStage({ subtitleEnabled: e.target.checked })
              }
            />
            <span>Mostrar legendas da fala da IA no palco</span>
          </label>
          <p className="settings-field-hint">
            Usa apenas texto já limpo (sem etiquetas) e aprovado pelo filtro
            de segurança.
          </p>
        </div>

        {settings.stage.subtitleEnabled && (
          <>
            <div className="settings-field">
              <label htmlFor="stage-subtitle-font">Fonte da legenda</label>
              <select
                id="stage-subtitle-font"
                value={settings.stage.subtitleFont}
                onChange={(e) =>
                  updateStage({
                    subtitleFont: e.target.value as SubtitleFontOption,
                  })
                }
              >
                {(
                  ['sans', 'rounded', 'serif', 'mono'] as SubtitleFontOption[]
                ).map((fontOption) => (
                  <option key={fontOption} value={fontOption}>
                    {SUBTITLE_FONT_LABELS[fontOption]}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="stage-subtitle-size">
                Tamanho da legenda ({settings.stage.subtitleSize} px)
              </label>
              <input
                id="stage-subtitle-size"
                type="range"
                min={16}
                max={48}
                step={1}
                value={settings.stage.subtitleSize}
                onChange={(e) =>
                  updateStage({ subtitleSize: Number(e.target.value) })
                }
              />
            </div>

            <div className="settings-field">
              <label htmlFor="stage-subtitle-position">
                Posição da legenda
              </label>
              <select
                id="stage-subtitle-position"
                value={settings.stage.subtitlePosition}
                onChange={(e) =>
                  updateStage({
                    subtitlePosition: e.target
                      .value as SubtitlePositionOption,
                  })
                }
              >
                {(
                  ['bottom', 'lower-middle', 'top'] as SubtitlePositionOption[]
                ).map((posOption) => (
                  <option key={posOption} value={posOption}>
                    {SUBTITLE_POSITION_LABELS[posOption]}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="stage-subtitle-duration">
                Tempo até sumir após a fala ({settings.stage.subtitleDurationSec}{' '}
                s)
              </label>
              <input
                id="stage-subtitle-duration"
                type="range"
                min={3}
                max={20}
                step={1}
                value={settings.stage.subtitleDurationSec}
                onChange={(e) =>
                  updateStage({
                    subtitleDurationSec: Number(e.target.value),
                  })
                }
              />
            </div>

            {onPreviewStageSubtitle && (
              <div className="settings-field">
                <button
                  type="button"
                  className="settings-secondary-button"
                  onClick={() =>
                    onPreviewStageSubtitle(
                      'Olá, chat! Esta é uma legenda de teste no Modo Palco.',
                    )
                  }
                >
                  <IconMessageSquare size={14} /> Testar legenda no palco
                </button>
              </div>
            )}
          </>
        )}

        <div className="settings-field" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="settings-clear-button"
            onClick={resetStage}
          >
            Restaurar padrões do palco
          </button>
        </div>

        <hr style={{ borderColor: 'rgba(255,255,255,0.08)', margin: '18px 0' }} />

        <h4 className="settings-section-title">Soundboard / Efeitos sonoros (SFX)</h4>
        <p className="settings-field-hint">
          Permite que a IA acione efeitos sonoros sintetizados localmente via tags controladas (com cooldown anti-spam).
        </p>
        <div className="settings-field">
          <label className="settings-checkbox-label">
            <input
              type="checkbox"
              checked={settings.soundboard.enabled}
              onChange={(e) => updateSoundboard({ enabled: e.target.checked })}
            />
            <span>Permitir SFX automáticos nas falas da IA</span>
          </label>
        </div>
        <div className="settings-field">
          <label htmlFor="soundboard-volume">
            Volume dos efeitos ({Math.round(settings.soundboard.volume * 100)}%)
          </label>
          <input
            id="soundboard-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.soundboard.volume}
            onChange={(e) =>
              updateSoundboard({ volume: Number(e.target.value) })
            }
          />
        </div>
        <div className="settings-field">
          <label htmlFor="soundboard-cooldown">
            Intervalo mínimo entre SFX ({settings.soundboard.cooldownSeconds} s)
          </label>
          <input
            id="soundboard-cooldown"
            type="number"
            min={0}
            max={120}
            value={settings.soundboard.cooldownSeconds}
            onChange={(e) =>
              updateSoundboard({ cooldownSeconds: Number(e.target.value) })
            }
          />
        </div>
        {onTestSoundEffect && (
          <div className="settings-field">
            <label>Testar efeitos disponíveis</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SOUND_EFFECT_IDS.map((sfxId) => (
                <button
                  key={sfxId}
                  type="button"
                  className="settings-action-button"
                  onClick={() => onTestSoundEffect(sfxId)}
                >
                  {SOUND_EFFECT_LABELS[sfxId]}
                </button>
              ))}
            </div>
          </div>
        )}

        <hr style={{ borderColor: 'rgba(255,255,255,0.08)', margin: '18px 0' }} />

        <h4 className="settings-section-title">OBS WebSocket v5 (opcional)</h4>
        <p className="settings-field-hint">
          Conexão estritamente local (127.0.0.1 / localhost) para capturar fontes direto na Visão de Tela e controlar cenas/filtros em allowlist.
        </p>
        <div className="settings-field">
          <label htmlFor="obs-ws-url">Endereço local do OBS WebSocket</label>
          <input
            id="obs-ws-url"
            type="text"
            value={settings.obsWebsocket.url}
            onChange={(e) => updateObsWebsocket({ url: e.target.value })}
            placeholder="ws://127.0.0.1:4455"
            disabled={obsWebsocket?.isConnected}
          />
        </div>
        <div className="settings-field">
          <label htmlFor="obs-ws-password">Senha do OBS WebSocket (opcional)</label>
          <input
            id="obs-ws-password"
            type="password"
            value={settings.obsWebsocket.password}
            onChange={(e) => updateObsWebsocket({ password: e.target.value })}
            placeholder="Deixe vazio se a autenticação estiver desativada"
            disabled={obsWebsocket?.isConnected}
          />
        </div>
        {obsWebsocket && (
          <div className="settings-field">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="settings-action-button"
                onClick={() => {
                  if (obsWebsocket.isConnected) {
                    obsWebsocket.disconnect();
                  } else {
                    void obsWebsocket.connect();
                  }
                }}
              >
                {obsWebsocket.isConnected
                  ? 'Desconectar do OBS'
                  : obsWebsocket.status === 'connecting'
                    ? 'Conectando...'
                    : 'Conectar ao OBS'}
              </button>
              {obsWebsocket.isConnected && (
                <button
                  type="button"
                  className="settings-secondary-button"
                  onClick={() => void obsWebsocket.refreshResources()}
                >
                  Atualizar fontes
                </button>
              )}
            </div>
            <p className="settings-field-hint" style={{ marginTop: 6 }}>
              Status: {obsWebsocket.statusMessage}
            </p>
          </div>
        )}
        <div className="settings-field">
          <label htmlFor="obs-ws-vision-source">
            Fonte do OBS para Visão de Tela
          </label>
          {obsWebsocket && obsWebsocket.sources.length > 0 ? (
            <select
              id="obs-ws-vision-source"
              value={settings.obsWebsocket.visionSourceName}
              onChange={(e) =>
                updateObsWebsocket({ visionSourceName: e.target.value })
              }
            >
              <option value="">Selecione uma fonte...</option>
              {obsWebsocket.sources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="obs-ws-vision-source"
              type="text"
              value={settings.obsWebsocket.visionSourceName}
              onChange={(e) =>
                updateObsWebsocket({ visionSourceName: e.target.value })
              }
              placeholder="Nome exato da fonte no OBS (ex.: Captura de Jogo)"
            />
          )}
        </div>
        <div className="settings-field">
          <label className="settings-checkbox-label">
            <input
              type="checkbox"
              checked={settings.obsWebsocket.allowSceneSwitch}
              onChange={(e) =>
                updateObsWebsocket({ allowSceneSwitch: e.target.checked })
              }
            />
            <span>Permitir troca de cena (apenas cenas da allowlist)</span>
          </label>
          {settings.obsWebsocket.allowSceneSwitch && (
            <input
              type="text"
              style={{ marginTop: 6 }}
              value={settings.obsWebsocket.allowedScenes.join(', ')}
              onChange={(e) =>
                updateObsWebsocket({
                  allowedScenes: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Cenas permitidas separadas por vírgula (ex.: Jogo, Conversa)"
            />
          )}
        </div>
        <div className="settings-field">
          <label className="settings-checkbox-label">
            <input
              type="checkbox"
              checked={settings.obsWebsocket.allowFilterToggle}
              onChange={(e) =>
                updateObsWebsocket({ allowFilterToggle: e.target.checked })
              }
            />
            <span>Permitir controle de filtros (apenas filtros da allowlist)</span>
          </label>
          {settings.obsWebsocket.allowFilterToggle && (
            <input
              type="text"
              style={{ marginTop: 6 }}
              value={settings.obsWebsocket.allowedFilters.join(', ')}
              onChange={(e) =>
                updateObsWebsocket({
                  allowedFilters: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Filtros permitidos separados por vírgula (ex.: Blur, Zoom)"
            />
          )}
        </div>
      </div>
    </div>
  );
}
