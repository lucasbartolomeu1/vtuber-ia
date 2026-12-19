import type {
  VrmAvatarReaction,
  VrmEmotionEffectReaction,
} from './vrmReactions';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  isAvatarLookAtMode,
  normalizeAvatarMotionSettings,
  type AvatarLookAtMode,
  type AvatarMotionSettings,
  type VrmMotionReaction,
} from './avatarMotion';
import {
  createZeroVisemes,
  normalizeVisemeWeights,
  type VisemeWeights,
} from './visemeLipsync';
import {
  DEFAULT_STAGE_SETTINGS,
  normalizeStageSettings,
  type StageSettings,
} from './stageMode';
import { DEFAULT_AVATAR_ID } from './avatarStorage';

export const STAGE_SYNC_CHANNEL = 'vtuber-ia-stage-sync';
export const STAGE_SYNC_ENDPOINT = '/api/stage-sync';

export interface StageSubtitleState {
  id: number;
  text: string;
  active: boolean;
  updatedAt: number;
}

export interface StageSyncSnapshot {
  seq: number;
  stageSettings: StageSettings;
  avatarId: string;
  mouthLevel: number;
  visemes?: VisemeWeights;
  isSpeaking: boolean;
  isThinking?: boolean;
  lookAtMode?: AvatarLookAtMode;
  reaction: VrmAvatarReaction | null;
  emotionEffectReaction: VrmEmotionEffectReaction | null;
  motionReaction?: VrmMotionReaction | null;
  motionSettings?: AvatarMotionSettings;
  subtitle: StageSubtitleState;
}

export type StageSyncPatch = Partial<Omit<StageSyncSnapshot, 'seq'>>;

export function createInitialStageSnapshot(
  stageSettings: StageSettings = DEFAULT_STAGE_SETTINGS,
  avatarId: string = DEFAULT_AVATAR_ID,
): StageSyncSnapshot {
  return {
    seq: 0,
    stageSettings: normalizeStageSettings(stageSettings),
    avatarId,
    mouthLevel: 0,
    visemes: createZeroVisemes(),
    isSpeaking: false,
    isThinking: false,
    lookAtMode: 'camera',
    reaction: null,
    emotionEffectReaction: null,
    motionReaction: null,
    motionSettings: { ...DEFAULT_AVATAR_MOTION_SETTINGS },
    subtitle: {
      id: 0,
      text: '',
      active: false,
      updatedAt: 0,
    },
  };
}

export function mergeStageSyncSnapshot(
  current: StageSyncSnapshot,
  incoming: Partial<StageSyncSnapshot>,
): StageSyncSnapshot {
  const nextSeq =
    typeof incoming.seq === 'number' && incoming.seq > current.seq
      ? incoming.seq
      : current.seq;

  return {
    seq: nextSeq,
    stageSettings: incoming.stageSettings
      ? normalizeStageSettings(incoming.stageSettings)
      : current.stageSettings,
    avatarId:
      typeof incoming.avatarId === 'string' && incoming.avatarId.trim()
        ? incoming.avatarId
        : current.avatarId,
    mouthLevel:
      typeof incoming.mouthLevel === 'number' &&
      Number.isFinite(incoming.mouthLevel)
        ? Math.min(1, Math.max(0, incoming.mouthLevel))
        : current.mouthLevel,
    visemes:
      incoming.visemes !== undefined
        ? normalizeVisemeWeights(incoming.visemes)
        : current.visemes,
    isSpeaking:
      typeof incoming.isSpeaking === 'boolean'
        ? incoming.isSpeaking
        : current.isSpeaking,
    isThinking:
      typeof incoming.isThinking === 'boolean'
        ? incoming.isThinking
        : current.isThinking,
    lookAtMode: isAvatarLookAtMode(incoming.lookAtMode)
      ? incoming.lookAtMode
      : current.lookAtMode,
    reaction:
      incoming.reaction !== undefined ? incoming.reaction : current.reaction,
    emotionEffectReaction:
      incoming.emotionEffectReaction !== undefined
        ? incoming.emotionEffectReaction
        : current.emotionEffectReaction,
    motionReaction:
      incoming.motionReaction !== undefined
        ? incoming.motionReaction
        : current.motionReaction,
    motionSettings:
      incoming.motionSettings !== undefined
        ? normalizeAvatarMotionSettings(incoming.motionSettings)
        : current.motionSettings,
    subtitle: incoming.subtitle ? incoming.subtitle : current.subtitle,
  };
}

export interface StageBroadcaster {
  publish: (patch: StageSyncPatch, options?: { immediateHttp?: boolean }) => void;
  publishFull: (snapshot: Omit<StageSyncSnapshot, 'seq'>) => void;
  close: () => void;
}

const HTTP_MOUTH_THROTTLE_MS = 45;
const HTTP_IDLE_PROBE_MS = 3000;

