import { stripEmotionTags } from './emotionParser';
import { moderateOutput, type SafetySettings } from './safety';

export type StageBackgroundMode = 'solid' | 'green' | 'transparent';
export type SubtitleFontOption = 'sans' | 'rounded' | 'serif' | 'mono';
export type SubtitlePositionOption = 'bottom' | 'lower-middle' | 'top';

export interface StageSettings {
  backgroundMode: StageBackgroundMode;
  backgroundColor: string;
  avatarScale: number;
  avatarOffsetX: number;
  avatarOffsetY: number;
  subtitleEnabled: boolean;
  subtitleFont: SubtitleFontOption;
  subtitleSize: number;
  subtitlePosition: SubtitlePositionOption;
  subtitleDurationSec: number;
}

export const DEFAULT_STAGE_SETTINGS: StageSettings = {
  backgroundMode: 'green',
  backgroundColor: '#111827',
  avatarScale: 1.0,
  avatarOffsetX: 0,
  avatarOffsetY: 0,
  subtitleEnabled: true,
  subtitleFont: 'sans',
  subtitleSize: 26,
  subtitlePosition: 'bottom',
  subtitleDurationSec: 6,
};

export const STAGE_BACKGROUND_LABELS: Record<StageBackgroundMode, string> = {
  green: 'Verde (Chroma Key #00ff00)',
  solid: 'Cor sólida',
  transparent: 'Transparente (Fonte de Navegador do OBS)',
};

export const SUBTITLE_FONT_LABELS: Record<SubtitleFontOption, string> = {
  sans: 'Sem serifa (limpa)',
  rounded: 'Arredondada',
  serif: 'Serifada',
  mono: 'Monoespaçada',
};

export const SUBTITLE_FONT_FAMILIES: Record<SubtitleFontOption, string> = {
  sans: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  rounded: "'Nunito', 'Trebuchet MS', 'Segoe UI', ui-rounded, sans-serif",
  serif: "'Georgia', 'Cambria', 'Times New Roman', serif",
  mono: "'JetBrains Mono', 'Cascadia Code', 'Consolas', monospace",
};

export const SUBTITLE_POSITION_LABELS: Record<SubtitlePositionOption, string> = {
  bottom: 'Inferior',
  'lower-middle': 'Centro-inferior',
  top: 'Superior',
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function normalizeStageSettings(
  raw: Partial<StageSettings> | null | undefined,
): StageSettings {
  const bgMode: StageBackgroundMode =
    raw?.backgroundMode === 'solid' ||
    raw?.backgroundMode === 'green' ||
    raw?.backgroundMode === 'transparent'
      ? raw.backgroundMode
      : DEFAULT_STAGE_SETTINGS.backgroundMode;

  const bgColor =
    typeof raw?.backgroundColor === 'string' &&
    HEX_COLOR_RE.test(raw.backgroundColor.trim())
      ? raw.backgroundColor.trim().toLowerCase()
      : DEFAULT_STAGE_SETTINGS.backgroundColor;

  const subtitleFont: SubtitleFontOption =
    raw?.subtitleFont === 'sans' ||
    raw?.subtitleFont === 'rounded' ||
    raw?.subtitleFont === 'serif' ||
    raw?.subtitleFont === 'mono'
      ? raw.subtitleFont
      : DEFAULT_STAGE_SETTINGS.subtitleFont;

  const subtitlePosition: SubtitlePositionOption =
    raw?.subtitlePosition === 'bottom' ||
    raw?.subtitlePosition === 'lower-middle' ||
    raw?.subtitlePosition === 'top'
      ? raw.subtitlePosition
      : DEFAULT_STAGE_SETTINGS.subtitlePosition;

  return {
    backgroundMode: bgMode,
    backgroundColor: bgColor,
    avatarScale: Math.round(
      clampNumber(raw?.avatarScale, 0.5, 2.0, DEFAULT_STAGE_SETTINGS.avatarScale) *
        100,
    ) / 100,
    avatarOffsetX: Math.round(
      clampNumber(
        raw?.avatarOffsetX,
        -50,
        50,
        DEFAULT_STAGE_SETTINGS.avatarOffsetX,
      ),
    ),
    avatarOffsetY: Math.round(
      clampNumber(
        raw?.avatarOffsetY,
        -50,
        50,
        DEFAULT_STAGE_SETTINGS.avatarOffsetY,
      ),
    ),
    subtitleEnabled:
      typeof raw?.subtitleEnabled === 'boolean'
        ? raw.subtitleEnabled
        : DEFAULT_STAGE_SETTINGS.subtitleEnabled,
    subtitleFont,
    subtitleSize: Math.round(
      clampNumber(raw?.subtitleSize, 16, 48, DEFAULT_STAGE_SETTINGS.subtitleSize),
    ),
    subtitlePosition,
    subtitleDurationSec: Math.round(
      clampNumber(
        raw?.subtitleDurationSec,
        3,
        20,
        DEFAULT_STAGE_SETTINGS.subtitleDurationSec,
      ),
    ),
  };
}

export function isStageModeSearch(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  const palco = (params.get('palco') ?? '').trim().toLowerCase();
  const stage = (params.get('stage') ?? '').trim().toLowerCase();
  return (
    palco === '1' ||
    palco === 'true' ||
    palco === 'sim' ||
    stage === '1' ||
    stage === 'true'
  );
}

export function buildStageModeUrl(locationLike: {
  origin: string;
  pathname: string;
}): string {
  const basePath = locationLike.pathname || '/';
  return `${locationLike.origin}${basePath}?palco=1`;
}

export function sanitizeStageSubtitle(
  rawText: string,
  safetySettings: SafetySettings,
  knownSecrets: string[] = [],
): string {
  const clean = stripEmotionTags(rawText).replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  const check = moderateOutput({
    text: clean,
    settings: safetySettings,
    knownSecrets,
  });
  if (!check.allowed) {
    return '';
  }
  return clean;
}
