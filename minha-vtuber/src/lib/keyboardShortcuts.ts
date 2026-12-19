export type KeyboardShortcutAction =
  | 'toggle-mute'
  | 'skip-speech'
  | 'toggle-emergency'
  | 'open-stage'
  | 'toggle-help';

export interface ShortcutDefinition {
  action: KeyboardShortcutAction;
  keys: string[];
  label: string;
  description: string;
  worksInInputs?: boolean;
}

export const SHORTCUT_DEFINITIONS: ReadonlyArray<ShortcutDefinition> = [
  {
    action: 'toggle-mute',
    keys: ['Alt', 'M'],
    label: 'Mutar / ativar voz',
    description: 'Liga ou desliga o áudio da IA imediatamente.',
    worksInInputs: true,
  },
  {
    action: 'skip-speech',
    keys: ['Alt', 'S'],
    label: 'Pular fala atual',
    description: 'Interrompe apenas a frase/fala que a IA está dizendo agora.',
    worksInInputs: true,
  },
  {
    action: 'toggle-emergency',
    keys: ['Alt', 'P'],
    label: 'Parar tudo / Retomar (Emergência)',
    description:
      'Ativa ou desativa a parada de emergência (também funciona com Shift + Esc).',
    worksInInputs: true,
  },
  {
    action: 'open-stage',
    keys: ['Alt', 'O'],
    label: 'Abrir Modo Palco (OBS)',
    description: 'Abre a janela limpa do palco (?palco=1) para captura no OBS.',
    worksInInputs: true,
  },
  {
    action: 'toggle-help',
    keys: ['?'],
    label: 'Ajuda de atalhos',
    description: 'Abre ou fecha esta lista de atalhos (também funciona com Alt + H).',
    worksInInputs: false,
  },
];

export interface KeyboardEventLike {
  key: string;
  code?: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  target?: EventTarget | null;
}

function isEditableElement(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
  };
  if (element.isContentEditable) return true;
  const tag = (element.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function matchKeyboardShortcut(
  event: KeyboardEventLike,
): KeyboardShortcutAction | null {
  if (event.ctrlKey || event.metaKey) return null;

  const keyLower = (event.key ?? '').toLowerCase();

  // Shift + Escape always toggles emergency stop
  if (event.shiftKey && !event.altKey && keyLower === 'escape') {
    return 'toggle-emergency';
  }

  // Alt + <letter> shortcuts (safe even when typing in inputs)
  if (event.altKey && !event.shiftKey) {
    if (keyLower === 'm' || event.code === 'KeyM') return 'toggle-mute';
    if (keyLower === 's' || event.code === 'KeyS') return 'skip-speech';
    if (keyLower === 'p' || event.code === 'KeyP') return 'toggle-emergency';
    if (keyLower === 'o' || event.code === 'KeyO') return 'open-stage';
    if (keyLower === 'h' || event.code === 'KeyH') return 'toggle-help';
  }

  // Single-key '?' opens shortcut help when not typing inside an input/textarea
  if (!event.altKey && event.key === '?' && !isEditableElement(event.target)) {
    return 'toggle-help';
  }

  return null;
}
