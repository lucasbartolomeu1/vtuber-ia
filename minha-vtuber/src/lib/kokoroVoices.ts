export const FALLBACK_KOKORO_VOICE_IDS = [
  'pf_dora',
  'pm_alex',
  'pm_santa',
] as const;

export const DEFAULT_KOKORO_VOICE_ID = 'pf_dora';

export interface KokoroVoiceOption {
  id: string;
  label: string;
  group: string;
  isPortuguese: boolean;
}

export interface KokoroVoiceGroup {
  label: string;
  isPortuguese: boolean;
  voices: KokoroVoiceOption[];
}

export interface ParsedKokoroVoiceSpec {
  primaryVoice: string;
  mixEnabled: boolean;
  secondaryVoice: string;
  /** Primary voice ratio between 0.1 and 0.9 (e.g. 0.5 = 50% / 50%). */
  primaryRatio: number;
}

const LANGUAGE_GROUP_BY_PREFIX: Record<
  string,
  { group: string; shortTag: string; order: number; isPortuguese: boolean }
> = {
  p: {
    group: 'Português (BR)',
    shortTag: 'pt-BR',
    order: 0,
    isPortuguese: true,
  },
  a: {
    group: 'Inglês (EUA)',
    shortTag: 'en-US',
    order: 1,
    isPortuguese: false,
  },
  b: {
    group: 'Inglês (Reino Unido)',
    shortTag: 'en-GB',
    order: 2,
    isPortuguese: false,
  },
  e: { group: 'Espanhol', shortTag: 'es', order: 3, isPortuguese: false },
  f: { group: 'Francês', shortTag: 'fr', order: 4, isPortuguese: false },
  i: { group: 'Italiano', shortTag: 'it', order: 5, isPortuguese: false },
  j: { group: 'Japonês', shortTag: 'ja', order: 6, isPortuguese: false },
  z: { group: 'Chinês', shortTag: 'zh', order: 7, isPortuguese: false },
  h: { group: 'Hindi', shortTag: 'hi', order: 8, isPortuguese: false },
};

const KNOWN_PORTUGUESE_LABELS: Record<string, string> = {
  pf_dora: 'pf_dora — Dora (Feminina, pt-BR)',
  pm_alex: 'pm_alex — Alex (Masculina, pt-BR)',
  pm_santa: 'pm_santa — Santa (Masculina, pt-BR)',
};

/**
 * Resolves a Kokoro API base URL (e.g. http://localhost:8880/v1 or
 * http://localhost:8880/v1/audio/speech) into the /v1/audio/voices endpoint.
 */
export function resolveKokoroVoicesUrl(apiUrl?: string): string {
  const raw = (apiUrl?.trim() || 'http://localhost:8880/v1').replace(
    /\/+$/,
    '',
  );
  if (/\/audio\/voices$/i.test(raw)) return raw;
  if (/\/audio\/speech$/i.test(raw)) {
    return raw.replace(/\/audio\/speech$/i, '/audio/voices');
  }
  if (/\/v1$/i.test(raw)) {
    return `${raw}/audio/voices`;
  }
  return `${raw}/v1/audio/voices`;
}

/**
 * Parses both Kokoro-FastAPI v0.10+ (`{ voices: [{ id, name }] }`) and
 * legacy (`{ voices: ["pf_dora", ...] }`) payloads.
 */
