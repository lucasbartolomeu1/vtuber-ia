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

/**
 * Splits a response into natural sentences for sequential TTS synthesis.
 * Preserves decimals (e.g. 1.5), ellipsis (...), and common Portuguese abbreviations.
 */
export function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const sentences: string[] = [];
  let buffer = '';

  const flush = () => {
    const trimmed = buffer.trim();
    if (trimmed) {
      sentences.push(trimmed);
    }
    buffer = '';
  };

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1] ?? '';

    if (ch === '\n') {
      flush();
      continue;
    }

    buffer += ch;

    const isEndPunctuation =
      ch === '.' || ch === '!' || ch === '?' || ch === '…' || ch === '。' || ch === '！' || ch === '？';
    if (!isEndPunctuation) {
      continue;
    }

    // Consume repeated punctuation like "..." or "?!"
    while (
      i + 1 < normalized.length &&
      (normalized[i + 1] === '.' ||
        normalized[i + 1] === '!' ||
        normalized[i + 1] === '?' ||
        normalized[i + 1] === '…')
    ) {
      i += 1;
      buffer += normalized[i];
    }

    // Consume closing quotes/parentheses right after punctuation
    while (
      i + 1 < normalized.length &&
      (normalized[i + 1] === '"' ||
        normalized[i + 1] === "'" ||
        normalized[i + 1] === ')' ||
        normalized[i + 1] === '”' ||
        normalized[i + 1] === '»')
    ) {
      i += 1;
      buffer += normalized[i];
    }

    const after = normalized[i + 1] ?? '';

    // Avoid splitting inside numbers like 3.14
    if (ch === '.' && /\d/.test(next)) {
      continue;
    }

    // Avoid splitting on common Portuguese abbreviations like "Sr. Silva"
    if (ch === '.' && buffer.endsWith('.')) {
      const wordMatch = buffer.slice(0, -1).match(/([A-Za-zÀ-ÿ]+)$/);
      if (wordMatch && ABBREVIATIONS.has(wordMatch[1].toLowerCase())) {
        continue;
      }
    }

    // Split if followed by whitespace, newline, or end of string
    if (!after || /\s/.test(after) || ch === '。' || ch === '！' || ch === '？') {
      flush();
    }
  }

  flush();
  return sentences;
}
