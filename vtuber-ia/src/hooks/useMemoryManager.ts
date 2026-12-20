import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDefaultLlmFallbackProviders,
  isLlmProviderReady,
  isProviderOnCooldown,
  type LlmFallbackProviderConfig,
  type LlmFallbackProviderId,
  type ProviderCooldownMap,
} from '../lib/providerFallback';
import type { SafetySettings } from '../lib/safety';
import {
  normalizeViewerLogin,
  type MemoryItem,
  type MemoryType,
} from '../lib/memorySafety';
import {
  addValidatedMemory,
  consumeStagedSessionsFromStorage,
  createMemoryId,
  exportMemoriesToJson,
  getDefaultMemoryBackend,
  importMemoriesFromJson,
  purgeViewerFromPendingSummaries,
  purgeViewerFromStagedSessions,
  stagePendingSessionOnUnload,
  updateValidatedMemory,
  type AddMemoryOutcome,
  type MemoryImportResult,
  type MemoryStoreBackend,
  type PendingSessionSummary,
  type SessionTranscriptTurn,
} from '../lib/memoryStorage';
import {
  retryPendingSummaries,
  selectRelevantMemoriesForPrompt,
  summarizeSessionWithFallback,
  type SummarizeSessionOutcome,
} from '../lib/memorySummary';

export interface UseMemoryManagerOptions {
  personalityId: string;
  personalityName: string;
  llmFallbackProviders?: LlmFallbackProviderConfig[];
  llmCooldowns: ProviderCooldownMap;
  onLlmCooldownsChange?: (next: ProviderCooldownMap) => void;
  onLlmProviderCall?: (providerId: LlmFallbackProviderId) => void;
  safetySettings: SafetySettings;
  knownSecrets: readonly string[];
  backend?: MemoryStoreBackend;
}

