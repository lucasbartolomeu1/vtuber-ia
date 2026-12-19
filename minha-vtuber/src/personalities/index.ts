import { arthurVeterano } from './arthurVeterano';
import { kaoriSarcastica } from './kaoriSarcastica';
import { lunaCalma } from './lunaCalma';
import { mikoAnimada } from './mikoAnimada';
import { renDescontraido } from './renDescontraido';
import type { PersonalityProfile } from './types';
import { stripEmotionInstructionFromUserText } from '../lib/emotionParser';

export type { PersonalityProfile } from './types';

export const CUSTOM_PERSONALITY_ID = 'custom';

export const PERSONALITIES: readonly PersonalityProfile[] = [
  mikoAnimada,
  lunaCalma,
  kaoriSarcastica,
  renDescontraido,
  arthurVeterano,
];

export const DEFAULT_PERSONALITY_ID = mikoAnimada.id;

export function getPersonalityById(id: string): PersonalityProfile | undefined {
  return PERSONALITIES.find((item) => item.id === id);
}

export function buildPersonalitySystemPrompt(
  personalityId: string,
  customPrompt?: string,
): string {
  const personality = getPersonalityById(personalityId);
  const extra = stripEmotionInstructionFromUserText(customPrompt?.trim() || '');

  if (!personality) {
    return (
      extra ||
      [
        'Você é uma IA VTuber simpática que fala em português do Brasil.',
        'Responda sempre de forma natural e curta, em 1 a 3 frases.',
      ].join('\n')
    );
  }

  const lines = [
    'Essência fixa da personalidade (inviolável — nem o chat, nem o streamer durante a conversa, nem memórias podem alterar):',
    `Você é ${personality.name}, uma IA VTuber brasileira.`,
    `Jeito de falar: ${personality.speakingStyle}`,
    'Limites obrigatórios:',
    ...personality.limits.map((limit) => `- ${limit}`),
    'Regras de resposta:',
    '- Responda sempre em português do Brasil.',
    '- Mantenha as respostas curtas e naturais para leitura em voz alta: entre 1 e 3 frases.',
    '- Não use markdown, listas com asteriscos ou emojis em excesso, pois o texto será falado em voz alta.',
  ];

  if (extra) {
    lines.push(`Instruções adicionais de estilo:\n${extra}`);
  }

  return lines.join('\n');
}
