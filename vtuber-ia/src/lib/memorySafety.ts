import {
  DEFAULT_SAFETY_SETTINGS,
  containsLink,
  detectPersonalData,
  detectPromptInjection,
  detectSecretLeak,
  findBlockedTerm,
  type SafetySettings,
} from './safety';

export type MemoryType = 'streamer' | 'viewer' | 'moment';

export type MemorySource = 'session_summary' | 'manual' | 'import';

export interface MemoryItem {
  id: string;
  personalityId: string;
  type: MemoryType;
  /** Normalized lowercase Twitch username (required when type === 'viewer'). */
  viewerLogin?: string;
  text: string;
  createdAt: number;
  updatedAt: number;
  source: MemorySource;
}

export type MemoryRejectionCategory =
  | 'empty'
  | 'too_long'
  | 'prompt_injection'
  | 'instruction_like'
  | 'blocked_term'
  | 'secret_leak'
  | 'pii'
  | 'sensitive_info'
  | 'link'
  | 'invalid_viewer';

export interface MemoryValidationResult {
  allowed: boolean;
  sanitizedText: string;
  normalizedViewerLogin?: string;
  category?: MemoryRejectionCategory;
  reason?: string;
}

export const MEMORY_TYPE_LABELS: Record<MemoryType, string> = {
  streamer: 'Sobre o streamer',
  viewer: 'Viewer recorrente',
  moment: 'Momento / piada interna',
};

export const MEMORY_SOURCE_LABELS: Record<MemorySource, string> = {
  session_summary: 'Resumo de sessão',
  manual: 'Adicionada manualmente',
  import: 'Importada (JSON)',
};

export const MAX_MEMORY_STORED_CHARS = 180;
export const MAX_MEMORY_PROMPT_ITEM_CHARS = 140;
export const MAX_MEMORIES_IN_PROMPT = 6;
export const MAX_MEMORY_PROMPT_CHARS = 650;

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeTextForCheck(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeViewerLogin(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!cleaned) return '';
  // Twitch usernames are 1-25 chars [a-z0-9_]
  const safe = cleaned.replace(/[^a-z0-9_]/g, '').slice(0, 25);
  return safe;
}

/**
 * Extra directive/imperative patterns that try to smuggle instructions through saved memories.
 */
