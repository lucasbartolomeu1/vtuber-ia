import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildIdleConversationPrompt,
  buildStreamerVoicePrompt,
  canDispatchArbitratorItem,
  dequeueNextArbitratorItem,
  detectAiMention,
  enqueueArbitratorItem,
  isSourceAllowedInMode,
  shouldTriggerIdlePrompt,
  type ArbitratorMode,
  type ArbitratorQueueItem,
} from '../lib/arbitrator';
import { createBondIdentity, type BondIdentity } from '../lib/kizunaBond';
import type { TwitchChatRole } from '../lib/twitchRoles';
import type { ChatMessageSource } from '../types/chat';
import type { SelectedLiveCommentPayload } from './useLiveCommentIntelligence';
import { useInterval } from './useInterval';

type ProcessChatFn = (
  text: string,
  options?: {
    displayText?: string;
    bondIdentity?: BondIdentity;
    bondMessage?: string;
    bondAlreadyRecorded?: boolean;
    messageMeta?: {
      source?: ChatMessageSource;
      authorName?: string;
      authorLogin?: string;
      authorRole?: TwitchChatRole;
      authorIsFounder?: boolean;
    };
  },
) => Promise<void>;

export interface UseArbitratorParams {
  mode: ArbitratorMode;
  isPaused?: boolean;
  idlePromptEnabled: boolean;
  idlePromptDelaySec: number;
  streamTopic?: string;
  aiName: string;
  twitchRolePriority: readonly TwitchChatRole[];
  isProcessing: boolean;
  isSpeaking: boolean;
  isStreamerSpeaking: boolean;
  processChat: ProcessChatFn;
}

