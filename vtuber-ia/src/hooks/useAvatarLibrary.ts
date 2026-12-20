import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_AVATAR_ID,
  DEFAULT_AVATAR_URL,
  deleteStoredAvatar,
  getStoredAvatarRecord,
  listStoredAvatars,
  saveStoredAvatar,
  type StoredAvatarMetadata,
} from '../lib/avatarStorage';
import {
  BUILT_IN_AVATARS,
  getBuiltInAvatarById,
  getBuiltInAvatarUrl,
  isBuiltInAvatarId,
} from '../lib/defaultAvatars';

interface UseAvatarLibraryOptions {
  selectedAvatarId: string;
  onSelectAvatarId: (avatarId: string) => void;
}

export function useAvatarLibrary({
  selectedAvatarId,
  onSelectAvatarId,
}: UseAvatarLibraryOptions) {
  const [storedAvatars, setStoredAvatars] = useState<StoredAvatarMetadata[]>(
    [],
  );
  const [isLoaded, setIsLoaded] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string>(
    DEFAULT_AVATAR_URL,
  );
  const [avatarWarning, setAvatarWarning] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const items = await listStoredAvatars();
      if (cancelled) return;
      setStoredAvatars(items);
      setIsLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      revokeObjectUrl();
    };
  }, [revokeObjectUrl]);

  // Resolve the active avatar ID into a playable URL (built-in or ObjectURL from IndexedDB)
  useEffect(() => {
    let cancelled = false;

    const effectiveId = selectedAvatarId || DEFAULT_AVATAR_ID;
    const builtIn = getBuiltInAvatarById(effectiveId);
    if (builtIn) {
      revokeObjectUrl();
      return;
    }

    void (async () => {
      const record = await getStoredAvatarRecord(effectiveId);
      if (cancelled) return;

      if (!record?.blob) {
        revokeObjectUrl();
        setCustomAvatarUrl(DEFAULT_AVATAR_URL);
        setAvatarWarning(
          'O avatar salvo não foi encontrado neste navegador. Usando o avatar padrão (Miko).',
        );
        onSelectAvatarId(DEFAULT_AVATAR_ID);
        return;
      }

      const nextUrl = URL.createObjectURL(record.blob);
      revokeObjectUrl();
      objectUrlRef.current = nextUrl;
      setCustomAvatarUrl(nextUrl);
    })();

    return () => {
      cancelled = true;
    };
  }, [onSelectAvatarId, revokeObjectUrl, selectedAvatarId]);

  const effectiveAvatarId = selectedAvatarId || DEFAULT_AVATAR_ID;

  const activeBuiltInAvatar = useMemo(
    () => getBuiltInAvatarById(effectiveAvatarId) ?? null,
    [effectiveAvatarId],
  );

  const activeAvatarUrl = activeBuiltInAvatar
    ? getBuiltInAvatarUrl(activeBuiltInAvatar)
    : customAvatarUrl;

  const activeAvatarMeta = useMemo(
    () =>
      activeBuiltInAvatar
        ? null
        : (storedAvatars.find((item) => item.id === effectiveAvatarId) ?? null),
    [activeBuiltInAvatar, effectiveAvatarId, storedAvatars],
  );

  const isBuiltInAvatar = activeBuiltInAvatar !== null;
  const isDefaultAvatar = effectiveAvatarId === DEFAULT_AVATAR_ID;

  const activeAvatarName = activeBuiltInAvatar
    ? activeBuiltInAvatar.name
    : activeAvatarMeta?.name || 'Avatar importado';

  const importAvatar = useCallback(
    async (file: File): Promise<StoredAvatarMetadata | null> => {
      setIsImporting(true);
      setAvatarWarning(null);
      try {
        const saved = await saveStoredAvatar(file);
        setStoredAvatars((prev) => [
          saved,
          ...prev.filter((item) => item.id !== saved.id),
        ]);
        onSelectAvatarId(saved.id);
        return saved;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Não foi possível importar este arquivo .vrm.';
        setAvatarWarning(message);
        return null;
      } finally {
        setIsImporting(false);
      }
    },
    [onSelectAvatarId],
  );

  const selectAvatar = useCallback(
    (avatarId: string) => {
      setAvatarWarning(null);
      onSelectAvatarId(avatarId || DEFAULT_AVATAR_ID);
    },
    [onSelectAvatarId],
  );

  const resetToDefaultAvatar = useCallback(() => {
    setAvatarWarning(null);
    onSelectAvatarId(DEFAULT_AVATAR_ID);
  }, [onSelectAvatarId]);

  const removeAvatar = useCallback(
    async (avatarId: string) => {
      if (!avatarId || isBuiltInAvatarId(avatarId)) return;
      const target = storedAvatars.find((item) => item.id === avatarId);
      try {
        await deleteStoredAvatar(avatarId);
      } catch (error) {
        console.warn('Falha ao apagar avatar no IndexedDB:', error);
      }
      setStoredAvatars((prev) => prev.filter((item) => item.id !== avatarId));
      if (selectedAvatarId === avatarId) {
        onSelectAvatarId(DEFAULT_AVATAR_ID);
        setAvatarWarning(
          `Avatar "${target?.name || 'importado'}" removido. Voltando para o avatar padrão (Miko).`,
        );
      }
    },
    [onSelectAvatarId, selectedAvatarId, storedAvatars],
  );

  const handleAvatarLoadError = useCallback(
    (reason: string) => {
      if (selectedAvatarId && selectedAvatarId !== DEFAULT_AVATAR_ID) {
        const builtIn = getBuiltInAvatarById(selectedAvatarId);
        const name = builtIn?.name || activeAvatarMeta?.name || 'selecionado';
        setAvatarWarning(
          `Não foi possível carregar o avatar "${name}" (${reason}). Usando o avatar padrão (Miko).`,
        );
        onSelectAvatarId(DEFAULT_AVATAR_ID);
      } else {
        setAvatarWarning(reason);
      }
    },
    [activeAvatarMeta?.name, onSelectAvatarId, selectedAvatarId],
  );

  const clearAvatarWarning = useCallback(() => {
    setAvatarWarning(null);
  }, []);

  return {
    builtInAvatars: BUILT_IN_AVATARS,
    storedAvatars,
    isLoaded,
    isImporting,
    activeAvatarId: effectiveAvatarId,
    activeAvatarUrl,
    activeAvatarName,
    activeBuiltInAvatar,
    isBuiltInAvatar,
    isDefaultAvatar,
    avatarWarning,
    clearAvatarWarning,
    importAvatar,
    selectAvatar,
    resetToDefaultAvatar,
    removeAvatar,
    handleAvatarLoadError,
  };
}
