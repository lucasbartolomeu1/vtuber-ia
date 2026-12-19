import { describe, expect, it } from 'vitest';
import { stripEmotionTags } from './emotionParser';
import { createStreamingSentenceBuffer } from './streamingSentenceBuffer';

describe('createStreamingSentenceBuffer', () => {
  it('emits sentences incrementally as partial tokens arrive', () => {
    const buffer = createStreamingSentenceBuffer();

    expect(buffer.pushPartial('Oi')).toEqual([]);
    expect(buffer.pushPartial('Oi pessoal!')).toEqual([]);
    expect(buffer.pushPartial('Oi pessoal! ')).toEqual(['Oi pessoal!']);
    expect(buffer.pushPartial('Oi pessoal! Tudo bem')).toEqual([]);
    expect(buffer.pushPartial('Oi pessoal! Tudo bem? Agora')).toEqual([
      'Tudo bem?',
    ]);
    expect(buffer.pushPartial('Oi pessoal! Tudo bem? Agora vamos jogar.')).toEqual([]);
    expect(buffer.flush()).toEqual(['Agora vamos jogar.']);
    expect(buffer.flush()).toEqual([]);
  });

  it('respects pt-BR abbreviations, decimals, and ellipsis', () => {
    const buffer = createStreamingSentenceBuffer();

    expect(buffer.pushPartial('O Sr. ')).toEqual([]);
    expect(buffer.pushPartial('O Sr. Silva comprou 3.14 kg de café... ')).toEqual([
      'O Sr. Silva comprou 3.14 kg de café...',
    ]);
    expect(buffer.pushPartial('O Sr. Silva comprou 3.14 kg de café... Que legal!')).toEqual([]);
    expect(buffer.flush()).toEqual(['Que legal!']);
  });

  it('handles Dr., etc. and newlines cleanly', () => {
    const buffer = createStreamingSentenceBuffer();

    expect(buffer.pushPartial('Falei com o Dr. ')).toEqual([]);
    expect(buffer.pushPartial('Falei com o Dr. João sobre jogos, etc. ')).toEqual([]);
    expect(buffer.pushPartial('Falei com o Dr. João sobre jogos, etc. e gostei.\n')).toEqual([
      'Falei com o Dr. João sobre jogos, etc. e gostei.',
    ]);
    expect(buffer.flush()).toEqual([]);
  });

  it('resets cleanly between responses', () => {
    const buffer = createStreamingSentenceBuffer();
    buffer.pushPartial('Primeira frase. ');
    buffer.reset();
    expect(buffer.pushPartial('Nova resposta! ')).toEqual(['Nova resposta!']);
    expect(buffer.flush()).toEqual([]);
  });

  it('never drops the first sentence when fed cumulative deltas with emotion tags and trailing whitespace', () => {
    const buffer = createStreamingSentenceBuffer();
    const deltas = [
      '[happy]',
      '[wave] ',
      'Olá',
      ' pessoal',
      '! ',
      'Tudo',
      ' bem',
      ' por',
      ' aí?',
    ];

    let accumulated = '';
    const emitted: string[] = [];
    for (const delta of deltas) {
      accumulated += delta;
      const clean = stripEmotionTags(accumulated);
      const trailingWs = /\s$/.exec(accumulated)?.[0] ?? '';
      const forBuffer =
        trailingWs && clean && !/\s$/.test(clean) ? `${clean}${trailingWs}` : clean;
      emitted.push(...buffer.pushPartial(forBuffer));
    }

    // First sentence must have been emitted intact BEFORE flush
    expect(emitted).toEqual(['Olá pessoal!']);

    const finalClean = stripEmotionTags(accumulated);
    emitted.push(...buffer.flush(finalClean));
    expect(emitted).toEqual(['Olá pessoal!', 'Tudo bem por aí?']);
  });
});
