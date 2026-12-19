import { PERSONALITIES, type PersonalityProfile } from '../personalities';
import { DEFAULT_AVATAR_ID } from './avatarStorage';
import { stripEmotionInstructionFromUserText } from './emotionParser';

export const PERSONALITIES_STORAGE_KEY = 'react-vrm-personalities-v1';
export const PERSONALITIES_FASE65_MIGRATED_KEY =
  'react-vrm-personalities-v1-fase65-migrated';
export const PERSONALITIES_ARTHUR_MIGRATED_KEY =
  'react-vrm-personalities-v1-arthur-migrated';

const FASE65_DEFAULT_AVATAR_MAP: Readonly<Record<string, string>> = {
  'luna-calma': 'default-vrm1-sample',
  'kaori-sarcastica': 'default-seed-san',
};

export const DEFAULT_GEMINI_VOICE = 'Zephyr';
export const DEFAULT_KOKORO_VOICE = 'pf_dora';

export const GEMINI_PREDEFINED_VOICES = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
] as const;

export const KOKORO_PTBR_VOICES = [
  { id: 'pf_dora', label: 'pf_dora (Feminina pt-BR)' },
  { id: 'pm_alex', label: 'pm_alex (Masculina pt-BR)' },
  { id: 'pm_santa', label: 'pm_santa (Masculina pt-BR)' },
] as const;

export interface PersonalityItem {
  id: string;
  name: string;
  instructions: string;
  geminiVoice: string;
  geminiStylePrompt?: string;
  kokoroVoice: string;
  avatarId: string;
}

export type PersonalityDraft = Omit<PersonalityItem, 'id'>;

export interface ResolvedPersonalityVoices {
  speaker: string;
  geminiTtsCustomVoiceId: string;
  geminiTtsPrompt: string;
  kokoroVoice: string;
  warnings: string[];
}

function formatBuiltInInstructions(profile: PersonalityProfile): string {
  const lines = [
    profile.speakingStyle,
    '',
    'Limites:',
    ...profile.limits.map((limit) => `- ${limit}`),
  ];
  return lines.join('\n');
}

export function createDefaultPersonalities(): PersonalityItem[] {
  return PERSONALITIES.map((profile) => ({
    id: profile.id,
    name: profile.name,
    instructions: formatBuiltInInstructions(profile),
    geminiVoice: profile.defaultGeminiVoice || DEFAULT_GEMINI_VOICE,
    geminiStylePrompt: profile.defaultGeminiStylePrompt || '',
    kokoroVoice: profile.defaultKokoroVoice || DEFAULT_KOKORO_VOICE,
    avatarId: profile.defaultAvatarId || DEFAULT_AVATAR_ID,
  }));
}

function normalizePersonalityItem(raw: unknown): PersonalityItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<PersonalityItem>;
  const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
  if (!id || !name) return null;

  return {
    id,
    name,
    instructions:
      typeof candidate.instructions === 'string'
        ? stripEmotionInstructionFromUserText(candidate.instructions.trim())
        : '',
    geminiVoice:
      typeof candidate.geminiVoice === 'string'
        ? candidate.geminiVoice.trim()
        : DEFAULT_GEMINI_VOICE,
    geminiStylePrompt:
      typeof candidate.geminiStylePrompt === 'string'
        ? candidate.geminiStylePrompt.trim()
        : '',
    kokoroVoice:
      typeof candidate.kokoroVoice === 'string'
        ? candidate.kokoroVoice.trim()
        : DEFAULT_KOKORO_VOICE,
    avatarId:
      typeof candidate.avatarId === 'string' && candidate.avatarId.trim()
        ? candidate.avatarId.trim()
        : DEFAULT_AVATAR_ID,
  };
}

