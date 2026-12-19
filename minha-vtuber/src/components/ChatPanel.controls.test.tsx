// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ArbitratorMode } from '../lib/arbitrator';
import type { ChatMessage } from '../types/chat';
import type { ProviderRuntimeStatus } from '../lib/providerFallback';
import type { VoicePlaybackStatus } from '../lib/speechPipeline';
import { DEFAULT_EMOTION_EFFECT_ANCHOR } from '../lib/emotionEffectAnchor';
import { DEFAULT_AVATAR_MOTION_SETTINGS } from '../lib/avatarMotion';
import { DEFAULT_VRM_EMOTION_EFFECT_MAP } from '../lib/vrmReactions';
import { normalizeLocalVoiceInputSettings } from '../lib/voiceInput';
import { ChatPanel } from './ChatPanel';

vi.mock('./AvatarPanel', () => ({
  AvatarBackground: () => <div data-testid="avatar-mock" />,
}));

function TestHarness({
  initialMode = 'streamer-only' as ArbitratorMode,
  messages = [] as ChatMessage[],
  partialResponse = '',
  isProcessing = false,
  onClearChat,
  llmStatus,
  voiceStatus,
  switchNoticeDurationMs,
}: {
  initialMode?: ArbitratorMode;
  messages?: ChatMessage[];
  partialResponse?: string;
  isProcessing?: boolean;
  onClearChat?: () => void;
  llmStatus?: ProviderRuntimeStatus;
  voiceStatus?: VoicePlaybackStatus;
  switchNoticeDurationMs?: number;
}) {
  const [mode, setMode] = useState<ArbitratorMode>(initialMode);
  const [emergencyStopped, setEmergencyStopped] = useState(false);

  return (
    <ChatPanel
      messages={messages}
      partialResponse={partialResponse}
      isProcessing={isProcessing}
      assistantStatus={emergencyStopped ? 'paused' : 'ready'}
      llmStatus={llmStatus}
      voiceStatus={voiceStatus}
      onClearChat={onClearChat}
      switchNoticeDurationMs={switchNoticeDurationMs}
      arbitratorMode={mode}
      onArbitratorModeChange={setMode}
      isMuted={false}
      onToggleMute={() => {}}
      onSkipSpeech={() => {}}
      emergencyStopped={emergencyStopped}
      onEmergencyStop={() => setEmergencyStopped(true)}
      onResumeFromEmergency={() => setEmergencyStopped(false)}
      onSend={() => {}}
      onToggleSettings={() => {}}
      mouthLevel={0}
      isSpeaking={false}
      reactionControlMode="none"
      emotionEffectMap={DEFAULT_VRM_EMOTION_EFFECT_MAP}
      effectAnchor={DEFAULT_EMOTION_EFFECT_ANCHOR}
      onEffectAnchorChange={() => {}}
      onEffectAnchorReset={() => {}}
      visual={{
        avatarId: 'default-miko',
        backgroundMode: 'default',
        layoutMode: 'chat',
        showInputInBroadcast: false,
        lipSyncGain: 1,
        expressionIntensity: 0.8,
        vrmEmotionEffectAnchors: {},
        vrmReactionControlMode: 'none',
        vrmEmotionEffectMap: DEFAULT_VRM_EMOTION_EFFECT_MAP,
        vrmEmotionExpressionMaps: {},
        motion: { ...DEFAULT_AVATAR_MOTION_SETTINGS },
      }}
      voiceInput={{
        mode: 'continuous',
        service: 'browser',
        onModeChange: () => {},
        onServiceChange: () => {},
        apiKeys: { openai: '', gemini: '' },
        onApiKeyChange: () => {},
        local: normalizeLocalVoiceInputSettings(undefined),
        onLocalChange: () => {},
        isSpeaking: false,
        disabledByMode: emergencyStopped || mode === 'chat-only',
      }}
    />
  );
}