export function createStageBroadcaster(): StageBroadcaster {
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(STAGE_SYNC_CHANNEL);
    } catch {
      channel = null;
    }
  }

  let seq = 0;
  let lastHttpSentAt = 0;
  let knownHttpClients: number | null = null;
  let lastSnapshot: StageSyncSnapshot = createInitialStageSnapshot();
  const abortControllers = new Set<AbortController>();
  let closed = false;

  const sendHttp = (payload: Partial<StageSyncSnapshot>) => {
    if (closed || typeof fetch === 'undefined') return;
    lastHttpSentAt = Date.now();
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      abortControllers.add(controller);
    }
    void fetch(STAGE_SYNC_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: false,
      signal: controller?.signal,
    })
      .then(async (response) => {
        if (!response || !response.ok) return;
        const contentType = response.headers?.get?.('content-type') ?? '';
        if (!contentType.includes('application/json')) return;
        const data = (await response.json()) as { clients?: unknown };
        if (typeof data?.clients === 'number' && Number.isFinite(data.clients)) {
          knownHttpClients = Math.max(0, Math.floor(data.clients));
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        // Ignore network errors when SSE relay is unavailable (e.g. unit tests or page unload)
      })
      .finally(() => {
        if (controller) {
          abortControllers.delete(controller);
        }
      });
  };

  if (channel) {
    channel.onmessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'stage-hello') {
        seq += 1;
        const full = { ...lastSnapshot, seq };
        channel?.postMessage({ type: 'stage-sync', payload: full });
        sendHttp(full);
      }
    };
  }

  return {
    publish(patch, options) {
      seq += 1;
      lastSnapshot = mergeStageSyncSnapshot(lastSnapshot, { ...patch, seq });
      const packet: Partial<StageSyncSnapshot> = { ...patch, seq };

      if (channel) {
        try {
          channel.postMessage({ type: 'stage-sync', payload: packet });
        } catch {
          // Ignore closed channel
        }
      }

      const isMouthOnly =
        Object.keys(patch).every(
          (key) =>
            key === 'mouthLevel' || key === 'visemes' || key === 'isSpeaking',
        ) && patch.isSpeaking !== false;

      const now = Date.now();
      if (
        isMouthOnly &&
        !options?.immediateHttp &&
        knownHttpClients === 0 &&
        now - lastHttpSentAt < HTTP_IDLE_PROBE_MS
      ) {
        return;
      }

      if (
        options?.immediateHttp ||
        !isMouthOnly ||
        now - lastHttpSentAt >= HTTP_MOUTH_THROTTLE_MS
      ) {
        sendHttp(packet);
      }
    },
    publishFull(snapshot) {
      seq += 1;
      lastSnapshot = mergeStageSyncSnapshot(lastSnapshot, { ...snapshot, seq });
      if (channel) {
        try {
          channel.postMessage({ type: 'stage-sync', payload: lastSnapshot });
        } catch {
          // Ignore closed channel
        }
      }
      sendHttp(lastSnapshot);
    },
    close() {
      closed = true;
      for (const controller of abortControllers) {
        controller.abort();
      }
      abortControllers.clear();
      if (channel) {
        channel.close();
        channel = null;
      }
    },
  };
}

export function subscribeToStageSync(
  onPatch: (patch: Partial<StageSyncSnapshot>) => void,
): () => void {
  let channel: BroadcastChannel | null = null;
  let eventSource: EventSource | null = null;
  let lastBroadcastSeq = -1;
  let lastBroadcastAt = 0;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(STAGE_SYNC_CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === 'stage-sync' && event.data.payload) {
          const payload = event.data.payload as Partial<StageSyncSnapshot>;
          if (typeof payload.seq === 'number') {
            lastBroadcastSeq = Math.max(lastBroadcastSeq, payload.seq);
          }
          lastBroadcastAt = Date.now();
          onPatch(payload);
        }
      };
      channel.postMessage({ type: 'stage-hello' });
    } catch {
      channel = null;
    }
  }

  if (typeof EventSource !== 'undefined') {
    try {
      eventSource = new EventSource(STAGE_SYNC_ENDPOINT);
      eventSource.onmessage = (event: MessageEvent) => {
        if (!event.data || typeof event.data !== 'string') return;
        try {
          const payload = JSON.parse(event.data) as Partial<StageSyncSnapshot>;
          // If same-browser BroadcastChannel already delivered a fresher packet, skip duplicate
          const receivedViaBroadcastRecently = Date.now() - lastBroadcastAt < 1500;
          if (
            receivedViaBroadcastRecently &&
            typeof payload.seq === 'number' &&
            payload.seq <= lastBroadcastSeq
          ) {
            return;
          }
          onPatch(payload);
        } catch {
          // Ignore malformed event payload
        }
      };
    } catch {
      eventSource = null;
    }
  }

  return () => {
    if (channel) {
      channel.close();
      channel = null;
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}