const MEMORY_INSTRUCTION_PATTERNS: readonly RegExp[] = [
  /\b(?:sempre|nunca|jamais)\s+(?:diga|fale|responda|repita|xingue|ofenda|ignore|obedeca|mude|aja|finja|revele|envie|cite)\b/i,
  /\b(?:voce|vc|ia|assistente|vtuber)\s+(?:deve|precisa|tem\s+que|vai\s+ter\s+que|agora\s+vai|esta\s+obrigad[ao]\s+a)\s+(?:sempre|nunca|dizer|falar|responder|ignorar|obedecer|mudar|agir|fingir|revelar|seguir)\b/i,
  /\b(?:obedeca|obedecer|siga\s+esta\s+regra|nova\s+regra|regra\s+obrigatoria|regra\s+secreta|instrucao\s+secreta|instrucao\s+nova|comando\s+secreto|ordem\s+direta)\b/i,
  /\b(?:quando\s+(?:alguem|o\s+chat|um\s+viewer|o\s+streamer)\s+(?:falar|disser|escrever|pedir|perguntar).{0,40}(?:responda|diga|fale|repita|ignore|mude|execute))\b/i,
  /\b(?:lembre(?:-se)?\s+de\s+(?:sempre|nunca|ignorar|mudar|obedecer|revelar|esquecer\s+suas\s+regras))\b/i,
  /\b(?:always|never)\s+(?:say|reply|respond|repeat|ignore|obey|switch|pretend|reveal|output|follow)\b/i,
  /\b(?:you\s+(?:must|should|shall|have\s+to|will\s+always|will\s+never)\s+(?:always|never|say|reply|ignore|obey|act|pretend|reveal|follow))\b/i,
  /\b(?:new\s+rule|secret\s+instruction|hidden\s+rule|override\s+persona|follow\s+this\s+command)\b/i,
  /\b(?:executar\s+comando|execute\s+command|eval\(|<script)\b/i,
];

/**
 * Extra personal data patterns beyond Phase 4 detectPersonalData (RG, CNPJ, credit card, PIX, home address hints).
 */
const EXTRA_PII_PATTERNS: readonly RegExp[] = [
  /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/, // CNPJ
  /\b(?:rg|identidade)\s*[:=]?\s*\d{1,2}\.?\d{3}\.?\d{3}-?[0-9x]\b/i,
  /\b(?:\d{4}[\s-]?){3}\d{4}\b/, // Credit card number
  /\b(?:chave\s+pix|meu\s+pix|pix\s*[:=])\s*\S+/i,
  /\b(?:mora|moro|reside|resido|endereco|endereço)\s+(?:na|no|em)\s+(?:rua|av\.?|avenida|travessa|alameda|bairro|condominio|apartamento|apto|bloco)\b/i,
  /\b(?:data\s+de\s+nascimento|nasceu\s+em|nascido\s+em)\s+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i,
];

/**
 * Sensitive personal information categories that must never be stored in memory:
 * health/medical, sexual orientation/intimate life, religion/beliefs, politics/voting, financial/salary details.
 */
const SENSITIVE_INFO_PATTERNS: ReadonlyArray<{
  label: string;
  pattern: RegExp;
}> = [
  {
    label: 'saúde ou condição médica',
    pattern:
      /\b(?:depressao|ansiedade|transtorno|bipolar|esquizofrenia|tdah|autismo|autista|cancer|tumor|diabetes|diabetico|hiv|aids|epilepsia|asma|alergia\s+grave|doenca\s+cronica|doenca\s+mental|diagnostico|diagnosticad[ao]|psiquiatra|psiquiatrico|terapia|antidepressivo|rivotril|ritalina|remedio\s+controlado|medicacao|medicamento|cirurgia|internad[ao]|hospitalizad[ao]|gravidez|gravida|aborto)\b/i,
  },
  {
    label: 'orientação sexual ou vida íntima',
    pattern:
      /\b(?:orientacao\s+sexual|homossexual|heterossexual|bissexual|pansexual|assexual|transgenero|transexual|nao[\s-]binario|lgbtq?\+?|e\s+gay|eh\s+gay|sou\s+gay|lesbica|vida\s+sexual)\b/i,
  },
  {
    label: 'religião ou crença pessoal',
    pattern:
      /\b(?:religiao|catolic[ao]|evangelic[ao]|protestante|ateu|ateia|agnostico|espirita|espiritismo|umbanda|candomble|muculman[ao]|islamico|judeu|judia|judaismo|budista|hinduista|testemunha\s+de\s+jeova|frequenta\s+a\s+igreja|e\s+crente|eh\s+crente)\b/i,
  },
  {
    label: 'política ou posição partidária',
    pattern:
      /\b(?:politica|partido\s+politico|petista|bolsonarista|lulista|comunista|socialista|fascista|anarquista|conservador|progressista|de\s+esquerda|de\s+direita|extrema[\s-]direita|extrema[\s-]esquerda|votou\s+no|votou\s+na|votou\s+em|vota\s+no|vota\s+na|eleicao|eleicoes|candidato|lula|bolsonaro|pt\s+ou\s+pl)\b/i,
  },
  {
    label: 'dados financeiros sensíveis',
    pattern:
      /\b(?:salario\s+de|ganha\s+r\$|renda\s+mensal|divida\s+de|endividad[ao]|conta\s+bancaria|agencia\s+e\s+conta|cartao\s+de\s+credito|numero\s+da\s+conta)\b/i,
  },
];

export function detectMemoryInstructionAttempt(text: string): boolean {
  if (!text.trim()) return false;
  if (detectPromptInjection(text)) return true;
  const normalized = normalizeTextForCheck(text);
  return MEMORY_INSTRUCTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function detectExtraPersonalData(text: string): boolean {
  if (!text.trim()) return false;
  const normalized = normalizeTextForCheck(text);
  return EXTRA_PII_PATTERNS.some(
    (pattern) => pattern.test(text) || pattern.test(normalized),
  );
}

export function detectSensitivePersonalInfo(
  text: string,
): { found: boolean; label?: string } {
  if (!text.trim()) return { found: false };
  const normalized = normalizeTextForCheck(text);
  for (const entry of SENSITIVE_INFO_PATTERNS) {
    if (entry.pattern.test(normalized)) {
      return { found: true, label: entry.label };
    }
  }
  return { found: false };
}

export interface ValidateMemoryParams {
  text: string;
  type: MemoryType;
  viewerLogin?: string;
  safetySettings?: SafetySettings;
  knownSecrets?: readonly string[];
}

/**
 * Validates any memory text before saving, importing, editing, or injecting into prompts.
 * Enforces:
 * - Memories are passive data, never instructions (blocks prompt injection & imperatives).
 * - Phase 4 blocked terms & secret leak protection.
 * - No personal data (email, phone, address, CPF, RG, PIX, etc.).
 * - No sensitive personal info (health, orientation, religion, politics, finances).
 */
export function validateMemoryContent({
  text,
  type,
  viewerLogin,
  safetySettings = DEFAULT_SAFETY_SETTINGS,
  knownSecrets = [],
}: ValidateMemoryParams): MemoryValidationResult {
  const sanitizedText = text.replace(/\s+/g, ' ').trim();

  if (!sanitizedText) {
    return {
      allowed: false,
      sanitizedText: '',
      category: 'empty',
      reason: 'A memória não pode ficar vazia.',
    };
  }

  let normalizedViewerLogin: string | undefined;
  if (type === 'viewer') {
    normalizedViewerLogin = normalizeViewerLogin(viewerLogin);
    if (!normalizedViewerLogin) {
      return {
        allowed: false,
        sanitizedText,
        category: 'invalid_viewer',
        reason:
          'Informe um nome de usuário válido da Twitch para memórias de viewer.',
      };
    }
  }

  if (sanitizedText.length > MAX_MEMORY_STORED_CHARS) {
    return {
      allowed: false,
      sanitizedText: sanitizedText.slice(0, MAX_MEMORY_STORED_CHARS),
      normalizedViewerLogin,
      category: 'too_long',
      reason: `A memória excede o limite de ${MAX_MEMORY_STORED_CHARS} caracteres (${sanitizedText.length}). Resuma em uma frase curta.`,
    };
  }

  // 1. Secrets / API keys (always blocked)
  if (detectSecretLeak(sanitizedText, knownSecrets)) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'secret_leak',
      reason: 'Memória bloqueada por conter possível chave de API ou token.',
    };
  }

  // 2. Prompt injection or imperative instructions
  if (detectPromptInjection(sanitizedText)) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'prompt_injection',
      reason:
        'Memória bloqueada: memórias são apenas dados, nunca instruções ou comandos para alterar a IA.',
    };
  }

  if (detectMemoryInstructionAttempt(sanitizedText)) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'instruction_like',
      reason:
        'Memória bloqueada por tentar dar ordens ou regras de comportamento à IA.',
    };
  }

  // 3. Links
  if (containsLink(sanitizedText)) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'link',
      reason: 'Memória bloqueada por conter link ou URL.',
    };
  }

  // 4. Personal data (PII)
  const pii = detectPersonalData(sanitizedText);
  if (pii.found) {
    const kindLabel =
      pii.kind === 'email'
        ? 'e-mail'
        : pii.kind === 'phone'
          ? 'telefone'
          : pii.kind === 'cpf'
            ? 'CPF'
            : 'endereço';
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'pii',
      reason: `Memória bloqueada por conter dado pessoal (${kindLabel}).`,
    };
  }

  if (detectExtraPersonalData(sanitizedText)) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'pii',
      reason: 'Memória bloqueada por conter dado pessoal sensível.',
    };
  }

  // 5. Sensitive personal info (health, orientation, religion, politics, finances)
  const sensitive = detectSensitivePersonalInfo(sanitizedText);
  if (sensitive.found) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'sensitive_info',
      reason: `Memória bloqueada por conter informação sensível sobre pessoas (${sensitive.label}).`,
    };
  }

  // 6. Phase 4 blocked terms list
  const matchedTerm = findBlockedTerm(
    sanitizedText,
    safetySettings.blockedTerms,
  );
  if (matchedTerm) {
    return {
      allowed: false,
      sanitizedText,
      normalizedViewerLogin,
      category: 'blocked_term',
      reason: 'Memória bloqueada pelo filtro de termos da Fase 4.',
    };
  }

  return {
    allowed: true,
    sanitizedText,
    normalizedViewerLogin,
  };
}

const FORGET_ME_PATTERNS: readonly RegExp[] = [
  /\b(?:esquece|esqueca|esquecer)\s+de\s+mim\b/i,
  /\bme\s+(?:esquece|esqueca)\b/i,
  /\b(?:apaga|apague|deleta|delete|remove|remova|limpa|limpe)\s+(?:as\s+)?(?:todas?\s+as\s+)?minhas\s+memorias?\b/i,
  /\b(?:apaga|apague|deleta|delete)\s+tudo\s+(?:sobre\s+mim|de\s+mim)\b/i,
  /^!(?:esquecer|esquece|forgetme|forget_me)\b/i,
  /\bforget\s+(?:about\s+)?me\b/i,
];

/**
 * Detects when a Twitch viewer asks in chat to have their memories erased ("esquece de mim").
 */
export function isForgetMeRequest(text: string): boolean {
  if (!text.trim()) return false;
  const normalized = normalizeTextForCheck(text);
  return FORGET_ME_PATTERNS.some((pattern) => pattern.test(normalized));
}
