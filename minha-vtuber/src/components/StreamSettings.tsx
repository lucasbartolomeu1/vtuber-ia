import type {
  CommentIntelligenceSettings,
  ManneriSettings,
  StreamSettings,
  StreamingPlatformOption,
} from '../types/settings';

const STREAM_INTERVAL_OPTIONS = [5000, 10000, 20000, 30000, 60000] as const;
const COMMENT_ANALYSIS_INTERVAL_OPTIONS = [1000, 2000, 5000, 10000] as const;
const COMMENT_BATCH_SIZE_OPTIONS = [10, 25, 50, 100, 200] as const;
const COMMENT_LLM_MIN_COMMENTS_OPTIONS = [4, 8, 12, 20] as const;
const MANNERI_SIMILARITY_THRESHOLD_OPTIONS = [
  0.6, 0.7, 0.75, 0.8, 0.9,
] as const;
const MANNERI_LOOKBACK_WINDOW_OPTIONS = [4, 6, 8, 10, 15, 20] as const;
const MANNERI_MIN_MESSAGE_LENGTH_OPTIONS = [4, 8, 10, 16, 24] as const;
const VIEWER_BLOCK_DURATION_OPTIONS = [
  { label: '1 min', value: 60 * 1000 },
  { label: '5 min', value: 5 * 60 * 1000 },
  { label: '10 min', value: 10 * 60 * 1000 },
  { label: '30 min', value: 30 * 60 * 1000 },
] as const;
const MANNERI_COOLDOWN_OPTIONS = [
  { label: '1 min', value: 60 * 1000 },
  { label: '3 min', value: 3 * 60 * 1000 },
  { label: '5 min', value: 5 * 60 * 1000 },
  { label: '10 min', value: 10 * 60 * 1000 },
] as const;

interface StreamSettingsProps {
  stream: StreamSettings;
  commentIntelligence: CommentIntelligenceSettings;
  manneri: ManneriSettings;
  disabled: boolean;
  isExpanded: boolean;
  isCommentIntelligenceExpanded: boolean;
  isManneriExpanded: boolean;
  onToggleExpand: () => void;
  onToggleCommentIntelligence: () => void;
  onToggleManneri: () => void;
  streamErrorMessage?: string;
  updateStreamPlatform: (platform: StreamingPlatformOption) => void;
  updateYoutubeApiKey: (value: string) => void;
  updateYoutubeLiveId: (value: string) => void;
  updateYoutubeEnabled: (value: boolean) => void;
  updateYoutubeCommentIntervalMs: (value: number) => void;
  updateTwitchClientId?: (value: string) => void;
  updateTwitchAccessToken?: (value: string) => void;
  updateTwitchChannel: (value: string) => void;
  updateTwitchEnabled: (value: boolean) => void;
  updateTwitchCommentIntervalMs: (value: number) => void;
  updateCommentIntelligenceEnabled: (value: boolean) => void;
  updateCommentIntelligenceMode: (
    value: CommentIntelligenceSettings['mode'],
  ) => void;
  updateCommentIntelligenceJev: (
    value: Partial<
      Pick<
        CommentIntelligenceSettings,
        'analysisEngine' | 'jevTransport' | 'typesafeApiKey'
      >
    >,
  ) => void;
  updateCommentIntelligenceStreamTopic: (value: string) => void;
  updateCommentIntelligenceStreamTitle: (value: string) => void;
  updateCommentIntelligenceTopicFilter: (
    value: CommentIntelligenceSettings['topicFilter'],
  ) => void;
  updateCommentIntelligenceAnalysisIntervalMs: (value: number) => void;
  updateCommentIntelligenceMaxCommentsPerBatch: (value: number) => void;
  updateCommentIntelligenceMinCommentsForLLMAnalysis: (value: number) => void;
  updateCommentIntelligenceBlockHighRiskViewers: (value: boolean) => void;
  updateCommentIntelligenceViewerBlockDurationMs: (value: number) => void;
  updateManneriEnabled: (value: boolean) => void;
  updateManneriSimilarityThreshold: (value: number) => void;
  updateManneriLookbackWindow: (value: number) => void;
  updateManneriInterventionCooldownMs: (value: number) => void;
  updateManneriMinMessageLength: (value: number) => void;
}