export function useArbitrator({
  mode,
  isPaused = false,
  idlePromptEnabled,
  idlePromptDelaySec,
  streamTopic = '',
  aiName,
  twitchRolePriority,
  isProcessing,
  isSpeaking,
  isStreamerSpeaking,
  processChat,
}: UseArbitratorParams) {
  const [queue, setQueue] = useState<ArbitratorQueueItem[]>([]);
  const dispatchingRef = useRef(false);
  const itemCounterRef = useRef(0);
  const lastActivityAtRef = useRef(0);

  const markActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
  }, []);

  // Initialize lastActivityAt and keep it fresh while AI or streamer is active.
  useEffect(() => {
    if (lastActivityAtRef.current === 0 || isProcessing || isSpeaking || isStreamerSpeaking) {
      lastActivityAtRef.current = Date.now();
    }
  }, [isProcessing, isSpeaking, isStreamerSpeaking]);

  // Drop disallowed queued items immediately when switching modes (e.g. switching to streamer-only).
  useEffect(() => {
    setQueue((prev) => {
      const next = prev.filter((item) =>
        isSourceAllowedInMode(item.source, mode, false),
      );
      return next.length === prev.length ? prev : next;
    });
  }, [mode]);

  const nextId = useCallback((prefix: string) => {
    itemCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${itemCounterRef.current}`;
  }, []);

  const enqueueStreamerVoice = useCallback(
    (spokenText: string) => {
      const trimmed = spokenText.trim();
      if (!trimmed) return;
      markActivity();
      if (!isSourceAllowedInMode('streamer_voice', mode, isPaused)) {
        return;
      }

      const item: ArbitratorQueueItem = {
        id: nextId('mic'),
        source: 'streamer_voice',
        promptText: buildStreamerVoicePrompt(trimmed),
        displayText: trimmed,
        createdAt: Date.now(),
        authorName: 'Streamer',
        chatSource: 'mic',
        bondIdentity: createBondIdentity('form', 'Streamer'),
        bondMessage: trimmed,
      };

      setQueue((prev) =>
        enqueueArbitratorItem(prev, item, {
          twitchRolePriority,
        }),
      );
    },
    [isPaused, markActivity, mode, nextId, twitchRolePriority],
  );

  const enqueueChatComment = useCallback(
    (payload: SelectedLiveCommentPayload) => {
      const isMention = detectAiMention(payload.rawText, aiName);
      const source = isMention ? 'chat_mention' : 'chat_message';
      if (!isSourceAllowedInMode(source, mode, isPaused)) {
        return;
      }

      const item: ArbitratorQueueItem = {
        id: nextId(source),
        source,
        promptText: payload.promptText,
        displayText: payload.displayText,
        createdAt: Date.now(),
        authorName: payload.authorName,
        authorLogin: payload.authorLogin,
        authorRole: payload.twitchRole,
        authorIsFounder: payload.twitchIsFounder,
        chatSource: payload.platform,
        bondIdentity: payload.bondIdentity,
        bondMessage: payload.rawText,
        bondAlreadyRecorded: true,
      };

      setQueue((prev) =>
        enqueueArbitratorItem(prev, item, {
          twitchRolePriority,
        }),
      );
    },
    [aiName, isPaused, mode, nextId, twitchRolePriority],
  );

  const clearQueue = useCallback(() => {
    setQueue([]);
  }, []);

  // Dispatch the highest-priority item whenever the AI and streamer are idle.
  useEffect(() => {
    if (dispatchingRef.current) return;
    if (
      !canDispatchArbitratorItem({
        mode,
        isPaused,
        isProcessing,
        isSpeaking,
        isStreamerSpeaking,
        queue,
      })
    ) {
      return;
    }

    const { nextItem, remaining } = dequeueNextArbitratorItem(
      queue,
      mode,
      twitchRolePriority,
      isPaused,
    );
    if (!nextItem) return;

    dispatchingRef.current = true;
    lastActivityAtRef.current = Date.now();
    setQueue(remaining);

    void processChat(nextItem.promptText, {
      displayText: nextItem.displayText,
      bondIdentity: nextItem.bondIdentity,
      bondMessage: nextItem.bondMessage,
      bondAlreadyRecorded: nextItem.bondAlreadyRecorded,
      messageMeta: {
        source: nextItem.chatSource,
        authorName: nextItem.authorName,
        authorLogin: nextItem.authorLogin,
        authorRole: nextItem.authorRole,
        authorIsFounder: nextItem.authorIsFounder,
      },
    }).finally(() => {
      dispatchingRef.current = false;
      lastActivityAtRef.current = Date.now();
    });
  }, [
    isPaused,
    isProcessing,
    isSpeaking,
    isStreamerSpeaking,
    mode,
    processChat,
    queue,
    twitchRolePriority,
  ]);

  // Periodically check if silence lasted long enough to start a conversation.
  // Never runs when paused or in "streamer-only" mode.
  useInterval(
    () => {
      if (dispatchingRef.current) return;
      if (
        shouldTriggerIdlePrompt({
          idlePromptEnabled,
          idlePromptDelaySec,
          mode,
          isPaused,
          isProcessing,
          isSpeaking,
          isStreamerSpeaking,
          queueLength: queue.length,
          lastActivityAt: lastActivityAtRef.current,
        })
      ) {
        lastActivityAtRef.current = Date.now();
        const idleItem: ArbitratorQueueItem = {
          id: nextId('idle'),
          source: 'idle_prompt',
          promptText: buildIdleConversationPrompt(streamTopic),
          displayText: 'Silêncio no chat — puxando assunto...',
          createdAt: Date.now(),
          chatSource: 'idle',
        };
        setQueue((prev) =>
          enqueueArbitratorItem(prev, idleItem, { twitchRolePriority }),
        );
      }
    },
    idlePromptEnabled && !isPaused && mode !== 'streamer-only' ? 1_000 : null,
  );

  return {
    queue,
    queuedCount: queue.length,
    enqueueStreamerVoice,
    enqueueChatComment,
    clearQueue,
    markActivity,
  };
}
