import { useState } from 'react';
import {
  SAFETY_CATEGORY_LABELS,
  formatBlockedTermsText,
  parseBlockedTermsText,
  type SafetyLogEntry,
} from '../../lib/safety';
import type { SettingsHook } from './settingsTypes';

export interface SafetyTabProps {
  isActive: boolean;
  settings: SettingsHook['settings'];
  safetyLogs: SafetyLogEntry[];
  onClearSafetyLogs?: () => void;
  updateSafety: SettingsHook['updateSafety'];
  resetSafetyBlockedTerms: SettingsHook['resetSafetyBlockedTerms'];
}

export function SafetyTab({
  isActive,
  settings,
  safetyLogs,
  onClearSafetyLogs,
  updateSafety,
  resetSafetyBlockedTerms,
}: SafetyTabProps) {
  const [prevBlockedTerms, setPrevBlockedTerms] = useState(
    settings.safety.blockedTerms,
  );
  const [blockedTermsDraft, setBlockedTermsDraft] = useState(() =>
    formatBlockedTermsText(settings.safety.blockedTerms),
  );
  const [blockedTermsSavedMsg, setBlockedTermsSavedMsg] = useState('');

  if (settings.safety.blockedTerms !== prevBlockedTerms) {
    setPrevBlockedTerms(settings.safety.blockedTerms);
    setBlockedTermsDraft(formatBlockedTermsText(settings.safety.blockedTerms));
  }

  const handleSaveBlockedTerms = () => {
    const parsed = parseBlockedTermsText(blockedTermsDraft);
    updateSafety({ blockedTerms: parsed });
    setBlockedTermsSavedMsg(`Lista salva (${parsed.length} termos).`);
  };

  const handleRestoreBlockedTerms = () => {
    resetSafetyBlockedTerms();
    setBlockedTermsSavedMsg('Lista padrão restaurada (pt-BR e inglês).');
  };

  return (
    <div
      id="settings-tabpanel-safety"
      role="tabpanel"
      aria-labelledby="settings-tab-safety"
      className="settings-tab-panel"
      hidden={!isActive}
    >
      <div className="settings-section">
        <p className="settings-tab-intro">
          Protege a live filtrando termos bloqueados na entrada e antes da voz,
          bloqueando tentativas de alterar regras pelo chat (mesmo de mod ou VIP)
          e descartando respostas duvidosas ou com dados pessoais.
        </p>

        <div className="settings-field">
          <label htmlFor="safety-enabled-checkbox">
            <input
              id="safety-enabled-checkbox"
              type="checkbox"
              checked={settings.safety.enabled}
              onChange={(e) => updateSafety({ enabled: e.target.checked })}
              style={{ marginRight: 8 }}
            />
            Ativar filtros de segurança na entrada e na saída (antes da voz)
          </label>
          <p className="settings-field-hint">
            A proteção contra vazamento de chaves de API permanece sempre ativa.
          </p>
        </div>

        <div className="settings-field-grid">
          <div className="settings-field">
            <label htmlFor="safety-max-length">
              Tamanho máximo por mensagem do chat
            </label>
            <input
              id="safety-max-length"
              type="number"
              min={40}
              max={1000}
              step={10}
              value={settings.safety.maxMessageLength}
              onChange={(e) =>
                updateSafety({
                  maxMessageLength: Number(e.target.value) || 280,
                })
              }
            />
            <p className="settings-field-hint">Padrão: 280 caracteres.</p>
          </div>

          <div className="settings-field">
            <label htmlFor="safety-viewer-cooldown">
              Intervalo mínimo por viewer (segundos)
            </label>
            <input
              id="safety-viewer-cooldown"
              type="number"
              min={0}
              max={300}
              step={5}
              value={settings.safety.viewerCooldownSec}
              onChange={(e) =>
                updateSafety({
                  viewerCooldownSec: Number(e.target.value) || 0,
                })
              }
            />
            <p className="settings-field-hint">
              Evita spam do mesmo usuário (padrão: 15 s).
            </p>
          </div>
        </div>

        <div className="settings-field">
          <label htmlFor="safety-ignore-links">
            <input
              id="safety-ignore-links"
              type="checkbox"
              checked={settings.safety.ignoreLinks}
              onChange={(e) =>
                updateSafety({ ignoreLinks: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Ignorar links no chat e não falar URLs
          </label>
        </div>

        <div className="settings-field">
          <label htmlFor="safety-block-pii">
            <input
              id="safety-block-pii"
              type="checkbox"
              checked={settings.safety.blockPersonalData}
              onChange={(e) =>
                updateSafety({ blockPersonalData: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Bloquear dados pessoais (e-mail, telefone, endereço e CPF)
          </label>
        </div>

        <div className="settings-field">
          <label htmlFor="safety-block-injection">
            <input
              id="safety-block-injection"
              type="checkbox"
              checked={settings.safety.blockPromptInjection}
              onChange={(e) =>
                updateSafety({ blockPromptInjection: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Bloquear tentativas de injeção de prompt (chat nunca vira instrução)
          </label>
        </div>

        <div className="settings-field">
          <label htmlFor="safety-discard-doubt">
            <input
              id="safety-discard-doubt"
              type="checkbox"
              checked={settings.safety.discardOnDoubt}
              onChange={(e) =>
                updateSafety({ discardOnDoubt: e.target.checked })
              }
              style={{ marginRight: 8 }}
            />
            Na dúvida, descartar a resposta antes da voz e registrar o motivo
          </label>
        </div>

        <div className="settings-field" style={{ marginTop: 16 }}>
          <label htmlFor="safety-blocked-terms">
            Lista de termos bloqueados ({settings.safety.blockedTerms.length}{' '}
            termos — um por linha)
          </label>
          <textarea
            id="safety-blocked-terms"
            rows={7}
            value={blockedTermsDraft}
            onChange={(e) => {
              setBlockedTermsDraft(e.target.value);
              if (blockedTermsSavedMsg) setBlockedTermsSavedMsg('');
            }}
            placeholder="Digite um termo ou frase bloqueada por linha..."
          />
          <p className="settings-field-hint">
            Aplicada na entrada (chat) e na saída (antes do TTS), com
            reconhecimento de acentos e variações simples.
          </p>
          <div className="settings-file-actions">
            <button
              type="button"
              className="settings-file-trigger"
              onClick={handleSaveBlockedTerms}
            >
              Salvar lista de termos
            </button>
            <button
              type="button"
              className="settings-file-trigger is-secondary"
              onClick={handleRestoreBlockedTerms}
            >
              Restaurar padrão
            </button>
          </div>
          {blockedTermsSavedMsg && (
            <p className="settings-field-hint" style={{ color: '#86efac' }}>
              {blockedTermsSavedMsg}
            </p>
          )}
        </div>

        <div className="settings-field" style={{ marginTop: 18 }}>
          <div className="safety-log-header">
            <label>
              Registro de bloqueios e respostas descartadas (
              {safetyLogs.length})
            </label>
            {safetyLogs.length > 0 && onClearSafetyLogs && (
              <button
                type="button"
                className="settings-inline-link-btn"
                onClick={onClearSafetyLogs}
              >
                Limpar registro
              </button>
            )}
          </div>
          {safetyLogs.length === 0 ? (
            <p className="settings-field-hint">
              Nenhum bloqueio registrado nesta sessão. Quando uma mensagem do
              chat ou resposta da IA for descartada, o motivo aparecerá aqui.
            </p>
          ) : (
            <ul className="safety-log-list" aria-live="polite">
              {safetyLogs.map((entry) => (
                <li
                  key={entry.id}
                  className={`safety-log-item is-${entry.direction}`}
                >
                  <div className="safety-log-item-meta">
                    <span
                      className={`safety-log-badge is-${entry.direction}`}
                    >
                      {entry.direction === 'output'
                        ? 'Saída descartada'
                        : 'Entrada bloqueada'}
                    </span>
                    <span className="safety-log-category">
                      {SAFETY_CATEGORY_LABELS[entry.category]}
                    </span>
                    <span className="safety-log-time">
                      {new Date(entry.timestamp).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="safety-log-reason">{entry.reason}</p>
                  <p className="safety-log-preview">
                    {entry.source
                      ? `${entry.source}${entry.authorName ? ` · ${entry.authorName}` : ''}: `
                      : ''}
                    {entry.preview || '(conteúdo oculto)'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
