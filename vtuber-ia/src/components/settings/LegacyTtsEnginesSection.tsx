import {
  type OpenRouterTtsModel,
  type VoiceEngineVoice,
  getVoiceEngineVoiceList,
} from '@aituber-onair/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getDeepgramVoiceOptions,
  useDeepgramVoices,
} from '../../hooks/useDeepgramVoices';
import type { useKokoroVoices } from '../../hooks/useKokoroVoices';
import {
  OPENAI_TTS_MODELS,
  getOpenAiSpeakers,
  getTtsModelLabel,
} from '../../lib/ttsModels';
import type { SpeechChunkMode, TTSEngineOption } from '../../types/settings';
import { KokoroVoicePicker } from '../KokoroVoicePicker';
import { LocalTtsSetup } from '../LocalTtsSetup';
import {
  AIVIS_CLOUD_PRESETS,
  CARTESIA_LANGUAGES,
  CARTESIA_MODELS,
  CARTESIA_OUTPUT_CONTAINERS,
  ELEVENLABS_MODELS,
  ELEVENLABS_OUTPUT_FORMATS,
  FISH_AUDIO_FORMATS,
  FISH_AUDIO_LATENCIES,
  FISH_AUDIO_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_TTS_SPEAKERS,
  GRADIUM_OUTPUT_FORMATS,
  GRADIUM_VOICES,
  INWORLD_AUDIO_ENCODINGS,
  INWORLD_DELIVERY_MODES,
  INWORLD_MODELS,
  MINIMAX_VOICES,
  TTS_ENGINES,
  UNREAL_SPEECH_CODECS,
  UNREAL_SPEECH_SPEAKERS,
  VOICEPEAK_SPEAKERS,
  XAI_BIT_RATES,
  XAI_CODECS,
  XAI_SAMPLE_RATES,
  XAI_SPEAKERS,
} from './settingsConstants';
import type {
  ElevenLabsVoice,
  InworldVoice,
  SettingsHook,
  VoiceSpeaker,
} from './settingsTypes';

export interface LegacyTtsEnginesSectionProps {
  disabled: boolean;
  settings: SettingsHook['settings'];
  getApiKeyForProvider: SettingsHook['getApiKeyForProvider'];
  updateLLMApiKey: SettingsHook['updateLLMApiKey'];
  updateTTSEngine: SettingsHook['updateTTSEngine'];
  updateTTSSpeaker: SettingsHook['updateTTSSpeaker'];
  updateOpenAiCompatibleApiKey: SettingsHook['updateOpenAiCompatibleApiKey'];
  updateOpenAiCompatibleApiUrl: SettingsHook['updateOpenAiCompatibleApiUrl'];
  updateOpenAiCompatibleModel: SettingsHook['updateOpenAiCompatibleModel'];
  updateOpenAiCompatibleSpeed: SettingsHook['updateOpenAiCompatibleSpeed'];
  updateOpenAiCompatibleInstructions: SettingsHook['updateOpenAiCompatibleInstructions'];
  updateGeminiTtsEnabled: SettingsHook['updateGeminiTtsEnabled'];
  updateGeminiTtsCustomVoiceId: SettingsHook['updateGeminiTtsCustomVoiceId'];
  updateGeminiTtsModel: SettingsHook['updateGeminiTtsModel'];
  updateGeminiTtsLanguageCode: SettingsHook['updateGeminiTtsLanguageCode'];
  updateGeminiTtsPrompt: SettingsHook['updateGeminiTtsPrompt'];
  updateSpeechChunkMode: SettingsHook['updateSpeechChunkMode'];
  updateKokoroFallback: SettingsHook['updateKokoroFallback'];
  updateVoicevoxApiUrl: SettingsHook['updateVoicevoxApiUrl'];
  updateVoicepeakApiUrl: SettingsHook['updateVoicepeakApiUrl'];
  updateAivisSpeechApiUrl: SettingsHook['updateAivisSpeechApiUrl'];
  updateAivisCloudApiKey: SettingsHook['updateAivisCloudApiKey'];
  updateAivisCloudModelUuid: SettingsHook['updateAivisCloudModelUuid'];
  updateAivisCloudSpeakerUuid: SettingsHook['updateAivisCloudSpeakerUuid'];
  updateAivisCloudStyleId: SettingsHook['updateAivisCloudStyleId'];
  updateMinimaxApiKey: SettingsHook['updateMinimaxApiKey'];
  updateMinimaxGroupId: SettingsHook['updateMinimaxGroupId'];
  updateXaiLanguage: SettingsHook['updateXaiLanguage'];
  updateXaiCodec: SettingsHook['updateXaiCodec'];
  updateXaiSampleRate: SettingsHook['updateXaiSampleRate'];
  updateXaiBitRate: SettingsHook['updateXaiBitRate'];
  updateTtsField: SettingsHook['updateTtsField'];
  updateOpenRouterTtsModel: SettingsHook['updateOpenRouterTtsModel'];
  updatePiperPlusBasePath: SettingsHook['updatePiperPlusBasePath'];
  updatePiperPlusModelConfigFile: SettingsHook['updatePiperPlusModelConfigFile'];
  updatePiperPlusModelFile: SettingsHook['updatePiperPlusModelFile'];
  updatePiperPlusVoiceFile: SettingsHook['updatePiperPlusVoiceFile'];
  updatePiperPlusSpeed: SettingsHook['updatePiperPlusSpeed'];
  updatePiperPlusNoiseScale: SettingsHook['updatePiperPlusNoiseScale'];
  kokoroVoices: ReturnType<typeof useKokoroVoices>;
  onTestKokoro: (voiceOverride?: string) => Promise<void>;
  isTestingKokoro: boolean;
  kokoroTestStatus: string;
}

