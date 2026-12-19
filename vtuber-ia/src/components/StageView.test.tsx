// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StageView } from './StageView';

vi.mock('./AvatarPanel', () => ({
  AvatarBackground: ({
    hideOverlays,
    stageTransform,
  }: {
    hideOverlays?: boolean;
    stageTransform?: { scale: number; offsetX: number; offsetY: number };
  }) => (
    <div
      data-testid="stage-avatar-mock"
      data-hide-overlays={String(Boolean(hideOverlays))}
      data-scale={String(stageTransform?.scale ?? 1)}
      data-offset-x={String(stageTransform?.offsetX ?? 0)}
      data-offset-y={String(stageTransform?.offsetY ?? 0)}
    />
  ),
}));

vi.mock('../hooks/useAvatarLibrary', () => ({
  useAvatarLibrary: () => ({
    activeAvatarUrl: '/avatar/miko.vrm',
    activeAvatarId: 'default-miko',
    storedAvatars: [],
    isLoaded: true,
    avatarWarning: null,
  }),
}));

describe('StageView (Modo Palco OBS)', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeAll(() => {
    (
      globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    document.documentElement.classList.remove('stage-transparent');
    document.body.classList.remove('stage-transparent');
  });

  it('renders only avatar and subtitle without controls, settings, keys, or errors', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <StageView
          initialSnapshot={{
            stageSettings: {
              backgroundMode: 'transparent',
              backgroundColor: '#111827',
              avatarScale: 1.25,
              avatarOffsetX: 10,
              avatarOffsetY: -5,
              subtitleEnabled: true,
              subtitleFont: 'rounded',
              subtitleSize: 30,
              subtitlePosition: 'top',
              subtitleDurationSec: 5,
            },
            isSpeaking: true,
            subtitle: {
              id: 1,
              text: 'Bem-vindos à live!',
              active: true,
              updatedAt: Date.now(),
            },
          }}
        />,
      );
    });

    const stage = container.querySelector('.stage-view') as HTMLElement | null;
    expect(stage).not.toBeNull();
    expect(stage?.classList.contains('is-bg-transparent')).toBe(true);
    expect(document.documentElement.classList.contains('stage-transparent')).toBe(
      true,
    );

    // No buttons, inputs, settings, or error banners exist in Stage Mode
    expect(container.querySelectorAll('button').length).toBe(0);
    expect(container.querySelectorAll('input, textarea, select').length).toBe(0);
    expect(container.querySelector('.assistant-error-banner')).toBeNull();
    expect(container.querySelector('.safety-notice-banner')).toBeNull();

    const avatarMock = container.querySelector(
      '[data-testid="stage-avatar-mock"]',
    ) as HTMLElement | null;
    expect(avatarMock?.dataset.hideOverlays).toBe('true');
    expect(avatarMock?.dataset.scale).toBe('1.25');
    expect(avatarMock?.dataset.offsetX).toBe('10');
    expect(avatarMock?.dataset.offsetY).toBe('-5');

    const subtitle = container.querySelector(
      '.stage-subtitle',
    ) as HTMLElement | null;
    expect(subtitle?.textContent).toBe('Bem-vindos à live!');
    expect(subtitle?.classList.contains('is-pos-top')).toBe(true);
    expect(subtitle?.style.fontSize).toBe('30px');
  });

  it('auto-hides subtitles after subtitleDurationSec once speech finishes', () => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <StageView
          initialSnapshot={{
            stageSettings: {
              backgroundMode: 'green',
              backgroundColor: '#111827',
              avatarScale: 1,
              avatarOffsetX: 0,
              avatarOffsetY: 0,
              subtitleEnabled: true,
              subtitleFont: 'sans',
              subtitleSize: 26,
              subtitlePosition: 'bottom',
              subtitleDurationSec: 4,
            },
            isSpeaking: false,
            subtitle: {
              id: 2,
              text: 'Legenda temporária',
              active: true,
              updatedAt: Date.now(),
            },
          }}
        />,
      );
    });

    expect(container.querySelector('.stage-subtitle')?.textContent).toBe(
      'Legenda temporária',
    );

    act(() => {
      vi.advanceTimersByTime(3900);
    });
    expect(container.querySelector('.stage-subtitle')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(container.querySelector('.stage-subtitle')).toBeNull();
  });
});
