import { normalizeViewerLogin, type MemoryItem } from './memorySafety';

const STOP_WORDS = new Set([
  'a', 'o', 'e', 'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
  'um', 'uma', 'para', 'por', 'com', 'sem', 'que', 'se', 'eu', 'voce', 'vc',
  'ele', 'ela', 'eles', 'elas', 'nos', 'mas', 'ou', 'como', 'mais', 'muito',
  'isso', 'isto', 'aqui', 'ali', 'la', 'ja', 'nao', 'sim', 'oi', 'ola', 'tudo',
  'bem', 'bom', 'boa', 'dia', 'noite', 'tarde', 'pra', 'pro', 'ta', 'to', 'vai',
  'foi', 'ser', 'ter', 'esta', 'estao', 'tem', 'the', 'and', 'for', 'with', 'you',
]);

function normalizePtBr(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lightweight pt-BR stemmer for offline BM25 matching.
 */
export function stemPtBrToken(token: string): string {
  if (token.length <= 4) return token;
  const suffixes = ['mente', 'ando', 'endo', 'indo', 'oes', 'eis', 'ais', 'es', 's'];
  for (const suffix of suffixes) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 3) {
      return token.slice(0, token.length - suffix.length);
    }
  }
  return token;
}

export function tokenizePtBrStemmed(text: string): string[] {
  const normalized = normalizePtBr(text);
  if (!normalized) return [];
  const result: string[] = [];
  for (const raw of normalized.split(' ')) {
    if (raw.length < 3 || STOP_WORDS.has(raw)) continue;
    result.push(stemPtBrToken(raw));
  }
  return result;
}

function buildCharTrigrams(text: string): Map<string, number> {
  const clean = normalizePtBr(text).replace(/\s+/g, ' ');
  const map = new Map<string, number>();
  if (clean.length < 3) {
    if (clean) map.set(clean, 1);
    return map;
  }
  for (let i = 0; i <= clean.length - 3; i += 1) {
    const tri = clean.slice(i, i + 3);
    map.set(tri, (map.get(tri) ?? 0) + 1);
  }
  return map;
}

