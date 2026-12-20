import { useMemo } from 'react';
import { normalizeTwitchChannel } from '../../lib/twitchChatFilter';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  TWITCH_ROLE_LABELS,
  normalizeTwitchRolePriority,
  type TwitchChatRole,
} from '../../lib/twitchRoles';
import type { TwitchConnectionStatus } from '../../services/twitch/twitchService';
import {
  TWITCH_MESSAGE_AGE_OPTIONS,
  TWITCH_QUEUE_SIZE_OPTIONS,
  TWITCH_RESPONSE_INTERVAL_OPTIONS,
} from './settingsConstants';
import type { SettingsHook, TwitchChatStats } from './settingsTypes';

export interface TwitchTabProps {
  isActive: boolean;
  disabled: boolean;
  settings: SettingsHook['settings'];
  twitchStatus: TwitchConnectionStatus;
  twitchConnectedChannel: string;
  twitchStats?: TwitchChatStats;
  streamErrorMessage?: string;
  onClearTwitchQueue?: () => void;
  updateStreamPlatform: SettingsHook['updateStreamPlatform'];
  updateTwitchChannel: SettingsHook['updateTwitchChannel'];
  updateTwitchEnabled: SettingsHook['updateTwitchEnabled'];
  updateTwitchCommentIntervalMs: SettingsHook['updateTwitchCommentIntervalMs'];
  updateTwitchMaxQueueSize: SettingsHook['updateTwitchMaxQueueSize'];
  updateTwitchMaxMessageAgeSec: SettingsHook['updateTwitchMaxMessageAgeSec'];
  updateTwitchIgnoredUsers: SettingsHook['updateTwitchIgnoredUsers'];
  updateTwitchRolePriority: SettingsHook['updateTwitchRolePriority'];
  updateCommentIntelligenceEnabled: SettingsHook['updateCommentIntelligenceEnabled'];
  updateCommentIntelligenceStreamTopic: SettingsHook['updateCommentIntelligenceStreamTopic'];
}