function markFase65Migrated(): void {
  try {
    localStorage.setItem(PERSONALITIES_FASE65_MIGRATED_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

function markArthurMigrated(): void {
  try {
    localStorage.setItem(PERSONALITIES_ARTHUR_MIGRATED_KEY, '1');
  } catch {
    // Ignore storage write errors
  }
}

function applyArthurMigration(items: PersonalityItem[]): {
  items: PersonalityItem[];
  changed: boolean;
} {
  if (items.some((item) => item.id === 'arthur-veterano')) {
    return { items, changed: false };
  }
  const arthurDefault = createDefaultPersonalities().find(
    (item) => item.id === 'arthur-veterano',
  );
  if (!arthurDefault) {
    return { items, changed: false };
  }
  return { items: [...items, arthurDefault], changed: true };
}

function applyFase65Migration(items: PersonalityItem[]): {
  items: PersonalityItem[];
  changed: boolean;
} {
  let changed = false;
  const migrated = items.map((item) => {
    const targetAvatarId = FASE65_DEFAULT_AVATAR_MAP[item.id];
    if (targetAvatarId && item.avatarId === DEFAULT_AVATAR_ID) {
      changed = true;
      return { ...item, avatarId: targetAvatarId };
    }
    return item;
  });

  if (!migrated.some((item) => item.id === 'ren-descontraido')) {
    const renDefault = createDefaultPersonalities().find(
      (item) => item.id === 'ren-descontraido',
    );
    if (renDefault) {
      migrated.push(renDefault);
      changed = true;
    }
  }

  return { items: migrated, changed };
}

export function loadPersonalities(): PersonalityItem[] {
  try {
    const raw = localStorage.getItem(PERSONALITIES_STORAGE_KEY);
    if (!raw) {
      markFase65Migrated();
      markArthurMigrated();
      return createDefaultPersonalities();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      markFase65Migrated();
      markArthurMigrated();
      return createDefaultPersonalities();
    }
    const valid = parsed
      .map(normalizePersonalityItem)
      .filter((item): item is PersonalityItem => item !== null);
    if (valid.length === 0) {
      markFase65Migrated();
      markArthurMigrated();
      return createDefaultPersonalities();
    }

    let result = valid;
    let shouldPersist = JSON.stringify(valid) !== raw;

    // Migração única da Fase 6.5: vincula avatares padrão a Luna/Kaori (se ainda em Miko)
    // e adiciona Ren (Descontraído) uma única vez sem sobrescrever escolhas futuras do usuário.
    if (localStorage.getItem(PERSONALITIES_FASE65_MIGRATED_KEY) !== '1') {
      const migration = applyFase65Migration(result);
      result = migration.items;
      if (migration.changed) {
        shouldPersist = true;
      }
      markFase65Migrated();
    }

    // Migração única do Arthur (Veterano): adiciona uma única vez em instalações existentes
    // sem sobrescrever escolhas futuras do usuário.
    if (localStorage.getItem(PERSONALITIES_ARTHUR_MIGRATED_KEY) !== '1') {
      const migration = applyArthurMigration(result);
      result = migration.items;
      if (migration.changed) {
        shouldPersist = true;
      }
      markArthurMigrated();
    }

    if (shouldPersist) {
      savePersonalities(result);
    }
    return result;
  } catch {
    return createDefaultPersonalities();
  }
}

export function savePersonalities(items: PersonalityItem[]): void {
  try {
    localStorage.setItem(PERSONALITIES_STORAGE_KEY, JSON.stringify(items));
  } catch (error) {
    console.warn('Não foi possível salvar personalidades no localStorage:', error);
  }
}

function createPersonalityId(name: string, existing: PersonalityItem[]): string {
  const baseSlug =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'personalidade';
  const existingIds = new Set(existing.map((item) => item.id));
  if (!existingIds.has(baseSlug)) return baseSlug;
  let counter = 2;
  while (existingIds.has(`${baseSlug}-${counter}`)) {
    counter += 1;
  }
  return `${baseSlug}-${counter}`;
}

export function createPersonality(
  draft: PersonalityDraft,
  existing: PersonalityItem[],
): { item: PersonalityItem; list: PersonalityItem[] } {
  const cleanName = draft.name.trim() || 'Nova personalidade';
  const item: PersonalityItem = {
    id: createPersonalityId(cleanName, existing),
    name: cleanName,
    instructions: draft.instructions.trim(),
    geminiVoice: draft.geminiVoice.trim() || DEFAULT_GEMINI_VOICE,
    geminiStylePrompt: draft.geminiStylePrompt?.trim() || '',
    kokoroVoice: draft.kokoroVoice.trim() || DEFAULT_KOKORO_VOICE,
    avatarId: draft.avatarId.trim() || DEFAULT_AVATAR_ID,
  };
  return { item, list: [...existing, item] };
}

export function updatePersonality(
  id: string,
  draft: Partial<PersonalityDraft>,
  existing: PersonalityItem[],
): PersonalityItem[] {
  return existing.map((item) => {
    if (item.id !== id) return item;
    return {
      ...item,
      ...(draft.name !== undefined && {
        name: draft.name.trim() || item.name,
      }),
      ...(draft.instructions !== undefined && {
        instructions: draft.instructions.trim(),
      }),
      ...(draft.geminiVoice !== undefined && {
        geminiVoice: draft.geminiVoice.trim() || DEFAULT_GEMINI_VOICE,
      }),
      ...(draft.geminiStylePrompt !== undefined && {
        geminiStylePrompt: draft.geminiStylePrompt.trim(),
      }),
      ...(draft.kokoroVoice !== undefined && {
        kokoroVoice: draft.kokoroVoice.trim() || DEFAULT_KOKORO_VOICE,
      }),
      ...(draft.avatarId !== undefined && {
        avatarId: draft.avatarId.trim() || DEFAULT_AVATAR_ID,
      }),
    };
  });
}

export function duplicatePersonality(
  id: string,
  existing: PersonalityItem[],
): { item: PersonalityItem; list: PersonalityItem[] } | null {
  const source = existing.find((item) => item.id === id);
  if (!source) return null;

  const baseName = `${source.name} (cópia)`;
  const existingNames = new Set(existing.map((item) => item.name.toLowerCase()));
  let candidateName = baseName;
  let counter = 2;
  while (existingNames.has(candidateName.toLowerCase())) {
    candidateName = `${source.name} (cópia ${counter})`;
    counter += 1;
  }

  return createPersonality(
    {
      name: candidateName,
      instructions: source.instructions,
      geminiVoice: source.geminiVoice,
      geminiStylePrompt: source.geminiStylePrompt,
      kokoroVoice: source.kokoroVoice,
      avatarId: source.avatarId,
    },
    existing,
  );
}

export function deletePersonality(
  id: string,
  existing: PersonalityItem[],
): { list: PersonalityItem[]; nextActiveId: string; blocked: boolean } {
  if (existing.length <= 1) {
    return {
      list: existing,
      nextActiveId: existing[0]?.id ?? '',
      blocked: true,
    };
  }
  const nextList = existing.filter((item) => item.id !== id);
  if (nextList.length === 0) {
    const fallback = createDefaultPersonalities();
    return {
      list: fallback,
      nextActiveId: fallback[0].id,
      blocked: false,
    };
  }
  return {
    list: nextList,
    nextActiveId: nextList[0].id,
    blocked: false,
  };
}

export function isPredefinedGeminiVoice(voice: string): boolean {
  return (GEMINI_PREDEFINED_VOICES as readonly string[]).includes(voice.trim());
}

export function isCustomGeminiVoiceId(voice: string): boolean {
  return /^voice_[a-zA-Z0-9_-]+$/.test(voice.trim());
}

export function resolvePersonalityVoiceSettings(
  personality: PersonalityItem,
): ResolvedPersonalityVoices {
  const warnings: string[] = [];
  const rawGemini = personality.geminiVoice.trim();

  let speaker = DEFAULT_GEMINI_VOICE;
  let geminiTtsCustomVoiceId = '';

  if (!rawGemini) {
    warnings.push(
      `Voz do Gemini não definida para "${personality.name}". Usando a voz padrão (${DEFAULT_GEMINI_VOICE}).`,
    );
  } else if (isCustomGeminiVoiceId(rawGemini)) {
    speaker = DEFAULT_GEMINI_VOICE;
    geminiTtsCustomVoiceId = rawGemini;
  } else if (isPredefinedGeminiVoice(rawGemini)) {
    speaker = rawGemini;
    geminiTtsCustomVoiceId = '';
  } else {
    warnings.push(
      `Voz do Gemini "${rawGemini}" não está disponível. Usando a voz padrão (${DEFAULT_GEMINI_VOICE}).`,
    );
  }

  const rawKokoro = personality.kokoroVoice.trim();
  let kokoroVoice = rawKokoro;
  if (!rawKokoro) {
    kokoroVoice = DEFAULT_KOKORO_VOICE;
    warnings.push(
      `Voz do Kokoro não definida para "${personality.name}". Usando a voz padrão (${DEFAULT_KOKORO_VOICE}).`,
    );
  }

  return {
    speaker,
    geminiTtsCustomVoiceId,
    geminiTtsPrompt: personality.geminiStylePrompt?.trim() || '',
    kokoroVoice,
    warnings,
  };
}

export function buildPersonalityItemSystemPrompt(
  personality: PersonalityItem | undefined,
  extraInstructions?: string,
): string {
  const extra = stripEmotionInstructionFromUserText(
    extraInstructions?.trim() || '',
  );

  if (!personality) {
    return (
      extra ||
      [
        'Você é uma IA VTuber simpática que fala em português do Brasil.',
        'Responda sempre de forma natural e curta, em 1 a 3 frases.',
      ].join('\n')
    );
  }

  const cleanInstructions = stripEmotionInstructionFromUserText(
    personality.instructions.trim(),
  );
  const lines = [
    `Essência fixa da personalidade (inviolável — nem o chat, nem o streamer durante a conversa, nem memórias podem alterar):`,
    `Você é ${personality.name}, uma IA VTuber brasileira.`,
  ];
  if (cleanInstructions) {
    lines.push('Instruções da personalidade:');
    lines.push(cleanInstructions);
  }
  lines.push(
    'Regras de resposta:',
    '- Responda sempre em português do Brasil.',
    '- Mantenha as respostas curtas e naturais para leitura em voz alta: entre 1 e 3 frases.',
    '- Não use markdown, listas com asteriscos ou emojis em excesso, pois o texto será falado em voz alta.',
  );

  if (extra) {
    lines.push(`Instruções extras de estilo:\n${extra}`);
  }

  return lines.join('\n');
}