export function StreamSettings({
  stream,
  commentIntelligence,
  manneri,
  disabled,
  isExpanded,
  isCommentIntelligenceExpanded,
  isManneriExpanded,
  onToggleExpand,
  onToggleCommentIntelligence,
  onToggleManneri,
  streamErrorMessage,
  updateStreamPlatform,
  updateYoutubeApiKey,
  updateYoutubeLiveId,
  updateYoutubeEnabled,
  updateYoutubeCommentIntervalMs,
  updateTwitchChannel,
  updateTwitchEnabled,
  updateTwitchCommentIntervalMs,
  updateCommentIntelligenceEnabled,
  updateCommentIntelligenceMode,
  updateCommentIntelligenceJev,
  updateCommentIntelligenceStreamTopic,
  updateCommentIntelligenceStreamTitle,
  updateCommentIntelligenceTopicFilter,
  updateCommentIntelligenceAnalysisIntervalMs,
  updateCommentIntelligenceMaxCommentsPerBatch,
  updateCommentIntelligenceMinCommentsForLLMAnalysis,
  updateCommentIntelligenceBlockHighRiskViewers,
  updateCommentIntelligenceViewerBlockDurationMs,
  updateManneriEnabled,
  updateManneriSimilarityThreshold,
  updateManneriLookbackWindow,
  updateManneriInterventionCooldownMs,
  updateManneriMinMessageLength,
}: StreamSettingsProps) {
  const isYoutubeSelected = stream.platform === 'youtube';
  const isTwitchSelected = stream.platform === 'twitch';
  const isTwitchReady = !!stream.twitchChannel.trim();
  const commentControlsDisabled = disabled || !commentIntelligence.enabled;
  const manneriControlsDisabled = disabled || !manneri.enabled;

  return (
    <>
      <div className="settings-section">
        <button
          type="button"
          className="settings-section-toggle"
          onClick={onToggleExpand}
          aria-expanded={isExpanded}
        >
          <h3>Live / Chat</h3>
          <span
            className={`settings-section-chevron${isExpanded ? ' is-open' : ''}`}
          >
            ⌄
          </span>
        </button>

        {isExpanded && (
          <>
            <div className="settings-field">
              <label htmlFor="stream-platform">Plataforma</label>
              <select
                id="stream-platform"
                value={stream.platform}
                onChange={(event) =>
                  updateStreamPlatform(
                    event.target.value as StreamingPlatformOption,
                  )
                }
                disabled={disabled}
              >
                <option value="none">Nenhuma</option>
                <option value="youtube">YouTube</option>
                <option value="twitch">Twitch</option>
              </select>
            </div>

            {isYoutubeSelected && (
              <>
                <div className="settings-field">
                  <label htmlFor="stream-youtube-apikey">Chave de API do YouTube</label>
                  <input
                    id="stream-youtube-apikey"
                    type="password"
                    value={stream.youtubeApiKey}
                    onChange={(event) =>
                      updateYoutubeApiKey(event.target.value)
                    }
                    placeholder="Chave da YouTube Data API v3"
                    disabled={disabled}
                  />
                </div>

                <div className="settings-field">
                  <label htmlFor="stream-youtube-liveid">
                    ID da live no YouTube
                  </label>
                  <input
                    id="stream-youtube-liveid"
                    type="text"
                    value={stream.youtubeLiveId}
                    onChange={(event) =>
                      updateYoutubeLiveId(event.target.value)
                    }
                    placeholder="ID do vídeo ao vivo"
                    disabled={disabled}
                  />
                  <p className="settings-field-hint">
                    Use o valor de <code>v=</code> da URL da live do YouTube.
                  </p>
                </div>

                <div className="settings-field">
                  <label htmlFor="stream-youtube-interval">
                    Intervalo de consulta
                  </label>
                  <select
                    id="stream-youtube-interval"
                    value={stream.youtubeCommentIntervalMs}
                    onChange={(event) =>
                      updateYoutubeCommentIntervalMs(Number(event.target.value))
                    }
                    disabled={disabled}
                  >
                    {STREAM_INTERVAL_OPTIONS.map((intervalMs) => (
                      <option key={intervalMs} value={intervalMs}>
                        {intervalMs.toLocaleString()} ms
                      </option>
                    ))}
                  </select>
                </div>

                <div className="settings-field">
                  <label htmlFor="stream-youtube-enabled">
                    <input
                      id="stream-youtube-enabled"
                      type="checkbox"
                      checked={stream.youtubeEnabled}
                      onChange={(event) =>
                        updateYoutubeEnabled(event.target.checked)
                      }
                      disabled={disabled}
                      style={{ marginRight: 8 }}
                    />
                    Ativar
                  </label>
                </div>
              </>
            )}

            {isTwitchSelected && (
              <>
                <p className="settings-field-hint">
                  A conexão com a Twitch é anônima e somente leitura (sem login ou OAuth). Use também a aba <strong>Twitch</strong> para acompanhar o status ao vivo.
                </p>

                <div className="settings-field">
                  <label htmlFor="stream-twitch-channel">
                    Canal da Twitch (nome de login)
                  </label>
                  <input
                    id="stream-twitch-channel"
                    type="text"
                    value={stream.twitchChannel}
                    onChange={(event) =>
                      updateTwitchChannel(event.target.value)
                    }
                    placeholder="meu_canal"
                    disabled={disabled}
                  />
                </div>

                <div className="settings-field">
                  <label htmlFor="stream-twitch-interval">
                    Intervalo mínimo entre respostas
                  </label>
                  <select
                    id="stream-twitch-interval"
                    value={stream.twitchCommentIntervalMs}
                    onChange={(event) =>
                      updateTwitchCommentIntervalMs(Number(event.target.value))
                    }
                    disabled={disabled}
                  >
                    {STREAM_INTERVAL_OPTIONS.map((intervalMs) => (
                      <option key={intervalMs} value={intervalMs}>
                        {Math.round(intervalMs / 1000)} s
                      </option>
                    ))}
                  </select>
                </div>

                <div className="settings-field">
                  <label htmlFor="stream-twitch-enabled">
                    <input
                      id="stream-twitch-enabled"
                      type="checkbox"
                      checked={stream.twitchEnabled}
                      onChange={(event) =>
                        updateTwitchEnabled(event.target.checked)
                      }
                      disabled={disabled || !isTwitchReady}
                      style={{ marginRight: 8 }}
                    />
                    Ativar leitura do chat da Twitch
                  </label>
                </div>
              </>
            )}

            {streamErrorMessage ? (
              <p className="settings-field-error">{streamErrorMessage}</p>
            ) : null}
          </>
        )}
      </div>

      <div className="settings-section">
        <button
          type="button"
          className="settings-section-toggle"
          onClick={onToggleCommentIntelligence}
          aria-expanded={isCommentIntelligenceExpanded}
        >
          <h3>Filtro de Comentários</h3>
          <span
            className={`settings-section-chevron${isCommentIntelligenceExpanded ? ' is-open' : ''}`}
          >
            ⌄
          </span>
        </button>

        {isCommentIntelligenceExpanded && (
          <>
            <div className="settings-field">
              <label htmlFor="comment-intelligence-enabled">
                <input
                  id="comment-intelligence-enabled"
                  type="checkbox"
                  checked={commentIntelligence.enabled}
                  onChange={(event) =>
                    updateCommentIntelligenceEnabled(event.target.checked)
                  }
                  disabled={disabled}
                  style={{ marginRight: 8 }}
                />
                Ativar filtro de comentários
              </label>
              <p className="settings-field-hint">
                Agrupa comentários enquanto a IA responde ou fala, filtra riscos, ordena por prioridade e envia apenas o selecionado.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-mode">Modo de análise</label>
              <select
                id="comment-intelligence-mode"
                value={commentIntelligence.mode}
                onChange={(event) =>
                  updateCommentIntelligenceMode(
                    event.target.value as CommentIntelligenceSettings['mode'],
                  )
                }
                disabled={commentControlsDisabled}
              >
                <option value="rules">Regras (sem gastar cota de LLM)</option>
                <option value="hybrid">Híbrido</option>
                <option value="llm-assisted">Assistido por LLM</option>
              </select>
              <p className="settings-field-hint">
                O modo Regras roda localmente sem chamadas extras ao LLM.
              </p>
              <div className="settings-mode-help">
                <p>
                  <strong>Regras:</strong> filtragem, prioridade e segurança locais sem custo de API.
                </p>
                <p>
                  <strong>Híbrido:</strong> usa regras normalmente e aciona o LLM só acima do mínimo de comentários.
                </p>
                <p>
                  <strong>Assistido por LLM:</strong> analisa lotes com o LLM (mais custo e latência).
                </p>
              </div>
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-engine">Motor de análise</label>
              <select
                id="comment-intelligence-engine"
                value={commentIntelligence.analysisEngine}
                onChange={(event) =>
                  updateCommentIntelligenceJev({
                    analysisEngine: event.target
                      .value as CommentIntelligenceSettings['analysisEngine'],
                  })
                }
                disabled={
                  commentControlsDisabled ||
                  commentIntelligence.mode === 'rules'
                }
              >
                <option value="llm">LLM da aba LLM</option>
                <option value="jev">Jev (modelo dedicado)</option>
              </select>
            </div>

            {commentIntelligence.analysisEngine === 'jev' && (
              <div className="settings-field">
                <label htmlFor="comment-intelligence-jev-transport">
                  Conexão do Jev
                </label>
                <select
                  id="comment-intelligence-jev-transport"
                  value={commentIntelligence.jevTransport}
                  onChange={(event) =>
                    updateCommentIntelligenceJev({
                      jevTransport: event.target
                        .value as CommentIntelligenceSettings['jevTransport'],
                    })
                  }
                  disabled={
                    commentControlsDisabled ||
                    commentIntelligence.mode === 'rules'
                  }
                >
                  <option value="openrouter">OpenRouter</option>
                  <option value="typesafe">TypeSafe AI</option>
                </select>
              </div>
            )}

            {commentIntelligence.analysisEngine === 'jev' &&
              commentIntelligence.jevTransport === 'typesafe' && (
                <div className="settings-field">
                  <label htmlFor="comment-intelligence-typesafe-api-key">
                    Chave de API TypeSafe AI
                  </label>
                  <input
                    id="comment-intelligence-typesafe-api-key"
                    type="password"
                    autoComplete="off"
                    value={commentIntelligence.typesafeApiKey}
                    onChange={(event) =>
                      updateCommentIntelligenceJev({
                        typesafeApiKey: event.target.value,
                      })
                    }
                    disabled={
                      commentControlsDisabled ||
                      commentIntelligence.mode === 'rules'
                    }
                  />
                </div>
              )}

            <div className="settings-field">
              <label htmlFor="comment-intelligence-stream-topic">
                Tema da live
              </label>
              <input
                id="comment-intelligence-stream-topic"
                type="text"
                value={commentIntelligence.streamTopic}
                onChange={(event) =>
                  updateCommentIntelligenceStreamTopic(event.target.value)
                }
                placeholder="Ex.: Conversa e jogos"
                disabled={commentControlsDisabled}
              />
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-stream-title">
                Título da live
              </label>
              <input
                id="comment-intelligence-stream-title"
                type="text"
                value={commentIntelligence.streamTitle}
                onChange={(event) =>
                  updateCommentIntelligenceStreamTitle(event.target.value)
                }
                placeholder="Ex.: Live de teste com IA VTuber"
                disabled={commentControlsDisabled}
              />
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-topic-filter">
                Prioridade do tema
              </label>
              <select
                id="comment-intelligence-topic-filter"
                value={commentIntelligence.topicFilter}
                onChange={(event) =>
                  updateCommentIntelligenceTopicFilter(
                    event.target
                      .value as CommentIntelligenceSettings['topicFilter'],
                  )
                }
                disabled={commentControlsDisabled}
              >
                <option value="off">Normal</option>
                <option value="prefer">Priorizar tema</option>
                <option value="require">Ignorar fora do tema</option>
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-interval">Intervalo de análise</label>
              <select
                id="comment-intelligence-interval"
                value={commentIntelligence.analysisIntervalMs}
                onChange={(event) =>
                  updateCommentIntelligenceAnalysisIntervalMs(
                    Number(event.target.value),
                  )
                }
                disabled={commentControlsDisabled}
              >
                {COMMENT_ANALYSIS_INTERVAL_OPTIONS.map((intervalMs) => (
                  <option key={intervalMs} value={intervalMs}>
                    {intervalMs.toLocaleString()} ms
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-batch-size">
                Máximo de comentários por lote
              </label>
              <select
                id="comment-intelligence-batch-size"
                value={commentIntelligence.maxCommentsPerBatch}
                onChange={(event) =>
                  updateCommentIntelligenceMaxCommentsPerBatch(
                    Number(event.target.value),
                  )
                }
                disabled={commentControlsDisabled}
              >
                {COMMENT_BATCH_SIZE_OPTIONS.map((batchSize) => (
                  <option key={batchSize} value={batchSize}>
                    {batchSize}
                  </option>
                ))}
              </select>
            </div>

            {commentIntelligence.mode !== 'rules' && (
              <div className="settings-field">
                <label htmlFor="comment-intelligence-llm-min-comments">
                  Mínimo de comentários para usar LLM
                </label>
                <select
                  id="comment-intelligence-llm-min-comments"
                  value={commentIntelligence.minCommentsForLLMAnalysis}
                  onChange={(event) =>
                    updateCommentIntelligenceMinCommentsForLLMAnalysis(
                      Number(event.target.value),
                    )
                  }
                  disabled={commentControlsDisabled}
                >
                  {COMMENT_LLM_MIN_COMMENTS_OPTIONS.map((minComments) => (
                    <option key={minComments} value={minComments}>
                      {minComments}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="settings-field">
              <label htmlFor="comment-intelligence-block-viewers">
                <input
                  id="comment-intelligence-block-viewers"
                  type="checkbox"
                  checked={commentIntelligence.blockHighRiskViewers}
                  onChange={(event) =>
                    updateCommentIntelligenceBlockHighRiskViewers(
                      event.target.checked,
                    )
                  }
                  disabled={commentControlsDisabled}
                  style={{ marginRight: 8 }}
                />
                Ignorar temporariamente espectadores de alto risco
              </label>
              <p className="settings-field-hint">
                Evita que mensagens de espectadores sinalizados cheguem ao LLM durante o período configurado.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="comment-intelligence-block-duration">
                Duração do bloqueio temporário
              </label>
              <select
                id="comment-intelligence-block-duration"
                value={commentIntelligence.viewerBlockDurationMs}
                onChange={(event) =>
                  updateCommentIntelligenceViewerBlockDurationMs(
                    Number(event.target.value),
                  )
                }
                disabled={
                  commentControlsDisabled ||
                  !commentIntelligence.blockHighRiskViewers
                }
              >
                {VIEWER_BLOCK_DURATION_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      <div className="settings-section">
        <button
          type="button"
          className="settings-section-toggle"
          onClick={onToggleManneri}
          aria-expanded={isManneriExpanded}
        >
          <h3>Anti-repetição (Manneri)</h3>
          <span
            className={`settings-section-chevron${isManneriExpanded ? ' is-open' : ''}`}
          >
            ⌄
          </span>
        </button>

        {isManneriExpanded && (
          <>
            <div className="settings-field">
              <label htmlFor="manneri-enabled">
                <input
                  id="manneri-enabled"
                  type="checkbox"
                  checked={manneri.enabled}
                  onChange={(event) =>
                    updateManneriEnabled(event.target.checked)
                  }
                  disabled={disabled}
                  style={{ marginRight: 8 }}
                />
                Ativar anti-repetição
              </label>
              <p className="settings-field-hint">
                Quando a conversa fica repetitiva, sugere internamente variar o assunto antes da próxima resposta.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="manneri-similarity-threshold">
                Limite de similaridade
              </label>
              <select
                id="manneri-similarity-threshold"
                value={manneri.similarityThreshold}
                onChange={(event) =>
                  updateManneriSimilarityThreshold(Number(event.target.value))
                }
                disabled={manneriControlsDisabled}
              >
                {MANNERI_SIMILARITY_THRESHOLD_OPTIONS.map((threshold) => (
                  <option key={threshold} value={threshold}>
                    {Math.round(threshold * 100)}%
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">
                Valores menores intervêm mais cedo; valores maiores só em repetições fortes.
              </p>
            </div>

            <div className="settings-field">
              <label htmlFor="manneri-lookback-window">Mensagens recentes analisadas</label>
              <select
                id="manneri-lookback-window"
                value={manneri.lookbackWindow}
                onChange={(event) =>
                  updateManneriLookbackWindow(Number(event.target.value))
                }
                disabled={manneriControlsDisabled}
              >
                {MANNERI_LOOKBACK_WINDOW_OPTIONS.map((lookbackWindow) => (
                  <option key={lookbackWindow} value={lookbackWindow}>
                    {lookbackWindow}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="manneri-cooldown">Intervalo entre intervenções</label>
              <select
                id="manneri-cooldown"
                value={manneri.interventionCooldownMs}
                onChange={(event) =>
                  updateManneriInterventionCooldownMs(
                    Number(event.target.value),
                  )
                }
                disabled={manneriControlsDisabled}
              >
                {MANNERI_COOLDOWN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="manneri-min-message-length">
                Tamanho mínimo da mensagem
              </label>
              <select
                id="manneri-min-message-length"
                value={manneri.minMessageLength}
                onChange={(event) =>
                  updateManneriMinMessageLength(Number(event.target.value))
                }
                disabled={manneriControlsDisabled}
              >
                {MANNERI_MIN_MESSAGE_LENGTH_OPTIONS.map((minMessageLength) => (
                  <option key={minMessageLength} value={minMessageLength}>
                    {minMessageLength}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>
    </>
  );
}
