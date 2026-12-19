import { useMemo, useRef, useState } from 'react';
import type { useMemoryManager } from '../hooks/useMemoryManager';
import {
  MAX_MEMORY_STORED_CHARS,
  MEMORY_SOURCE_LABELS,
  MEMORY_TYPE_LABELS,
  normalizeViewerLogin,
  type MemoryItem,
  type MemoryType,
} from '../lib/memorySafety';

type MemoryManagerController = ReturnType<typeof useMemoryManager>;

interface MemoryPanelProps {
  memoryManager: MemoryManagerController;
  personalityId: string;
  personalityName: string;
}

function formatDatePtBr(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function MemoryPanel({
  memoryManager,
  personalityId,
  personalityName,
}: MemoryPanelProps) {
  const {
    memories,
    pendingSummaries,
    isLoading,
    isSummarizing,
    sessionTurnCount,
    memoryStatusMessage,
    clearMemoryStatusMessage,
    endSession,
    retryPending,
    discardPending,
    addMemory,
    editMemory,
    deleteMemory,
    deleteViewerMemories,
    clearAllMemories,
    exportJson,
    importJson,
  } = memoryManager;

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | MemoryType>('all');

  // Add form state
  const [newType, setNewType] = useState<MemoryType>('streamer');
  const [newViewerLogin, setNewViewerLogin] = useState('');
  const [newText, setNewText] = useState('');
  const [formFeedback, setFormFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editViewerLogin, setEditViewerLogin] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Delete viewer state
  const [viewerToDelete, setViewerToDelete] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    let streamer = 0;
    let viewer = 0;
    let moment = 0;
    for (const item of memories) {
      if (item.type === 'streamer') streamer += 1;
      else if (item.type === 'viewer') viewer += 1;
      else moment += 1;
    }
    return { total: memories.length, streamer, viewer, moment };
  }, [memories]);

  const knownViewers = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of memories) {
      if (item.type === 'viewer' && item.viewerLogin) {
        map.set(item.viewerLogin, (map.get(item.viewerLogin) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [memories]);

  const filteredMemories = useMemo(() => {
    const q = searchQuery
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    return memories.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      const haystack = [
        item.text,
        item.viewerLogin ?? '',
        MEMORY_TYPE_LABELS[item.type],
        MEMORY_SOURCE_LABELS[item.source],
      ]
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [memories, searchQuery, typeFilter]);

  const handleAddMemory = async () => {
    setFormFeedback(null);
    const outcome = await addMemory({
      type: newType,
      viewerLogin: newType === 'viewer' ? newViewerLogin : undefined,
      text: newText,
    });
    if (outcome.saved) {
      setNewText('');
      if (newType === 'viewer') setNewViewerLogin('');
      setFormFeedback({ kind: 'success', text: 'Memória salva com sucesso.' });
    } else {
      setFormFeedback({
        kind: 'error',
        text: outcome.reason ?? 'Não foi possível salvar esta memória.',
      });
    }
  };

  const startEditing = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditViewerLogin(item.viewerLogin ?? '');
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditText('');
    setEditViewerLogin('');
    setEditError(null);
  };

  const handleSaveEdit = async (item: MemoryItem) => {
    setEditError(null);
    const outcome = await editMemory(item, {
      text: editText,
      type: item.type,
      viewerLogin: item.type === 'viewer' ? editViewerLogin : undefined,
    });
    if (outcome.saved) {
      cancelEditing();
      setFormFeedback({ kind: 'success', text: 'Memória atualizada.' });
    } else {
      setEditError(outcome.reason ?? 'Texto bloqueado pela validação.');
    }
  };

  const handleDeleteViewer = async () => {
    const login = normalizeViewerLogin(viewerToDelete);
    if (!login) {
      setFormFeedback({
        kind: 'error',
        text: 'Informe um nome de usuário da Twitch válido.',
      });
      return;
    }
    const removed = await deleteViewerMemories(login);
    setViewerToDelete('');
    setFormFeedback({
      kind: 'success',
      text:
        removed > 0
          ? `${removed} memória(s) de @${login} apagada(s).`
          : `Nenhuma memória encontrada para @${login} nesta personalidade.`,
    });
  };

  const handleClearAll = async () => {
    const removed = await clearAllMemories();
    setConfirmClearAll(false);
    setFormFeedback({
      kind: 'success',
      text:
        removed > 0
          ? `Todas as ${removed} memória(s) de "${personalityName}" foram apagadas.`
          : 'Não havia memórias salvas para apagar.',
    });
  };

  const handleExportJson = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeSlug = personalityId.replace(/[^a-z0-9_-]/gi, '_') || 'vtuber';
    const link = document.createElement('a');
    link.href = url;
    link.download = `memorias-${safeSlug}-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFormFeedback({
      kind: 'success',
      text: `Exportadas ${memories.length} memória(s) em JSON.`,
    });
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setFormFeedback(null);
    try {
      const content = await file.text();
      const result = await importJson(content);
      const parts = [`${result.importedCount} importada(s)`];
      if (result.skippedDuplicateCount > 0) {
        parts.push(`${result.skippedDuplicateCount} duplicada(s) ignorada(s)`);
      }
      if (result.rejectedCount > 0) {
        parts.push(
          `${result.rejectedCount} bloqueada(s) pelo filtro de segurança/privacidade`,
        );
      }
      setFormFeedback({
        kind: result.importedCount > 0 ? 'success' : 'error',
        text: `Importação concluída: ${parts.join(', ')}.${
          result.rejectedReasons[0]
            ? ` Motivo: ${result.rejectedReasons[0]}`
            : ''
        }`,
      });
    } catch (error) {
      setFormFeedback({
        kind: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Erro ao importar arquivo JSON.',
      });
    } finally {
      if (importInputRef.current) {
        importInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="memory-panel">
      <p className="settings-tab-intro">
        Memórias locais (IndexedDB) separadas por personalidade. Elas são usadas
        apenas como <strong>dados curtos de contexto</strong> — nunca alteram a
        essência fixa, regras ou limites da IA, nem guardam dados pessoais ou
        informações sensíveis. No chat da Twitch, qualquer viewer pode digitar{' '}
        <code>esquece de mim</code> para apagar suas memórias.
      </p>

      <div className="memory-summary-card">
        <div className="memory-summary-header">
          <div>
            <strong>Personalidade ativa: {personalityName}</strong>
            <div className="memory-stats-row">
              <span>Total: {counts.total}</span>
              <span>Streamer: {counts.streamer}</span>
              <span>Viewers: {counts.viewer}</span>
              <span>Momentos/Piadas: {counts.moment}</span>
            </div>
          </div>
          <div className="memory-session-actions">
            <button
              type="button"
              className="settings-primary-btn"
              onClick={() => void endSession()}
              disabled={isSummarizing || sessionTurnCount === 0}
              title="Gera um resumo da sessão atual em uma única chamada ao LLM"
            >
              {isSummarizing
                ? 'Resumindo sessão...'
                : `Encerrar sessão (${sessionTurnCount} msg)`}
            </button>
          </div>
        </div>

        {memoryStatusMessage && (
          <div className="memory-feedback is-info" role="status">
            <span>{memoryStatusMessage}</span>
            <button
              type="button"
              className="memory-feedback-close"
              onClick={clearMemoryStatusMessage}
              aria-label="Fechar aviso"
            >
              &times;
            </button>
          </div>
        )}

        {pendingSummaries.length > 0 && (
          <div className="memory-pending-box">
            <div className="memory-pending-header">
              <strong>
                Resumos pendentes ({pendingSummaries.length})
              </strong>
              <button
                type="button"
                className="settings-secondary-btn"
                onClick={() => void retryPending()}
                disabled={isSummarizing}
              >
                {isSummarizing ? 'Tentando...' : 'Tentar resumir agora'}
              </button>
            </div>
            <p className="settings-help-text">
              Quando nenhum provedor de IA está disponível ao encerrar a sessão
              ou fechar o app, o resumo fica guardado aqui para tentar depois.
            </p>
            <ul className="memory-pending-list">
              {pendingSummaries.map((pending) => (
                <li key={pending.id} className="memory-pending-item">
                  <div>
                    <span className="memory-pending-title">
                      {pending.personalityName} · {pending.turns.length}{' '}
                      mensagem(ns) · {formatDatePtBr(pending.createdAt)}
                    </span>
                    {pending.lastError && (
                      <div className="memory-pending-error">
                        {pending.lastError}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="memory-danger-link"
                    onClick={() => void discardPending(pending.id)}
                    disabled={isSummarizing}
                  >
                    Descartar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {formFeedback && (
        <div
          className={`memory-feedback ${formFeedback.kind === 'error' ? 'is-error' : 'is-success'}`}
          role="status"
        >
          <span>{formFeedback.text}</span>
          <button
            type="button"
            className="memory-feedback-close"
            onClick={() => setFormFeedback(null)}
            aria-label="Fechar mensagem"
          >
            &times;
          </button>
        </div>
      )}

      <div className="memory-section">
        <div className="memory-toolbar">
          <input
            type="search"
            className="memory-search-input"
            placeholder="Buscar nas memórias (texto ou @viewer)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Buscar nas memórias"
          />
          <select
            className="memory-filter-select"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'all' | MemoryType)
            }
            aria-label="Filtrar por tipo de memória"
          >
            <option value="all">Todos os tipos ({counts.total})</option>
            <option value="streamer">
              Sobre o streamer ({counts.streamer})
            </option>
            <option value="viewer">
              Viewers recorrentes ({counts.viewer})
            </option>
            <option value="moment">
              Momentos e piadas ({counts.moment})
            </option>
          </select>
        </div>

        {isLoading ? (
          <p className="settings-help-text">Carregando memórias...</p>
        ) : filteredMemories.length === 0 ? (
          <div className="memory-empty-state">
            {memories.length === 0
              ? `Nenhuma memória salva ainda para "${personalityName}". Converse e clique em "Encerrar sessão" ou adicione uma memória manualmente abaixo.`
              : 'Nenhuma memória encontrada com esse filtro ou busca.'}
          </div>
        ) : (
          <ul className="memory-list">
            {filteredMemories.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <li key={item.id} className="memory-item">
                  <div className="memory-item-meta">
                    <span className={`memory-type-badge is-${item.type}`}>
                      {item.type === 'viewer'
                        ? `Viewer @${item.viewerLogin}`
                        : MEMORY_TYPE_LABELS[item.type]}
                    </span>
                    <span className="memory-item-date">
                      {formatDatePtBr(item.updatedAt)} ·{' '}
                      {MEMORY_SOURCE_LABELS[item.source]}
                    </span>
                  </div>

                  {isEditing ? (
                    <div className="memory-edit-form">
                      {item.type === 'viewer' && (
                        <input
                          type="text"
                          value={editViewerLogin}
                          onChange={(e) => setEditViewerLogin(e.target.value)}
                          placeholder="Usuário da Twitch (sem @)"
                          aria-label="Usuário da Twitch"
                        />
                      )}
                      <textarea
                        rows={2}
                        maxLength={MAX_MEMORY_STORED_CHARS}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        aria-label="Texto da memória"
                      />
                      {editError && (
                        <div className="memory-inline-error">{editError}</div>
                      )}
                      <div className="memory-item-actions">
                        <button
                          type="button"
                          className="settings-primary-btn"
                          onClick={() => void handleSaveEdit(item)}
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          className="settings-secondary-btn"
                          onClick={cancelEditing}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="memory-item-text">{item.text}</p>
                      <div className="memory-item-actions">
                        <button
                          type="button"
                          className="settings-secondary-btn"
                          onClick={() => startEditing(item)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="memory-danger-link"
                          onClick={() => void deleteMemory(item.id)}
                        >
                          Apagar
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <details className="settings-advanced-details">
        <summary>Adicionar memória manualmente</summary>
        <div className="memory-add-form">
          <div className="memory-add-row">
            <label>
              <span>Tipo</span>
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as MemoryType)}
              >
                <option value="streamer">Sobre o streamer</option>
                <option value="viewer">Sobre viewer recorrente</option>
                <option value="moment">Momento / piada interna</option>
              </select>
            </label>
            {newType === 'viewer' && (
              <label>
                <span>Usuário da Twitch</span>
                <input
                  type="text"
                  value={newViewerLogin}
                  onChange={(e) => setNewViewerLogin(e.target.value)}
                  placeholder="ex.: joaogamer"
                />
              </label>
            )}
          </div>
          <label>
            <span>
              Texto curto (máx. {MAX_MEMORY_STORED_CHARS} caracteres)
            </span>
            <textarea
              rows={2}
              maxLength={MAX_MEMORY_STORED_CHARS}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Ex.: Gosta de jogar RPGs de turno e costuma fazer live à noite."
            />
          </label>
          <button
            type="button"
            className="settings-primary-btn"
            onClick={() => void handleAddMemory()}
            disabled={!newText.trim()}
          >
            Salvar memória
          </button>
        </div>
      </details>

      <div className="memory-section memory-management-grid">
        <div className="memory-management-card">
          <h4>Apagar tudo de um viewer</h4>
          <p className="settings-help-text">
            Remove todas as memórias deste usuário da Twitch na personalidade
            atual.
          </p>
          <div className="memory-viewer-delete-row">
            <input
              type="text"
              list="memory-known-viewers"
              value={viewerToDelete}
              onChange={(e) => setViewerToDelete(e.target.value)}
              placeholder="Usuário da Twitch (ex.: joaogamer)"
              aria-label="Usuário da Twitch para apagar memórias"
            />
            <datalist id="memory-known-viewers">
              {knownViewers.map(([login, count]) => (
                <option key={login} value={login}>
                  @{login} ({count})
                </option>
              ))}
            </datalist>
            <button
              type="button"
              className="settings-secondary-btn"
              onClick={() => void handleDeleteViewer()}
              disabled={!viewerToDelete.trim()}
            >
              Apagar viewer
            </button>
          </div>
        </div>

        <div className="memory-management-card">
          <h4>Exportar, importar e limpar</h4>
          <div className="memory-io-actions">
            <button
              type="button"
              className="settings-secondary-btn"
              onClick={handleExportJson}
              disabled={memories.length === 0}
            >
              Exportar JSON
            </button>
            <button
              type="button"
              className="settings-secondary-btn"
              onClick={() => importInputRef.current?.click()}
            >
              Importar JSON
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) =>
                void handleImportFile(e.target.files?.[0] ?? null)
              }
            />
            {!confirmClearAll ? (
              <button
                type="button"
                className="memory-danger-btn"
                onClick={() => setConfirmClearAll(true)}
                disabled={memories.length === 0}
              >
                Apagar tudo
              </button>
            ) : (
              <div className="memory-confirm-clear">
                <span>Apagar todas?</span>
                <button
                  type="button"
                  className="memory-danger-btn"
                  onClick={() => void handleClearAll()}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  className="settings-secondary-btn"
                  onClick={() => setConfirmClearAll(false)}
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
