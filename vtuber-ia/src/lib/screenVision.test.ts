import { describe, expect, it, vi } from 'vitest';
import {
  VISION_ARBITRATOR_TTL_MS,
  computeChangedPixelRatio,
  computeDHashFromLuma9x8,
  createVisionChangeDebouncer,
  describeImageWithLocalVlm,
  evaluateVisualChange,
  hammingDistance64,
  isLlmProviderVisionCapable,
  normalizeScreenVisionSettings,
  shouldAttachVisionToText,
  type PrivacyMask,
} from './screenVision';
import {
  AllLlmProvidersExhaustedError,
  runLlmWithFallback,
} from './llmFallbackRunner';
import type { LlmFallbackProviderConfig } from './providerFallback';

describe('screenVision', () => {
  it('computes identical dHash (distance 0) for identical 9x8 luma and non-zero for inverted gradient', () => {
    const gradLeftToRight = new Uint8Array(72);
    const gradRightToLeft = new Uint8Array(72);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        gradLeftToRight[row * 9 + col] = col * 25;
        gradRightToLeft[row * 9 + col] = (8 - col) * 25;
      }
    }

    const h1 = computeDHashFromLuma9x8(gradLeftToRight);
    const h2 = computeDHashFromLuma9x8(gradLeftToRight);
    const hInv = computeDHashFromLuma9x8(gradRightToLeft);

    expect(hammingDistance64(h1, h2)).toBe(0);
    expect(hammingDistance64(h1, hInv)).toBe(64);
  });

  it('ignores pixels inside privacyMasks when computing changed pixel ratio', () => {
    const width = 10;
    const height = 10;
    const prev = new Uint8Array(width * height).fill(40);
    const next = new Uint8Array(width * height).fill(40);

    // Change only the right-half pixels (x >= 5)
    for (let y = 0; y < height; y += 1) {
      for (let x = 5; x < width; x += 1) {
        next[y * width + x] = 220;
      }
    }

    const unmaskedRatio = computeChangedPixelRatio(prev, next, width, height, []);
    expect(unmaskedRatio).toBeCloseTo(0.5, 5);

    const rightMask: PrivacyMask = {
      id: 'mask-right',
      label: 'Chat lateral',
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 1,
    };
    const maskedRatio = computeChangedPixelRatio(
      prev,
      next,
      width,
      height,
      [rightMask],
    );
    expect(maskedRatio).toBe(0);
  });

  it('evaluates visual change according to sensitivity thresholds', () => {
    const lumaA = new Uint8Array(100).fill(50);
    const lumaB = new Uint8Array(100).fill(50);
    // Change 10% of pixels
    for (let i = 0; i < 10; i += 1) {
      lumaB[i] = 200;
    }

    const sigA = { dHash: 0n, luma: lumaA, width: 10, height: 10 };
    const sigB = { dHash: 0n, luma: lumaB, width: 10, height: 10 };

    expect(evaluateVisualChange(sigA, sigB, 'sensitive', []).changed).toBe(true);
    expect(evaluateVisualChange(sigA, sigB, 'balanced', []).changed).toBe(false);
    expect(evaluateVisualChange(sigA, sigB, 'major', []).changed).toBe(false);
  });

  it('debounces visual changes until the frame settles for settleMs', () => {
    const debouncer = createVisionChangeDebouncer(1500);

    // Change detected at t=1000
    expect(debouncer.update(true, 1000)).toBe(false);
    // Still changing at t=1800 -> resets settle timer
    expect(debouncer.update(true, 1800)).toBe(false);
    // Stable at t=2500 (only 700ms since last change) -> not ready yet
    expect(debouncer.update(false, 2500)).toBe(false);
    // Stable at t=3300 (1500ms since last change) -> fires once!
    expect(debouncer.update(false, 3300)).toBe(true);
    // Next stable frame does not re-fire
    expect(debouncer.update(false, 5000)).toBe(false);
  });

  it('detects pt-BR screen vision trigger phrases', () => {
    expect(shouldAttachVisionToText('Olha isso que acabou de acontecer!')).toBe(true);
    expect(shouldAttachVisionToText('Você tá vendo esse boss na tela?')).toBe(true);
    expect(shouldAttachVisionToText('Morri de novo nesse jogo')).toBe(true);
    expect(shouldAttachVisionToText('Boa noite pessoal, tudo bem?')).toBe(false);
    expect(shouldAttachVisionToText('')).toBe(false);
  });

  it('normalizes settings with clamps and always starts enabled=false', () => {
    const normalized = normalizeScreenVisionSettings({
      source: 'camera',
      mode: 'proactive',
      intervalSeconds: 5,
      dailyLimit: 9999,
      jpegQuality: 0.1,
      enabled: true,
    });
    expect(normalized.source).toBe('camera');
    expect(normalized.mode).toBe('proactive');
    expect(normalized.intervalSeconds).toBe(15);
    expect(normalized.dailyLimit).toBe(500);
    expect(normalized.jpegQuality).toBe(0.5);
    expect(normalized.enabled).toBe(false);
    expect(VISION_ARBITRATOR_TTL_MS).toBe(10_000);
  });

  it('identifies vision-capable LLM providers accurately and respects supportsVision override', () => {
    const makeProvider = (
      overrides: Partial<LlmFallbackProviderConfig>,
    ): LlmFallbackProviderConfig => ({
      id: 'gemini',
      label: 'Test',
      enabled: true,
      model: 'gemini-3.5-flash-lite',
      apiKey: 'test-key',
      ...overrides,
    });

    expect(isLlmProviderVisionCapable(makeProvider({ id: 'gemini' }))).toBe(true);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'cerebras', model: 'qwen-3.8-27b' }))).toBe(false);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'groq', model: 'llama-3.1-8b-instant' }))).toBe(false);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'groq', model: 'meta-llama/llama-4-scout-17b-16e-instruct' }))).toBe(true);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'mistral', model: 'mistral-small-latest' }))).toBe(true);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'openrouter', model: 'openrouter/free' }))).toBe(false);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'openrouter', model: 'google/gemini-2.0-flash-exp:free' }))).toBe(true);
    expect(isLlmProviderVisionCapable(makeProvider({ id: 'openai-compatible', model: 'llava' }))).toBe(true);
    expect(
      isLlmProviderVisionCapable(
        makeProvider({ id: 'groq', model: 'llama-3.1-8b-instant', supportsVision: true }),
      ),
    ).toBe(true);
  });

  it('skips text-only providers without placing them on cooldown when imageDataUrl is provided', async () => {
    const providers: LlmFallbackProviderConfig[] = [
      {
        id: 'groq',
        label: 'Groq Text Only',
        enabled: true,
        model: 'llama-3.1-8b-instant',
        apiKey: 'gsk_test1234567890',
      },
      {
        id: 'gemini',
        label: 'Gemini Vision',
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        apiKey: 'AIzaTestKey1234567890',
      },
    ];

    const attempted: string[] = [];
    const result = await runLlmWithFallback({
      providers,
      cooldowns: {},
      messages: [{ role: 'user', content: 'Olha isso' }],
      systemPrompt: 'Você é a Miko.',
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
      executeProvider: async ({ provider }) => {
        attempted.push(provider.id);
        return '[happy] Que cena legal!';
      },
    });

    expect(attempted).toEqual(['gemini']);
    expect(result.providerId).toBe('gemini');
    expect(result.cooldowns.groq).toBeUndefined();
  });

  it('throws clear pt-BR error if no enabled provider supports vision', async () => {
    const providers: LlmFallbackProviderConfig[] = [
      {
        id: 'groq',
        label: 'Groq',
        enabled: true,
        model: 'llama-3.1-8b-instant',
        apiKey: 'gsk_test1234567890',
      },
    ];

    await expect(
      runLlmWithFallback({
        providers,
        cooldowns: {},
        messages: [{ role: 'user', content: 'Olha a tela' }],
        systemPrompt: '',
        imageDataUrl: 'data:image/jpeg;base64,AAAA',
      }),
    ).rejects.toBeInstanceOf(AllLlmProvidersExhaustedError);
  });

  it('validates endpoint URL and returns description in describeImageWithLocalVlm', async () => {
    await expect(
      describeImageWithLocalVlm({
        endpoint: 'ftp://127.0.0.1:11434/v1',
        model: 'moondream',
        imageDataUrl: 'data:image/jpeg;base64,AAAA',
      }),
    ).rejects.toThrow(/http:\/\/ ou https:\/\//i);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Um personagem em uma floresta.' } }],
      }),
    });

    const desc = await describeImageWithLocalVlm({
      endpoint: 'http://127.0.0.1:11434/v1',
      model: 'moondream',
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(desc).toBe('Um personagem em uma floresta.');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
