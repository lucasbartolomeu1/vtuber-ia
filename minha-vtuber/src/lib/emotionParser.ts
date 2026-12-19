import {
  PLAYABLE_GESTURES,
  isKnownGestureAlias,
  normalizeFixedGesture,
  type FixedGesture,
} from './avatarMotion';

/**
 * Fonte única de verdade para emoções da VTuber, mapeamento para expressões VRM,
 * instrução automática do prompt (emoção + gesto opcional) e limpeza de etiquetas entre colchetes.
 */
export const FIXED_EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
] as const;

export type FixedEmotion = (typeof FIXED_EMOTIONS)[number];

export interface EmotionDefinition {
  id: FixedEmotion;
  labelPt: string;
  /** Expressão padrão do modelo VRM (0.x / 1.0) correspondente. */
  vrmExpression: FixedEmotion;
  aliases: readonly string[];
}

export const EMOTION_DEFINITIONS: Readonly<Record<FixedEmotion, EmotionDefinition>> = {
  neutral: {
    id: 'neutral',
    labelPt: 'Neutra',
    vrmExpression: 'neutral',
    aliases: [
      'neutral',
      'neutra',
      'neutro',
      'relaxed',
      'relaxado',
      'relaxada',
      'calmo',
      'calma',
      'tranquilo',
      'tranquila',
      'sereno',
      'serena',
      'thinking',
      'pensando',
      'pensativo',
      'pensativa',
      'curioso',
      'curiosa',
      'serio',
      'seria',
    ],
  },
  happy: {
    id: 'happy',
    labelPt: 'Feliz',
    vrmExpression: 'happy',
    aliases: [
      'happy',
      'feliz',
      'alegre',
      'joy',
      'animado',
      'animada',
      'empolgado',
      'empolgada',
      'sorrindo',
      'sorridente',
      'rindo',
      'divertido',
      'divertida',
      'entusiasmado',
      'entusiasmada',
      'contente',
    ],
  },
  sad: {
    id: 'sad',
    labelPt: 'Triste',
    vrmExpression: 'sad',
    aliases: [
      'sad',
      'triste',
      'sorrow',
      'chateado',
      'chateada',
      'melancolico',
      'melancolica',
      'desanimado',
      'desanimada',
      'chorando',
      'cabisbaixo',
      'cabisbaixa',
    ],
  },
  angry: {
    id: 'angry',
    labelPt: 'Brava',
    vrmExpression: 'angry',
    aliases: [
      'angry',
      'brava',
      'bravo',
      'raiva',
      'irritado',
      'irritada',
      'furioso',
      'furiosa',
      'zangado',
      'zangada',
      'nervoso',
      'nervosa',
      'indignado',
      'indignada',
    ],
  },
  surprised: {
    id: 'surprised',
    labelPt: 'Surpresa',
    vrmExpression: 'surprised',
    aliases: [
      'surprised',
      'surpresa',
      'surpreso',
      'espantado',
      'espantada',
      'chocado',
      'chocada',
      'admirado',
      'admirada',
      'assustado',
      'assustada',
      'uau',
    ],
  },
};

const ALIAS_TO_EMOTION: Record<string, FixedEmotion> = (() => {
  const map: Record<string, FixedEmotion> = {};
  for (const emotion of FIXED_EMOTIONS) {
    const def = EMOTION_DEFINITIONS[emotion];
    map[emotion] = emotion;
    for (const alias of def.aliases) {
      map[normalizeAliasKey(alias)] = emotion;
    }
  }
  return map;
})();

/**
 * Qualquer etiqueta curta entre colchetes composta por letras (com ou sem acentos,
 * espaços, hífen ou underscore), ex.: [happy], [RELAXADO], [tímida], [muito feliz], [desconhecida].
 */
const COMPLETE_BRACKET_TAG_REGEX =
  /\[\s*([\p{L}\p{M}][\p{L}\p{M}\s_-]{0,30})\s*\]/gu;

/**
 * Etiqueta incompleta no final da string durante streaming (ex.: "[hap", "Oi! [relax", "[").
 */