export function LegacyTtsEnginesSection({
  disabled,
  settings,
  getApiKeyForProvider,
  updateLLMApiKey,
  updateTTSEngine,
  updateTTSSpeaker,
  updateOpenAiCompatibleApiKey,
  updateOpenAiCompatibleApiUrl,
  updateOpenAiCompatibleModel,
  updateOpenAiCompatibleSpeed,
  updateOpenAiCompatibleInstructions,
  updateGeminiTtsEnabled,
  updateGeminiTtsCustomVoiceId,
  updateGeminiTtsModel,
  updateGeminiTtsLanguageCode,
  updateGeminiTtsPrompt,
  updateSpeechChunkMode,
  updateKokoroFallback,
  updateVoicevoxApiUrl,
  updateVoicepeakApiUrl,
  updateAivisSpeechApiUrl,
  updateAivisCloudApiKey,
  updateAivisCloudModelUuid,
  updateAivisCloudSpeakerUuid,
  updateAivisCloudStyleId,
  updateMinimaxApiKey,
  updateMinimaxGroupId,
  updateXaiLanguage,
  updateXaiCodec,
  updateXaiSampleRate,
  updateXaiBitRate,
  updateTtsField,
  updateOpenRouterTtsModel,
  updatePiperPlusBasePath,
  updatePiperPlusModelConfigFile,
  updatePiperPlusModelFile,
  updatePiperPlusVoiceFile,
  updatePiperPlusSpeed,
  updatePiperPlusNoiseScale,
  kokoroVoices,
  onTestKokoro,
  isTestingKokoro,
  kokoroTestStatus,
}: LegacyTtsEnginesSectionProps) {
  const deepgram = useDeepgramVoices(
    settings.tts.engine === 'deepgram',
    settings.tts.deepgramVoiceListApiUrl || '/api/deepgram/v2/models',
  );
  const [voicevoxSpeakers, setVoicevoxSpeakers] = useState<VoiceSpeaker[]>([]);
  const [aivisSpeakers, setAivisSpeakers] = useState<VoiceSpeaker[]>([]);
  const minimaxVoices = MINIMAX_VOICES;
  const [elevenLabsVoices, setElevenLabsVoices] = useState<ElevenLabsVoice[]>(
    [],
  );
  const [inworldVoices, setInworldVoices] = useState<InworldVoice[]>([]);
  const [catalogVoices, setCatalogVoices] = useState<VoiceEngineVoice[]>([]);
  const [webSpeechVoices, setWebSpeechVoices] = useState<VoiceEngineVoice[]>(
    [],
  );
  const [isFetchingWebSpeechVoices, setIsFetchingWebSpeechVoices] =
    useState(false);
  const [fetchError, setFetchError] = useState('');
  const [isFetchingElevenLabsVoices, setIsFetchingElevenLabsVoices] =
    useState(false);
  const [isFetchingInworldVoices, setIsFetchingInworldVoices] = useState(false);
  const [isFetchingCatalogVoices, setIsFetchingCatalogVoices] = useState(false);
  const [openRouterVoices, setOpenRouterVoices] = useState<VoiceEngineVoice[]>(
    [],
  );
  const [isFetchingOpenRouterVoices, setIsFetchingOpenRouterVoices] =
    useState(false);
  const speakerRef = useRef(settings.tts.speaker);
  useEffect(() => {
    speakerRef.current = settings.tts.speaker;
  }, [settings.tts.speaker]);

  const selectedAivisCloudPresetId = useMemo(() => {
    const matched = AIVIS_CLOUD_PRESETS.find(
      (preset) =>
        preset.modelUuid === (settings.tts.aivisCloudModelUuid || '') &&
        preset.speakerUuid === (settings.tts.aivisCloudSpeakerUuid || '') &&
        preset.styleId === (settings.tts.aivisCloudStyleId || ''),
    );
    return matched?.id || AIVIS_CLOUD_PRESETS[0].id;
  }, [
    settings.tts.aivisCloudModelUuid,
    settings.tts.aivisCloudSpeakerUuid,
    settings.tts.aivisCloudStyleId,
  ]);

  // Fetch speaker list for VOICEVOX / AivisSpeech
  useEffect(() => {
    if (
      settings.tts.engine !== 'voicevox' &&
      settings.tts.engine !== 'aivisSpeech'
    ) {
      return;
    }

    const controller = new AbortController();

    const fetchSpeakers = async () => {
      const isVoicevox = settings.tts.engine === 'voicevox';
      const baseUrl = isVoicevox
        ? settings.tts.voicevoxApiUrl || 'http://localhost:50021'
        : settings.tts.aivisSpeechApiUrl || 'http://localhost:10101';

      try {
        const response = await fetch(`${baseUrl}/speakers`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const speakers = (await response.json()) as VoiceSpeaker[];
        if (controller.signal.aborted) return;

        if (isVoicevox) {
          setVoicevoxSpeakers(speakers);
        } else {
          setAivisSpeakers(speakers);
        }
        setFetchError('');

        if (!speakerRef.current && speakers.length > 0) {
          const firstId = speakers[0]?.styles?.[0]?.id;
          if (firstId != null) updateTTSSpeaker(String(firstId));
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        if (isVoicevox) {
          setVoicevoxSpeakers([]);
          setFetchError(`Não foi possível conectar ao VOICEVOX (${message}).`);
        } else {
          setAivisSpeakers([]);
          setFetchError(
            `Não foi possível conectar ao AivisSpeech (${message}).`,
          );
        }
      }
    };

    void fetchSpeakers();

    return () => {
      controller.abort();
    };
  }, [
    settings.tts.engine,
    settings.tts.voicevoxApiUrl,
    settings.tts.aivisSpeechApiUrl,
    updateTTSSpeaker,
  ]);

  // Fetch ElevenLabs voice list after API key is entered
  useEffect(() => {
    if (settings.tts.engine !== 'elevenLabs') {
      return;
    }

    const apiKey = settings.tts.elevenLabsApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => {
        setElevenLabsVoices([]);
      });
      return;
    }

    const controller = new AbortController();

    const fetchElevenLabsVoices = async () => {
      setIsFetchingElevenLabsVoices(true);
      try {
        const response = await fetch(
          'https://api.elevenlabs.io/v2/voices?page_size=100',
          {
            method: 'GET',
            headers: {
              'xi-api-key': apiKey,
            },
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as {
          voices?: ElevenLabsVoice[];
        };
        if (controller.signal.aborted) return;

        const voices = payload.voices || [];
        setElevenLabsVoices(voices);
        setFetchError('');

        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.voice_id === speakerRef.current)
        ) {
          updateTTSSpeaker(voices[0].voice_id);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setElevenLabsVoices([]);
        setFetchError(`Não foi possível conectar ao ElevenLabs (${message}).`);
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingElevenLabsVoices(false);
        }
      }
    };

    void fetchElevenLabsVoices();

    return () => {
      controller.abort();
    };
  }, [settings.tts.engine, settings.tts.elevenLabsApiKey, updateTTSSpeaker]);

  useEffect(() => {
    if (settings.tts.engine !== 'inworld') {
      return;
    }

    const apiKey = settings.tts.inworldApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => {
        setInworldVoices([]);
      });
      return;
    }

    const controller = new AbortController();

    const fetchInworldVoices = async () => {
      setIsFetchingInworldVoices(true);
      try {
        const url = new URL('https://api.inworld.ai/voices/v1/voices');
        url.searchParams.set('orderBy', 'display_name asc');
        url.searchParams.set('pageSize', '2000');
        if (settings.tts.inworldLanguage?.trim()) {
          url.searchParams.set(
            'filter',
            `lang_code = "${settings.tts.inworldLanguage.trim()}"`,
          );
        }

        const response = await fetch(url.toString(), {
          method: 'GET',
          headers: { Authorization: `Basic ${apiKey}` },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = (await response.json()) as {
          voices?: InworldVoice[];
        };
        if (controller.signal.aborted) return;

        const voices = payload.voices || [];
        setInworldVoices(voices);
        setFetchError('');

        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.voiceId === speakerRef.current)
        ) {
          updateTTSSpeaker(voices[0].voiceId);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setInworldVoices([]);
        setFetchError(`Não foi possível conectar ao Inworld (${message}).`);
      } finally {
        if (!controller.signal.aborted) {
          setIsFetchingInworldVoices(false);
        }
      }
    };

    void fetchInworldVoices();

    return () => {
      controller.abort();
    };
  }, [
    settings.tts.engine,
    settings.tts.inworldApiKey,
    settings.tts.inworldLanguage,
    updateTTSSpeaker,
  ]);

  useEffect(() => {
    const engine = settings.tts.engine;
    if (engine !== 'fishAudio' && engine !== 'cartesia') {
      return;
    }

    const apiKey =
      engine === 'fishAudio'
        ? settings.tts.fishAudioApiKey?.trim()
        : settings.tts.cartesiaApiKey?.trim();
    if (!apiKey) {
      queueMicrotask(() => setCatalogVoices([]));
      return;
    }

    let active = true;
    const fetchCatalogVoices = async () => {
      setIsFetchingCatalogVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList(engine, {
          apiKey,
          voiceListApiUrl:
            engine === 'fishAudio'
              ? settings.tts.fishAudioVoiceListApiUrl
              : settings.tts.cartesiaVoiceListApiUrl,
          language:
            engine === 'cartesia' ? settings.tts.cartesiaLanguage : undefined,
          limit: engine === 'fishAudio' ? 100 : undefined,
          pageSize: 100,
        });
        if (!active) return;

        setCatalogVoices(voices);
        setFetchError('');
        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.id === settings.tts.speaker)
        ) {
          updateTTSSpeaker(voices[0].id);
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setCatalogVoices([]);
        setFetchError(
          `${engine === 'fishAudio' ? 'Fish Audio' : 'Cartesia'}音声一覧エラー: ${message}`,
        );
      } finally {
        if (active) {
          setIsFetchingCatalogVoices(false);
        }
      }
    };

    void fetchCatalogVoices();
    return () => {
      active = false;
    };
  }, [
    settings.tts.engine,
    settings.tts.fishAudioApiKey,
    settings.tts.fishAudioVoiceListApiUrl,
    settings.tts.cartesiaApiKey,
    settings.tts.cartesiaVoiceListApiUrl,
    settings.tts.cartesiaLanguage,
    settings.tts.speaker,
    updateTTSSpeaker,
  ]);

  // OpenRouter voices are scoped to the explicitly selected preview model.
  // A saved voice is kept while listed; otherwise the Japanese preset
  // (ono_anna, offered by Qwen3 TTS), an English voice, or the first one is
  // selected so speech never runs without a valid voice ID.
  const openRouterApiKey = getApiKeyForProvider('openrouter').trim();
  useEffect(() => {
    if (settings.tts.engine !== 'openRouter') return;
    const apiKey = openRouterApiKey;
    const model = settings.tts.openRouterModel;
    if (!apiKey || !model) {
      queueMicrotask(() => setOpenRouterVoices([]));
      return;
    }

    let active = true;
    const fetchOpenRouterVoices = async () => {
      setIsFetchingOpenRouterVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList('openRouter', {
          apiKey,
          openRouterModel: model,
        });
        if (!active) return;
        setOpenRouterVoices(voices);
        setFetchError('');
        if (!voices.some((voice) => voice.id === speakerRef.current)) {
          const preferred =
            voices.find((voice) => voice.id === 'ono_anna') ??
            voices.find((voice) => voice.id.startsWith('en-US-')) ??
            voices[0];
          updateTTSSpeaker(preferred?.id ?? '');
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setOpenRouterVoices([]);
        setFetchError(`OpenRouter音声一覧エラー: ${message}`);
      } finally {
        if (active) setIsFetchingOpenRouterVoices(false);
      }
    };

    void fetchOpenRouterVoices();
    return () => {
      active = false;
    };
  }, [
    settings.tts.engine,
    openRouterApiKey,
    settings.tts.openRouterModel,
    updateTTSSpeaker,
  ]);

  useEffect(() => {
    if (settings.tts.engine !== 'webSpeech') {
      return;
    }

    let active = true;
    const fetchWebSpeechVoices = async () => {
      setIsFetchingWebSpeechVoices(true);
      try {
        const voices = await getVoiceEngineVoiceList('webSpeech');
        if (!active) return;
        setWebSpeechVoices(voices);
        setFetchError('');
        if (
          voices.length > 0 &&
          !voices.some((voice) => voice.id === settings.tts.speaker)
        ) {
          updateTTSSpeaker(voices[0].id);
        }
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : String(error);
        setWebSpeechVoices([]);
        setFetchError(`Web Speech音声一覧エラー: ${message}`);
      } finally {
        if (active) {
          setIsFetchingWebSpeechVoices(false);
        }
      }
    };

    void fetchWebSpeechVoices();
    return () => {
      active = false;
    };
  }, [settings.tts.engine, settings.tts.speaker, updateTTSSpeaker]);

  const handleAivisCloudPresetChange = (presetId: string) => {
    const preset = AIVIS_CLOUD_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;

    updateAivisCloudModelUuid(preset.modelUuid);
    updateAivisCloudSpeakerUuid(preset.speakerUuid);
    updateAivisCloudStyleId(preset.styleId);
    updateTTSSpeaker(preset.modelUuid);
  };

  return (
          <details className="settings-advanced">
            <summary>Compatibilidade legada (motor único)</summary>
            <div className="settings-advanced-body">
          <div className="settings-field">
            <label htmlFor="tts-engine">Motor de voz</label>
            <select
              id="tts-engine"
              value={settings.tts.engine}
              onChange={(e) =>
                updateTTSEngine(e.target.value as TTSEngineOption)
              }
              disabled={disabled}
            >
              {TTS_ENGINES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <p className="settings-field-hint">
              Serviço que transforma as respostas em fala. Recomendado: Gemini
              TTS com reserva Kokoro.
            </p>
          </div>

            {settings.tts.engine === 'openai' && (
              <>
                <p className="settings-field-hint">
                  OpenAI Speech APIのモデルは2027-01-06に提供終了予定です。
                  後継モデルにはRealtime
                  APIが必要で、この画面では利用できません。
                </p>
                <div className="settings-field">
                  <label htmlFor="tts-openai-model">モデル</label>
                  <select
                    id="tts-openai-model"
                    value={settings.tts.openAiModel || 'tts-1'}
                    onChange={(e) =>
                      updateTtsField('openAiModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {OPENAI_TTS_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openai-apikey">API Key (OpenAI)</label>
                  <input
                    id="tts-openai-apikey"
                    type="password"
                    value={getApiKeyForProvider('openai')}
                    onChange={(e) => updateLLMApiKey('openai', e.target.value)}
                    placeholder="OpenAI API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-speaker">Speaker</label>
                  <select
                    id="tts-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {getOpenAiSpeakers(settings.tts.openAiModel).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'geminiTts' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-enabled">
                    <input
                      id="tts-gemini-enabled"
                      type="checkbox"
                      checked={settings.tts.geminiTtsEnabled}
                      onChange={(e) => updateGeminiTtsEnabled(e.target.checked)}
                      disabled={disabled}
                      style={{ marginRight: 8 }}
                    />
                    Usar voz do Gemini (principal)
                  </label>
                  <p className="settings-field-hint">
                    Desmarque se quiser forçar a voz reserva do Kokoro para
                    testes.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-speaker">Voz pré-definida</label>
                  <select
                    id="tts-gemini-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      Boolean(settings.tts.geminiTtsCustomVoiceId?.trim())
                    }
                  >
                    {GEMINI_TTS_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                  <p className="settings-field-hint">
                    Voz pronta do Gemini usada para falar.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gemini-custom-voice">
                    ID de voz personalizada (opcional)
                  </label>
                  <input
                    id="tts-gemini-custom-voice"
                    type="text"
                    value={settings.tts.geminiTtsCustomVoiceId || ''}
                    onChange={(e) =>
                      updateGeminiTtsCustomVoiceId(e.target.value)
                    }
                    placeholder="voice_..."
                    disabled={disabled}
                  />
                  <p className="settings-field-hint">
                    Se preencher com um ID voice_..., substitui a voz
                    pré-definida acima.
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-chunk-mode">
                    Modo de geração de áudio
                  </label>
                  <select
                    id="tts-chunk-mode"
                    value={settings.tts.speechChunkMode}
                    onChange={(e) =>
                      updateSpeechChunkMode(e.target.value as SpeechChunkMode)
                    }
                    disabled={disabled}
                  >
                    <option value="sentence">
                      Por frase (começa a falar mais rápido)
                    </option>
                    <option value="response">
                      Um áudio por resposta (economiza cota)
                    </option>
                  </select>
                  <p className="settings-field-hint">
                    Se atingir o limite grátis do Gemini, mude para &quot;Um
                    áudio por resposta&quot;.
                  </p>
                </div>

                <div
                  className="settings-mode-help"
                  style={{ marginTop: 12, paddingTop: 10 }}
                >
                  <p>
                    <strong>Voz reserva local: Kokoro (sem cota)</strong>
                  </p>
                  <p>
                    Entra automaticamente se o Gemini TTS estiver desligado ou
                    atingir o limite.
                  </p>
                  <div className="settings-field" style={{ marginTop: 8 }}>
                    <label htmlFor="tts-kokoro-enabled">
                      <input
                        id="tts-kokoro-enabled"
                        type="checkbox"
                        checked={settings.tts.kokoroFallback.enabled}
                        onChange={(e) =>
                          updateKokoroFallback({ enabled: e.target.checked })
                        }
                        disabled={disabled}
                        style={{ marginRight: 8 }}
                      />
                      Ativar reserva automática com Kokoro
                    </label>
                  </div>
                  <div className="settings-field">
                    <KokoroVoicePicker
                      idPrefix="tts-kokoro"
                      label="Voz do Kokoro"
                      value={settings.tts.kokoroFallback.voice}
                      onChange={(voice) => updateKokoroFallback({ voice })}
                      voiceGroups={kokoroVoices.voiceGroups}
                      voiceIds={kokoroVoices.voiceIds}
                      isLoadingVoices={kokoroVoices.isLoading}
                      isOnline={kokoroVoices.isOnline}
                      voicesError={kokoroVoices.error}
                      onRefreshVoices={kokoroVoices.refresh}
                      onPreviewVoice={(voiceSpec) =>
                        void onTestKokoro(voiceSpec)
                      }
                      isPreviewing={isTestingKokoro}
                      previewStatus={kokoroTestStatus}
                      disabled={disabled || !settings.tts.kokoroFallback.enabled}
                    />
                  </div>
                </div>

                <details className="settings-advanced">
                  <summary>Opções avançadas de voz</summary>
                  <div className="settings-advanced-body">
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-apikey">
                        Chave de API (Gemini)
                      </label>
                      <input
                        id="tts-gemini-apikey"
                        type="password"
                        value={getApiKeyForProvider('gemini')}
                        onChange={(e) =>
                          updateLLMApiKey('gemini', e.target.value)
                        }
                        placeholder="Usa a mesma chave da aba IA"
                        disabled={disabled}
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-model">Modelo de voz</label>
                      <select
                        id="tts-gemini-model"
                        value={
                          settings.tts.geminiTtsModel || GEMINI_TTS_MODELS[0]
                        }
                        onChange={(e) => updateGeminiTtsModel(e.target.value)}
                        disabled={disabled}
                      >
                        {GEMINI_TTS_MODELS.map((model) => (
                          <option key={model} value={model}>
                            {getTtsModelLabel(model)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-language">
                        Código de idioma
                      </label>
                      <input
                        id="tts-gemini-language"
                        type="text"
                        value={settings.tts.geminiTtsLanguageCode || ''}
                        onChange={(e) =>
                          updateGeminiTtsLanguageCode(e.target.value)
                        }
                        placeholder="pt-BR"
                        disabled={
                          disabled ||
                          (
                            settings.tts.geminiTtsModel || GEMINI_TTS_MODELS[0]
                          ).startsWith('gemini-3.8-')
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-gemini-prompt">
                        Estilo / entonação da fala
                      </label>
                      <input
                        id="tts-gemini-prompt"
                        type="text"
                        value={settings.tts.geminiTtsPrompt || ''}
                        onChange={(e) => updateGeminiTtsPrompt(e.target.value)}
                        placeholder="Fale em português do Brasil com voz animada e natural"
                        disabled={disabled}
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-url">
                        URL do servidor Kokoro-FastAPI
                      </label>
                      <input
                        id="tts-kokoro-url"
                        type="text"
                        value={settings.tts.kokoroFallback.apiUrl}
                        onChange={(e) =>
                          updateKokoroFallback({ apiUrl: e.target.value })
                        }
                        placeholder="http://localhost:8880/v1"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-model">Modelo Kokoro</label>
                      <input
                        id="tts-kokoro-model"
                        type="text"
                        value={settings.tts.kokoroFallback.model}
                        onChange={(e) =>
                          updateKokoroFallback({ model: e.target.value })
                        }
                        placeholder="kokoro"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                    <div className="settings-field">
                      <label htmlFor="tts-kokoro-speed">
                        Velocidade do Kokoro
                      </label>
                      <input
                        id="tts-kokoro-speed"
                        type="text"
                        value={settings.tts.kokoroFallback.speed}
                        onChange={(e) =>
                          updateKokoroFallback({ speed: e.target.value })
                        }
                        placeholder="1.0"
                        disabled={
                          disabled || !settings.tts.kokoroFallback.enabled
                        }
                      />
                    </div>
                  </div>
                </details>
              </>
            )}

            {settings.tts.engine === 'xai' && (
              <>
                {settings.llm.provider !== 'xai' && (
                  <div className="settings-field">
                    <label htmlFor="tts-xai-apikey">API Key (xAI)</label>
                    <input
                      id="tts-xai-apikey"
                      type="password"
                      value={getApiKeyForProvider('xai')}
                      onChange={(e) => updateLLMApiKey('xai', e.target.value)}
                      placeholder="xai-..."
                      disabled={disabled}
                    />
                  </div>
                )}
                <div className="settings-field">
                  <label htmlFor="tts-xai-speaker">Speaker</label>
                  <select
                    id="tts-xai-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {XAI_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-language">Language</label>
                  <input
                    id="tts-xai-language"
                    type="text"
                    value={settings.tts.xaiLanguage || ''}
                    onChange={(e) => updateXaiLanguage(e.target.value)}
                    placeholder="auto"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-codec">Codec</label>
                  <select
                    id="tts-xai-codec"
                    value={settings.tts.xaiCodec || 'mp3'}
                    onChange={(e) => updateXaiCodec(e.target.value)}
                    disabled={disabled}
                  >
                    {XAI_CODECS.map((codec) => (
                      <option key={codec} value={codec}>
                        {codec}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-xai-sample-rate">Sample Rate</label>
                  <select
                    id="tts-xai-sample-rate"
                    value={String(settings.tts.xaiSampleRate || 24000)}
                    onChange={(e) =>
                      updateXaiSampleRate(Number.parseInt(e.target.value, 10))
                    }
                    disabled={disabled}
                  >
                    {XAI_SAMPLE_RATES.map((sampleRate) => (
                      <option key={sampleRate} value={sampleRate}>
                        {sampleRate}
                      </option>
                    ))}
                  </select>
                </div>
                {(settings.tts.xaiCodec || 'mp3') === 'mp3' && (
                  <div className="settings-field">
                    <label htmlFor="tts-xai-bit-rate">Bit Rate</label>
                    <select
                      id="tts-xai-bit-rate"
                      value={String(settings.tts.xaiBitRate || 128000)}
                      onChange={(e) =>
                        updateXaiBitRate(Number.parseInt(e.target.value, 10))
                      }
                      disabled={disabled}
                    >
                      {XAI_BIT_RATES.map((bitRate) => (
                        <option key={bitRate} value={bitRate}>
                          {bitRate}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {settings.tts.engine === 'unrealSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-apikey">API Key</label>
                  <input
                    id="tts-unreal-apikey"
                    type="password"
                    value={settings.tts.unrealSpeechApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechApiKey', e.target.value)
                    }
                    placeholder="Unreal Speech API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-speaker">Speaker</label>
                  <select
                    id="tts-unreal-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {UNREAL_SPEECH_SPEAKERS.map((speaker) => (
                      <option key={speaker} value={speaker}>
                        {speaker}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-url">API URL</label>
                  <input
                    id="tts-unreal-url"
                    type="text"
                    value={settings.tts.unrealSpeechApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-codec">Codec</label>
                  <select
                    id="tts-unreal-codec"
                    value={settings.tts.unrealSpeechCodec || 'libmp3lame'}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechCodec', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {UNREAL_SPEECH_CODECS.map((codec) => (
                      <option key={codec} value={codec}>
                        {codec}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-bitrate">Bitrate</label>
                  <input
                    id="tts-unreal-bitrate"
                    type="text"
                    value={settings.tts.unrealSpeechBitrate || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechBitrate', e.target.value)
                    }
                    placeholder="192k"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-speed">Speed</label>
                  <input
                    id="tts-unreal-speed"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechSpeed', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-pitch">Pitch</label>
                  <input
                    id="tts-unreal-pitch"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechPitch || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechPitch', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-unreal-temperature">Temperature</label>
                  <input
                    id="tts-unreal-temperature"
                    type="number"
                    step="0.05"
                    value={settings.tts.unrealSpeechTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('unrealSpeechTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'elevenLabs' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-apikey">API Key</label>
                  <input
                    id="tts-eleven-apikey"
                    type="password"
                    value={settings.tts.elevenLabsApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsApiKey', e.target.value)
                    }
                    placeholder="ElevenLabs API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speaker">Voice</label>
                  <select
                    id="tts-eleven-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.elevenLabsApiKey ||
                      isFetchingElevenLabsVoices ||
                      elevenLabsVoices.length === 0
                    }
                  >
                    {!settings.tts.elevenLabsApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.elevenLabsApiKey &&
                      isFetchingElevenLabsVoices && (
                        <option value="">取得中...</option>
                      )}
                    {settings.tts.elevenLabsApiKey &&
                      !isFetchingElevenLabsVoices &&
                      elevenLabsVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {elevenLabsVoices.map((voice) => (
                      <option key={voice.voice_id} value={voice.voice_id}>
                        {voice.category
                          ? `${voice.name} (${voice.category})`
                          : voice.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-url">API URL</label>
                  <input
                    id="tts-eleven-url"
                    type="text"
                    value={settings.tts.elevenLabsApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-model">Model</label>
                  <select
                    id="tts-eleven-model"
                    value={settings.tts.elevenLabsModel || ELEVENLABS_MODELS[0]}
                    onChange={(e) =>
                      updateTtsField('elevenLabsModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {ELEVENLABS_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-format">Output Format</label>
                  <select
                    id="tts-eleven-format"
                    value={
                      settings.tts.elevenLabsOutputFormat ||
                      ELEVENLABS_OUTPUT_FORMATS[0]
                    }
                    onChange={(e) =>
                      updateTtsField('elevenLabsOutputFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {ELEVENLABS_OUTPUT_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-language">Language Code</label>
                  <input
                    id="tts-eleven-language"
                    type="text"
                    value={settings.tts.elevenLabsLanguageCode || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsLanguageCode', e.target.value)
                    }
                    placeholder="ja"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-stability">Stability</label>
                  <input
                    id="tts-eleven-stability"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsStability || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsStability', e.target.value)
                    }
                    placeholder="0.5"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-similarity">
                    Similarity Boost
                  </label>
                  <input
                    id="tts-eleven-similarity"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsSimilarityBoost || ''}
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsSimilarityBoost',
                        e.target.value,
                      )
                    }
                    placeholder="0.75"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-style">Style</label>
                  <input
                    id="tts-eleven-style"
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings.tts.elevenLabsStyle || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsStyle', e.target.value)
                    }
                    placeholder="0"
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speed">Speed</label>
                  <input
                    id="tts-eleven-speed"
                    type="number"
                    min="0.7"
                    max="1.2"
                    step="0.01"
                    value={settings.tts.elevenLabsSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsSpeed', e.target.value)
                    }
                    placeholder="1.0"
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-seed">Seed</label>
                  <input
                    id="tts-eleven-seed"
                    type="number"
                    value={settings.tts.elevenLabsSeed || ''}
                    onChange={(e) =>
                      updateTtsField('elevenLabsSeed', e.target.value)
                    }
                    placeholder="optional"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-speaker-boost">
                    Speaker Boost
                  </label>
                  <select
                    id="tts-eleven-speaker-boost"
                    value={settings.tts.elevenLabsUseSpeakerBoost || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsUseSpeakerBoost',
                        e.target.value as 'default' | 'true' | 'false',
                      )
                    }
                    disabled={
                      disabled || settings.tts.elevenLabsModel === 'eleven_v4'
                    }
                  >
                    <option value="default">Default</option>
                    <option value="true">On</option>
                    <option value="false">Off</option>
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-eleven-normalization">
                    Text Normalization
                  </label>
                  <select
                    id="tts-eleven-normalization"
                    value={
                      settings.tts.elevenLabsApplyTextNormalization || 'default'
                    }
                    onChange={(e) =>
                      updateTtsField(
                        'elevenLabsApplyTextNormalization',
                        e.target.value as 'default' | 'auto' | 'on' | 'off',
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="default">Default</option>
                    <option value="auto">auto</option>
                    <option value="on">on</option>
                    <option value="off">off</option>
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'fishAudio' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-apikey">API Key</label>
                  <input
                    id="tts-fish-audio-apikey"
                    type="password"
                    value={settings.tts.fishAudioApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioApiKey', e.target.value)
                    }
                    placeholder="Fish Audio API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-speaker">
                    Reference Voice
                  </label>
                  <select
                    id="tts-fish-audio-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.fishAudioApiKey ||
                      isFetchingCatalogVoices ||
                      catalogVoices.length === 0
                    }
                  >
                    {!settings.tts.fishAudioApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.fishAudioApiKey &&
                      isFetchingCatalogVoices && (
                        <option value="">音声一覧を取得中...</option>
                      )}
                    {settings.tts.fishAudioApiKey &&
                      !isFetchingCatalogVoices &&
                      catalogVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {catalogVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-url">TTS API URL</label>
                  <input
                    id="tts-fish-audio-url"
                    type="text"
                    value={settings.tts.fishAudioApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-fish-audio-voices-url"
                    type="text"
                    value={settings.tts.fishAudioVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-model">Model</label>
                  <select
                    id="tts-fish-audio-model"
                    value={settings.tts.fishAudioModel || 's2-pro'}
                    onChange={(e) =>
                      updateTtsField('fishAudioModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-format">Format</label>
                  <select
                    id="tts-fish-audio-format"
                    value={settings.tts.fishAudioFormat || 'mp3'}
                    onChange={(e) =>
                      updateTtsField('fishAudioFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-latency">Latency</label>
                  <select
                    id="tts-fish-audio-latency"
                    value={settings.tts.fishAudioLatency || 'normal'}
                    onChange={(e) =>
                      updateTtsField('fishAudioLatency', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {FISH_AUDIO_LATENCIES.map((latency) => (
                      <option key={latency} value={latency}>
                        {latency}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-sample-rate">
                    Sample Rate
                  </label>
                  <input
                    id="tts-fish-audio-sample-rate"
                    type="number"
                    value={settings.tts.fishAudioSampleRate || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioSampleRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-bitrate">
                    MP3 Bitrate (kbps)
                  </label>
                  <select
                    id="tts-fish-audio-bitrate"
                    value={settings.tts.fishAudioMp3Bitrate || '128'}
                    onChange={(e) =>
                      updateTtsField('fishAudioMp3Bitrate', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {[64, 128, 192].map((bitrate) => (
                      <option key={bitrate} value={bitrate}>
                        {bitrate}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-fish-audio-speed">Speed</label>
                  <input
                    id="tts-fish-audio-speed"
                    type="number"
                    min="0.5"
                    max="2"
                    step="0.05"
                    value={settings.tts.fishAudioSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('fishAudioSpeed', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Fish Audio はブラウザ CORS 制約のため、開発・preview では
                    Vite proxy を使用します。本番では同等の backend route
                    を用意し、API key をブラウザへ公開しないでください。
                  </small>
                  {fetchError.startsWith('Fish Audio') && (
                    <small className="settings-field-error">{fetchError}</small>
                  )}
                </div>
              </>
            )}

            {settings.tts.engine === 'openRouter' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-apikey">
                    API Key (OpenRouter)
                  </label>
                  <input
                    id="tts-openrouter-apikey"
                    type="password"
                    value={getApiKeyForProvider('openrouter')}
                    onChange={(e) =>
                      updateLLMApiKey('openrouter', e.target.value)
                    }
                    placeholder="sk-or-..."
                    disabled={disabled}
                  />
                  <p className="settings-field-hint">
                    LLMのOpenRouterと同じAPIキーを使います。
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-model">Model</label>
                  <select
                    id="tts-openrouter-model"
                    value={settings.tts.openRouterModel || ''}
                    onChange={(e) =>
                      updateOpenRouterTtsModel(
                        e.target.value as '' | OpenRouterTtsModel,
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="">モデルを選択してください</option>
                    <option value="microsoft/mai-voice-2.1">
                      MAI Voice 2.1（プレビュー）
                    </option>
                    <option value="microsoft/mai-voice-2.1-flash">
                      MAI Voice 2.1 Flash（プレビュー）
                    </option>
                    <option value="elevenlabs/eleven-v4">ElevenLabs v4</option>
                    <option value="elevenlabs/eleven-v4-turbo">
                      ElevenLabs v4 Turbo
                    </option>
                    <option value="qwen/qwen3-tts-1.7b">Qwen3 TTS 1.7B</option>
                  </select>
                  <p className="settings-field-hint">
                    MAIモデルは公開プレビュー版で、SLAはなく本番利用は推奨されていません。
                    現時点では日本語の音声がありません。PCM音声をWAV形式で返します。
                    ElevenLabsモデルはMP3形式で返します。
                    Qwen3 TTS 1.7BもMP3形式で、プリセット音声のみ使えます。
                    日本語にはono_annaを選んでください。速度・指示文・参照音声は設定できません。
                    音声は選択したモデルのカタログから選んでください。
                  </p>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-speaker">Voice</label>
                  <select
                    id="tts-openrouter-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !openRouterApiKey ||
                      !settings.tts.openRouterModel ||
                      isFetchingOpenRouterVoices ||
                      openRouterVoices.length === 0
                    }
                  >
                    {!openRouterApiKey ? (
                      <option value="">API Keyを入力してください</option>
                    ) : !settings.tts.openRouterModel ? (
                      <option value="">モデルを選択してください</option>
                    ) : isFetchingOpenRouterVoices ? (
                      <option value="">音声一覧を取得中...</option>
                    ) : openRouterVoices.length === 0 ? (
                      <option value="">音声一覧を取得できませんでした</option>
                    ) : (
                      <option value="">音声を選択してください</option>
                    )}
                    {openRouterVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-openrouter-url">TTS API URL</label>
                  <input
                    id="tts-openrouter-url"
                    type="text"
                    value={settings.tts.openRouterApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('openRouterApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'cartesia' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-apikey">API Key</label>
                  <input
                    id="tts-cartesia-apikey"
                    type="password"
                    value={settings.tts.cartesiaApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaApiKey', e.target.value)
                    }
                    placeholder="Cartesia API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-speaker">Voice</label>
                  <select
                    id="tts-cartesia-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.cartesiaApiKey ||
                      isFetchingCatalogVoices ||
                      catalogVoices.length === 0
                    }
                  >
                    {!settings.tts.cartesiaApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.cartesiaApiKey && isFetchingCatalogVoices && (
                      <option value="">音声一覧を取得中...</option>
                    )}
                    {settings.tts.cartesiaApiKey &&
                      !isFetchingCatalogVoices &&
                      catalogVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {catalogVoices.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-url">TTS API URL</label>
                  <input
                    id="tts-cartesia-url"
                    type="text"
                    value={settings.tts.cartesiaApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-cartesia-voices-url"
                    type="text"
                    value={settings.tts.cartesiaVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-model">Model</label>
                  <select
                    id="tts-cartesia-model"
                    value={settings.tts.cartesiaModel || 'sonic-3.6'}
                    onChange={(e) =>
                      updateTtsField('cartesiaModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-language">Language</label>
                  <select
                    id="tts-cartesia-language"
                    value={settings.tts.cartesiaLanguage || 'ja'}
                    onChange={(e) =>
                      updateTtsField('cartesiaLanguage', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_LANGUAGES.map((language) => (
                      <option key={language} value={language}>
                        {language}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-container">
                    Output Container
                  </label>
                  <select
                    id="tts-cartesia-container"
                    value={settings.tts.cartesiaOutputContainer || 'wav'}
                    onChange={(e) =>
                      updateTtsField('cartesiaOutputContainer', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {CARTESIA_OUTPUT_CONTAINERS.map((container) => (
                      <option key={container} value={container}>
                        {container}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-sample-rate">Sample Rate</label>
                  <input
                    id="tts-cartesia-sample-rate"
                    type="number"
                    value={settings.tts.cartesiaSampleRate || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaSampleRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-cartesia-bitrate">
                    MP3 Bitrate (bps)
                  </label>
                  <input
                    id="tts-cartesia-bitrate"
                    type="number"
                    value={settings.tts.cartesiaMp3Bitrate || ''}
                    onChange={(e) =>
                      updateTtsField('cartesiaMp3Bitrate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                {fetchError.startsWith('Cartesia') && (
                  <small className="settings-field-error">{fetchError}</small>
                )}
              </>
            )}

            {settings.tts.engine === 'inworld' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-apikey">API Key</label>
                  <input
                    id="tts-inworld-apikey"
                    type="password"
                    value={settings.tts.inworldApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('inworldApiKey', e.target.value)
                    }
                    placeholder="Inworld Basic Base64 credentials"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-speaker">Voice</label>
                  <select
                    id="tts-inworld-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={
                      disabled ||
                      !settings.tts.inworldApiKey ||
                      isFetchingInworldVoices ||
                      inworldVoices.length === 0
                    }
                  >
                    {!settings.tts.inworldApiKey && (
                      <option value="">API Keyを入力してください</option>
                    )}
                    {settings.tts.inworldApiKey && isFetchingInworldVoices && (
                      <option value="">取得中...</option>
                    )}
                    {settings.tts.inworldApiKey &&
                      !isFetchingInworldVoices &&
                      inworldVoices.length === 0 && (
                        <option value="">音声一覧を取得できませんでした</option>
                      )}
                    {inworldVoices.map((voice) => (
                      <option key={voice.voiceId} value={voice.voiceId}>
                        {voice.displayName || voice.voiceId}
                        {voice.langCode ? ` (${voice.langCode})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-url">API URL</label>
                  <input
                    id="tts-inworld-url"
                    type="text"
                    value={settings.tts.inworldApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('inworldApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-model">Model</label>
                  <select
                    id="tts-inworld-model"
                    value={settings.tts.inworldModel || INWORLD_MODELS[0]}
                    onChange={(e) =>
                      updateTtsField('inworldModel', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {INWORLD_MODELS.map((model) => (
                      <option key={model} value={model}>
                        {getTtsModelLabel(model)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-encoding">Audio Encoding</label>
                  <select
                    id="tts-inworld-encoding"
                    value={
                      settings.tts.inworldAudioEncoding ||
                      INWORLD_AUDIO_ENCODINGS[0]
                    }
                    onChange={(e) =>
                      updateTtsField('inworldAudioEncoding', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {INWORLD_AUDIO_ENCODINGS.map((encoding) => (
                      <option key={encoding} value={encoding}>
                        {encoding}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-language">Language</label>
                  <input
                    id="tts-inworld-language"
                    type="text"
                    value={settings.tts.inworldLanguage || ''}
                    onChange={(e) =>
                      updateTtsField('inworldLanguage', e.target.value)
                    }
                    placeholder="ja-JP"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-sample-rate">Sample Rate</label>
                  <input
                    id="tts-inworld-sample-rate"
                    type="number"
                    value={settings.tts.inworldSampleRateHertz || ''}
                    onChange={(e) =>
                      updateTtsField('inworldSampleRateHertz', e.target.value)
                    }
                    placeholder="48000"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-bitrate">Bit Rate</label>
                  <input
                    id="tts-inworld-bitrate"
                    type="number"
                    value={settings.tts.inworldBitRate || ''}
                    onChange={(e) =>
                      updateTtsField('inworldBitRate', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-speaking-rate">
                    Speaking Rate
                  </label>
                  <input
                    id="tts-inworld-speaking-rate"
                    type="number"
                    step="0.05"
                    value={settings.tts.inworldSpeakingRate || ''}
                    onChange={(e) =>
                      updateTtsField('inworldSpeakingRate', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-delivery">Delivery Mode</label>
                  <select
                    id="tts-inworld-delivery"
                    value={settings.tts.inworldDeliveryMode || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'inworldDeliveryMode',
                        e.target.value as
                          | 'default'
                          | 'STABLE'
                          | 'BALANCED'
                          | 'CREATIVE',
                      )
                    }
                    disabled={
                      disabled ||
                      settings.tts.inworldModel === 'inworld-tts-2-flash'
                    }
                  >
                    <option value="default">Default</option>
                    {INWORLD_DELIVERY_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-inworld-temperature">Temperature</label>
                  <input
                    id="tts-inworld-temperature"
                    type="number"
                    step="0.05"
                    value={settings.tts.inworldTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('inworldTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'deepgram' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-apikey">API Key</label>
                  <input
                    id="tts-deepgram-apikey"
                    type="password"
                    value={settings.tts.deepgramApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramApiKey', e.target.value)
                    }
                    placeholder="Deepgram API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-speaker">
                    音声（英語 / 日本語 Flux）
                  </label>
                  <select
                    id="tts-deepgram-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {getDeepgramVoiceOptions(
                      deepgram.voices,
                      settings.tts.speaker,
                    ).map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="settings-action-button"
                    onClick={deepgram.refresh}
                    disabled={disabled || deepgram.loading}
                  >
                    {deepgram.loading ? '音声を取得中...' : '音声一覧を更新'}
                  </button>
                  {deepgram.error && (
                    <p className="settings-field-error">{deepgram.error}</p>
                  )}
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-url">TTS API URL</label>
                  <input
                    id="tts-deepgram-url"
                    type="text"
                    value={settings.tts.deepgramApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-voices-url">
                    Voice List API URL
                  </label>
                  <input
                    id="tts-deepgram-voices-url"
                    type="text"
                    value={settings.tts.deepgramVoiceListApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramVoiceListApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-deepgram-speed">Speed</label>
                  <input
                    id="tts-deepgram-speed"
                    type="number"
                    min="0.5"
                    max="1.5"
                    step="0.05"
                    value={settings.tts.deepgramSpeed || ''}
                    onChange={(e) =>
                      updateTtsField('deepgramSpeed', e.target.value)
                    }
                    placeholder="1.0"
                    disabled={disabled}
                  />
                  <small>
                    英語・日本語のFlux音声をMP3で取得します。日本語音声のMP3出力と話速は公式仕様に記載されていますが、実APIでは未検証です。開発・プレビューにはViteプロキシ、本番には認証付きバックエンドを使用してください。
                  </small>
                </div>
              </>
            )}

            {settings.tts.engine === 'gradium' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-apikey">API Key</label>
                  <input
                    id="tts-gradium-apikey"
                    type="password"
                    value={settings.tts.gradiumApiKey || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumApiKey', e.target.value)
                    }
                    placeholder="Gradium API key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-speaker">Voice</label>
                  <select
                    id="tts-gradium-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {Object.entries(GRADIUM_VOICES).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-url">API URL</label>
                  <input
                    id="tts-gradium-url"
                    type="text"
                    value={settings.tts.gradiumApiUrl || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumApiUrl', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-model">Gradium Model</label>
                  <select
                    id="tts-gradium-model"
                    value={settings.tts.gradiumModel || 'default'}
                    onChange={(e) =>
                      updateTtsField(
                        'gradiumModel',
                        e.target.value as 'default' | 'gradium-tts-beta',
                      )
                    }
                    disabled={disabled}
                  >
                    <option value="default">Production (default)</option>
                    <option value="gradium-tts-beta">
                      現在はdefaultの別名・今後のベータ版を利用（任意）
                    </option>
                  </select>
                  <small>
                    Production stays selected unless you explicitly choose the
                    beta.
                  </small>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-output">Output Format</label>
                  <select
                    id="tts-gradium-output"
                    value={settings.tts.gradiumOutputFormat || 'wav'}
                    onChange={(e) =>
                      updateTtsField('gradiumOutputFormat', e.target.value)
                    }
                    disabled={disabled}
                  >
                    {GRADIUM_OUTPUT_FORMATS.map((format) => (
                      <option key={format} value={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-temperature">Temperature</label>
                  <input
                    id="tts-gradium-temperature"
                    type="number"
                    min="0"
                    max="1.4"
                    step="0.05"
                    value={settings.tts.gradiumTemperature || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumTemperature', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-similarity">
                    音声類似度（非推奨・設定は無視されます）
                  </label>
                  <input
                    id="tts-gradium-similarity"
                    type="number"
                    min="1"
                    max="4"
                    step="0.05"
                    value={settings.tts.gradiumVoiceSimilarity || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumVoiceSimilarity', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-padding">Padding Bonus</label>
                  <input
                    id="tts-gradium-padding"
                    type="number"
                    min="-2"
                    max="2"
                    step="0.05"
                    value={settings.tts.gradiumPaddingBonus || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumPaddingBonus', e.target.value)
                    }
                    placeholder="default"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-gradium-rewrite">Rewrite Rules</label>
                  <input
                    id="tts-gradium-rewrite"
                    type="text"
                    value={settings.tts.gradiumRewriteRules || ''}
                    onChange={(e) =>
                      updateTtsField('gradiumRewriteRules', e.target.value)
                    }
                    placeholder="en"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'piperPlus' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-piper-base-path">Assets Base Path</label>
                  <input
                    id="tts-piper-base-path"
                    type="text"
                    value={settings.tts.piperPlusBasePath || ''}
                    onChange={(e) => updatePiperPlusBasePath(e.target.value)}
                    placeholder="/piper/"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-config">Model Config File</label>
                  <input
                    id="tts-piper-config"
                    type="text"
                    value={settings.tts.piperPlusModelConfigFile || ''}
                    onChange={(e) =>
                      updatePiperPlusModelConfigFile(e.target.value)
                    }
                    placeholder="tsukuyomi-config.json"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-model">Model File</label>
                  <input
                    id="tts-piper-model"
                    type="text"
                    value={settings.tts.piperPlusModelFile || ''}
                    onChange={(e) => updatePiperPlusModelFile(e.target.value)}
                    placeholder="tsukuyomi-wavlm-300epoch.onnx"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-voice">HTS Voice File</label>
                  <input
                    id="tts-piper-voice"
                    type="text"
                    value={settings.tts.piperPlusVoiceFile || ''}
                    onChange={(e) => updatePiperPlusVoiceFile(e.target.value)}
                    placeholder="mei_normal.htsvoice"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-speed">Speed</label>
                  <input
                    id="tts-piper-speed"
                    type="number"
                    step="0.05"
                    value={settings.tts.piperPlusSpeed || ''}
                    onChange={(e) => updatePiperPlusSpeed(e.target.value)}
                    placeholder="1.0"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-piper-noise-scale">Noise Scale</label>
                  <input
                    id="tts-piper-noise-scale"
                    type="number"
                    step="0.05"
                    value={settings.tts.piperPlusNoiseScale || ''}
                    onChange={(e) => updatePiperPlusNoiseScale(e.target.value)}
                    placeholder="0.667"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Runtime assets はサイズとサードパーティライセンスの都合で
                    同梱していません。README の Piper Plus Setup を参照し、
                    `public/piper/` 配下に `dist/`, `src/`, `assets/`, `models/`
                    を配置してください。
                  </small>
                </div>
              </>
            )}

            {settings.tts.engine === 'webSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-voice">Browser Voice</label>
                  <select
                    id="tts-web-speech-voice"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled || isFetchingWebSpeechVoices}
                  >
                    {webSpeechVoices.length > 0 ? (
                      webSpeechVoices.map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.label}
                        </option>
                      ))
                    ) : (
                      <option value="">
                        {isFetchingWebSpeechVoices
                          ? 'Loading browser voices...'
                          : 'Browser default voice'}
                      </option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-language">Language</label>
                  <input
                    id="tts-web-speech-language"
                    type="text"
                    value={settings.tts.webSpeechLanguage || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechLanguage', e.target.value)
                    }
                    placeholder="ja-JP"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-rate">Rate (0.1 - 10)</label>
                  <input
                    id="tts-web-speech-rate"
                    type="number"
                    min="0.1"
                    max="10"
                    step="0.1"
                    value={settings.tts.webSpeechRate || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechRate', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-pitch">Pitch (0 - 2)</label>
                  <input
                    id="tts-web-speech-pitch"
                    type="number"
                    min="0"
                    max="2"
                    step="0.1"
                    value={settings.tts.webSpeechPitch || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechPitch', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-web-speech-volume">Volume (0 - 1)</label>
                  <input
                    id="tts-web-speech-volume"
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    value={settings.tts.webSpeechVolume || ''}
                    onChange={(e) =>
                      updateTtsField('webSpeechVolume', e.target.value)
                    }
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <small>
                    Web Speech API はブラウザが直接再生します。音声バッファを
                    取得できないため、このサンプルのリップシンクには対応して
                    いません。
                  </small>
                  {fetchError.startsWith('Web Speech') && (
                    <small className="settings-field-error">{fetchError}</small>
                  )}
                </div>
              </>
            )}

            {settings.tts.engine === 'openaiCompatible' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-openai-compatible-apikey">
                    API Key (optional)
                  </label>
                  <input
                    id="tts-openai-compatible-apikey"
                    type="password"
                    value={settings.tts.openAiCompatibleApiKey || ''}
                    onChange={(e) =>
                      updateOpenAiCompatibleApiKey(e.target.value)
                    }
                    placeholder="未入力なら Authorization ヘッダーなし"
                    disabled={disabled}
                  />
                </div>
                <LocalTtsSetup
                  endpoint={settings.tts.openAiCompatibleApiUrl || ''}
                  onEndpointChange={updateOpenAiCompatibleApiUrl}
                  model={settings.tts.openAiCompatibleModel || ''}
                  onModelChange={updateOpenAiCompatibleModel}
                  voice={settings.tts.speaker}
                  onVoiceChange={updateTTSSpeaker}
                  instructions={settings.tts.openAiCompatibleInstructions || ''}
                  onInstructionsChange={updateOpenAiCompatibleInstructions}
                  speed={settings.tts.openAiCompatibleSpeed || ''}
                  apiKey={settings.tts.openAiCompatibleApiKey || ''}
                  disabled={disabled}
                />
                <div className="settings-field">
                  <label htmlFor="tts-openai-compatible-speed">
                    Speed (0.25 - 4.0)
                  </label>
                  <input
                    id="tts-openai-compatible-speed"
                    type="number"
                    min="0.25"
                    max="4"
                    step="0.05"
                    value={settings.tts.openAiCompatibleSpeed || ''}
                    onChange={(e) =>
                      updateOpenAiCompatibleSpeed(e.target.value)
                    }
                    placeholder="1.0"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'voicevox' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-voicevox-speaker">Speaker</label>
                  <select
                    id="tts-voicevox-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {voicevoxSpeakers.length > 0 ? (
                      voicevoxSpeakers.flatMap((sp) =>
                        (sp.styles || []).map((style) => (
                          <option
                            key={`${sp.speaker_uuid}-${style.id}`}
                            value={String(style.id)}
                          >
                            {sp.name} - {style.name}
                          </option>
                        )),
                      )
                    ) : (
                      <option value="">サーバーから取得中...</option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-voicevox-url">API URL</label>
                  <input
                    id="tts-voicevox-url"
                    type="text"
                    value={settings.tts.voicevoxApiUrl || ''}
                    onChange={(e) => updateVoicevoxApiUrl(e.target.value)}
                    placeholder="http://localhost:50021"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'voicepeak' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-voicepeak-speaker">Speaker</label>
                  <select
                    id="tts-voicepeak-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {VOICEPEAK_SPEAKERS.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-voicepeak-url">API URL</label>
                  <input
                    id="tts-voicepeak-url"
                    type="text"
                    value={settings.tts.voicepeakApiUrl || ''}
                    onChange={(e) => updateVoicepeakApiUrl(e.target.value)}
                    placeholder="http://localhost:20202"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'aivisSpeech' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-aivis-speaker">Speaker</label>
                  <select
                    id="tts-aivis-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {aivisSpeakers.length > 0 ? (
                      aivisSpeakers.flatMap((sp) =>
                        (sp.styles || []).map((style) => (
                          <option
                            key={`${sp.speaker_uuid}-${style.id}`}
                            value={String(style.id)}
                          >
                            {sp.name} - {style.name}
                          </option>
                        )),
                      )
                    ) : (
                      <option value="">サーバーから取得中...</option>
                    )}
                  </select>
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-aivis-url">API URL</label>
                  <input
                    id="tts-aivis-url"
                    type="text"
                    value={settings.tts.aivisSpeechApiUrl || ''}
                    onChange={(e) => updateAivisSpeechApiUrl(e.target.value)}
                    placeholder="http://localhost:10101"
                    disabled={disabled}
                  />
                </div>
              </>
            )}

            {settings.tts.engine === 'minimax' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-apikey">API Key</label>
                  <input
                    id="tts-minimax-apikey"
                    type="password"
                    value={settings.tts.minimaxApiKey || ''}
                    onChange={(e) => updateMinimaxApiKey(e.target.value)}
                    placeholder="MiniMax API Key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-groupid">
                    Group ID (legacy / optional)
                  </label>
                  <input
                    id="tts-minimax-groupid"
                    type="text"
                    value={settings.tts.minimaxGroupId || ''}
                    onChange={(e) => updateMinimaxGroupId(e.target.value)}
                    placeholder="MiniMax Group ID"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-minimax-speaker">
                    Speaker (Endpoint: global 固定)
                  </label>
                  <select
                    id="tts-minimax-speaker"
                    value={settings.tts.speaker}
                    onChange={(e) => updateTTSSpeaker(e.target.value)}
                    disabled={disabled}
                  >
                    {minimaxVoices.map((voice) => (
                      <option key={voice.voice_id} value={voice.voice_id}>
                        {voice.voice_name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {settings.tts.engine === 'aivisCloud' && (
              <>
                <div className="settings-field">
                  <label htmlFor="tts-aiviscloud-apikey">API Key</label>
                  <input
                    id="tts-aiviscloud-apikey"
                    type="password"
                    value={settings.tts.aivisCloudApiKey || ''}
                    onChange={(e) => updateAivisCloudApiKey(e.target.value)}
                    placeholder="Aivis Cloud API Key"
                    disabled={disabled}
                  />
                </div>
                <div className="settings-field">
                  <label htmlFor="tts-aiviscloud-preset">Voice</label>
                  <select
                    id="tts-aiviscloud-preset"
                    value={selectedAivisCloudPresetId}
                    onChange={(e) =>
                      handleAivisCloudPresetChange(e.target.value)
                    }
                    disabled={disabled}
                  >
                    {AIVIS_CLOUD_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {fetchError &&
              (settings.tts.engine === 'voicevox' ||
                settings.tts.engine === 'aivisSpeech') && (
                <div
                  style={{
                    color: '#e94560',
                    fontSize: '0.75rem',
                    marginTop: 4,
                  }}
                >
                  {fetchError}
                </div>
              )}
            </div>
          </details>
  );
}
