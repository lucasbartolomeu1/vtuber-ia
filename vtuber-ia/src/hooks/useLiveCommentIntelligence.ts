import { installOpenRouterRuntimeGuard } from '../lib/openRouterRuntime';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ChatServiceFactory,
  getDefaultXaiReasoningEffort,
  isOpenAIReasoningModel,
  isXaiReasoningEffortModel,
  resolveOpenAICompatibleEndpoint,
  type ChatService,
  type ChatServiceOptionsByProvider,
  type Message,
} from '@aituber-onair/core';
import {
  createChatServiceCommentAnalysisProvider,
  createCommentIntelligence,
  createJevCommentAnalysisProvider,
  normalizeTwitchComment,
  normalizeYouTubeComment,
  type CommentAnalysisLLMProvider,
  type CommentAnalysisMode,
  type CommentIntelligenceResult,
  type CommentPlatform,
  type LiveComment,
} from '@aituber-onair/comment-intelligence';
import type { SafetyBlockEvent } from './useAituberCore';
import type { TwitchChatMessage } from '../services/twitch/twitchService';
import type { YouTubeChatMessage } from '../services/youtube/youtubeService';
import type { ChatMessage, ChatMessageSource } from '../types/chat';
import type { AppSettings, ChatProviderOption } from '../types/settings';
import { useInterval } from './useInterval';
import { createBondIdentity, type BondIdentity } from '../lib/kizunaBond';
import {
  DEFAULT_TWITCH_MAX_MESSAGE_AGE_SEC,
  DEFAULT_TWITCH_MAX_QUEUE_SIZE,
  DEFAULT_TWITCH_MIN_RESPONSE_INTERVAL_MS,
  enqueueBoundedComments,
  pruneExpiredComments,
} from '../lib/twitchChatFilter';
import {
  DEFAULT_TWITCH_ROLE_PRIORITY,
  buildTwitchRoleAwarePrompt,
  getTwitchRoleLabel,
  mapTwitchRoleToCommentAuthorRoles,
  selectHighestPriorityComment,
  type TwitchChatRole,
} from '../lib/twitchRoles';

type StreamPlatform = 'youtube' | 'twitch' | 'none';
const GPT5_SAMPLE_PROVIDER_OPTIONS = { gpt5Preset: 'casual' as const };