describe('ChatPanel controls simplification & emergency stop resume', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeAll(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true;
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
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
  });

  it('keeps mode selector separate from pause and exposes a single emergency toggle', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(<TestHarness initialMode="both" />);
    });

    const modeSelect = container.querySelector(
      'select[aria-label="Modo de escuta e respostas"]',
    ) as HTMLSelectElement | null;
    expect(modeSelect).not.toBeNull();

    const options = Array.from(modeSelect!.options).map((o) => o.value);
    expect(options).toEqual(['both', 'chat-only', 'streamer-only']);
    expect(options).not.toContain('paused');

    const toolbarButtons = Array.from(
      container.querySelectorAll('.arbitrator-controls-bar button'),
    ).map((btn) => btn.textContent?.trim());

    expect(toolbarButtons).toEqual(['Som', 'Pular fala', 'Parar tudo']);
  });

  it('resumes cleanly via the emergency banner button and preserves the previous mode', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(<TestHarness initialMode="streamer-only" />);
    });

    const emergencyBtn = container.querySelector(
      '.emergency-stop-btn',
    ) as HTMLButtonElement | null;
    expect(emergencyBtn?.textContent).toContain('Parar tudo');

    // Trigger emergency stop
    act(() => {
      emergencyBtn?.click();
    });

    expect(emergencyBtn?.textContent).toContain('Retomar');
    expect(container.querySelector('.assistant-status-label')?.textContent).toBe(
      'Pausada',
    );

    const textarea = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.disabled).toBe(true);

    const bannerResumeBtn = container.querySelector(
      '.emergency-stop-banner .emergency-resume-btn',
    ) as HTMLButtonElement | null;
    expect(bannerResumeBtn).not.toBeNull();
    expect(bannerResumeBtn?.textContent?.trim()).toBe('Retomar');

    // Click "Retomar" inside the emergency banner
    act(() => {
      bannerResumeBtn?.click();
    });

    // Emergency banner disappears, status returns to Pronta, input is re-enabled, mode stays streamer-only
    expect(container.querySelector('.emergency-stop-banner')).toBeNull();
    expect(emergencyBtn?.textContent).toContain('Parar tudo');
    expect(container.querySelector('.assistant-status-label')?.textContent).toBe(
      'Pronta',
    );
    expect(textarea.disabled).toBe(false);

    const modeSelect = container.querySelector(
      'select[aria-label="Modo de escuta e respostas"]',
    ) as HTMLSelectElement;
    expect(modeSelect.value).toBe('streamer-only');
  });

  it('disables clear chat button when empty or processing, and invokes onClearChat when messages exist', () => {
    const onClearChat = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root?.render(<TestHarness onClearChat={onClearChat} messages={[]} />);
    });

    const clearBtn = container.querySelector(
      '.studio-dock-clear-btn',
    ) as HTMLButtonElement | null;
    expect(clearBtn).not.toBeNull();
    expect(clearBtn?.disabled).toBe(true);

    const sampleMessages: ChatMessage[] = [
      { id: '1', role: 'user', content: 'Oi!', timestamp: 1000 },
    ];

    act(() => {
      root?.render(
        <TestHarness
          onClearChat={onClearChat}
          messages={sampleMessages}
          isProcessing={true}
        />,
      );
    });
    expect(clearBtn?.disabled).toBe(true);

    act(() => {
      root?.render(
        <TestHarness
          onClearChat={onClearChat}
          messages={sampleMessages}
          isProcessing={false}
        />,
      );
    });
    expect(clearBtn?.disabled).toBe(false);

    act(() => {
      clearBtn?.click();
    });
    expect(onClearChat).toHaveBeenCalledTimes(1);
  });

  it('allows manually dismissing switch banner, auto-dismisses after timeout, reappears on new switch, and does not duplicate Kokoro banner', () => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    const llmStatus1: ProviderRuntimeStatus = {
      activeProviderId: 'groq',
      activeProviderLabel: 'Groq',
      lastSwitchReason: 'Gemini sem cota, trocado para Groq',
      allExhausted: false,
      nextRetryAt: null,
    };
    const kokoroVoiceStatus: VoicePlaybackStatus = {
      activeSource: 'kokoro',
      fallbackReason: 'Gemini TTS indisponível',
    };

    act(() => {
      root?.render(
        <TestHarness
          llmStatus={llmStatus1}
          voiceStatus={kokoroVoiceStatus}
          switchNoticeDurationMs={4000}
        />,
      );
    });

    const switchBanner = container.querySelector('.provider-main-switch-banner');
    expect(switchBanner).not.toBeNull();
    expect(switchBanner?.textContent).toContain('Troca de IA:');
    expect(switchBanner?.textContent).toContain('Troca de voz (Kokoro):');
    // Must not duplicate a separate .voice-fallback-banner for Kokoro
    expect(container.querySelector('.voice-fallback-banner')).toBeNull();

    // Dismiss manually via X button
    const closeBtn = container.querySelector(
      'button[aria-label="Fechar aviso de troca de modelo"]',
    ) as HTMLButtonElement | null;
    expect(closeBtn).not.toBeNull();
    act(() => {
      closeBtn?.click();
    });
    expect(container.querySelector('.provider-main-switch-banner')).toBeNull();

    // Reappears when a new switch reason arrives
    const llmStatus2: ProviderRuntimeStatus = {
      ...llmStatus1,
      lastSwitchReason: 'Groq em cooldown, trocado para OpenRouter',
    };
    act(() => {
      root?.render(
        <TestHarness
          llmStatus={llmStatus2}
          voiceStatus={kokoroVoiceStatus}
          switchNoticeDurationMs={4000}
        />,
      );
    });
    expect(container.querySelector('.provider-main-switch-banner')).not.toBeNull();

    // Auto-dismisses after configured duration
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(container.querySelector('.provider-main-switch-banner')).toBeNull();
  });
});
