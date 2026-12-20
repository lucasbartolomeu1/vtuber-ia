import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ObsWebsocketClient,
  type ObsWebsocketSettings,
} from '../lib/obsWebsocket';

export type ObsConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export function useObsWebsocket(settings: ObsWebsocketSettings) {
  const clientRef = useRef<ObsWebsocketClient | null>(null);
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [status, setStatus] = useState<ObsConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState(
    'Desconectado do OBS WebSocket.',
  );
  const [scenes, setScenes] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);

  const ensureClient = useCallback(() => {
    if (!clientRef.current) {
      clientRef.current = new ObsWebsocketClient();
    }
    return clientRef.current;
  }, []);

  const refreshResources = useCallback(async () => {
    const client = clientRef.current;
    if (!client || !client.isConnected) return;
    try {
      const [sceneList, inputList] = await Promise.all([
        client.getSceneList(),
        client.getInputList(),
      ]);
      setScenes(sceneList);
      setSources(inputList);
    } catch {
      // mantém listas anteriores se falhar
    }
  }, []);

  const connect = useCallback(async () => {
    const client = ensureClient();
    const current = settingsRef.current;
    setStatus('connecting');
    setStatusMessage('Conectando ao OBS WebSocket local...');
    try {
      await client.connect(current.url, current.password, {
        onDisconnect: (reason) => {
          setStatus('disconnected');
          setStatusMessage(reason);
        },
      });
      setStatus('connected');
      setStatusMessage('Conectado ao OBS WebSocket v5.');
      await refreshResources();
    } catch (error) {
      setStatus('error');
      setStatusMessage(
        error instanceof Error
          ? error.message
          : 'Não foi possível conectar ao OBS WebSocket local.',
      );
    }
  }, [ensureClient, refreshResources]);

  const disconnect = useCallback(() => {
    clientRef.current?.disconnect();
    setStatus('disconnected');
    setStatusMessage('Desconectado do OBS WebSocket.');
  }, []);

  const captureSourceScreenshot = useCallback(
    async (
      sourceName?: string,
      maxDimension = 768,
      jpegQuality = 0.72,
    ): Promise<string | null> => {
      const client = clientRef.current;
      if (!client || !client.isConnected) return null;
      const targetSource = (
        sourceName || settingsRef.current.visionSourceName
      ).trim();
      if (!targetSource) return null;
      return client.getSourceScreenshot(targetSource, maxDimension, jpegQuality);
    },
    [],
  );

  const switchScene = useCallback(async (sceneName: string) => {
    const client = clientRef.current;
    if (!client || !client.isConnected) {
      throw new Error('Conecte ao OBS WebSocket antes de trocar de cena.');
    }
    const current = settingsRef.current;
    await client.setCurrentProgramScene(
      sceneName,
      current.allowedScenes,
      current.allowSceneSwitch,
    );
  }, []);

  const setFilterEnabled = useCallback(
    async (sourceName: string, filterName: string, enabled: boolean) => {
      const client = clientRef.current;
      if (!client || !client.isConnected) {
        throw new Error('Conecte ao OBS WebSocket antes de alterar filtros.');
      }
      const current = settingsRef.current;
      await client.setSourceFilterEnabled(
        sourceName,
        filterName,
        enabled,
        current.allowedFilters,
        current.allowFilterToggle,
      );
    },
    [],
  );

  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
    };
  }, []);

  return {
    status,
    isConnected: status === 'connected',
    statusMessage,
    scenes,
    sources,
    connect,
    disconnect,
    refreshResources,
    captureSourceScreenshot,
    switchScene,
    setFilterEnabled,
  } as const;
}
