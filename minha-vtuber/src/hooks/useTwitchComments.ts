import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import {
  connectTwitchChat,
  disconnectTwitchChat,
  type TwitchChatMessage,
  type TwitchConnectionStatus,
  type TwitchIgnoreReason,
} from '../services/twitch/twitchService';
import {
  normalizeTwitchChannel,
  parseIgnoredUsersList,
} from '../lib/twitchChatFilter';

export interface UseTwitchCommentsParams {
  twitchChannel: string;
  isEnabled: boolean;
  extraIgnoredUsers?: string;
  onComment: (comment: TwitchChatMessage) => void;
  onIgnoredComment?: (reason: TwitchIgnoreReason, comment: TwitchChatMessage) => void;
  onError?: (message: string) => void;
}

export interface UseTwitchCommentsResult {
  status: TwitchConnectionStatus;
  connectedChannel: string;
  ignoredCount: number;
}

/**
 * Connects to Twitch chat over anonymous read-only IRC WebSocket.
 * Requires only a valid channel name and isEnabled=true (no OAuth/Client ID).
 */
export function useTwitchComments({
  twitchChannel,
  isEnabled,
  extraIgnoredUsers = '',
  onComment,
  onIgnoredComment,
  onError,
}: UseTwitchCommentsParams): UseTwitchCommentsResult {
  const [status, setStatus] = useState<TwitchConnectionStatus>('disconnected');
  const [connectedChannel, setConnectedChannel] = useState('');
  const [ignoredCount, setIgnoredCount] = useState(0);

  const normalizedChannel = useMemo(
    () => normalizeTwitchChannel(twitchChannel),
    [twitchChannel],
  );
  const ignoredUsersSet = useMemo(
    () => parseIgnoredUsersList(extraIgnoredUsers),
    [extraIgnoredUsers],
  );

  const onCommentEvent = useEffectEvent((message: TwitchChatMessage) => {
    onComment(message);
  });
  const onIgnoredEvent = useEffectEvent(
    (reason: TwitchIgnoreReason, message: TwitchChatMessage) => {
      setIgnoredCount((count) => count + 1);
      onIgnoredComment?.(reason, message);
    },
  );
  const onErrorEvent = useEffectEvent((message: string) => {
    onError?.(message);
  });

  useEffect(() => {
    if (!isEnabled) {
      disconnectTwitchChat();
      queueMicrotask(() => {
        setStatus('disconnected');
        setConnectedChannel('');
      });
      return;
    }

    if (!normalizedChannel) {
      disconnectTwitchChat();
      queueMicrotask(() => {
        setStatus('error');
        setConnectedChannel('');
        onErrorEvent(
          'Informe um nome de canal da Twitch válido antes de conectar (ex.: meu_canal).',
        );
      });
      return;
    }

    let cancelled = false;
    onErrorEvent('');
    queueMicrotask(() => {
      if (!cancelled) {
        setIgnoredCount(0);
      }
    });

    connectTwitchChat({
      channelLogin: normalizedChannel,
      extraIgnoredUsers: ignoredUsersSet,
      onComment: (message) => {
        if (!cancelled) {
          onCommentEvent(message);
        }
      },
      onIgnoredComment: (reason, message) => {
        if (!cancelled) {
          onIgnoredEvent(reason, message);
        }
      },
      onStatusChange: (nextStatus, channel) => {
        if (!cancelled) {
          setStatus(nextStatus);
          setConnectedChannel(channel);
        }
      },
      onError: (message) => {
        if (!cancelled) {
          onErrorEvent(message);
        }
      },
    });

    return () => {
      cancelled = true;
      disconnectTwitchChat();
    };
  }, [ignoredUsersSet, isEnabled, normalizedChannel]);

  return {
    status,
    connectedChannel,
    ignoredCount,
  };
}
