import { useEffect, useMemo, useState } from 'react';
import { useAvatarLibrary } from '../hooks/useAvatarLibrary';
import { useSettings } from '../hooks/useSettings';
import { DEFAULT_EMOTION_EFFECT_ANCHOR } from '../lib/emotionEffectAnchor';
import {
  SUBTITLE_FONT_FAMILIES,
  type StageSettings,
} from '../lib/stageMode';
import {
  DEFAULT_AVATAR_MOTION_SETTINGS,
  normalizeAvatarMotionSettings,
  type AvatarMotionSettings,
} from '../lib/avatarMotion';
import {
  createInitialStageSnapshot,
  mergeStageSyncSnapshot,
  subscribeToStageSync,
  type StageSyncSnapshot,
} from '../lib/stageSync';
import { DEFAULT_VRM_EMOTION_EFFECT_MAP } from '../lib/vrmReactions';
import { AvatarBackground } from './AvatarPanel';

const NOOP = () => {};

interface StageViewProps {
  /** Optional initial snapshot for testing or standalone preview */
  initialSnapshot?: Partial<StageSyncSnapshot>;
}

export function StageView({ initialSnapshot }: StageViewProps = {}) {
  const { settings } = useSettings();
  const [snapshot, setSnapshot] = useState<StageSyncSnapshot>(() => {
    const base = createInitialStageSnapshot(
      settings.stage,
      settings.visual.avatarId,
    );
    return initialSnapshot
      ? mergeStageSyncSnapshot(base, initialSnapshot)
      : base;
  });

  // Keep synced with same-origin localStorage updates too
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'react-vrm-app-settings' || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as {
          stage?: Partial<StageSettings>;
          visual?: {
            avatarId?: string;
            motion?: Partial<AvatarMotionSettings>;
          };
        };
        setSnapshot((prev) =>
          mergeStageSyncSnapshot(prev, {
            stageSettings: parsed.stage
              ? { ...prev.stageSettings, ...parsed.stage }
              : undefined,
            avatarId: parsed.visual?.avatarId,
            motionSettings: parsed.visual?.motion
              ? normalizeAvatarMotionSettings(parsed.visual.motion)
              : undefined,
          }),
        );
      } catch {
        // Ignore malformed storage values
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Subscribe to real-time updates from the Control Panel (BroadcastChannel + SSE)
  useEffect(() => {
    return subscribeToStageSync((patch) => {
      setSnapshot((prev) => mergeStageSyncSnapshot(prev, patch));
    });
  }, []);

  // Auto-hide subtitle timer after speech ends
  const { subtitle, isSpeaking, stageSettings } = snapshot;
  const subtitleKey = `${subtitle.id}|${subtitle.updatedAt}|${subtitle.text}`;
  const subtitleHasContent = Boolean(
    stageSettings.subtitleEnabled && subtitle.active && subtitle.text,
  );
  const [hiddenSubtitleKey, setHiddenSubtitleKey] = useState<string | null>(
    null,
  );
  const subtitleVisible =
    subtitleHasContent && (isSpeaking || hiddenSubtitleKey !== subtitleKey);

  useEffect(() => {
    if (!subtitleHasContent || isSpeaking) {
      return;
    }

    const hideDelayMs = Math.max(1000, stageSettings.subtitleDurationSec * 1000);
    const timer = window.setTimeout(() => {
      setHiddenSubtitleKey(subtitleKey);
    }, hideDelayMs);

    return () => window.clearTimeout(timer);
  }, [
    isSpeaking,
    stageSettings.subtitleDurationSec,
    subtitleHasContent,
    subtitleKey,
  ]);

  // Document title & transparent canvas support for OBS Browser Source
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Palco OBS — IA VTuber';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    const isTransparent = stageSettings.backgroundMode === 'transparent';
    document.documentElement.classList.toggle('stage-transparent', isTransparent);
    document.body.classList.toggle('stage-transparent', isTransparent);
    return () => {
      document.documentElement.classList.remove('stage-transparent');
      document.body.classList.remove('stage-transparent');
    };
  }, [stageSettings.backgroundMode]);

  const avatarLibrary = useAvatarLibrary({
    selectedAvatarId: snapshot.avatarId,
    onSelectAvatarId: NOOP,
  });

  const stageTransform = useMemo(
    () => ({
      scale: stageSettings.avatarScale,
      offsetX: stageSettings.avatarOffsetX,
      offsetY: stageSettings.avatarOffsetY,
    }),
    [
      stageSettings.avatarOffsetX,
      stageSettings.avatarOffsetY,
      stageSettings.avatarScale,
    ],
  );

  const backgroundStyle = useMemo(() => {
    if (stageSettings.backgroundMode === 'transparent') {
      return { backgroundColor: 'transparent' };
    }
    if (stageSettings.backgroundMode === 'green') {
      return { backgroundColor: '#00ff00' };
    }
    return { backgroundColor: stageSettings.backgroundColor };
  }, [stageSettings.backgroundColor, stageSettings.backgroundMode]);

  const subtitleStyle = useMemo(
    () => ({
      fontFamily: SUBTITLE_FONT_FAMILIES[stageSettings.subtitleFont],
      fontSize: `${stageSettings.subtitleSize}px`,
    }),
    [stageSettings.subtitleFont, stageSettings.subtitleSize],
  );

  return (
    <main
      className={`stage-view is-bg-${stageSettings.backgroundMode}`}
      style={backgroundStyle}
      aria-label="Modo palco para transmissão no OBS"
    >
      <AvatarBackground
        avatarId={snapshot.avatarId}
        avatarUrl={avatarLibrary.activeAvatarUrl}
        mouthLevel={snapshot.mouthLevel}
        visemes={snapshot.visemes}
        isSpeaking={snapshot.isSpeaking}
        isThinking={snapshot.isThinking ?? false}
        lookAtMode={snapshot.lookAtMode ?? 'camera'}
        reaction={snapshot.reaction}
        emotionEffectReaction={snapshot.emotionEffectReaction}
        motionReaction={snapshot.motionReaction}
        motionSettings={snapshot.motionSettings ?? DEFAULT_AVATAR_MOTION_SETTINGS}
        reactionControlMode={snapshot.emotionEffectReaction ? 'linked' : 'none'}
        emotionEffectMap={DEFAULT_VRM_EMOTION_EFFECT_MAP}
        effectAnchor={DEFAULT_EMOTION_EFFECT_ANCHOR}
        onEffectAnchorChange={NOOP}
        onEffectAnchorReset={NOOP}
        hideOverlays
        stageTransform={stageTransform}
      />

      {stageSettings.subtitleEnabled && subtitleVisible && subtitle.text && (
        <div
          className={`stage-subtitle is-pos-${stageSettings.subtitlePosition}`}
          style={subtitleStyle}
          role="status"
          aria-live="polite"
        >
          {subtitle.text}
        </div>
      )}
    </main>
  );
}
