import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ARBITRATOR_SETTINGS,
  canDispatchArbitratorItem,
  dequeueNextArbitratorItem,
  detectAiMention,
  enqueueArbitratorItem,
  isSourceAllowedInMode,
  normalizeArbitratorSettings,
  shouldTriggerIdlePrompt,
  type ArbitratorQueueItem,
} from './arbitrator';

function makeItem(
  overrides: Partial<ArbitratorQueueItem> & Pick<ArbitratorQueueItem, 'id' | 'source'>,
): ArbitratorQueueItem {
  return {
    promptText: `prompt-${overrides.id}`,
    displayText: `display-${overrides.id}`,
    createdAt: 1_000,
    ...overrides,
  };
}

describe('arbitrator (Phase 3)', () => {
  it('defaults to mode=both, muted=false, idlePromptEnabled=false and migrates legacy paused mode', () => {
    expect(DEFAULT_ARBITRATOR_SETTINGS).toEqual({
      mode: 'both',
      muted: false,
      idlePromptEnabled: false,
      idlePromptDelaySec: 90,
    });
    expect(normalizeArbitratorSettings(undefined)).toEqual(
      DEFAULT_ARBITRATOR_SETTINGS,
    );
    expect(normalizeArbitratorSettings({ mode: 'paused' }).mode).toBe('both');
  });

  it('always puts streamer voice before any chat message (including streamer/mod chat mentions)', () => {
    let queue: ArbitratorQueueItem[] = [];
    queue = enqueueArbitratorItem(
      queue,
      makeItem({
        id: 'chat-viewer',
        source: 'chat_message',
        authorRole: 'viewer',
        createdAt: 100,
      }),
    );
    queue = enqueueArbitratorItem(
      queue,
      makeItem({
        id: 'chat-mention-streamer',
        source: 'chat_mention',
        authorRole: 'streamer',
        createdAt: 200,
      }),
    );
    queue = enqueueArbitratorItem(
      queue,
      makeItem({
        id: 'chat-mod',
        source: 'chat_message',
        authorRole: 'mod',
        createdAt: 300,
      }),
    );
    queue = enqueueArbitratorItem(
      queue,
      makeItem({
        id: 'mic-streamer',
        source: 'streamer_voice',
        createdAt: 400,
      }),
    );

    expect(queue.map((item) => item.id)).toEqual([
      'mic-streamer',
      'chat-mention-streamer',
      'chat-mod',
      'chat-viewer',
    ]);

    const first = dequeueNextArbitratorItem(queue, 'both');
    expect(first.nextItem?.id).toBe('mic-streamer');
  });

  it('detects AI name mentions without false positives inside other words', () => {
    expect(detectAiMention('Oi Miko, tudo bem?', 'Miko (Animada)')).toBe(true);
    expect(detectAiMention('@miko qual seu jogo favorito?', 'Miko (Animada)')).toBe(true);
    expect(detectAiMention('Luna, conta uma piada!', 'Luna (Calma)')).toBe(true);
    expect(detectAiMention('Oi chat, bora jogar!', 'Miko (Animada)')).toBe(false);
    expect(detectAiMention('Eu gosto de aluna dedicada', 'Luna (Calma)')).toBe(false);
  });

  it('never dispatches while streamer is speaking, AI is speaking/processing, or emergency pause is active', () => {
    const queue = [makeItem({ id: 'c1', source: 'chat_message' })];

    expect(
      canDispatchArbitratorItem({
        mode: 'both',
        isProcessing: false,
        isSpeaking: false,
        isStreamerSpeaking: true,
        queue,
      }),
    ).toBe(false);

    expect(
      canDispatchArbitratorItem({
        mode: 'both',
        isProcessing: false,
        isSpeaking: true,
        isStreamerSpeaking: false,
        queue,
      }),
    ).toBe(false);

    expect(
      canDispatchArbitratorItem({
        mode: 'both',
        isPaused: true,
        isProcessing: false,
        isSpeaking: false,
        isStreamerSpeaking: false,
        queue,
      }),
    ).toBe(false);

    expect(
      canDispatchArbitratorItem({
        mode: 'both',
        isPaused: false,
        isProcessing: false,
        isSpeaking: false,
        isStreamerSpeaking: false,
        queue,
      }),
    ).toBe(true);
  });

  it('filters allowed sources correctly for chat-only, streamer-only, both, and emergency pause', () => {
    expect(isSourceAllowedInMode('streamer_voice', 'both')).toBe(true);
    expect(isSourceAllowedInMode('chat_message', 'both')).toBe(true);
    expect(isSourceAllowedInMode('idle_prompt', 'both')).toBe(true);

    expect(isSourceAllowedInMode('streamer_voice', 'chat-only')).toBe(false);
    expect(isSourceAllowedInMode('chat_message', 'chat-only')).toBe(true);
    expect(isSourceAllowedInMode('idle_prompt', 'chat-only')).toBe(true);

    // Streamer-only: ONLY streamer voice is allowed — never chat and never idle prompt
    expect(isSourceAllowedInMode('streamer_voice', 'streamer-only')).toBe(true);
    expect(isSourceAllowedInMode('chat_message', 'streamer-only')).toBe(false);
    expect(isSourceAllowedInMode('chat_mention', 'streamer-only')).toBe(false);
    expect(isSourceAllowedInMode('idle_prompt', 'streamer-only')).toBe(false);

    // Emergency pause blocks every source regardless of preserved mode
    expect(isSourceAllowedInMode('streamer_voice', 'streamer-only', true)).toBe(false);
    expect(isSourceAllowedInMode('chat_message', 'both', true)).toBe(false);
    expect(isSourceAllowedInMode('idle_prompt', 'both', true)).toBe(false);
  });

  it('triggers idle conversation prompt only when enabled, silent long enough, not paused, and NOT in streamer-only mode', () => {
    const base = {
      idlePromptEnabled: false,
      idlePromptDelaySec: 60,
      mode: 'both' as const,
      isPaused: false,
      isProcessing: false,
      isSpeaking: false,
      isStreamerSpeaking: false,
      queueLength: 0,
      lastActivityAt: 100_000,
      now: 170_000,
    };

    // Disabled by default
    expect(shouldTriggerIdlePrompt(base)).toBe(false);
    // Enabled and elapsed >= 60s in "both" mode
    expect(shouldTriggerIdlePrompt({ ...base, idlePromptEnabled: true })).toBe(true);
    // NEVER triggers in "streamer-only" mode even when idlePromptEnabled is true
    expect(
      shouldTriggerIdlePrompt({
        ...base,
        idlePromptEnabled: true,
        mode: 'streamer-only',
      }),
    ).toBe(false);
    // NEVER triggers during emergency pause
    expect(
      shouldTriggerIdlePrompt({
        ...base,
        idlePromptEnabled: true,
        isPaused: true,
      }),
    ).toBe(false);
    // Not enough silence yet
    expect(
      shouldTriggerIdlePrompt({ ...base, idlePromptEnabled: true, now: 130_000 }),
    ).toBe(false);
    // Streamer speaking blocks idle prompt
    expect(
      shouldTriggerIdlePrompt({
        ...base,
        idlePromptEnabled: true,
        isStreamerSpeaking: true,
      }),
    ).toBe(false);
    // Non-empty queue blocks idle prompt
    expect(
      shouldTriggerIdlePrompt({
        ...base,
        idlePromptEnabled: true,
        queueLength: 1,
      }),
    ).toBe(false);
  });

  it('drops pending idle prompt when real streamer or chat message arrives', () => {
    let queue = enqueueArbitratorItem(
      [],
      makeItem({ id: 'idle-1', source: 'idle_prompt', createdAt: 100 }),
    );
    expect(queue.map((i) => i.id)).toEqual(['idle-1']);

    queue = enqueueArbitratorItem(
      queue,
      makeItem({ id: 'mic-1', source: 'streamer_voice', createdAt: 200 }),
    );
    expect(queue.map((i) => i.id)).toEqual(['mic-1']);
  });

  it('orders screen_vision below chat_message and above idle_prompt, and blocks it in streamer-only mode', () => {
    expect(isSourceAllowedInMode('screen_vision', 'both')).toBe(true);
    expect(isSourceAllowedInMode('screen_vision', 'chat-only')).toBe(true);
    expect(isSourceAllowedInMode('screen_vision', 'streamer-only')).toBe(false);

    let queue = enqueueArbitratorItem(
      [],
      makeItem({ id: 'vision-1', source: 'screen_vision', createdAt: 100 }),
    );
    queue = enqueueArbitratorItem(
      queue,
      makeItem({ id: 'chat-1', source: 'chat_message', createdAt: 200 }),
    );
    queue = enqueueArbitratorItem(
      queue,
      makeItem({ id: 'mic-1', source: 'streamer_voice', createdAt: 300 }),
    );

    expect(queue.map((i) => i.id)).toEqual(['mic-1', 'chat-1', 'vision-1']);
  });

  it('discards screen_vision items older than 10 seconds (VISION_ARBITRATOR_TTL_MS)', () => {
    const expiredVision = makeItem({
      id: 'vision-old',
      source: 'screen_vision',
      createdAt: 10_000,
    });
    const freshVision = makeItem({
      id: 'vision-fresh',
      source: 'screen_vision',
      createdAt: 18_000,
    });

    // At t=25_000: vision-old is 15s old (expired), vision-fresh is 7s old (valid)
    const result = dequeueNextArbitratorItem(
      [expiredVision, freshVision],
      'both',
      undefined,
      false,
      25_000,
    );
    expect(result.nextItem?.id).toBe('vision-fresh');
    expect(result.remaining).toHaveLength(0);

    // At t=35_000: both are expired -> returns null and empties remaining
    const allExpired = dequeueNextArbitratorItem(
      [expiredVision, freshVision],
      'both',
      undefined,
      false,
      35_000,
    );
    expect(allExpired.nextItem).toBeNull();
    expect(allExpired.remaining).toHaveLength(0);
  });
});
