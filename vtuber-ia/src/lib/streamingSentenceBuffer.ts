import { splitIntoSentences } from './sentenceSplitter';

export interface StreamingSentenceBuffer {
  /**
   * Feeds the latest cumulative clean text from LLM streaming (`onPartial`)
   * and returns any newly completed sentences ready for TTS.
   */
  pushPartial: (fullText: string) => string[];
  /**
   * Flushes any remaining buffered text at the end of the LLM stream.
   * Accepts an optional final full clean text in case the last tokens did not pass through `onPartial`.
   */
  flush: (finalText?: string) => string[];
  /**
   * Resets internal state.
   */
  reset: () => void;
}

const ABBREVIATIONS = new Set([
  'sr',
  'sra',
  'srta',
  'dr',
  'dra',
  'prof',
  'profa',
  'etc',
  'ex',
  'obs',
  'vs',
  'vol',
  'pág',
  'pag',
]);

function endsWithAbbreviation(text: string): boolean {
  const trimmed = text.trimEnd();
  if (!trimmed.endsWith('.')) return false;
  const match = trimmed.slice(0, -1).match(/([A-Za-zÀ-ÿ]+)$/);
  return Boolean(match && ABBREVIATIONS.has(match[1].toLowerCase()));
}

function endsWithSentenceBoundaryAndSpace(text: string): boolean {
  if (!text) return false;
  if (text.endsWith('\n')) {
    return text.trim().length > 0;
  }
  const match = text.match(/([.!?…。！？])(["')”»]*)\s+$/);
  if (!match) return false;
  const withoutTrailingSpace = text.trimEnd();
  if (endsWithAbbreviation(withoutTrailingSpace)) {
    return false;
  }
  return true;
}

/**
 * Incrementally extracts complete pt-BR sentences from cumulative streaming text (`onPartial`).
 * Reuses `splitIntoSentences` rules so decimals (3.14), ellipsis (...), and abbreviations (Sr., Dr., etc.)
 * are never split prematurely.
 */
export function createStreamingSentenceBuffer(): StreamingSentenceBuffer {
  let emittedCount = 0;
  let lastNormalized = '';

  return {
    pushPartial(fullText: string): string[] {
      const normalized = fullText.replace(/\r\n/g, '\n');
      lastNormalized = normalized;
      const trimmed = normalized.trim();
      if (!trimmed) return [];

      const sentences = splitIntoSentences(trimmed);
      if (sentences.length === 0) return [];

      // If the text clearly ends with a sentence boundary + whitespace/newline,
      // all sentences produced so far are complete; otherwise keep the last one pending
      // because more characters (like "...", decimals, or continuation) may still arrive.
      const completeCount = endsWithSentenceBoundaryAndSpace(normalized)
        ? sentences.length
        : Math.max(0, sentences.length - 1);

      if (completeCount <= emittedCount) {
        return [];
      }

      const newlyCompleted = sentences.slice(emittedCount, completeCount);
      emittedCount = completeCount;
      return newlyCompleted;
    },

    flush(finalText?: string): string[] {
      const source =
        typeof finalText === 'string'
          ? finalText.replace(/\r\n/g, '\n')
          : lastNormalized;
      const trimmed = source.trim();
      if (!trimmed) {
        emittedCount = 0;
        lastNormalized = '';
        return [];
      }
      const sentences = splitIntoSentences(trimmed);
      const remaining = sentences.slice(emittedCount);
      emittedCount = sentences.length;
      lastNormalized = '';
      return remaining;
    },

    reset(): void {
      emittedCount = 0;
      lastNormalized = '';
    },
  };
}
