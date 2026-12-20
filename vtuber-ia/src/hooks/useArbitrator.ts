import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildIdleConversationPrompt,
  buildStreamerVoicePrompt,
  canDispatchArbitratorItem,
  dequeueNextArbitratorItem,
  detectAiMention,
  enqueueArbitratorItem,
  isArbitratorItemExpired,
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
    imageDataUrl?: string;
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

type ProcessVisionChatFn = (
  imageDataUrl: string,
  prompt?: string,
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
  processVisionChat?: ProcessVisionChatFn;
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
  processVisionChat,
}: UseArbitratorParams) {
  const [queue, setQueue] = useState<ArbitratorQueueItem[]>([]);
  const [prevMode, setPrevMode] = useState<ArbitratorMode>(mode);
  const [dispatchTick, setDispatchTick] = useState(0);
  const dispatchingRef = useRef(false);
  const itemCounterRef = useRef(0);
  const lastActivityAtRef = useRef(0);

  // Drop disallowed queued items immediately when switching modes (e.g. switching to streamer-only).
  if (prevMode !== mode) {
    setPrevMode(mode);
    setQueue((prev) => {
      const next = prev.filter((item) =>
        isSourceAllowedInMode(item.source, mode, false),
      );
      return next.length === prev.length ? prev : next;
    });
  }

  const markActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
  }, []);

  // Initialize lastActivityAt and keep it fresh while AI or streamer is active.
  useEffect(() => {
    if (lastActivityAtRef.current === 0 || isProcessing || isSpeaking || isStreamerSpeaking) {
      lastActivityAtRef.current = Date.now();
    }
  }, [isProcessing, isSpeaking, isStreamerSpeaking]);

  const nextId = useCallback((prefix: string) => {
    itemCounterRef.current += 1;
    return `${prefix}-${Date.now()}-${itemCounterRef.current}`;
  }, []);

  const enqueueStreamerVoice = useCallback(
    (spokenText: string, imageDataUrl?: string) => {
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
        ...(imageDataUrl ? { imageDataUrl } : {}),
      };

      setQueue((prev) =>
        enqueueArbitratorItem(prev, item, {
          twitchRolePriority,
        }),
      );
    },
    [isPaused, markActivity, mode, nextId, twitchRolePriority],
  );

  const enqueueScreenVision = useCallback(
    (imageDataUrl: string, promptText: string) => {
      if (!imageDataUrl) return;
      if (!isSourceAllowedInMode('screen_vision', mode, isPaused)) {
        return;
      }

      const item: ArbitratorQueueItem = {
        id: nextId('vision'),
        source: 'screen_vision',
        promptText,
        displayText: 'Comentário sobre a tela',
        createdAt: Date.now(),
        imageDataUrl,
      };

      setQueue((prev) =>
        enqueueArbitratorItem(
          // Keep at most one pending proactive screen_vision frame (always the freshest)
          prev.filter((existing) => existing.source !== 'screen_vision'),
          item,
          { twitchRolePriority },
        ),
      );
    },
    [isPaused, mode, nextId, twitchRolePriority],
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
    queueMicrotask(() => {
      setQueue(remaining);
    });

    const runPromise =
      nextItem.source === 'screen_vision' &&
      nextItem.imageDataUrl &&
      processVisionChat
        ? processVisionChat(nextItem.imageDataUrl, nextItem.promptText)
        : processChat(nextItem.promptText, {
            displayText: nextItem.displayText,
            imageDataUrl: nextItem.imageDataUrl,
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
          });

    void runPromise.finally(() => {
      dispatchingRef.current = false;
      lastActivityAtRef.current = Date.now();
      setDispatchTick((tick) => tick + 1);
    });
  }, [
    dispatchTick,
    isPaused,
    isProcessing,
    isSpeaking,
    isStreamerSpeaking,
    mode,
    processChat,
    processVisionChat,
    queue,
    twitchRolePriority,
  ]);

  // Periodically check if silence lasted long enough to start a conversation.
  // Never runs when paused or in "streamer-only" mode.
  useInterval(
    () => {
      if (dispatchingRef.current) return;
      const now = Date.now();
      const activeQueueLength = queue.filter(
        (item) => !isArbitratorItemExpired(item, now),
      ).length;
      if (
        shouldTriggerIdlePrompt({
          idlePromptEnabled,
          idlePromptDelaySec,
          mode,
          isPaused,
          isProcessing,
          isSpeaking,
          isStreamerSpeaking,
          queueLength: activeQueueLength,
          lastActivityAt: lastActivityAtRef.current,
          now,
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
    enqueueScreenVision,
    clearQueue,
    markActivity,
  };
}