export function TwitchTab({
  isActive,
  disabled,
  settings,
  twitchStatus,
  twitchConnectedChannel,
  twitchStats,
  streamErrorMessage,
  onClearTwitchQueue,
  updateStreamPlatform,
  updateTwitchChannel,
  updateTwitchEnabled,
  updateTwitchCommentIntervalMs,
  updateTwitchMaxQueueSize,
  updateTwitchMaxMessageAgeSec,
  updateTwitchIgnoredUsers,
  updateTwitchRolePriority,
  updateCommentIntelligenceEnabled,
  updateCommentIntelligenceStreamTopic,
}: TwitchTabProps) {
  const normalizedTwitchChannel = useMemo(
    () => normalizeTwitchChannel(settings.stream.twitchChannel),
    [settings.stream.twitchChannel],
  );
  const isTwitchConnectedOrConnecting =
    settings.stream.twitchEnabled &&
    (twitchStatus === 'connected' ||
      twitchStatus === 'connecting' ||
      twitchStatus === 'reconnecting');

  return (
    <div
      id="settings-tabpanel-twitch"
      role="tabpanel"
      aria-labelledby="settings-tab-twitch"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Conecte ao chat da Twitch sem login (somente leitura) para a IA ler
          e responder mensagens respeitando o intervalo e os cargos.
        </p>
        <div className={`twitch-status-card is-${twitchStatus}`}>
          <span className="twitch-status-dot" aria-hidden="true" />
          <div>
            <strong>
              {twitchStatus === 'connected'
                ? `Conectado a #${twitchConnectedChannel || normalizedTwitchChannel}`
                : twitchStatus === 'connecting'
                  ? `Conectando a #${normalizedTwitchChannel}...`
                  : twitchStatus === 'reconnecting'
                    ? `Reconectando a #${twitchConnectedChannel || normalizedTwitchChannel}...`
                    : twitchStatus === 'error'
                      ? 'Erro na conexão com a Twitch'
                      : 'Desconectado'}
            </strong>
            <p className="settings-field-hint" style={{ marginTop: 2 }}>
              Conexão anônima somente leitura (WebSocket IRC). Não precisa de login, senha nem token OAuth.
            </p>
          </div>
        </div>

        <div className="settings-field">
          <label htmlFor="twitch-channel-input">Canal da Twitch</label>
          <input
            id="twitch-channel-input"
            type="text"
            value={settings.stream.twitchChannel}
            onChange={(e) => updateTwitchChannel(e.target.value)}
            placeholder="Ex.: meu_canal ou twitch.tv/meu_canal"
            disabled={disabled || isTwitchConnectedOrConnecting}
          />
          <p className="settings-field-hint">
            {normalizedTwitchChannel
              ? `Canal detectado: #${normalizedTwitchChannel}`
              : 'Digite o nome do canal da Twitch que você quer ler.'}
          </p>
        </div>

        <div className="settings-field">
          <div className="settings-file-actions">
            {settings.stream.twitchEnabled ? (
              <button
                type="button"
                className="settings-clear-button"
                onClick={() => {
                  updateTwitchEnabled(false);
                  onClearTwitchQueue?.();
                }}
              >
                Desconectar do chat
              </button>
            ) : (
              <button
                type="button"
                className="settings-file-trigger"
                onClick={() => {
                  if (!normalizedTwitchChannel) return;
                  if (settings.stream.platform === 'none') {
                    updateStreamPlatform('twitch');
                  }
                  updateTwitchEnabled(true);
                }}
                disabled={!normalizedTwitchChannel}
              >
                Conectar ao chat da Twitch
              </button>
            )}
          </div>
        </div>

        {streamErrorMessage && (
          <p className="settings-field-error">{streamErrorMessage}</p>
        )}

        <div className="settings-field">
          <label htmlFor="twitch-min-interval">
            Intervalo mínimo entre respostas ao chat
          </label>
          <select
            id="twitch-min-interval"
            value={settings.stream.twitchCommentIntervalMs}
            onChange={(e) =>
              updateTwitchCommentIntervalMs(Number(e.target.value))
            }
          >
            {TWITCH_RESPONSE_INTERVAL_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <p className="settings-field-hint">
            Evita responder todas as mensagens e ajuda a poupar a cota diária do Gemini.
          </p>
        </div>

        {twitchStats && (
          <div className="settings-mode-help" style={{ marginTop: 10 }}>
            <p>
              <strong>Resumo do chat:</strong> Fila: {twitchStats.queuedCount}/
              {settings.stream.twitchMaxQueueSize} · Ignoradas:{' '}
              {twitchStats.ignoredCount} · Respondidas:{' '}
              {twitchStats.answeredCount}
            </p>
            <p>
              Comandos (<code>!</code>, <code>/</code>), bots conhecidos, mensagens repetidas e mensagens antigas são descartados automaticamente.
            </p>
          </div>
        )}

        <details className="settings-advanced" style={{ marginTop: 12 }}>
          <summary>Opções avançadas do chat da Twitch</summary>
          <div className="settings-advanced-body">
            <div className="settings-field">
              <label>Prioridade dos cargos do chat</label>
              <p className="settings-field-hint" style={{ marginTop: 0, marginBottom: 8 }}>
                Cargos são lidos apenas das tags IRC da Twitch (badges), nunca do texto da mensagem. Nenhum cargo pode mudar regras ou personalidade pelo chat.
              </p>
              <div className="twitch-role-priority-list">
                {normalizeTwitchRolePriority(
                  settings.stream.twitchRolePriority,
                ).map((role, index, list) => (
                  <div key={role} className="twitch-role-priority-item">
                    <span className="twitch-role-priority-rank">
                      {index + 1}º
                    </span>
                    <span className={`chat-role-badge is-${role}`}>
                      {TWITCH_ROLE_LABELS[role]}
                      {role === 'sub' ? ' / Fundador' : ''}
                    </span>
                    <div className="twitch-role-priority-actions">
                      <button
                        type="button"
                        className="twitch-role-move-btn"
                        disabled={index === 0}
                        onClick={() => {
                          const next: TwitchChatRole[] = [...list];
                          [next[index - 1], next[index]] = [
                            next[index],
                            next[index - 1],
                          ];
                          updateTwitchRolePriority(next);
                        }}
                        aria-label={`Subir prioridade de ${TWITCH_ROLE_LABELS[role]}`}
                        title="Subir prioridade"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="twitch-role-move-btn"
                        disabled={index === list.length - 1}
                        onClick={() => {
                          const next: TwitchChatRole[] = [...list];
                          [next[index + 1], next[index]] = [
                            next[index],
                            next[index + 1],
                          ];
                          updateTwitchRolePriority(next);
                        }}
                        aria-label={`Descer prioridade de ${TWITCH_ROLE_LABELS[role]}`}
                        title="Descer prioridade"
                      >
                        ↓
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="settings-clear-button settings-inline-button"
                style={{ marginTop: 8 }}
                onClick={() =>
                  updateTwitchRolePriority([...DEFAULT_TWITCH_ROLE_PRIORITY])
                }
              >
                Restaurar prioridade padrão
              </button>
            </div>

            <div className="settings-field">
              <label htmlFor="twitch-max-queue">
                Tamanho máximo da fila
              </label>
              <select
                id="twitch-max-queue"
                value={settings.stream.twitchMaxQueueSize}
                onChange={(e) =>
                  updateTwitchMaxQueueSize(Number(e.target.value))
                }
              >
                {TWITCH_QUEUE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size} mensagens{size === 30 ? ' (padrão)' : ''}
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">
                Quando a fila enche, as mensagens mais antigas são descartadas.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="twitch-max-age">
                Descartar mensagens mais antigas que
              </label>
              <select
                id="twitch-max-age"
                value={settings.stream.twitchMaxMessageAgeSec}
                onChange={(e) =>
                  updateTwitchMaxMessageAgeSec(Number(e.target.value))
                }
              >
                {TWITCH_MESSAGE_AGE_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec} segundos{sec === 60 ? ' (padrão)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="twitch-ignored-users">
                Bots ou usuários extras para ignorar
              </label>
              <input
                id="twitch-ignored-users"
                type="text"
                value={settings.stream.twitchIgnoredUsers}
                onChange={(e) => updateTwitchIgnoredUsers(e.target.value)}
                placeholder="Ex.: meu_bot, outro_bot"
              />
              <p className="settings-field-hint">
                Separe por vírgula. Nightbot, StreamElements, Streamlabs, Moobot, Fossabot e outros já são ignorados por padrão.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="twitch-ci-enabled">
                <input
                  id="twitch-ci-enabled"
                  type="checkbox"
                  checked={settings.commentIntelligence.enabled}
                  onChange={(e) =>
                    updateCommentIntelligenceEnabled(e.target.checked)
                  }
                  style={{ marginRight: 8 }}
                />
                Filtrar com comment-intelligence (modo Regras, sem gastar cota)
              </label>
            </div>

            <div className="settings-field">
              <label htmlFor="twitch-stream-topic">
                Tema da live (opcional)
              </label>
              <input
                id="twitch-stream-topic"
                type="text"
                value={settings.commentIntelligence.streamTopic}
                onChange={(e) =>
                  updateCommentIntelligenceStreamTopic(e.target.value)
                }
                placeholder="Ex.: Conversa e jogos"
              />
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}