export function useMemoryManager({
  personalityId,
  personalityName,
  llmFallbackProviders,
  llmCooldowns,
  onLlmCooldownsChange,
  onLlmProviderCall,
  safetySettings,
  knownSecrets,
  backend: customBackend,
}: UseMemoryManagerOptions) {
  const backendRef = useRef<MemoryStoreBackend>(
    customBackend ?? getDefaultMemoryBackend(),
  );
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [pendingSummaries, setPendingSummaries] = useState<
    PendingSessionSummary[]
  >([]);
  const [loadedPersonalityId, setLoadedPersonalityId] = useState<string | null>(
    null,
  );
  const isLoading = loadedPersonalityId !== personalityId;
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [sessionTurnCount, setSessionTurnCount] = useState(0);
  const [memoryStatusMessage, setMemoryStatusMessage] = useState<string | null>(
    null,
  );

  // Refs for latest values inside async callbacks and unload handlers
  const personalityIdRef = useRef(personalityId);
  const personalityNameRef = useRef(personalityName);
  const memoriesRef = useRef<MemoryItem[]>(memories);
  const safetySettingsRef = useRef(safetySettings);
  const knownSecretsRef = useRef(knownSecrets);
  const llmProvidersRef = useRef<LlmFallbackProviderConfig[]>(
    llmFallbackProviders ?? createDefaultLlmFallbackProviders(),
  );
  const llmCooldownsRef = useRef(llmCooldowns);
  const onLlmCooldownsChangeRef = useRef(onLlmCooldownsChange);
  const onLlmProviderCallRef = useRef(onLlmProviderCall);

  useEffect(() => {
    personalityIdRef.current = personalityId;
    personalityNameRef.current = personalityName;
    memoriesRef.current = memories;
    safetySettingsRef.current = safetySettings;
    knownSecretsRef.current = knownSecrets;
    llmProvidersRef.current =
      llmFallbackProviders ?? createDefaultLlmFallbackProviders();
    llmCooldownsRef.current = llmCooldowns;
    onLlmCooldownsChangeRef.current = onLlmCooldownsChange;
    onLlmProviderCallRef.current = onLlmProviderCall;
  }, [
    personalityId,
    personalityName,
    memories,
    safetySettings,
    knownSecrets,
    llmFallbackProviders,
    llmCooldowns,
    onLlmCooldownsChange,
    onLlmProviderCall,
  ]);

  // Session transcript buffer keyed by personalityId so switching personalities never mixes sessions
  const sessionTurnsByPersonalityRef = useRef<
    Map<string, SessionTranscriptTurn[]>
  >(new Map());
  const unloadStagedRef = useRef(false);
  const autoRetriedOnMountRef = useRef(false);

  const clearMemoryStatusMessage = useCallback(() => {
    setMemoryStatusMessage(null);
  }, []);

  const refreshMemories = useCallback(async (targetPersonalityId?: string) => {
    const id = targetPersonalityId ?? personalityIdRef.current;
    try {
      const [loadedMemories, loadedPending] = await Promise.all([
        backendRef.current.listMemories(id),
        backendRef.current.listPendingSummaries(),
      ]);
      if (id === personalityIdRef.current) {
        setMemories(loadedMemories);
        const turns = sessionTurnsByPersonalityRef.current.get(id) ?? [];
        setSessionTurnCount(turns.length);
      }
      setPendingSummaries(loadedPending);
    } catch (error) {
      console.warn('Falha ao carregar memórias do IndexedDB:', error);
    } finally {
      if (id === personalityIdRef.current) {
        setLoadedPersonalityId(id);
      }
    }
  }, []);

  // Load memories whenever the active personality changes
  useEffect(() => {
    void refreshMemories(personalityId);
  }, [personalityId, refreshMemories]);

  // On startup, migrate any pending sessions staged during a previous tab/app close into IndexedDB
  // and attempt to summarize them once if an LLM provider is available.
  useEffect(() => {
    let cancelled = false;
    const bootstrapPending = async () => {
      const staged = consumeStagedSessionsFromStorage();
      for (const item of staged) {
        try {
          await backendRef.current.putPendingSummary(item);
        } catch (error) {
          console.warn('Falha ao mover resumo pendente para IndexedDB:', error);
        }
      }

      const pendingList = await backendRef.current.listPendingSummaries();
      if (cancelled) return;
      setPendingSummaries(pendingList);

      if (pendingList.length === 0 || autoRetriedOnMountRef.current) return;
      autoRetriedOnMountRef.current = true;

      const providers = llmProvidersRef.current;
      const now = Date.now();
      const hasAvailableProvider = providers.some(
        (p) =>
          isLlmProviderReady(p) &&
          !isProviderOnCooldown(llmCooldownsRef.current, p.id, now),
      );
      if (!hasAvailableProvider) return;

      setIsSummarizing(true);
      try {
        const result = await retryPendingSummaries({
          backend: backendRef.current,
          providers,
          cooldowns: llmCooldownsRef.current,
          safetySettings: safetySettingsRef.current,
          knownSecrets: knownSecretsRef.current,
          onProviderAttempt: (provider) => {
            onLlmProviderCallRef.current?.(provider.id);
          },
        });
        if (cancelled) return;
        onLlmCooldownsChangeRef.current?.(result.cooldowns);
        await refreshMemories();
        if (result.processedCount > 0) {
          setMemoryStatusMessage(
            result.savedMemoriesCount > 0
              ? `Resumo pendente da sessão anterior concluído: ${result.savedMemoriesCount} ${result.savedMemoriesCount === 1 ? 'memória salva' : 'memórias salvas'}.`
              : 'Resumo pendente da sessão anterior concluído.',
          );
        }
      } catch (error) {
        console.warn('Falha ao reprocessar resumos pendentes ao iniciar:', error);
      } finally {
        if (!cancelled) {
          setIsSummarizing(false);
        }
      }
    };

    void bootstrapPending();
    return () => {
      cancelled = true;
    };
  }, [refreshMemories]);

  // Stage any unsummarized session turns when the user closes the tab/app
  useEffect(() => {
    const handleUnload = () => {
      if (unloadStagedRef.current) return;
      for (const [pId, turns] of sessionTurnsByPersonalityRef.current.entries()) {
        if (turns.length === 0) continue;
        unloadStagedRef.current = true;
        stagePendingSessionOnUnload({
          id: createMemoryId('pending'),
          personalityId: pId,
          personalityName:
            pId === personalityIdRef.current ? personalityNameRef.current : pId,
          createdAt: Date.now(),
          lastError: 'Sessão encerrada ao fechar o aplicativo — aguardando resumo.',
          turns: turns.slice(-40),
        });
      }
    };

    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, []);

  const recordSessionTurn = useCallback((turn: SessionTranscriptTurn) => {
    const clean = turn.content.trim();
    if (!clean) return;
    const pId = personalityIdRef.current;
    const current = sessionTurnsByPersonalityRef.current.get(pId) ?? [];
    const next = [...current, { ...turn, content: clean }].slice(-60);
    sessionTurnsByPersonalityRef.current.set(pId, next);
    unloadStagedRef.current = false;
    setSessionTurnCount(next.length);
  }, []);

  const buildMemoryPromptForTurn = useCallback(
    (currentText: string, currentViewerLogin?: string): string => {
      const result = selectRelevantMemoriesForPrompt({
        memories: memoriesRef.current,
        personalityId: personalityIdRef.current,
        currentText,
        currentViewerLogin,
        safetySettings: safetySettingsRef.current,
        knownSecrets: knownSecretsRef.current,
      });
      return result.promptBlock;
    },
    [],
  );

  const endSession = useCallback(async (): Promise<SummarizeSessionOutcome> => {
    const pId = personalityIdRef.current;
    const pName = personalityNameRef.current;
    const turns = sessionTurnsByPersonalityRef.current.get(pId) ?? [];

    if (turns.length === 0) {
      const msg =
        'Não há conversas novas nesta sessão para resumir.';
      setMemoryStatusMessage(msg);
      return {
        status: 'empty',
        savedCount: 0,
        rejectedCount: 0,
        duplicateCount: 0,
        cooldowns: llmCooldownsRef.current,
        message: msg,
      };
    }

    setIsSummarizing(true);
    try {
      const outcome = await summarizeSessionWithFallback({
        backend: backendRef.current,
        personalityId: pId,
        personalityName: pName,
        turns,
        providers: llmProvidersRef.current,
        cooldowns: llmCooldownsRef.current,
        safetySettings: safetySettingsRef.current,
        knownSecrets: knownSecretsRef.current,
        onProviderAttempt: (provider) => {
          onLlmProviderCallRef.current?.(provider.id);
        },
      });

      onLlmCooldownsChangeRef.current?.(outcome.cooldowns);
      // Clear current session buffer because turns were either summarized or safely persisted as pending
      sessionTurnsByPersonalityRef.current.set(pId, []);
      setSessionTurnCount(0);
      await refreshMemories(pId);
      setMemoryStatusMessage(outcome.message);
      return outcome;
    } finally {
      setIsSummarizing(false);
    }
  }, [refreshMemories]);

  const retryPending = useCallback(async () => {
    setIsSummarizing(true);
    try {
      const result = await retryPendingSummaries({
        backend: backendRef.current,
        providers: llmProvidersRef.current,
        cooldowns: llmCooldownsRef.current,
        safetySettings: safetySettingsRef.current,
        knownSecrets: knownSecretsRef.current,
        onProviderAttempt: (provider) => {
          onLlmProviderCallRef.current?.(provider.id);
        },
      });
      onLlmCooldownsChangeRef.current?.(result.cooldowns);
      await refreshMemories();
      if (result.processedCount > 0) {
        setMemoryStatusMessage(
          `Resumos pendentes processados: ${result.processedCount} sessão(ões), ${result.savedMemoriesCount} memória(s) salva(s).${result.remainingPendingCount > 0 ? ` Ainda restam ${result.remainingPendingCount} pendente(s).` : ''}`,
        );
      } else {
        setMemoryStatusMessage(
          'Nenhum provedor de IA está disponível agora. Os resumos pendentes foram mantidos para tentar depois.',
        );
      }
    } finally {
      setIsSummarizing(false);
    }
  }, [refreshMemories]);

  const discardPending = useCallback(
    async (id: string) => {
      await backendRef.current.deletePendingSummary(id);
      await refreshMemories();
      setMemoryStatusMessage('Resumo pendente descartado.');
    },
    [refreshMemories],
  );

  const addMemory = useCallback(
    async (params: {
      type: MemoryType;
      viewerLogin?: string;
      text: string;
    }): Promise<AddMemoryOutcome> => {
      const outcome = await addValidatedMemory(backendRef.current, {
        personalityId: personalityIdRef.current,
        type: params.type,
        viewerLogin: params.viewerLogin,
        text: params.text,
        source: 'manual',
        safetySettings: safetySettingsRef.current,
        knownSecrets: knownSecretsRef.current,
      });
      if (outcome.saved) {
        await refreshMemories();
      }
      return outcome;
    },
    [refreshMemories],
  );

  const editMemory = useCallback(
    async (
      item: MemoryItem,
      updates: { text: string; type?: MemoryType; viewerLogin?: string },
    ): Promise<AddMemoryOutcome> => {
      const outcome = await updateValidatedMemory(
        backendRef.current,
        item,
        updates,
        safetySettingsRef.current,
        knownSecretsRef.current,
      );
      if (outcome.saved) {
        await refreshMemories();
      }
      return outcome;
    },
    [refreshMemories],
  );

  const deleteMemory = useCallback(
    async (id: string) => {
      await backendRef.current.deleteMemory(id);
      await refreshMemories();
    },
    [refreshMemories],
  );

  const deleteViewerMemories = useCallback(
    async (
      viewerLogin: string,
      options?: { allPersonalities?: boolean },
    ): Promise<number> => {
      const removed = await backendRef.current.deleteViewerMemories(
        viewerLogin,
        options?.allPersonalities ? undefined : personalityIdRef.current,
      );
      await refreshMemories();
      return removed;
    },
    [refreshMemories],
  );

  const forgetViewerFromChat = useCallback(
    async (viewerLogin: string): Promise<number> => {
      const normalized = normalizeViewerLogin(viewerLogin);
      if (!normalized) return 0;

      // Remove from current unsummarized session buffers so they won't be re-memorized
      for (const [pId, turns] of sessionTurnsByPersonalityRef.current.entries()) {
        const filtered = turns.filter((turn) => {
          const turnLogin = normalizeViewerLogin(
            turn.authorLogin || turn.authorName,
          );
          return turnLogin !== normalized;
        });
        sessionTurnsByPersonalityRef.current.set(pId, filtered);
        if (pId === personalityIdRef.current) {
          setSessionTurnCount(filtered.length);
        }
      }

      // Purge viewer turns from pending summaries (IndexedDB) and unload staging (localStorage)
      await purgeViewerFromPendingSummaries(backendRef.current, normalized);
      purgeViewerFromStagedSessions(normalized);

      // Erase all saved memories for this viewer across all personalities
      const removed = await backendRef.current.deleteViewerMemories(normalized);
      await refreshMemories();
      setMemoryStatusMessage(
        removed > 0
          ? `Pedido "esquece de mim": ${removed} memória(s) de @${normalized} apagada(s).`
          : `Pedido "esquece de mim": nenhuma memória salva encontrada para @${normalized}.`,
      );
      return removed;
    },
    [refreshMemories],
  );

  const clearAllMemories = useCallback(async (): Promise<number> => {
    const removed = await backendRef.current.clearPersonalityMemories(
      personalityIdRef.current,
    );
    await refreshMemories();
    return removed;
  }, [refreshMemories]);

  const exportJson = useCallback((): string => {
    return exportMemoriesToJson(
      personalityIdRef.current,
      memoriesRef.current,
      personalityNameRef.current,
    );
  }, []);

  const importJson = useCallback(
    async (rawJson: string): Promise<MemoryImportResult> => {
      const result = await importMemoriesFromJson(
        backendRef.current,
        rawJson,
        personalityIdRef.current,
        safetySettingsRef.current,
        knownSecretsRef.current,
      );
      await refreshMemories();
      return result;
    },
    [refreshMemories],
  );

  return {
    memories,
    pendingSummaries,
    isLoading,
    isSummarizing,
    sessionTurnCount,
    memoryStatusMessage,
    clearMemoryStatusMessage,
    refreshMemories,
    recordSessionTurn,
    buildMemoryPromptForTurn,
    endSession,
    retryPending,
    discardPending,
    addMemory,
    editMemory,
    deleteMemory,
    deleteViewerMemories,
    forgetViewerFromChat,
    clearAllMemories,
    exportJson,
    importJson,
  };
}
