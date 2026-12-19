import { describe, expect, it, vi } from 'vitest';
import { OpenAiCompatibleEngine } from '@aituber-onair/core';
import type { TTSSettings } from '../types/settings';
import {
  FIXED_EMOTIONS,
  buildEmotionTagSystemPromptInstruction,
  extractEmotionAndCleanText,
  extractEmotionAndGesture,
  getVrmExpressionForEmotion,
  inferEmotionFromText,
  inferGestureFromText,
  normalizeFixedEmotion,
  resolveSpeechEmotionAndGesture,
  stripEmotionInstructionFromUserText,
  stripEmotionTags,
} from './emotionParser';
import { speakResponseWithFallback } from './speechPipeline';

describe('emotionParser', () => {
  it('extracts English and Portuguese emotion tags including [relaxado] and [irritado] and strips them', () => {
    expect(extractEmotionAndCleanText('[happy] Oi! Tudo ótimo por aqui!')).toEqual({
      emotion: 'happy',
      cleanText: 'Oi! Tudo ótimo por aqui!',
    });

    expect(extractEmotionAndCleanText('[relaxado] Tudo tranquilo na live!')).toEqual({
      emotion: 'neutral',
      cleanText: 'Tudo tranquilo na live!',
    });

    expect(extractEmotionAndCleanText('[irritado] Ei, sem spam no chat!')).toEqual({
      emotion: 'angry',
      cleanText: 'Ei, sem spam no chat!',
    });

    expect(extractEmotionAndCleanText('[feliz] Que notícia boa!')).toEqual({
      emotion: 'happy',
      cleanText: 'Que notícia boa!',
    });

    expect(extractEmotionAndCleanText('[surpresa] Nossa, sério mesmo?')).toEqual({
      emotion: 'surprised',
      cleanText: 'Nossa, sério mesmo?',
    });

    expect(extractEmotionAndCleanText('[triste] Poxa, que pena...')).toEqual({
      emotion: 'sad',
      cleanText: 'Poxa, que pena...',
    });
  });

  it('handles uppercase, accents, extra spaces, middle/end positions, multiple tags, and unknown tags', () => {
    expect(extractEmotionAndCleanText('[  RELAXADO  ] Fica de boa!')).toEqual({
      emotion: 'neutral',
      cleanText: 'Fica de boa!',
    });

    expect(extractEmotionAndCleanText('[tímida] Oi pessoal!')).toEqual({
      emotion: 'neutral',
      cleanText: 'Oi pessoal!',
    });

    expect(extractEmotionAndCleanText('Oi [SURPRESO] tudo bem?')).toEqual({
      emotion: 'surprised',
      cleanText: 'Oi tudo bem?',
    });

    expect(extractEmotionAndCleanText('Que legal isso! [FELIZ]')).toEqual({
      emotion: 'happy',
      cleanText: 'Que legal isso!',
    });

    expect(
      extractEmotionAndCleanText('[desconhecida] Oi! [irônica] Que legal [ANIMADA]!'),
    ).toEqual({
      emotion: 'happy',
      cleanText: 'Oi! Que legal!',
    });
  });

  it('strips incomplete trailing bracket tags during streaming', () => {
    expect(extractEmotionAndCleanText('[rel')).toEqual({
      emotion: 'neutral',
      cleanText: '',
    });
    expect(extractEmotionAndCleanText('Oi pessoal! [hap')).toEqual({
      emotion: 'neutral',
      cleanText: 'Oi pessoal!',
    });
    expect(stripEmotionTags('[')).toBe('');
  });

  it('defaults safely to neutral when AI forgets the tag or sends tag-only response', () => {
    expect(extractEmotionAndCleanText('Oi chat, bora jogar!')).toEqual({
      emotion: 'neutral',
      cleanText: 'Oi chat, bora jogar!',
    });

    expect(extractEmotionAndCleanText('[happy]')).toEqual({
      emotion: 'happy',
      cleanText: '',
    });

    expect(extractEmotionAndCleanText('[relaxado] [desconhecida]')).toEqual({
      emotion: 'neutral',
      cleanText: '',
    });
  });

  it('maps every fixed emotion to a VRM expression and defaults unknown to neutral', () => {
    for (const emotion of FIXED_EMOTIONS) {
      expect(getVrmExpressionForEmotion(emotion)).toBe(emotion);
    }
    expect(normalizeFixedEmotion('desconhecida')).toBe('neutral');
    expect(getVrmExpressionForEmotion('relaxado')).toBe('neutral');
    expect(getVrmExpressionForEmotion('irritado')).toBe('angry');

    const promptInstruction = buildEmotionTagSystemPromptInstruction();
    for (const emotion of FIXED_EMOTIONS) {
      expect(promptInstruction).toContain(`[${emotion}]`);
    }
  });

  it('removes legacy emotion-tag instructions from saved personalities without erasing user style', () => {
    const saved = [
      'Fale de forma bem-humorada e carinhosa com o chat.',
      'No início de cada resposta, coloque exatamente uma tag de emoção desta lista fixa: [neutral], [happy], [sad], [angry] ou [surprised]. Não explique a tag.',
      'Sempre cumprimente quem chega pela primeira vez.',
    ].join('\n');

    const cleaned = stripEmotionInstructionFromUserText(saved);
    expect(cleaned).toContain('Fale de forma bem-humorada e carinhosa com o chat.');
    expect(cleaned).toContain('Sempre cumprimente quem chega pela primeira vez.');
    expect(cleaned).not.toMatch(/tag de emoção|etiqueta de emoção/i);
  });

  it('guarantees zero bracket tags reach Kokoro TTS and skips Kokoro on tag-only text', async () => {
    const kokoroSpy = vi
      .spyOn(OpenAiCompatibleEngine.prototype, 'fetchAudio')
      .mockResolvedValue(new ArrayBuffer(16));

    const tts: TTSSettings = {
      engine: 'geminiTts',
      speaker: 'Zephyr',
      geminiTtsEnabled: false,
      speechChunkMode: 'sentence',
      kokoroFallback: {
        enabled: true,
        apiUrl: 'http://localhost:8880/v1',
        model: 'kokoro',
        voice: 'pf_dora',
        speed: '1.0',
      },
    };

    const played: number[] = [];
    await speakResponseWithFallback({
      text: '[relaxado] Oi chat! [desconhecida] Tudo bem? [FELIZ] [incompl',
      tts,
      geminiApiKey: '',
      fallbackVoiceOptions: { engineType: 'none', speaker: '' },
      onAudioPlay: async (buf) => {
        played.push(buf.byteLength);
      },
    });

    expect(kokoroSpy).toHaveBeenCalled();
    for (const call of kokoroSpy.mock.calls) {
      const spokenMessage = call[0].message;
      expect(spokenMessage).not.toContain('[');
      expect(spokenMessage).not.toContain(']');
      expect(spokenMessage.toLowerCase()).not.toContain('relaxado');
      expect(spokenMessage.toLowerCase()).not.toContain('desconhecida');
    }
    expect(played.length).toBeGreaterThan(0);

    // Tag-only response must NOT call Kokoro at all
    kokoroSpy.mockClear();
    await speakResponseWithFallback({
      text: '[relaxado] [happy]',
      tts,
      geminiApiKey: '',
      fallbackVoiceOptions: { engineType: 'none', speaker: '' },
      onAudioPlay: async () => {},
    });
    expect(kokoroSpy).not.toHaveBeenCalled();

    kokoroSpy.mockRestore();
  });

  it('extracts allowed [sfx:...] tags, strips all sfx tags from cleanText and includes prompt instruction only when soundboard is enabled', () => {
    const parsed = extractEmotionAndGesture(
      '[happy][cheer][sfx:vitoria] Mandamos muito bem! [sfx:invalido]',
    );
    expect(parsed.emotion).toBe('happy');
    expect(parsed.gesture).toBe('cheer');
    expect(parsed.sfx).toBe('vitoria');
    expect(parsed.cleanText).toBe('Mandamos muito bem!');
    expect(parsed.cleanText).not.toContain('sfx');
    expect(parsed.cleanText).not.toContain('[');

    const streaming = extractEmotionAndGesture('[surprised] Uau [sfx:sus');
    expect(streaming.cleanText).toBe('Uau');
    expect(streaming.sfx).toBeNull();

    const promptOff = buildEmotionTagSystemPromptInstruction();
    expect(promptOff).not.toContain('[sfx:ding]');

    const promptOn = buildEmotionTagSystemPromptInstruction({
      soundboardEnabled: true,
    });
    expect(promptOn).toContain('[sfx:ding]');
    expect(promptOn).toContain('[sfx:vitoria]');
    expect(promptOn).toContain('independentemente da descrição do personagem');
  });

  it('infers natural pt-BR emotion and gesture when the LLM omits tags, while always respecting explicit tags', () => {
    // Missing tags -> infers emotion and gesture automatically
    const greeting = resolveSpeechEmotionAndGesture(
      'Oi pessoal, adorei ver vocês na live!',
    );
    expect(greeting.emotion).toBe('happy');
    expect(greeting.gesture).toBe('wave');
    expect(greeting.hasExplicitEmotionTag).toBe(false);
    expect(greeting.hasExplicitGestureTag).toBe(false);

    expect(inferEmotionFromText('Caramba, sério mesmo?!')).toBe('surprised');
    expect(inferEmotionFromText('Poxa, que pena que perdeu...')).toBe('sad');
    expect(inferEmotionFromText('Que absurdo isso!')).toBe('angry');
    expect(inferEmotionFromText('Vou abrir o mapa agora.')).toBe('neutral');
    expect(inferGestureFromText('Conseguimos vencer o chefe!')).toBe('cheer');
    expect(inferGestureFromText('De jeito nenhum eu vou lá.')).toBe('shake');

    // Explicit [neutral] tag -> NEVER overridden by heuristic
    const explicitNeutral = resolveSpeechEmotionAndGesture(
      '[neutral] Oi pessoal, adorei ver vocês na live!',
    );
    expect(explicitNeutral.emotion).toBe('neutral');
    expect(explicitNeutral.hasExplicitEmotionTag).toBe(true);
    expect(explicitNeutral.cleanText).toBe('Oi pessoal, adorei ver vocês na live!');
  });
});
