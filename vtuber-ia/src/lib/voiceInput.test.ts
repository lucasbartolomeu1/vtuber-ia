import { describe, expect, it, vi } from 'vitest';
import {
  VOICE_INPUT_RETRY_LIMIT,
  isCloudVoiceInputService,
  normalizeLocalVoiceInputSettings,
  transcribeAudioWithSttProvider,
  voiceInputNoticeText,
  isVoiceInputMode,
  isVoiceInputService,
  shouldRetryVoiceInput,
  voiceInputNoticeForError,
} from './voiceInput';

describe('voice input settings', () => {
  it('accepts only known modes and services', () => {
    expect(isVoiceInputMode('once')).toBe(true);
    expect(isVoiceInputMode('continuous')).toBe(true);
    expect(isVoiceInputMode('always')).toBe(false);
    expect(isVoiceInputService('browser')).toBe(true);
    expect(isVoiceInputService('openai')).toBe(true);
    expect(isVoiceInputService('gemini')).toBe(true);
    expect(isVoiceInputService('local')).toBe(true);
    expect(isCloudVoiceInputService('local')).toBe(false);
    expect(isVoiceInputService('whisper')).toBe(false);
  });
});

describe('shouldRetryVoiceInput', () => {
  const waiting = {
    mode: 'continuous' as const,
    sessionActive: true,
    awaitingReply: false,
    retryCount: 0,
  };

  it('retries a dropped connection while continuous mode waits', () => {
    expect(
      shouldRetryVoiceInput({ ...waiting, code: 'connection-failed' }),
    ).toBe(true);
  });

  it('does not retry permission or key failures', () => {
    expect(
      shouldRetryVoiceInput({ ...waiting, code: 'permission-denied' }),
    ).toBe(false);
    expect(
      shouldRetryVoiceInput({ ...waiting, code: 'authentication-failed' }),
    ).toBe(false);
  });

  it('stops retrying after the limit or outside continuous mode', () => {
    expect(
      shouldRetryVoiceInput({
        ...waiting,
        code: 'connection-failed',
        retryCount: VOICE_INPUT_RETRY_LIMIT,
      }),
    ).toBe(false);
    expect(
      shouldRetryVoiceInput({
        ...waiting,
        code: 'connection-failed',
        mode: 'once',
      }),
    ).toBe(false);
  });
});

describe('voiceInputNoticeForError', () => {
  it('maps key failures to the selected cloud service', () => {
    expect(voiceInputNoticeForError('client-secret-failed', 'openai')).toEqual({
      type: 'auth',
      service: 'openai',
    });
    expect(
      voiceInputNoticeForError('ephemeral-token-failed', 'gemini'),
    ).toEqual({ type: 'auth', service: 'gemini' });
  });

  it('maps permission and support errors', () => {
    expect(voiceInputNoticeForError('permission-denied', 'browser')).toEqual({
      type: 'permission',
    });
    expect(voiceInputNoticeForError('unsupported-provider', 'browser')).toEqual(
      { type: 'unsupported' },
    );
    expect(voiceInputNoticeForError('connection-failed', 'openai')).toEqual({
      type: 'connection',
    });
  });
});