export function charTrigramCosineSimilarity(a: string, b: string): number {
  const vecA = buildCharTrigrams(a);
  const vecB = buildCharTrigrams(b);
  if (vecA.size === 0 || vecB.size === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [tri, countA] of vecA) {
    normA += countA * countA;
    const countB = vecB.get(tri);
    if (countB) {
      dot += countA * countB;
    }
  }
  for (const countB of vecB.values()) {
    normB += countB * countB;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface HybridMemorySearchOptions {
  currentViewerLogin?: string;
  corpus?: readonly MemoryItem[];
  nowMs?: number;
}

interface PrecomputedCorpusStats {
  N: number;
  avgDocLen: number;
  dfMap: Map<string, number>;
  docTokensByItem: Map<MemoryItem, string[]>;
}

function buildCorpusStats(
  docs: readonly MemoryItem[],
): PrecomputedCorpusStats {
  const N = Math.max(1, docs.length);
  const dfMap = new Map<string, number>();
  const docTokensByItem = new Map<MemoryItem, string[]>();
  let totalLen = 0;

  for (const doc of docs) {
    const tokens = tokenizePtBrStemmed(doc.text);
    docTokensByItem.set(doc, tokens);
    totalLen += Math.max(1, tokens.length);
    const seen = new Set(tokens);
    for (const token of seen) {
      dfMap.set(token, (dfMap.get(token) ?? 0) + 1);
    }
  }

  return {
    N,
    avgDocLen: totalLen / N,
    dfMap,
    docTokensByItem,
  };
}

function scoreWithPrecomputedCorpus(
  memory: MemoryItem,
  query: string,
  queryTokens: readonly string[],
  rawQueryWords: ReadonlySet<string>,
  normalizedViewer: string,
  nowMs: number,
  stats: PrecomputedCorpusStats | null,
): number {
  const itemViewer = normalizeViewerLogin(memory.viewerLogin);

  let score = 0;

  // 1. Viewer / type baseline
  if (memory.type === 'viewer') {
    if (normalizedViewer && itemViewer === normalizedViewer) {
      score += 100;
    } else if (itemViewer && rawQueryWords.has(itemViewer)) {
      score += 35;
    } else {
      score -= 20;
    }
  } else if (memory.type === 'streamer') {
    score += 15;
  } else {
    score += 10;
  }

  // 2. BM25 over stemmed pt-BR tokens
  if (queryTokens.length > 0 && stats) {
    const docTokens =
      stats.docTokensByItem.get(memory) ?? tokenizePtBrStemmed(memory.text);
    const docLen = Math.max(1, docTokens.length);

    const tfMap = new Map<string, number>();
    for (const token of docTokens) {
      tfMap.set(token, (tfMap.get(token) ?? 0) + 1);
    }

    const k1 = 1.2;
    const b = 0.75;
    let bm25 = 0;
    const uniqueQueryTokens = new Set(queryTokens);

    for (const qToken of uniqueQueryTokens) {
      const tf = tfMap.get(qToken) ?? 0;
      if (tf === 0) continue;
      const df = stats.dfMap.get(qToken) ?? 0;
      const idf = Math.log(1 + (stats.N - df + 0.5) / (df + 0.5));
      const denom =
        tf + k1 * (1 - b + b * (docLen / Math.max(1, stats.avgDocLen)));
      bm25 += idf * ((tf * (k1 + 1)) / denom);
    }

    score += bm25 * 22;

    // 3. Char-trigram cosine similarity (typos / nicknames / morphological variants)
    const trigramSim = charTrigramCosineSimilarity(memory.text, query);
    if (trigramSim > 0.08) {
      score += trigramSim * 28;
    }
  }

  // 4. Mild recency boost (up to +4 points for recent memories)
  const ageDays = Math.max(0, (nowMs - memory.updatedAt) / (1000 * 60 * 60 * 24));
  const recencyBoost = 4 / (1 + ageDays / 7);
  score += recencyBoost;

  return score;
}

/**
 * Ranks a list of memories against a query in O(N * |Q|) by precomputing
 * tokenized documents, average document length, and document frequencies once.
 */
export function rankMemoriesHybrid(
  memories: readonly MemoryItem[],
  query: string,
  options: Omit<HybridMemorySearchOptions, 'corpus'> = {},
): Array<{ item: MemoryItem; score: number }> {
  if (memories.length === 0) return [];
  const { currentViewerLogin, nowMs = Date.now() } = options;
  const normalizedViewer = normalizeViewerLogin(currentViewerLogin);
  const queryTokens = tokenizePtBrStemmed(query);
  const rawQueryWords = new Set(normalizePtBr(query).split(' ').filter(Boolean));
  const stats = queryTokens.length > 0 ? buildCorpusStats(memories) : null;

  return memories.map((item) => ({
    item,
    score: scoreWithPrecomputedCorpus(
      item,
      query,
      queryTokens,
      rawQueryWords,
      normalizedViewer,
      nowMs,
      stats,
    ),
  }));
}

/**
 * Computes a hybrid relevance score for a memory against a query:
 * - BM25 over normalized + pt-BR stemmed tokens
 * - Char-trigram cosine similarity (handles inflections, nicknames, and chat typos offline)
 * - Strong boost for the active viewer (`currentViewerLogin`) and mild recency boost
 */
export function scoreMemoryHybridRelevance(
  memory: MemoryItem,
  query: string,
  options: HybridMemorySearchOptions = {},
): number {
  const { currentViewerLogin, corpus, nowMs = Date.now() } = options;
  const normalizedViewer = normalizeViewerLogin(currentViewerLogin);
  const queryTokens = tokenizePtBrStemmed(query);
  const rawQueryWords = new Set(normalizePtBr(query).split(' ').filter(Boolean));
  const docs = corpus && corpus.length > 0 ? corpus : [memory];
  const stats = queryTokens.length > 0 ? buildCorpusStats(docs) : null;

  return scoreWithPrecomputedCorpus(
    memory,
    query,
    queryTokens,
    rawQueryWords,
    normalizedViewer,
    nowMs,
    stats,
  );
}
