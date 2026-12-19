import { useEffect } from 'react';
import { SHORTCUT_DEFINITIONS } from '../lib/keyboardShortcuts';
import { IconKeyboard, IconX } from './StudioIcons';

interface ShortcutHelpDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ShortcutHelpDialog({
  isOpen,
  onClose,
}: ShortcutHelpDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.shiftKey) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="settings-dialog-overlay shortcut-help-overlay"
      onClick={onClose}
    >
      <div
        className="settings-dialog shortcut-help-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-help-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="settings-dialog-header">
          <div className="studio-dialog-title-group">
            <IconKeyboard size={16} className="studio-dialog-title-icon" />
            <h2 id="shortcut-help-title">Atalhos de teclado</h2>
          </div>
          <button
            type="button"
            className="settings-dialog-close"
            onClick={onClose}
            aria-label="Fechar ajuda de atalhos"
            title="Fechar (Esc)"
          >
            <IconX size={16} />
          </button>
        </div>
        <div className="shortcut-help-body">
          <p className="shortcut-help-intro">
            Use estes atalhos no painel de controle durante a live. Os atalhos
            com <strong>Alt</strong> e <strong>Shift + Esc</strong> funcionam
            mesmo quando o cursor está em um campo de texto.
          </p>
          <ul className="shortcut-help-list">
            {SHORTCUT_DEFINITIONS.map((shortcut) => (
              <li key={shortcut.action} className="shortcut-help-item">
                <div className="shortcut-help-keys" aria-label={shortcut.keys.join(' + ')}>
                  {shortcut.keys.map((keyLabel, index) => (
                    <span key={keyLabel} className="shortcut-key-group">
                      {index > 0 && (
                        <span className="shortcut-key-plus" aria-hidden="true">
                          +
                        </span>
                      )}
                      <kbd className="shortcut-kbd">{keyLabel}</kbd>
                    </span>
                  ))}
                </div>
                <div className="shortcut-help-info">
                  <strong>{shortcut.label}</strong>
                  <span>{shortcut.description}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="shortcut-help-footer">
            Dica: pressione <kbd className="shortcut-kbd">Esc</kbd> para fechar
            janelas abertas. Os atalhos não aparecem na tela limpa do Modo
            Palco.
          </p>
        </div>
      </div>
    </div>
  );
}
