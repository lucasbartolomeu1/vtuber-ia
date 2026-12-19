import { describe, expect, it } from 'vitest';
import { splitIntoSentences } from './sentenceSplitter';

describe('splitIntoSentences', () => {
  it('splits Portuguese sentences in order', () => {
    expect(
      splitIntoSentences('Oi pessoal! Tudo bem com vocês? Vamos começar a live.'),
    ).toEqual(['Oi pessoal!', 'Tudo bem com vocês?', 'Vamos começar a live.']);
  });

  it('keeps decimals and abbreviations intact', () => {
    expect(
      splitIntoSentences('O Sr. Silva testou a versão 1.5 hoje. Ficou ótimo!'),
    ).toEqual(['O Sr. Silva testou a versão 1.5 hoje.', 'Ficou ótimo!']);
  });

  it('handles ellipsis and line breaks', () => {
    expect(splitIntoSentences('Espera aí...\nAgora sim!')).toEqual([
      'Espera aí...',
      'Agora sim!',
    ]);
  });

  it('returns empty array for blank text', () => {
    expect(splitIntoSentences('   \n  ')).toEqual([]);
  });
});
