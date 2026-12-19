import { describe, expect, it } from 'vitest';
import type { MemoryItem } from './memorySafety';
import {
  charTrigramCosineSimilarity,
  rankMemoriesHybrid,
  scoreMemoryHybridRelevance,
  stemPtBrToken,
} from './memorySearch';

function makeMemory(overrides: Partial<MemoryItem>): MemoryItem {
  return {
    id: overrides.id ?? 'm1',
    personalityId: 'amigavel',
    type: 'moment',
    text: 'Texto de teste',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    source: 'manual',
    ...overrides,
  };
}

describe('memorySearch', () => {
  it('stems common pt-BR suffixes', () => {
    expect(stemPtBrToken('jogando')).toBe('jog');
    expect(stemPtBrToken('correndo')).toBe('corr');
    expect(stemPtBrToken('rapidamente')).toBe('rapida');
    expect(stemPtBrToken('dragoes')).toBe('drag');
  });

  it('captures typos and inflections via char-trigram cosine similarity', () => {
    const simExact = charTrigramCosineSimilarity('Hollow Knight', 'Hollow Knight');
    const simTypo = charTrigramCosineSimilarity('Hollow Knight', 'Holow Knigt');
    const simUnrelated = charTrigramCosineSimilarity('Hollow Knight', 'receita de bolo');

    expect(simExact).toBeCloseTo(1, 3);
    expect(simTypo).toBeGreaterThan(0.45);
    expect(simUnrelated).toBeLessThan(0.15);
  });

  it('ranks active viewer memories highest and penalizes unrelated viewers', () => {
    const activeViewerMem = makeMemory({
      id: 'v1',
      type: 'viewer',
      viewerLogin: 'joao_br',
      text: 'Gosta de jogos de terror',
    });
    const otherViewerMem = makeMemory({
      id: 'v2',
      type: 'viewer',
      viewerLogin: 'maria_99',
      text: 'Prefere jogos de corrida',
    });

    const corpus = [activeViewerMem, otherViewerMem];
    const scoreActive = scoreMemoryHybridRelevance(activeViewerMem, 'oi tudo bem', {
      currentViewerLogin: 'joao_br',
      corpus,
    });
    const scoreOther = scoreMemoryHybridRelevance(otherViewerMem, 'oi tudo bem', {
      currentViewerLogin: 'joao_br',
      corpus,
    });

    expect(scoreActive).toBeGreaterThan(80);
    expect(scoreOther).toBeLessThan(0);
  });

  it('matches inflected pt-BR words and typos using BM25 + trigrams', () => {
    const memGame = makeMemory({
      id: 'g1',
      type: 'streamer',
      text: 'Adora jogar Hollow Knight nos finais de semana',
    });
    const memFood = makeMemory({
      id: 'f1',
      type: 'streamer',
      text: 'Sempre toma café gelado antes da live',
    });
    const corpus = [memGame, memFood];

    const scoreGame = scoreMemoryHybridRelevance(
      memGame,
      'voce esta jogando Holow Knigt hoje?',
      { corpus },
    );
    const scoreFood = scoreMemoryHybridRelevance(
      memFood,
      'voce esta jogando Holow Knigt hoje?',
      { corpus },
    );

    expect(scoreGame).toBeGreaterThan(scoreFood);
  });

  it('rankMemoriesHybrid produces identical scores to scoreMemoryHybridRelevance', () => {
    const memGame = makeMemory({
      id: 'g1',
      type: 'streamer',
      text: 'Adora jogar Hollow Knight nos finais de semana',
    });
    const memFood = makeMemory({
      id: 'f1',
      type: 'streamer',
      text: 'Sempre toma café gelado antes da live',
    });
    const corpus = [memGame, memFood];
    const query = 'voce esta jogando Holow Knigt hoje?';
    const nowMs = 1_700_050_000_000;

    const ranked = rankMemoriesHybrid(corpus, query, { nowMs });
    for (const entry of ranked) {
      expect(entry.score).toBeCloseTo(
        scoreMemoryHybridRelevance(entry.item, query, { corpus, nowMs }),
        8,
      );
    }
  });
});
