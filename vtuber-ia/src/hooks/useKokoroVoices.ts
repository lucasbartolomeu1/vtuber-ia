import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FALLBACK_KOKORO_VOICE_IDS,
  groupKokoroVoices,
  parseKokoroVoicesResponse,
  resolveKokoroVoicesUrl,
  type KokoroVoiceGroup,
} from '../lib/kokoroVoices';

interface UseKokoroVoicesResult {
  voiceIds: string[];
  voiceGroups: KokoroVoiceGroup[];
  isLoading: boolean;
  isOnline: boolean;
  error: string | null;
  refresh: () => void;
}

export function useKokoroVoices(
  apiUrl: string | undefined,
  enabled = true,
): UseKokoroVoicesResult {
  const [voiceIds, setVoiceIds] = useState<string[]>([
    ...FALLBACK_KOKORO_VOICE_IDS,
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const voicesUrl = useMemo(() => resolveKokoroVoicesUrl(apiUrl), [apiUrl]);

  const refresh = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();

    void (async () => {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      setIsLoading(true);
      setError(null);
      try {
        const response = await fetch(voicesUrl, {
          method: 'GET',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const payload = (await response.json()) as unknown;
        if (controller.signal.aborted) return;

        const parsed = parseKokoroVoicesResponse(payload);
        if (parsed.length > 0) {
          setVoiceIds(parsed);
          setIsOnline(true);
          setError(null);
        } else {
          setVoiceIds([...FALLBACK_KOKORO_VOICE_IDS]);
          setIsOnline(false);
          setError('Lista de vozes vazia; usando padrão em português.');
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setVoiceIds([...FALLBACK_KOKORO_VOICE_IDS]);
        setIsOnline(false);
        setError(
          err instanceof Error
            ? 'Kokoro offline — mostrando vozes padrão em português.'
            : 'Não foi possível carregar as vozes do Kokoro.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [enabled, reloadToken, voicesUrl]);

  const voiceGroups = useMemo(() => groupKokoroVoices(voiceIds), [voiceIds]);

  return {
    voiceIds,
    voiceGroups,
    isLoading,
    isOnline,
    error,
    refresh,
  };
}
