import type { BondSnapshot } from '@aituber-onair/kizuna';

export type BondSource = 'form' | 'youtube' | 'twitch';

export interface BondIdentity {
  userId: string;
  displayName: string;
  source: BondSource;
  isOwner: boolean;
}

export interface BondToast {
  id: number;
  userId: string;
  displayName: string;
  pointsAdded: number;
  previousIntimacy: number;
  nextIntimacy: number;
  previousStage: string;
  nextStage: string;
  leveledUp: boolean;
  newLevel?: number;
}

export function createBondIdentity(
  source: BondSource,
  displayName: string,
): BondIdentity {
  const normalizedName = displayName.trim() || 'Viewer anônimo';
  return {
    userId: source === 'form' ? 'form:owner' : `${source}:${normalizedName}`,
    displayName: source === 'form' ? 'Você' : normalizedName,
    source,
    isOwner: source === 'form',
  };
}

export function buildBondAwareSystemPrompt(
  basePrompt: string,
  bondContext: string,
): string {
  return bondContext
    ? `${basePrompt}\n\nRelacionamento atual com o viewer:\n${bondContext}`
    : basePrompt;
}

export function getBondContextDisplayName(source: BondSource): string {
  if (source === 'form') return 'Você';
  return source === 'youtube' ? 'Viewer do YouTube' : 'Viewer da Twitch';
}

export function formatBondStage(stage: string): string {
  const labels: Record<string, string> = {
    stranger: 'Recém-chegado',
    acquaintance: 'Conhecido',
    regular: 'Frequente',
    companion: 'Parceiro',
  };
  return labels[stage] ?? stage;
}

export function formatBondContextPtBr(
  snapshot: Pick<BondSnapshot, 'stage' | 'level' | 'points' | 'warmth'> | null,
  source: BondSource,
): string {
  if (!snapshot) return '';
  const viewerLabel = getBondContextDisplayName(source);
  const stageLabel = formatBondStage(snapshot.stage);
  const parts = [
    `- Interlocutor: ${viewerLabel}`,
    `- Estágio de afinidade: ${stageLabel} (nível ${snapshot.level}, ${Math.round(snapshot.points)} pts)`,
  ];
  if (typeof snapshot.warmth === 'number' && Number.isFinite(snapshot.warmth)) {
    const warmthPct = Math.round(Math.min(100, Math.max(0, snapshot.warmth * 100)));
    parts.push(`- Proximidade recente: ${warmthPct}%`);
  }
  return parts.join('\n');
}