type ProcessChat = (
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

export interface SelectedLiveCommentPayload {
  promptText: string;
  displayText: string;
  rawText: string;
  authorName: string;
  authorLogin?: string;
  platform: 'twitch' | 'youtube';
  twitchRole?: TwitchChatRole;
  twitchIsFounder?: boolean;
  bondIdentity: BondIdentity;
}

type UseLiveCommentIntelligenceParams = {
  messages: ChatMessage[];
  isProcessing: boolean;
  isSpeaking: boolean;
  processChat: ProcessChat;
  /** Optional hook to route selected comments into the Phase 3 arbitrator queue instead of calling processChat directly. */
  onSelectedComment?: (payload: SelectedLiveCommentPayload) => void;
  streamPlatform: StreamPlatform;
  llmSettings: AppSettings['llm'];
  getApiKeyForProvider: (provider: ChatProviderOption) => string;
  enabled?: boolean;
  mode?: CommentAnalysisMode;
  analysisIntervalMs?: number;
  maxCommentsPerBatch?: number;
  minCommentsForLLMAnalysis?: number;
  blockHighRiskViewers?: boolean;
  viewerBlockDurationMs?: number;
  streamTopic?: string;
  streamTitle?: string;
  topicFilter?: AppSettings['commentIntelligence']['topicFilter'];
  /** Analyze with the LLM tab's model (default) or with Jev. */
  analysisEngine?: AppSettings['commentIntelligence']['analysisEngine'];
  jevTransport?: AppSettings['commentIntelligence']['jevTransport'];
  jevApiKey?: string;
  /** Maximum number of queued comments kept in memory (oldest dropped first). */
  maxQueueSize?: number;
  /** Discard comments older than this age (ms) before analysis. */
  maxMessageAgeMs?: number;
  /** Minimum interval (ms) between automatic chat responses. */
  minResponseIntervalMs?: number;
  /** Configurable Twitch role priority order (highest priority first). */
  twitchRolePriority?: readonly TwitchChatRole[];
  /** Optional callback to record moderation/safety alerts into the app safety log. */
  onSafetyAlert?: (event: SafetyBlockEvent) => void;
};

export function useLiveCommentIntelligence({
  messages,
  isProcessing,
  isSpeaking,
  processChat,
  onSelectedComment,
  streamPlatform,
  llmSettings,
  getApiKeyForProvider,
  enabled = true,
  mode = 'rules',
  analysisIntervalMs = 1000,
  maxCommentsPerBatch = 50,
  minCommentsForLLMAnalysis = 8,
  blockHighRiskViewers = true,
  viewerBlockDurationMs = 10 * 60 * 1000,
  streamTopic = '',
  streamTitle = '',
  topicFilter = 'prefer',
  analysisEngine = 'llm',
  jevTransport = 'openrouter',
  jevApiKey = '',
  maxQueueSize = DEFAULT_TWITCH_MAX_QUEUE_SIZE,
  maxMessageAgeMs = DEFAULT_TWITCH_MAX_MESSAGE_AGE_SEC * 1000,
  minResponseIntervalMs = DEFAULT_TWITCH_MIN_RESPONSE_INTERVAL_MS,
  twitchRolePriority = DEFAULT_TWITCH_ROLE_PRIORITY,
  onSafetyAlert,
}: UseLiveCommentIntelligenceParams) {
  const pendingCommentsRef = useRef<LiveComment[]>([]);
  const isFlushingRef = useRef(false);
  const lastResponseAtRef = useRef(0);
  const flareRef = useRef<FlareState>({ reports: [], lastAlertAt: 0 });
  const [lastAnalysis, setLastAnalysis] =
    useState<CommentIntelligenceResult | null>(null);
  const [queuedCount, setQueuedCount] = useState(0);
  const [droppedCount, setDroppedCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);

  const llmProvider = useMemo(
    () =>
      mode === 'rules'
        ? undefined
        : analysisEngine === 'jev'
          ? createJevAnalysisProvider(jevTransport, jevApiKey)
          : createAnalysisProviderFromLLMSettings(
              llmSettings,
              getApiKeyForProvider,
            ),
    [
      analysisEngine,
      getApiKeyForProvider,
      jevApiKey,
      jevTransport,
      llmSettings,
      mode,
    ],
  );

  const intelligence = useMemo(
    () =>
      createCommentIntelligence({
        analysis: {
          mode,
          llmProvider,
          llmPolicy: {
            minComments: minCommentsForLLMAnalysis,
            fallbackToRules: true,
          },
        },
        safety: {
          enabled: true,
          ignoreHighRisk: true,
          blockPromptInjection: true,
          blockUrls: true,
        },
        ranking: {
          strategy: 'balanced',
          topicFilter,
          maxSelectedComments: 10,
          answeredMemory: {
            enabled: true,
            ttlMs: 10 * 60 * 1000,
            mode: 'exclude',
            dedupeByViewer: false,
          },
        },
        summary: {
          enabled: true,
          includeIgnoredSummary: true,
        },
        viewerSafety: {
          enabled: true,
          blockOnHighRisk: blockHighRiskViewers,
          blockDurationMs: viewerBlockDurationMs,
        },
        context: {
          language: 'auto',
          style: 'aituber-live',
        },
      }),
    [
      blockHighRiskViewers,
      llmProvider,
      minCommentsForLLMAnalysis,
      mode,
      topicFilter,
      viewerBlockDurationMs,
    ],
  );

  const enqueue = useCallback(
    (comments: LiveComment[]) => {
      const { queue, droppedOverflow, droppedExpired } = enqueueBoundedComments(
        pendingCommentsRef.current,
        comments,
        {
          maxQueueSize,
          maxMessageAgeMs,
        },
      );
      pendingCommentsRef.current = queue;
      setQueuedCount(queue.length);
      if (droppedOverflow + droppedExpired > 0) {
        setDroppedCount((count) => count + droppedOverflow + droppedExpired);
      }
    },
    [maxMessageAgeMs, maxQueueSize],
  );

  const clearQueue = useCallback(() => {
    pendingCommentsRef.current = [];
    setQueuedCount(0);
  }, []);

  const enqueueYouTubeComments = useCallback(
    (comments: YouTubeChatMessage[]) => {
      enqueue(comments.map(normalizeYouTubeComment));
    },
    [enqueue],
  );

  const enqueueTwitchComments = useCallback(
    (comments: TwitchChatMessage[]) => {
      enqueue(
        comments.map((comment) => {
          const normalized = normalizeTwitchComment(comment);
          const role: TwitchChatRole = comment.role ?? 'viewer';
          return {
            ...normalized,
            author: {
              ...normalized.author,
              roles: mapTwitchRoleToCommentAuthorRoles(role),
            },
            metadata: {
              ...(normalized.metadata ?? {}),
              twitchRole: role,
              twitchIsFounder: Boolean(comment.isFounder),
              twitchBadges: comment.badges ?? [],
            },
          };
        }),
      );
    },
    [enqueue],
  );

  const flush = useCallback(async () => {
    if (!enabled || isProcessing || isSpeaking || isFlushingRef.current) {
      return;
    }

    const now = Date.now();
    // Prune stale messages even while waiting for the response cooldown.
    if (pendingCommentsRef.current.length > 0) {
      const { active, droppedExpired } = pruneExpiredComments(
        pendingCommentsRef.current,
        maxMessageAgeMs,
        now,
      );
      if (droppedExpired > 0) {
        pendingCommentsRef.current = active;
        setQueuedCount(active.length);
        setDroppedCount((count) => count + droppedExpired);
      }
    }

    if (pendingCommentsRef.current.length === 0) {
      return;
    }

    if (
      minResponseIntervalMs > 0 &&
      lastResponseAtRef.current > 0 &&
      now - lastResponseAtRef.current < minResponseIntervalMs
    ) {
      return;
    }

    isFlushingRef.current = true;
    try {
      const comments = pendingCommentsRef.current.splice(
        0,
        maxCommentsPerBatch,
      );
      setQueuedCount(pendingCommentsRef.current.length);

      const result = await intelligence.analyze({
        comments,
        recentMessages: messages.slice(-12).map((message) => ({
          role: message.role,
          content: message.content,
          timestamp: message.timestamp,
        })),
        streamState: {
          platform:
            streamPlatform === 'none'
              ? undefined
              : (streamPlatform as CommentPlatform),
          mode: 'live',
          topic: streamTopic.trim() || undefined,
          title: streamTitle.trim() || undefined,
          language: 'auto',
        },
      });

      setLastAnalysis(result);
      reportModeratorAlerts(result, flareRef.current, onSafetyAlert);

      const eligibleSelected = result.selectedComments.filter(
        (candidate) =>
          !result.responsePlans?.some(
            (plan) => plan.commentId === candidate.id && plan.notifyModerator,
          ),
      );
      const selected = selectHighestPriorityComment(
        eligibleSelected,
        twitchRolePriority,
      );
      if (!selected) {
        if (comments.length > 0) {
          setDroppedCount((count) => count + comments.length);
        }
        return;
      }

      if (comments.length > 1) {
        setDroppedCount((count) => count + (comments.length - 1));
      }

      intelligence.markAnswered(selected.id, { authorId: selected.author.id });
      lastResponseAtRef.current = Date.now();
      setAnsweredCount((count) => count + 1);

      const authorName = selected.author.displayName ?? selected.author.name;
      const authorLogin = selected.author.name || selected.author.displayName;
      const isTwitch = selected.platform === 'twitch';
      const twitchRole = (selected.metadata?.twitchRole ??
        'viewer') as TwitchChatRole;
      const twitchIsFounder = Boolean(selected.metadata?.twitchIsFounder);

      const promptForCore = isTwitch
        ? buildTwitchRoleAwarePrompt({
            authorName,
            role: twitchRole,
            isFounder: twitchIsFounder,
            messageText: selected.text,
          })
        : `Comentário do chat do YouTube de ${authorName}: "${selected.text}"`;

      const platformLabel = isTwitch ? 'Twitch' : 'YouTube';
      const rolePrefix = isTwitch
        ? `[${getTwitchRoleLabel(twitchRole, twitchIsFounder)}] `
        : '';
      const displayText = `${platformLabel} · ${rolePrefix}${authorName}: ${selected.text}`;
      const bondSource = isTwitch ? 'twitch' : 'youtube';

      const bondIdentity = createBondIdentity(bondSource, authorName);

      if (onSelectedComment) {
        onSelectedComment({
          promptText: promptForCore,
          displayText,
          rawText: selected.text,
          authorName,
          authorLogin,
          platform: isTwitch ? 'twitch' : 'youtube',
          ...(isTwitch
            ? {
                twitchRole,
                twitchIsFounder,
              }
            : {}),
          bondIdentity,
        });
        return;
      }

      await processChat(promptForCore, {
        displayText,
        bondIdentity,
        bondMessage: selected.text,
        bondAlreadyRecorded: true,
        messageMeta: {
          source: isTwitch ? 'twitch' : 'youtube',
          authorName,
          authorLogin,
          ...(isTwitch
            ? {
                authorRole: twitchRole,
                authorIsFounder: twitchIsFounder,
              }
            : {}),
        },
      });
    } finally {
      isFlushingRef.current = false;
    }
  }, [
    enabled,
    intelligence,
    isProcessing,
    isSpeaking,
    maxCommentsPerBatch,
    maxMessageAgeMs,
    messages,
    minResponseIntervalMs,
    onSafetyAlert,
    onSelectedComment,
    processChat,
    streamPlatform,
    streamTitle,
    streamTopic,
    twitchRolePriority,
  ]);

  useInterval(
    () => {
      void flush();
    },
    enabled ? analysisIntervalMs : null,
  );

  return {
    enqueueYouTubeComments,
    enqueueTwitchComments,
    clearQueue,
    flush,
    lastAnalysis,
    queuedCount,
    droppedCount,
    answeredCount,
  };
}

type ModeratorAlert =
  | {
      kind: 'safety-risk';
      commentId: string;
      authorName: string;
      text: string;
    }
  | {
      kind: 'flare-up';
      errorReports: number;
      viewers: number;
      windowMs: number;
    };

type FlareState = {
  reports: Array<{ viewerId: string; at: number }>;
  lastAlertAt: number;
};

/** Error reports from this many viewers within the window mean a flare-up. */
const FLARE_WINDOW_MS = 2 * 60 * 1000;
const FLARE_MIN_VIEWERS = 3;
const FLARE_ALERT_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Mock moderator notification: this sample only logs the alert.
 *
 * To notify for real, send the alert from here to your own backend, which
 * forwards it to Discord, Slack, or a moderation queue. Keep webhook URLs and
 * tokens on that server, never in this browser app. For example:
 *
 *   await fetch('/api/moderator-alerts', {
 *     method: 'POST',
 *     headers: { 'Content-Type': 'application/json' },
 *     body: JSON.stringify(alert),
 *   });
 */
async function notifyModerator(
  alert: ModeratorAlert,
  onSafetyAlert?: (event: SafetyBlockEvent) => void,
): Promise<void> {
  if (onSafetyAlert) {
    if (alert.kind === 'safety-risk') {
      onSafetyAlert({
        direction: 'input',
        category: 'uncertain_output',
        reason: 'Comentário sinalizado como risco de segurança pela análise de chat.',
        source: 'chat',
        authorName: alert.authorName,
        preview: alert.text.slice(0, 90),
      });
    } else {
      onSafetyAlert({
        direction: 'input',
        category: 'uncertain_output',
        reason: `Alerta de instabilidade no chat: ${alert.viewers} viewers relataram erro (${alert.errorReports} relatos).`,
        source: 'chat',
        preview: `${alert.viewers} viewers relataram erro na live`,
      });
    }
    return;
  }
  console.info('[alerta de moderação]', alert);
}

function reportModeratorAlerts(
  result: CommentIntelligenceResult,
  flare: FlareState,
  onSafetyAlert?: (event: SafetyBlockEvent) => void,
  now = Date.now(),
) {
  const plans = result.responsePlans;
  if (!plans) {
    return;
  }
  const commentsById = new Map(
    result.rankedComments.map((comment) => [comment.id, comment]),
  );
  for (const plan of plans) {
    const comment = commentsById.get(plan.commentId);
    if (!comment) {
      continue;
    }
    // Only real-world safety risks escalate; rude comments do not.
    if (plan.notifyModerator) {
      void notifyModerator(
        {
          kind: 'safety-risk',
          commentId: comment.id,
          authorName: comment.author.displayName ?? comment.author.name,
          text: comment.text,
        },
        onSafetyAlert,
      );
    }
    if (plan.pointsOutError) {
      flare.reports.push({ viewerId: comment.author.id, at: now });
    }
  }
  // Jev judges each comment; counting reports over time stays in code.
  flare.reports = flare.reports.filter(
    (report) => now - report.at <= FLARE_WINDOW_MS,
  );
  const viewers = new Set(flare.reports.map((report) => report.viewerId)).size;
  if (
    viewers >= FLARE_MIN_VIEWERS &&
    now - flare.lastAlertAt >= FLARE_ALERT_COOLDOWN_MS
  ) {
    flare.lastAlertAt = now;
    void notifyModerator(
      {
        kind: 'flare-up',
        errorReports: flare.reports.length,
        viewers,
        windowMs: FLARE_WINDOW_MS,
      },
      onSafetyAlert,
    );
  }
}

function createJevAnalysisProvider(
  transport: AppSettings['commentIntelligence']['jevTransport'],
  apiKey: string,
): CommentAnalysisLLMProvider | undefined {
  const key = apiKey.trim();
  if (!key) {
    return undefined;
  }
  try {
    return createJevCommentAnalysisProvider({
      transport,
      apiKey: key,
      responsePlan: true,
      // TypeSafe AI rejects browser origins, so the Vite dev server forwards
      // this path. Production apps should call Jev from their own backend.
      ...(transport === 'typesafe'
        ? {
            fetch: (_url: RequestInfo | URL, init?: RequestInit) =>
              fetch('/api/typesafe/systemone', init),
          }
        : {}),
    });
  } catch {
    console.warn('Failed to create Jev comment analysis provider.');
    return undefined;
  }
}

function createAnalysisProviderFromLLMSettings(
  llmSettings: AppSettings['llm'],
  getApiKeyForProvider: (provider: ChatProviderOption) => string,
): CommentAnalysisLLMProvider | undefined {
  try {
    if (llmSettings.provider === 'gemini-nano') {
      const chatService = ChatServiceFactory.createChatService('gemini-nano', {
        ...(llmSettings.model ? { model: llmSettings.model } : {}),
      });
      return createChatServiceCommentAnalysisProvider(
        toCommentAnalysisChatService(chatService),
      );
    }

    const apiKey = getApiKeyForProvider(llmSettings.provider).trim();

    if (llmSettings.provider === 'openai-compatible') {
      const endpointInput = llmSettings.endpoint?.trim();
      const model = llmSettings.model.trim() || 'local-model';
      if (!endpointInput) {
        return undefined;
      }
      let endpoint: string;
      try {
        endpoint =
          resolveOpenAICompatibleEndpoint(endpointInput).chatCompletionsUrl;
      } catch {
        return undefined;
      }

      const chatService = ChatServiceFactory.createChatService(
        'openai-compatible',
        { apiKey, model, endpoint },
      );
      return createChatServiceCommentAnalysisProvider(
        toCommentAnalysisChatService(chatService),
      );
    }

    if (!apiKey) {
      return undefined;
    }

    const provider = llmSettings.provider;
    if (provider === 'openrouter') installOpenRouterRuntimeGuard();
    const chatService = ChatServiceFactory.createChatService(provider, {
      apiKey,
      model: llmSettings.model,
      ...(provider === 'openai' && isOpenAIReasoningModel(llmSettings.model)
        ? GPT5_SAMPLE_PROVIDER_OPTIONS
        : {}),
      ...(provider === 'xai' && isXaiReasoningEffortModel(llmSettings.model)
        ? {
            reasoning_effort:
              llmSettings.xaiReasoningEffort ||
              getDefaultXaiReasoningEffort(llmSettings.model) ||
              'none',
          }
        : {}),
    } as ChatServiceOptionsByProvider[typeof provider]);
    return createChatServiceCommentAnalysisProvider(
      toCommentAnalysisChatService(chatService),
    );
  } catch {
    console.warn('Failed to create comment analysis provider.');
    return undefined;
  }
}

function toCommentAnalysisChatService(
  chatService: ChatService,
): Parameters<typeof createChatServiceCommentAnalysisProvider>[0] {
  return {
    chatOnce(messages, stream, onPartialResponse, maxTokens) {
      return chatService.chatOnce(
        messages as Message[],
        stream,
        onPartialResponse,
        maxTokens,
      );
    },
    processChat(messages, onPartialResponse, onCompleteResponse) {
      return chatService.processChat(
        messages as Message[],
        onPartialResponse,
        onCompleteResponse,
      );
    },
  };
}
