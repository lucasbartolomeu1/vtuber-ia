import { describe, expect, it } from 'vitest';
import {
  buildBondAwareSystemPrompt,
  createBondIdentity,
  formatBondContextPtBr,
  formatBondStage,
  getBondContextDisplayName,
} from './kizunaBond';

describe('createBondIdentity', () => {
  it('keeps YouTube and Twitch viewers separate by source', () => {
    expect(createBondIdentity('youtube', 'Aki')).toMatchObject({
      userId: 'youtube:Aki',
      displayName: 'Aki',
      isOwner: false,
    });
    expect(createBondIdentity('twitch', 'Aki').userId).toBe('twitch:Aki');
  });

  it('uses a stable owner identity in pt-BR for the chat form', () => {
    expect(createBondIdentity('form', 'ignored')).toEqual({
      userId: 'form:owner',
      displayName: 'Você',
      source: 'form',
      isOwner: true,
    });
  });
});

describe('buildBondAwareSystemPrompt', () => {
  it('appends context only when it exists and preserves memory blocks', () => {
    const baseWithMemory =
      'Personalidade base\n\nMemórias relevantes:\n- O streamer gosta de café.';
    expect(buildBondAwareSystemPrompt(baseWithMemory, '')).toBe(baseWithMemory);

    const combined = buildBondAwareSystemPrompt(
      baseWithMemory,
      '- Estágio de afinidade: Frequente',
    );
    expect(combined).toContain('Memórias relevantes:');
    expect(combined).toContain('O streamer gosta de café.');
    expect(combined).toContain('Relacionamento atual com o viewer:');
    expect(combined).toContain('Estágio de afinidade: Frequente');
  });
});

describe('formatBondStage', () => {
  it('uses pt-BR labels for built-in stages', () => {
    expect(formatBondStage('stranger')).toBe('Recém-chegado');
    expect(formatBondStage('acquaintance')).toBe('Conhecido');
    expect(formatBondStage('regular')).toBe('Frequente');
    expect(formatBondStage('companion')).toBe('Parceiro');
  });
});

describe('getBondContextDisplayName', () => {
  it('does not expose an external display name to the system prompt context', () => {
    expect(getBondContextDisplayName('youtube')).toBe('Viewer do YouTube');
    expect(getBondContextDisplayName('twitch')).toBe('Viewer da Twitch');
    expect(getBondContextDisplayName('form')).toBe('Você');
  });
});

describe('formatBondContextPtBr', () => {
  it('formats bond context in pt-BR without any Japanese characters', () => {
    const context = formatBondContextPtBr(
      {
        stage: 'regular',
        level: 3,
        points: 140,
        warmth: 0.72,
      },
      'twitch',
    );
    expect(context).toContain('Viewer da Twitch');
    expect(context).toContain('Frequente');
    expect(context).toContain('nível 3');
    expect(context).toContain('72%');
    expect(context).not.toMatch(/[\u3040-\u30ff\u4e00-\u9faf]/);
  });

  it('returns empty string when snapshot is null', () => {
    expect(formatBondContextPtBr(null, 'form')).toBe('');
  });
});