const TRAILING_INCOMPLETE_TAG_REGEX = /\[\s*[\p{L}\p{M}\s_-]{0,32}$/u;

function normalizeAliasKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFixedEmotion(value?: string | null): FixedEmotion {
  if (!value) return 'neutral';
  const key = normalizeAliasKey(value);
  if (!key) return 'neutral';
  if (ALIAS_TO_EMOTION[key]) {
    return ALIAS_TO_EMOTION[key];
  }
  // Tenta também a última palavra em expressões curtas como "muito feliz"
  const words = key.split(' ');
  for (let i = words.length - 1; i >= 0; i -= 1) {
    if (ALIAS_TO_EMOTION[words[i]]) {
      return ALIAS_TO_EMOTION[words[i]];
    }
  }
  return 'neutral';
}

export function getVrmExpressionForEmotion(emotion?: string | null): FixedEmotion {
  return EMOTION_DEFINITIONS[normalizeFixedEmotion(emotion)].vrmExpression;
}

export function isKnownEmotionAlias(value?: string | null): boolean {
  if (!value) return false;
  const key = normalizeAliasKey(value);
  if (!key) return false;
  return Boolean(
    ALIAS_TO_EMOTION[key] ||
      key.split(' ').some((word) => Boolean(ALIAS_TO_EMOTION[word])),
  );
}

/**
 * Extrai na mesma resposta a emoção fixa (padrão 'neutral') e o gesto opcional
 * (padrão 'none'), removendo todas as etiquetas curtas entre colchetes do texto
 * (conhecidas, desconhecidas, de emoção, de gesto ou incompletas no streaming).
 */
export function extractEmotionAndGesture(
  rawText: string,
  fallbackEmotion?: string,
  fallbackGesture?: string,
): { emotion: FixedEmotion; gesture: FixedGesture; cleanText: string } {
  const input = typeof rawText === 'string' ? rawText : '';
  let detectedEmotion: FixedEmotion | null = null;
  let sawKnownEmotion = false;
  let detectedGesture: FixedGesture | null = null;

  COMPLETE_BRACKET_TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_BRACKET_TAG_REGEX.exec(input)) !== null) {
    const rawTag = match[1] ?? '';
    const isEmotion = isKnownEmotionAlias(rawTag);
    const isGesture = !isEmotion && isKnownGestureAlias(rawTag);

    if (isGesture) {
      if (detectedGesture === null) {
        detectedGesture = normalizeFixedGesture(rawTag);
      }
      continue;
    }

    const mapped = normalizeFixedEmotion(rawTag);
    if (!detectedEmotion) {
      detectedEmotion = mapped;
      sawKnownEmotion = isEmotion;
    } else if (!sawKnownEmotion && isEmotion) {
      // Se a primeira etiqueta era desconhecida e outra é conhecida, prioriza a conhecida
      detectedEmotion = mapped;
      sawKnownEmotion = true;
    }
  }
  COMPLETE_BRACKET_TAG_REGEX.lastIndex = 0;

  const withoutCompleteTags = input.replace(COMPLETE_BRACKET_TAG_REGEX, ' ');
  const withoutIncompleteTail = withoutCompleteTags.replace(
    TRAILING_INCOMPLETE_TAG_REGEX,
    '',
  );

  const cleanText = withoutIncompleteTail
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([([{])\s+/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .trim();

  const emotion =
    detectedEmotion ??
    (fallbackEmotion ? normalizeFixedEmotion(fallbackEmotion) : 'neutral');
  const gesture =
    detectedGesture ??
    (fallbackGesture ? normalizeFixedGesture(fallbackGesture) : 'none');

  return { emotion, gesture, cleanText };
}

/**
 * Função única que extrai a emoção normalizada (padrão 'neutral' se ausente ou desconhecida)
 * e devolve o texto totalmente limpo, sem nenhuma etiqueta curta entre colchetes
 * (conhecida, desconhecida, no começo/meio/fim, múltipla ou incompleta no streaming).
 */
export function extractEmotionAndCleanText(
  rawText: string,
  fallbackEmotion?: string,
): { emotion: FixedEmotion; cleanText: string } {
  const { emotion, cleanText } = extractEmotionAndGesture(
    rawText,
    fallbackEmotion,
  );
  return { emotion, cleanText };
}

export function stripEmotionTags(text: string): string {
  return extractEmotionAndCleanText(text).cleanText;
}

/**
 * Instrução de etiqueta de emoção e gesto opcional gerada automaticamente a partir de
 * FIXED_EMOTIONS e PLAYABLE_GESTURES (na mesma chamada ao LLM, sem custo extra).
 * Adicionada sempre pelo app no system prompt — nunca depende do campo "Instruções extras".
 */
export function buildEmotionTagSystemPromptInstruction(): string {
  const emotionTagList = FIXED_EMOTIONS.map((e) => `[${e}]`).join(', ');
  const gestureTagList = PLAYABLE_GESTURES.map((g) => `[${g}]`).join(', ');
  return [
    'Regras de emoção e gesto do avatar (obrigatórias, na mesma resposta):',
    `- Comece cada resposta com exatamente uma etiqueta de emoção desta lista fixa: ${emotionTagList}.`,
    `- Quando combinar naturalmente com a fala (como cumprimentar, concordar, ter dúvida, negar ou comemorar), você pode incluir logo em seguida uma etiqueta de gesto desta lista fixa: ${gestureTagList}. Exemplo: [happy][wave] Oi pessoal!`,
    '- Se nenhum gesto fizer sentido, use apenas a etiqueta de emoção (ex.: [neutral] ...).',
    '- Use apenas etiquetas dessas listas fixas, apenas no início da resposta, não invente outras etiquetas e nunca explique nem leia as etiquetas.',
  ].join('\n');
}

/**
 * Remove instruções antigas de etiqueta de emoção de textos salvos pelo usuário
 * (personalidades ou "Instruções extras"), preservando integralmente o restante do estilo.
 */
export function stripEmotionInstructionFromUserText(text: string): string {
  if (!text) return '';
  const emotionInstructionLinePattern =
    /^\s*[-*•]?\s*(no in[íi]cio de cada resposta|comece cada resposta|coloque\s+(exatamente\s+)?uma\s+(tag|etiqueta)\s+de\s+emo[çc][ãa]o|use\s+(apenas\s+)?uma\s+(tag|etiqueta)\s+de\s+emo[çc][ãa]o|regras de emo[çc][ãa]o do avatar).*/i;
  const inlineEmotionSentencePattern =
    /\s*(No in[íi]cio de cada resposta|Comece cada resposta)[^.\n]*(tag|etiqueta)[^.\n]*de emo[çc][ãa]o[^.\n]*\.?(\s*N[ãa]o explique a (tag|etiqueta)\.?)?/gi;

  const cleanedLines = text
    .split(/\r?\n/)
    .map((line) => {
      if (emotionInstructionLinePattern.test(line)) {
        return '';
      }
      return line.replace(inlineEmotionSentencePattern, '').trimEnd();
    });

  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
