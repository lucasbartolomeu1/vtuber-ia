import {
  PLAYABLE_GESTURES,
  isKnownGestureAlias,
  normalizeFixedGesture,
  type FixedGesture,
} from './avatarMotion';
import {
  SOUND_EFFECT_IDS,
  normalizeSoundEffectId,
  type SoundEffectId,
} from './soundboard';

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
 * espaços, hífen, underscore ou dois-pontos para sfx), ex.: [happy], [wave], [sfx:ding], [RELAXADO].
 */
const COMPLETE_BRACKET_TAG_REGEX =
  /\[\s*([\p{L}\p{M}][\p{L}\p{M}\s_:-]{0,30})\s*\]/gu;

/**
 * Etiqueta incompleta no final da string durante streaming (ex.: "[hap", "Oi! [sfx:di", "[").
 */
const TRAILING_INCOMPLETE_TAG_REGEX = /\[\s*[\p{L}\p{M}\s_:-]{0,32}$/u;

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
): {
  emotion: FixedEmotion;
  gesture: FixedGesture;
  sfx: SoundEffectId | null;
  cleanText: string;
} {
  const input = typeof rawText === 'string' ? rawText : '';
  let detectedEmotion: FixedEmotion | null = null;
  let sawKnownEmotion = false;
  let detectedGesture: FixedGesture | null = null;
  let detectedSfx: SoundEffectId | null = null;

  COMPLETE_BRACKET_TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_BRACKET_TAG_REGEX.exec(input)) !== null) {
    const rawTag = match[1] ?? '';
    const sfxMatch = /^sfx\s*:\s*(.+)$/i.exec(rawTag.trim());
    if (sfxMatch) {
      if (detectedSfx === null) {
        detectedSfx = normalizeSoundEffectId(sfxMatch[1]);
      }
      continue;
    }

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

  return { emotion, gesture, sfx: detectedSfx, cleanText };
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

function normalizeForHeuristic(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Infere uma emoção natural em pt-BR quando o LLM não emitiu nenhuma etiqueta `[...]`
 * (por exemplo, modelos menores ou prompts customizados curtos).
 * Conservadora para não forçar emoção artificial em frases realmente neutras.
 */
export function inferEmotionFromText(cleanText: string): FixedEmotion {
  const trimmed = cleanText.trim();
  if (!trimmed) return 'neutral';
  const norm = normalizeForHeuristic(trimmed);

  if (
    /[!?]{2,}/.test(trimmed) ||
    /\b(uau|caramba|nossa|serio mesmo|mentira|chocad[oa]|espantad[oa]|o que\?|que loucura|meu deus|inacreditavel|surpres[oa])\b/.test(
      norm,
    )
  ) {
    return 'surprised';
  }

  if (
    /\b(que pena|desculp[ae]|sinto muito|triste|chatead[oa]|poxa|infelizmente|lamento|saudade|chorar|chorando)\b/.test(
      norm,
    )
  ) {
    return 'sad';
  }

  if (
    /\b(absurdo|que raiva|irritad[oa]|que odio|para com isso|chega disso|inaceitavel|sem spam|que saco)\b/.test(
      norm,
    )
  ) {
    return 'angry';
  }

  if (
    /\b(haha+|hehe+|hihi+|kkk+|rsrs+|obrigad[oa]|valeu|parabens|que legal|adorei|amei|incrivel|maravilh[oa]|feliz|alegre|animad[oa]|show de bola|mandou bem|muito bom|otim[oa]|uhu+|ebaa+|boaa+|tmj|tamo junto|bem-vind[oa]|bem vind[oa])\b/.test(
      norm,
    ) ||
    /(?:😄|😁|😊|🥳|🎉|❤️|💖|✨)/.test(trimmed)
  ) {
    return 'happy';
  }

  return 'neutral';
}

/**
 * Infere um gesto sutil e natural quando o LLM não emitiu etiqueta de gesto explícita.
 */
export function inferGestureFromText(cleanText: string): FixedGesture {
  const trimmed = cleanText.trim();
  if (!trimmed) return 'none';
  const norm = normalizeForHeuristic(trimmed);

  if (
    /^(oi|ola|salve|eae|e ai|fala|bom dia|boa tarde|boa noite)\b/.test(norm) ||
    /\b(tchau|ate mais|ate logo|flw|falou|bem-vind[oa]|bem vind[oa])\b/.test(norm)
  ) {
    return 'wave';
  }

  if (
    /\b(conseguimos|vitoria|campeao|gg|uhu+|ebaa+|boaa+|parabens|mandamos bem|arrasa[rm]?|ganhamos)\b/.test(
      norm,
    )
  ) {
    return 'cheer';
  }

  if (
    /\b(de jeito nenhum|nem pensar|nunca na vida|jamais|nao concordo|nada disso)\b/.test(
      norm,
    )
  ) {
    return 'shake';
  }

  if (
    /^(sim|exato|exatamente|com certeza|concordo|pode deixar|beleza|fechado|claro)\b/.test(
      norm,
    )
  ) {
    return 'nod';
  }

  if (
    /\b(sei la|nao sei|tanto faz|quem sabe|fazer o que)\b/.test(norm)
  ) {
    return 'shrug';
  }

  if (
    /\b(ops|esqueci|que vergonha|sem graca|eita|vacilei)\b/.test(norm)
  ) {
    return 'scratch_head';
  }

  if (
    /\b(deixa eu pensar|pensando bem|interessante|faz sentido pensar|hmmm+)\b/.test(
      norm,
    )
  ) {
    return 'think_chin';
  }

  if (
    /\b(ouviu isso|tem alguem ai|olha atras|o que foi isso|ali atras)\b/.test(
      norm,
    )
  ) {
    return 'look_back';
  }

  if (
    /\b(que sono|cansad[oa]|espreguic|alongar|preciso descansar)\b/.test(norm)
  ) {
    return 'stretch';
  }

  if (
    /\b(sera\?|hm+|hmm+|curioso|estranho|como assim|por que sera)\b/.test(norm)
  ) {
    return 'tilt';
  }

  return 'none';
}

/**
 * Extrai emoção, gesto e SFX da resposta. Quando o LLM omitiu a etiqueta de emoção
 * ou de gesto (ex.: prompt customizado sem instruções extras ou modelo que esqueceu a tag),
 * aplica inferência heurística leve em pt-BR para manter o avatar vivo e expressivo.
 */
export function resolveSpeechEmotionAndGesture(
  rawText: string,
  fallbackEmotion?: string,
  fallbackGesture?: string,
): {
  emotion: FixedEmotion;
  gesture: FixedGesture;
  sfx: SoundEffectId | null;
  cleanText: string;
  hasExplicitEmotionTag: boolean;
  hasExplicitGestureTag: boolean;
} {
  const input = typeof rawText === 'string' ? rawText : '';
  let hasExplicitEmotionTag = false;
  let hasExplicitGestureTag = false;

  COMPLETE_BRACKET_TAG_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_BRACKET_TAG_REGEX.exec(input)) !== null) {
    const rawTag = match[1] ?? '';
    if (/^sfx\s*:/i.test(rawTag.trim())) {
      continue;
    }
    if (isKnownEmotionAlias(rawTag)) {
      hasExplicitEmotionTag = true;
    } else if (isKnownGestureAlias(rawTag)) {
      hasExplicitGestureTag = true;
    }
  }
  COMPLETE_BRACKET_TAG_REGEX.lastIndex = 0;

  const parsed = extractEmotionAndGesture(
    input,
    fallbackEmotion,
    fallbackGesture,
  );

  const emotion =
    hasExplicitEmotionTag || fallbackEmotion
      ? parsed.emotion
      : inferEmotionFromText(parsed.cleanText);

  const gesture =
    hasExplicitGestureTag || fallbackGesture
      ? parsed.gesture
      : inferGestureFromText(parsed.cleanText);

  return {
    emotion,
    gesture,
    sfx: parsed.sfx,
    cleanText: parsed.cleanText,
    hasExplicitEmotionTag,
    hasExplicitGestureTag,
  };
}

