import { describe, expect, it } from 'vitest';
import {
  formatErrorInPortuguese,
  sanitizeErrorSecrets,
} from './errorMessages';

describe('sanitizeErrorSecrets', () => {
  it('masks Google, OpenAI/Groq, Bearer tokens and sensitive query params', () => {
    const sample =
      'Request failed for https://api.example.com/v1?key=secret-query-123&other=1 ' +
      'with AIzaSyA1234567890abcdefghijk, sk-proj1234567890abcdef, ' +
      'gsk_abcdef1234567890 and Bearer eyJhbGciOiJIUzI1NiJ9.token';
    const masked = sanitizeErrorSecrets(sample);

    expect(masked).not.toContain('secret-query-123');
    expect(masked).not.toContain('AIzaSyA1234567890abcdefghijk');
    expect(masked).not.toContain('sk-proj1234567890abcdef');
    expect(masked).not.toContain('gsk_abcdef1234567890');
    expect(masked).not.toContain('eyJhbGciOiJIUzI1NiJ9.token');
    expect(masked).toContain('?key=[chave-oculta]&other=1');
    expect(masked).toContain('Bearer [chave-oculta]');
    expect(masked).toContain('[chave-oculta]');
  });
});

describe('formatErrorInPortuguese', () => {
  it('translates quota / 429 errors clearly', () => {
    expect(formatErrorInPortuguese(new Error('HTTP 429 RESOURCE_EXHAUSTED'), 'llm')).toContain(
      '429',
    );
    expect(formatErrorInPortuguese('Rate limit exceeded', 'tts')).toContain(
      'Kokoro',
    );
  });

  it('translates invalid API key errors clearly', () => {
    expect(
      formatErrorInPortuguese(new Error('API key not valid (401)'), 'llm'),
    ).toContain('Chave de API inválida');
  });

  it('translates network errors for Kokoro clearly', () => {
    expect(
      formatErrorInPortuguese(new TypeError('Failed to fetch'), 'kokoro'),
    ).toContain('Kokoro-FastAPI');
  });

  it('preserves messages that are already in Portuguese', () => {
    expect(
      formatErrorInPortuguese('Cota do LLM excedida.', 'llm'),
    ).toBe('Cota do LLM excedida.');
  });

  it('never exposes API keys or tokens in formatted error output', () => {
    const formatted = formatErrorInPortuguese(
      new Error(
        'Unexpected error calling https://generativelanguage.googleapis.com/v1beta/models?key=AIzaSyTest1234567890abcdefgh with Bearer super-secret-token and sk-abcdef12345678901234',
      ),
      'llm',
    );

    expect(formatted).not.toContain('AIzaSyTest1234567890abcdefgh');
    expect(formatted).not.toContain('super-secret-token');
    expect(formatted).not.toContain('sk-abcdef12345678901234');
    expect(formatted).toContain('[chave-oculta]');
  });
});
