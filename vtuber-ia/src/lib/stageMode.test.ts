import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BLOCKED_TERMS,
  DEFAULT_SAFETY_SETTINGS,
  type SafetySettings,
} from './safety';
import {
  DEFAULT_STAGE_SETTINGS,
  buildStageModeUrl,
  isStageModeSearch,
  normalizeStageSettings,
  sanitizeStageSubtitle,
} from './stageMode';
import {
  createInitialStageSnapshot,
  mergeStageSyncSnapshot,
} from './stageSync';
import { matchKeyboardShortcut } from './keyboardShortcuts';

const SAFETY: SafetySettings = {
  ...DEFAULT_SAFETY_SETTINGS,
  blockedTerms: [...DEFAULT_BLOCKED_TERMS, 'palavraproibida'],
};

describe('stageMode helpers', () => {
  it('detects stage mode query params (?palco=1, ?stage=1)', () => {
    expect(isStageModeSearch('?palco=1')).toBe(true);
    expect(isStageModeSearch('?palco=true')).toBe(true);
    expect(isStageModeSearch('?foo=bar&stage=1')).toBe(true);
    expect(isStageModeSearch('')).toBe(false);
    expect(isStageModeSearch('?palco=0')).toBe(false);
    expect(isStageModeSearch('?outro=1')).toBe(false);
  });

  it('builds a clean stage URL with ?palco=1', () => {
    expect(
      buildStageModeUrl({ origin: 'http://localhost:5173', pathname: '/' }),
    ).toBe('http://localhost:5173/?palco=1');
  });

  it('normalizes and clamps stage settings safely', () => {
    const normalized = normalizeStageSettings({
      backgroundMode: 'transparent',
      backgroundColor: '#AABBCC',
      avatarScale: 5,
      avatarOffsetX: -120,
      avatarOffsetY: 99,
      subtitleEnabled: true,
      subtitleFont: 'rounded',
      subtitleSize: 100,
      subtitlePosition: 'top',
      subtitleDurationSec: 1,
    });

    expect(normalized).toEqual({
      backgroundMode: 'transparent',
      backgroundColor: '#aabbcc',
      avatarScale: 2,
      avatarOffsetX: -50,
      avatarOffsetY: 50,
      subtitleEnabled: true,
      subtitleFont: 'rounded',
      subtitleSize: 48,
      subtitlePosition: 'top',
      subtitleDurationSec: 3,
    });

    expect(normalizeStageSettings(undefined)).toEqual(DEFAULT_STAGE_SETTINGS);
  });

  it('strips emotion tags and blocks unsafe or secret text from stage subtitles', () => {
    expect(
      sanitizeStageSubtitle('[happy] Olá pessoal da live!', SAFETY, []),
    ).toBe('Olá pessoal da live!');

    expect(
      sanitizeStageSubtitle('[sad] Isso tem palavraproibida aqui', SAFETY, []),
    ).toBe('');

    expect(
      sanitizeStageSubtitle(
        'Minha chave secreta é AIzaSySecretKey123456789012345',
        SAFETY,
        ['AIzaSySecretKey123456789012345'],
      ),
    ).toBe('');

    expect(sanitizeStageSubtitle('[happy]', SAFETY, [])).toBe('');
  });

  it('merges stage sync snapshots cleanly and clamps mouthLevel', () => {
    const base = createInitialStageSnapshot();
    const updated = mergeStageSyncSnapshot(base, {
      seq: 5,
      mouthLevel: 1.5,
      isSpeaking: true,
      subtitle: {
        id: 1,
        text: 'Boa noite, chat!',
        active: true,
        updatedAt: 1000,
      },
    });
    expect(updated.seq).toBe(5);
    expect(updated.mouthLevel).toBe(1);
    expect(updated.isSpeaking).toBe(true);
    expect(updated.subtitle.text).toBe('Boa noite, chat!');
  });
});

describe('keyboardShortcuts', () => {
  it('matches mute, skip speech, emergency stop, open stage, and help shortcuts', () => {
    expect(
      matchKeyboardShortcut({
        key: 'm',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBe('toggle-mute');

    expect(
      matchKeyboardShortcut({
        key: 's',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBe('skip-speech');

    expect(
      matchKeyboardShortcut({
        key: 'p',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBe('toggle-emergency');

    expect(
      matchKeyboardShortcut({
        key: 'Escape',
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
      }),
    ).toBe('toggle-emergency');

    expect(
      matchKeyboardShortcut({
        key: 'o',
        altKey: true,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
      }),
    ).toBe('open-stage');

    expect(
      matchKeyboardShortcut({
        key: '?',
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
        target: { tagName: 'DIV' } as unknown as EventTarget,
      }),
    ).toBe('toggle-help');
  });

  it('does not trigger "?" help shortcut when typing inside an input or textarea', () => {
    expect(
      matchKeyboardShortcut({
        key: '?',
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
        target: { tagName: 'TEXTAREA' } as unknown as EventTarget,
      }),
    ).toBeNull();

    expect(
      matchKeyboardShortcut({
        key: '?',
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: true,
        target: { tagName: 'INPUT' } as unknown as EventTarget,
      }),
    ).toBeNull();
  });
});