/**
 * Instrução de etiqueta de emoção e gesto opcional gerada automaticamente a partir de
 * FIXED_EMOTIONS e PLAYABLE_GESTURES (na mesma chamada ao LLM, sem custo extra).
 * Adicionada sempre pelo app no system prompt — nunca depende do campo "Instruções extras".
 */
export function buildEmotionTagSystemPromptInstruction(options?: {
  soundboardEnabled?: boolean;
}): string {
  const emotionTagList = FIXED_EMOTIONS.map((e) => `[${e}]`).join(', ');
  const gestureTagList = PLAYABLE_GESTURES.map((g) => `[${g}]`).join(', ');
  const lines = [
    'Regras de emoção e gesto do avatar VRM (sempre ativas, independentemente da descrição do personagem):',
    `- Comece TODA resposta com exatamente uma etiqueta de emoção desta lista fixa: ${emotionTagList}.`,
    '- Varie a emoção conforme o tom real da sua fala (não use [neutral] quando estiver feliz, surpresa, triste ou brava).',
    `- Quando combinar naturalmente com a fala, inclua logo em seguida uma etiqueta de gesto desta lista fixa: ${gestureTagList} (cumprimentar/despedir = [wave], concordar = [nod], dúvida = [tilt], negar = [shake], comemorar = [cheer], sem graça/esqueceu = [scratch_head], olhar atrás/surpresa ao redor = [look_back], tanto faz/não sabe = [shrug], cansaço/alongar = [stretch], refletir = [think_chin], confiante = [hand_on_hip]).`,
    '- Exemplos de formato: "[happy][wave] Oi pessoal, bora jogar!", "[surprised][look_back] Caramba, ouviu isso?!", "[neutral][shrug] Sei lá, vamos testar!", "[sad] Poxa, que pena..."',
    '- Se nenhum gesto fizer sentido, use apenas a etiqueta de emoção (ex.: [neutral] ...).',
  ];
  if (options?.soundboardEnabled) {
    const sfxTagList = SOUND_EFFECT_IDS.map((s) => `[sfx:${s}]`).join(', ');
    lines.push(
      `- Opcionalmente, em momentos marcantes ou engraçados (use com moderação), você pode incluir uma etiqueta de efeito sonoro desta lista fixa: ${sfxTagList}.`,
    );
  }
  lines.push(
    '- Use apenas etiquetas dessas listas fixas, apenas no início da resposta, não invente outras etiquetas e nunca explique nem leia as etiquetas.',
  );
  return lines.join('\n');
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
