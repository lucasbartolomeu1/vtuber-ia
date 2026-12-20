import { useCallback, useEffect, useState } from 'react';
import type {
  LocalServicesStatus,
  SystemProfile,
  SystemProfileResponse,
} from '../lib/hardwareProfile';

export interface UseHardwareProfileResult {
  profile: SystemProfile | null;
  services: LocalServicesStatus;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const DEFAULT_SERVICES: LocalServicesStatus = {
  kokoro: false,
  ollama: false,
  lmStudio: false,
  whisper: false,
};

export function useHardwareProfile(enabled = true): UseHardwareProfileResult {
  const [profile, setProfile] = useState<SystemProfile | null>(null);
  const [services, setServices] = useState<LocalServicesStatus>(DEFAULT_SERVICES);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!enabled || typeof fetch !== 'function') return;
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/system-profile', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as Partial<SystemProfileResponse>;
      if (data.profile) {
        setProfile(data.profile);
      }
      if (data.services) {
        setServices({ ...DEFAULT_SERVICES, ...data.services });
      }
    } catch {
      // Falha silenciosa em ambientes sem middleware local (ex.: JSDOM / testes)
    } finally {
      setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof fetch !== 'function') return;
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, load]);

  const refresh = useCallback(async () => {
    if (typeof fetch !== 'function') return;
    setIsRefreshing(true);
    setError(null);
    try {
      const response = await fetch('/api/system-profile/refresh', {
        method: 'POST',
        cache: 'no-store',
      });
      if (!response.ok) {
        setError('Não foi possível reavaliar o hardware agora.');
        return;
      }
      const data = (await response.json()) as Partial<SystemProfileResponse>;
      if (data.profile) {
        setProfile(data.profile);
      }
      if (data.services) {
        setServices({ ...DEFAULT_SERVICES, ...data.services });
      }
    } catch {
      setError('Não foi possível conectar ao coletor local de hardware.');
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  return {
    profile,
    services,
    isLoading,
    isRefreshing,
    error,
    refresh,
  };
}
