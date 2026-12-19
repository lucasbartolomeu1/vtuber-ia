// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_AVATAR_ID } from './avatarStorage';
import {
  buildPersonalityItemSystemPrompt,
  createDefaultPersonalities,
  createPersonality,
  DEFAULT_GEMINI_VOICE,
  DEFAULT_KOKORO_VOICE,
  deletePersonality,
  duplicatePersonality,
  loadPersonalities,
  PERSONALITIES_ARTHUR_MIGRATED_KEY,
  PERSONALITIES_FASE65_MIGRATED_KEY,
  PERSONALITIES_STORAGE_KEY,
  resolvePersonalityVoiceSettings,
  savePersonalities,
  updatePersonality,
} from './personalityStorage';

describe('personalityStorage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('carrega as 5 personalidades padrão com seus respectivos avatares quando o armazenamento está vazio', () => {
    const items = loadPersonalities();
    expect(items.length).toBe(5);
    expect(items.map((i) => i.id)).toEqual([
      'miko-animada',
      'luna-calma',
      'kaori-sarcastica',
      'ren-descontraido',
      'arthur-veterano',
    ]);
    expect(items.map((i) => i.avatarId)).toEqual([
      'default-miko',
      'default-vrm1-sample',
      'default-seed-san',
      'default-sakurada-fumiriya',
      'default-arthur-rocketbox',
    ]);
    expect(localStorage.getItem(PERSONALITIES_FASE65_MIGRATED_KEY)).toBe('1');
    expect(localStorage.getItem(PERSONALITIES_ARTHUR_MIGRATED_KEY)).toBe('1');
  });

  it('cria, edita, duplica, apaga e persiste personalidades no localStorage', () => {
    const initial = createDefaultPersonalities();

    const created = createPersonality(
      {
        name: 'Tati Gamer',
        instructions: 'Animada e fã de jogos indie.',
        geminiVoice: 'Puck',
        kokoroVoice: 'pf_dora',
        avatarId: 'vrm-custom-1',
      },
      initial,
    );
    expect(created.item.id).toBe('tati-gamer');
    expect(created.list.length).toBe(6);

    const edited = updatePersonality(
      created.item.id,
      { name: 'Tati Pro', kokoroVoice: 'pm_alex' },
      created.list,
    );
    expect(edited.find((i) => i.id === created.item.id)?.name).toBe('Tati Pro');
    expect(edited.find((i) => i.id === created.item.id)?.kokoroVoice).toBe(
      'pm_alex',
    );

    const duplicated = duplicatePersonality(created.item.id, edited);
    expect(duplicated).not.toBeNull();
    expect(duplicated!.item.name).toBe('Tati Pro (cópia)');
    expect(duplicated!.item.avatarId).toBe('vrm-custom-1');
    expect(duplicated!.list.length).toBe(7);

    savePersonalities(duplicated!.list);
    const reloaded = loadPersonalities();
    expect(reloaded.length).toBe(7);
    expect(reloaded.some((i) => i.name === 'Tati Pro (cópia)')).toBe(true);

    const deleted = deletePersonality(duplicated!.item.id, reloaded);
    expect(deleted.blocked).toBe(false);
    expect(deleted.list.length).toBe(6);
    expect(deleted.list.some((i) => i.id === duplicated!.item.id)).toBe(false);
  });

  it('impede apagar a última personalidade restante', () => {
    const onlyOne = [createDefaultPersonalities()[0]];
    const result = deletePersonality(onlyOne[0].id, onlyOne);
    expect(result.blocked).toBe(true);
    expect(result.list.length).toBe(1);
  });

  it('faz fallback para as vozes padrão com aviso quando voz Gemini ou Kokoro é inválida/vazia', () => {
    const resolved = resolvePersonalityVoiceSettings({
      id: 'teste',
      name: 'Teste',
      instructions: 'Oi',
      geminiVoice: 'VozInexistente123',
      kokoroVoice: '',
      avatarId: DEFAULT_AVATAR_ID,
    });

    expect(resolved.speaker).toBe(DEFAULT_GEMINI_VOICE);
    expect(resolved.geminiTtsCustomVoiceId).toBe('');
    expect(resolved.kokoroVoice).toBe(DEFAULT_KOKORO_VOICE);
    expect(resolved.warnings.length).toBe(2);
    expect(resolved.warnings[0]).toContain('VozInexistente123');
    expect(resolved.warnings[1]).toContain(DEFAULT_KOKORO_VOICE);
  });

  it('aceita ID personalizado voice_... do Gemini sem gerar aviso', () => {
    const resolved = resolvePersonalityVoiceSettings({
      id: 'custom-voice',
      name: 'Voz Custom',
      instructions: 'Teste',
      geminiVoice: 'voice_abc123',
      kokoroVoice: 'pm_alex',
      avatarId: DEFAULT_AVATAR_ID,
    });

    expect(resolved.geminiTtsCustomVoiceId).toBe('voice_abc123');
    expect(resolved.kokoroVoice).toBe('pm_alex');
    expect(resolved.warnings).toEqual([]);
  });

  it('restaura padrões se o localStorage estiver corrompido', () => {
    localStorage.setItem(PERSONALITIES_STORAGE_KEY, '{json invalido');
    const items = loadPersonalities();
    expect(items.length).toBe(5);
  });

  it('monta prompt de estilo removendo instruções antigas de etiqueta sem perder texto do usuário', () => {
    const prompt = buildPersonalityItemSystemPrompt(
      {
        id: 'x',
        name: 'Bia',
        instructions:
          'Seja gentil e bem-humorada.\nNo início de cada resposta, coloque exatamente uma tag de emoção desta lista fixa: [neutral], [happy].',
        geminiVoice: 'Zephyr',
        kokoroVoice: 'pf_dora',
        avatarId: DEFAULT_AVATAR_ID,
      },
      'Fale de RPGs.\nComece cada resposta com uma etiqueta de emoção.',
    );

    expect(prompt).toContain('Você é Bia');
    expect(prompt).toContain('Seja gentil e bem-humorada.');
    expect(prompt).toContain('Fale de RPGs.');
    expect(prompt).not.toMatch(/tag de emoção|etiqueta de emoção/i);
  });

  it('migra uma única vez listas antigas com 3 personalidades sem sobrescrever escolhas do usuário', () => {
    localStorage.setItem(
      PERSONALITIES_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'miko-animada',
          name: 'Miko (Animada)',
          instructions: 'Animada.',
          geminiVoice: 'Zephyr',
          kokoroVoice: 'pf_dora',
          avatarId: 'default-miko',
        },
        {
          id: 'luna-calma',
          name: 'Luna (Calma)',
          instructions: 'Calma.',
          geminiVoice: 'Aoede',
          kokoroVoice: 'pf_dora',
          avatarId: 'default-miko',
        },
        {
          id: 'kaori-sarcastica',
          name: 'Kaori (Irônica)',
          instructions: 'Irônica.',
          geminiVoice: 'Kore',
          kokoroVoice: 'pf_dora',
          avatarId: 'vrm-custom-usuario',
        },
      ]),
    );

    const migrated = loadPersonalities();
    expect(localStorage.getItem(PERSONALITIES_FASE65_MIGRATED_KEY)).toBe('1');
    expect(localStorage.getItem(PERSONALITIES_ARTHUR_MIGRATED_KEY)).toBe('1');
    expect(migrated.map((item) => item.id)).toEqual([
      'miko-animada',
      'luna-calma',
      'kaori-sarcastica',
      'ren-descontraido',
      'arthur-veterano',
    ]);
    // Luna ainda estava em default-miko -> atualizou para VRM1 Sample
    expect(migrated.find((i) => i.id === 'luna-calma')?.avatarId).toBe(
      'default-vrm1-sample',
    );
    // Kaori já tinha avatar escolhido pelo usuário -> preservado
    expect(migrated.find((i) => i.id === 'kaori-sarcastica')?.avatarId).toBe(
      'vrm-custom-usuario',
    );
    // Ren foi adicionado automaticamente
    expect(migrated.find((i) => i.id === 'ren-descontraido')?.avatarId).toBe(
      'default-sakurada-fumiriya',
    );

    // Se o usuário apagar o Ren ou voltar Luna para Miko depois, a migração não repete
    const withoutRen = deletePersonality('ren-descontraido', migrated).list;
    const adjusted = updatePersonality(
      'luna-calma',
      { avatarId: DEFAULT_AVATAR_ID },
      withoutRen,
    );
    savePersonalities(adjusted);

    const reloaded = loadPersonalities();
    expect(reloaded.some((i) => i.id === 'ren-descontraido')).toBe(false);
    expect(reloaded.find((i) => i.id === 'luna-calma')?.avatarId).toBe(
      DEFAULT_AVATAR_ID,
    );
  });

  it('migra uma única vez instalações com 4 personalidades adicionando Arthur (Veterano)', () => {
    localStorage.setItem(PERSONALITIES_FASE65_MIGRATED_KEY, '1');
    const fourDefaults = createDefaultPersonalities().filter(
      (item) => item.id !== 'arthur-veterano',
    );
    savePersonalities(fourDefaults);

    const migrated = loadPersonalities();
    expect(localStorage.getItem(PERSONALITIES_ARTHUR_MIGRATED_KEY)).toBe('1');
    expect(migrated.map((item) => item.id)).toEqual([
      'miko-animada',
      'luna-calma',
      'kaori-sarcastica',
      'ren-descontraido',
      'arthur-veterano',
    ]);
    expect(migrated.find((i) => i.id === 'arthur-veterano')?.avatarId).toBe(
      'default-arthur-rocketbox',
    );

    // Se o usuário apagar Arthur depois, a migração não repete
    const withoutArthur = deletePersonality('arthur-veterano', migrated).list;
    savePersonalities(withoutArthur);

    const reloaded = loadPersonalities();
    expect(reloaded.some((i) => i.id === 'arthur-veterano')).toBe(false);
  });
});