describe('local voice input settings and errors', () => {
  it('defaults missing and malformed saved fields without losing valid fields', () => {
    expect(normalizeLocalVoiceInputSettings(undefined)).toEqual({
      baseUrl: '',
      model: '',
      apiKey: '',
    });
    expect(normalizeLocalVoiceInputSettings(null)).toEqual({
      baseUrl: '',
      model: '',
      apiKey: '',
    });
    expect(
      normalizeLocalVoiceInputSettings({
        baseUrl: 'http://localhost:8080',
        model: 12,
        apiKey: null,
      }),
    ).toEqual({ baseUrl: 'http://localhost:8080', model: '', apiKey: '' });
  });
  it('distinguishes invalid URLs, authentication/CORS, and network errors', () => {
    expect(voiceInputNoticeForError('invalid-configuration', 'local')).toEqual({
      type: 'configuration',
    });
    expect(
      voiceInputNoticeText(
        voiceInputNoticeForError('invalid-configuration', 'local'),
      ),
    ).toContain('URL');
    expect(voiceInputNoticeForError('authentication-failed', 'local')).toEqual({
      type: 'auth',
      service: 'local',
    });
    for (const code of ['authentication-failed', 'connection-failed']) {
      expect(
        voiceInputNoticeText(voiceInputNoticeForError(code, 'local')),
      ).toContain('CORS');
    }
    expect(
      shouldRetryVoiceInput({
        code: 'invalid-configuration',
        mode: 'continuous',
        sessionActive: true,
        awaitingReply: false,
        retryCount: 0,
      }),
    ).toBe(false);
  });

  it('classifies Web Speech device (audio-capture), permission, unsupported, and network errors in pt-BR', () => {
    const deviceNotice = voiceInputNoticeForError(
      'provider-error',
      'browser',
      'Web Speech recognition failed: audio-capture.',
    );
    expect(deviceNotice).toEqual({ type: 'device' });
    expect(voiceInputNoticeText(deviceNotice)).toContain('audio-capture');

    const networkNotice = voiceInputNoticeForError(
      'provider-error',
      'browser',
      'Web Speech recognition failed: network.',
    );
    expect(networkNotice).toEqual({ type: 'network' });
    expect(voiceInputNoticeText(networkNotice)).toContain('rede');

    const permNotice = voiceInputNoticeForError(
      'permission-denied',
      'browser',
      'Web Speech recognition failed: not-allowed.',
    );
    expect(permNotice).toEqual({ type: 'permission' });
    expect(voiceInputNoticeText(permNotice)).toContain('Permissão');

    const insecureNotice = voiceInputNoticeForError(
      'insecure-context',
      'browser',
    );
    expect(insecureNotice).toEqual({ type: 'insecure-context' });
    expect(voiceInputNoticeText(insecureNotice)).toContain('localhost');

    expect(
      shouldRetryVoiceInput({
        code: 'provider-error',
        message: 'Web Speech recognition failed: audio-capture.',
        mode: 'continuous',
        sessionActive: true,
        awaitingReply: false,
        retryCount: 0,
      }),
    ).toBe(false);
  });

  it('transcribes audio via groq_whisper, local_whisper, and deepgram with mocked fetch', async () => {
    const fakeBlob = new Blob(['audio-bytes'], { type: 'audio/webm' });

    const groqFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: 'Olá pelo Groq Whisper' }),
    });
    const groqText = await transcribeAudioWithSttProvider({
      provider: 'groq_whisper',
      audioBlob: fakeBlob,
      apiKey: 'gsk_fake_key_123456',
      fetchImpl: groqFetch,
    });
    expect(groqText).toBe('Olá pelo Groq Whisper');
    expect(groqFetch.mock.calls[0]?.[0]).toBe(
      'https://api.groq.com/openai/v1/audio/transcriptions',
    );

    const localFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: 'Olá pelo Whisper local' }),
    });
    const localText = await transcribeAudioWithSttProvider({
      provider: 'local_whisper',
      audioBlob: fakeBlob,
      localWhisperUrl: 'http://127.0.0.1:8881/v1/audio/transcriptions',
      fetchImpl: localFetch,
    });
    expect(localText).toBe('Olá pelo Whisper local');

    const dgFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: {
          channels: [{ alternatives: [{ transcript: 'Olá pelo Deepgram' }] }],
        },
      }),
    });
    const dgText = await transcribeAudioWithSttProvider({
      provider: 'deepgram',
      audioBlob: fakeBlob,
      apiKey: 'dg_fake_key_123456',
      fetchImpl: dgFetch,
    });
    expect(dgText).toBe('Olá pelo Deepgram');
    expect(String(dgFetch.mock.calls[0]?.[0])).toContain('/api/deepgram/v1/listen');
  });
});
