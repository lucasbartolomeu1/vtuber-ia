import { describe, expect, it } from 'vitest';
import {
  formatKokoroVoiceSpec,
  groupKokoroVoices,
  parseKokoroVoiceSpec,
  parseKokoroVoicesResponse,
  resolveKokoroVoicesUrl,
} from './kokoroVoices';

describe('kokoroVoices', () => {
  it('resolve corretamente a URL /v1/audio/voices a partir de diferentes formatos', () => {
    expect(resolveKokoroVoicesUrl('http://localhost:8880/v1')).toBe(
      'http://localhost:8880/v1/audio/voices',
    );
    expect(
      resolveKokoroVoicesUrl('http://localhost:8880/v1/audio/speech'),
    ).toBe('http://localhost:8880/v1/audio/voices');
    expect(resolveKokoroVoicesUrl('http://localhost:8880/')).toBe(
      'http://localhost:8880/v1/audio/voices',
    );
  });

  it('interpreta tanto a resposta moderna (objetos) quanto legada (strings)', () => {
    expect(
      parseKokoroVoicesResponse({
        voices: [
          { id: 'af_bella', name: 'af_bella', overall_grade: 'A-' },
          { id: 'pf_dora', name: 'pf_dora' },
        ],
      }),
    ).toEqual(['af_bella', 'pf_dora']);

    expect(
      parseKokoroVoicesResponse({
        voices: ['pm_alex', 'pf_dora', 'pm_alex'],
      }),
    ).toEqual(['pm_alex', 'pf_dora']);
  });

  it('agrupa e ordena vozes colocando Português (BR) primeiro', () => {
    const groups = groupKokoroVoices([
      'jf_alpha',
      'af_bella',
      'pm_alex',
      'pf_dora',
      'pm_santa',
      'ef_dora',
    ]);

    expect(groups[0].label).toBe('Português (BR)');
    expect(groups[0].isPortuguese).toBe(true);
    expect(groups[0].voices.map((v) => v.id)).toEqual([
      'pf_dora',
      'pm_alex',
      'pm_santa',
    ]);
    expect(groups[1].label).toBe('Inglês (EUA)');
  });

  it('faz parse e formata voz única, mistura 50/50 e mistura com peso', () => {
    const single = parseKokoroVoiceSpec('pf_dora');
    expect(single.mixEnabled).toBe(false);
    expect(single.primaryVoice).toBe('pf_dora');
    expect(formatKokoroVoiceSpec(single)).toBe('pf_dora');

    const equalMix = parseKokoroVoiceSpec('pf_dora+af_bella');
    expect(equalMix.mixEnabled).toBe(true);
    expect(equalMix.primaryVoice).toBe('pf_dora');
    expect(equalMix.secondaryVoice).toBe('af_bella');
    expect(equalMix.primaryRatio).toBe(0.5);
    expect(formatKokoroVoiceSpec(equalMix)).toBe('pf_dora+af_bella');

    const weighted = parseKokoroVoiceSpec('pf_dora(0.7)+af_bella(0.3)');
    expect(weighted.mixEnabled).toBe(true);
    expect(weighted.primaryRatio).toBe(0.7);
    expect(formatKokoroVoiceSpec(weighted)).toBe('pf_dora(0.7)+af_bella(0.3)');
  });
});