export function parseKokoroVoicesResponse(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawVoices = (payload as { voices?: unknown }).voices;
  if (!Array.isArray(rawVoices)) return [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const entry of rawVoices) {
    let id = '';
    if (typeof entry === 'string') {
      id = entry.trim();
    } else if (entry && typeof entry === 'object') {
      const obj = entry as { id?: unknown; name?: unknown };
      if (typeof obj.id === 'string' && obj.id.trim()) {
        id = obj.id.trim();
      } else if (typeof obj.name === 'string' && obj.name.trim()) {
        id = obj.name.trim();
      }
    }
    if (id && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }

  return result;
}

function classifyVoice(id: string): {
  option: KokoroVoiceOption;
  order: number;
} {
  const match = /^([a-z])([fm])_(.+)$/i.exec(id);
  if (match) {
    const langKey = match[1].toLowerCase();
    const genderKey = match[2].toLowerCase();
    const rawName = match[3];
    const meta = LANGUAGE_GROUP_BY_PREFIX[langKey];
    if (meta) {
      const prettyName =
        rawName.charAt(0).toUpperCase() + rawName.slice(1).replace(/_/g, ' ');
      const genderLabel = genderKey === 'f' ? 'Feminina' : 'Masculina';
      const label =
        KNOWN_PORTUGUESE_LABELS[id] ??
        `${id} — ${prettyName} (${genderLabel}, ${meta.shortTag})`;
      return {
        option: {
          id,
          label,
          group: meta.group,
          isPortuguese: meta.isPortuguese,
        },
        order: meta.order,
      };
    }
  }

  return {
    option: {
      id,
      label: id,
      group: 'Outras vozes',
      isPortuguese: false,
    },
    order: 99,
  };
}

export function groupKokoroVoices(voiceIds: readonly string[]): KokoroVoiceGroup[] {
  const source =
    voiceIds.length > 0 ? voiceIds : [...FALLBACK_KOKORO_VOICE_IDS];
  const uniqueIds = Array.from(new Set(source.map((v) => v.trim()).filter(Boolean)));

  const groupMap = new Map<
    string,
    { order: number; isPortuguese: boolean; voices: KokoroVoiceOption[] }
  >();

  for (const id of uniqueIds) {
    const { option, order } = classifyVoice(id);
    const existing = groupMap.get(option.group);
    if (existing) {
      existing.voices.push(option);
    } else {
      groupMap.set(option.group, {
        order,
        isPortuguese: option.isPortuguese,
        voices: [option],
      });
    }
  }

  return Array.from(groupMap.entries())
    .sort((a, b) => a[1].order - b[1].order || a[0].localeCompare(b[0]))
    .map(([label, data]) => ({
      label,
      isPortuguese: data.isPortuguese,
      voices: data.voices.sort((a, b) => a.id.localeCompare(b.id)),
    }));
}

function parseVoiceToken(token: string): { voice: string; weight: number | null } {
  const trimmed = token.trim();
  const match = /^([^(]+?)(?:\(([^)]*)\))?$/.exec(trimmed);
  if (!match) return { voice: trimmed, weight: null };
  const voice = match[1].trim();
  const rawWeight = match[2]?.trim();
  if (!rawWeight) return { voice, weight: null };
  const parsed = Number.parseFloat(rawWeight);
  return {
    voice,
    weight: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
  };
}

function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return 0.5;
  const rounded = Math.round(ratio * 10) / 10;
  return Math.min(0.9, Math.max(0.1, rounded));
}

export function parseKokoroVoiceSpec(rawValue?: string): ParsedKokoroVoiceSpec {
  const trimmed = rawValue?.trim() || '';
  if (!trimmed) {
    return {
      primaryVoice: DEFAULT_KOKORO_VOICE_ID,
      mixEnabled: false,
      secondaryVoice: 'pm_alex',
      primaryRatio: 0.5,
    };
  }

  const parts = trimmed
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    const first = parseVoiceToken(parts[0] || DEFAULT_KOKORO_VOICE_ID);
    return {
      primaryVoice: first.voice || DEFAULT_KOKORO_VOICE_ID,
      mixEnabled: false,
      secondaryVoice:
        first.voice === 'pm_alex' ? DEFAULT_KOKORO_VOICE_ID : 'pm_alex',
      primaryRatio: 0.5,
    };
  }

  const first = parseVoiceToken(parts[0]);
  const second = parseVoiceToken(parts[1]);
  const w1 = first.weight ?? 1;
  const w2 = second.weight ?? 1;
  const total = w1 + w2;
  const ratio = total > 0 ? clampRatio(w1 / total) : 0.5;

  return {
    primaryVoice: first.voice || DEFAULT_KOKORO_VOICE_ID,
    mixEnabled: true,
    secondaryVoice: second.voice || DEFAULT_KOKORO_VOICE_ID,
    primaryRatio: ratio,
  };
}

export function formatKokoroVoiceSpec(spec: ParsedKokoroVoiceSpec): string {
  const primary = spec.primaryVoice.trim() || DEFAULT_KOKORO_VOICE_ID;
  if (!spec.mixEnabled) return primary;

  const secondary = spec.secondaryVoice.trim();
  if (!secondary || secondary === primary) return primary;

  const ratio = clampRatio(spec.primaryRatio);
  if (Math.abs(ratio - 0.5) < 0.001) {
    return `${primary}+${secondary}`;
  }
  const primaryWeight = Number(ratio.toFixed(1));
  const secondaryWeight = Number((1 - ratio).toFixed(1));
  return `${primary}(${primaryWeight})+${secondary}(${secondaryWeight})`;
}
