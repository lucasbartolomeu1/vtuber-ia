import { useMemo } from 'react';
import {
  buildHardwareRecommendation,
  estimateResourceBudget,
  VRM_PIXEL_RATIO_OPTIONS,
  type HardwareRecommendation,
  type LocalServicesStatus,
  type SystemProfile,
  type SystemSettings,
} from '../lib/hardwareProfile';
import {
  IconAlertTriangle,
  IconCheck,
  IconCpu,
  IconInfo,
  IconRefresh,
  IconSparkles,
} from './StudioIcons';

interface SystemProfilePanelProps {
  profile: SystemProfile | null;
  services: LocalServicesStatus;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  systemSettings: SystemSettings;
  useLocalKokoro: boolean;
  useLocalLlm: boolean;
  useScreenVision: boolean;
  onUpdateSystemSettings: (patch: Partial<SystemSettings>) => void;
  onApplyRecommendation: (recommendation: HardwareRecommendation) => void;
}

function formatOsLabel(os: SystemProfile['os']): string {
  if (os === 'windows') return 'Windows';
  if (os === 'macos') return 'macOS';
  return 'Linux';
}

export function SystemProfilePanel({
  profile,
  services,
  isLoading,
  isRefreshing,
  error,
  onRefresh,
  systemSettings,
  useLocalKokoro,
  useLocalLlm,
  useScreenVision,
  onUpdateSystemSettings,
  onApplyRecommendation,
}: SystemProfilePanelProps) {
  const recommendation = useMemo(() => {
    if (!profile) return null;
    return buildHardwareRecommendation(
      profile,
      systemSettings.concurrentGaming,
      services,
    );
  }, [profile, systemSettings.concurrentGaming, services]);

  const budget = useMemo(() => {
    if (!profile) return null;
    return estimateResourceBudget(
      profile,
      {
        vrmFpsCap: systemSettings.vrmFpsCap,
        vrmPixelRatioScale: systemSettings.vrmPixelRatioScale,
        useLocalKokoro,
        useLocalLlm,
        useLocalWhisper: services.whisper,
        useScreenVision,
      },
      systemSettings.concurrentGaming,
    );
  }, [
    profile,
    systemSettings.vrmFpsCap,
    systemSettings.vrmPixelRatioScale,
    systemSettings.concurrentGaming,
    useLocalKokoro,
    useLocalLlm,
    useScreenVision,
    services.whisper,
  ]);

  const cardStyle: React.CSSProperties = {
    background: '#18191d',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    padding: 14,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  };

  const pillStyle = (active: boolean): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    fontWeight: 500,
    padding: '3px 9px',
    borderRadius: 999,
    background: active ? 'rgba(31, 181, 163, 0.16)' : '#202228',
    color: active ? '#4ee1ce' : '#9ba1ad',
    border: active
      ? '1px solid rgba(31, 181, 163, 0.45)'
      : '1px solid rgba(255, 255, 255, 0.08)',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Hardware detectado */}
      <section style={cardStyle}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconCpu size={16} style={{ color: '#1fb5a3' }} />
            <strong style={{ fontSize: 14, color: '#f3f4f6' }}>
              Hardware detectado
            </strong>
            <span style={pillStyle(systemSettings.profileMode === 'recommended')}>
              {systemSettings.profileMode === 'recommended'
                ? 'Usando perfil recomendado'
                : 'Personalizado'}
            </span>
          </div>

          <button
            type="button"
            className="settings-secondary-button"
            onClick={onRefresh}
            disabled={isRefreshing || isLoading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconRefresh size={14} />
            {isRefreshing ? 'Reavaliando...' : 'Reavaliar hardware'}
          </button>
        </div>

        {error && (
          <div
            style={{
              fontSize: 12,
              color: '#fbbf24',
              background: 'rgba(251, 191, 36, 0.1)',
              border: '1px solid rgba(251, 191, 36, 0.25)',
              borderRadius: 8,
              padding: '8px 10px',
            }}
          >
            {error}
          </div>
        )}

        {!profile ? (
          <p style={{ fontSize: 13, color: '#9ba1ad', margin: 0 }}>
            {isLoading
              ? 'Lendo perfil de hardware local...'
              : 'Perfil de hardware indisponível neste ambiente. Clique em "Reavaliar hardware" para coletar.'}
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
            }}
          >
            <div style={{ background: '#202228', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 11, color: '#9ba1ad' }}>Processador</div>
              <div style={{ fontSize: 13, color: '#f3f4f6', marginTop: 2 }}>
                {profile.cpu.model}
              </div>
              <div style={{ fontSize: 11, color: '#9ba1ad', marginTop: 2 }}>
                {profile.cpu.cores} núcleos / {profile.cpu.threads} threads ({formatOsLabel(profile.os)})
              </div>
            </div>

            <div style={{ background: '#202228', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 11, color: '#9ba1ad' }}>Memória e Disco</div>
              <div style={{ fontSize: 13, color: '#f3f4f6', marginTop: 2 }}>
                {profile.ram.totalGb.toFixed(1)} GB RAM ({profile.ram.availableGb.toFixed(1)} GB livres)
              </div>
              <div style={{ fontSize: 11, color: '#9ba1ad', marginTop: 2 }}>
                Disco livre: {profile.diskFreeGb > 0 ? `${profile.diskFreeGb.toFixed(1)} GB` : 'Não informado'}
              </div>
            </div>

            <div style={{ background: '#202228', borderRadius: 8, padding: 10 }}>
              <div style={{ fontSize: 11, color: '#9ba1ad' }}>Placa de vídeo (GPU)</div>
              {profile.gpus.length === 0 ? (
                <div style={{ fontSize: 13, color: '#f3f4f6', marginTop: 2 }}>
                  Nenhuma GPU dedicada detectada
                </div>
              ) : (
                profile.gpus.map((gpu, idx) => (
                  <div key={`${gpu.name}-${idx}`} style={{ marginTop: 2 }}>
                    <div style={{ fontSize: 13, color: '#f3f4f6' }}>{gpu.name}</div>
                    <div style={{ fontSize: 11, color: '#9ba1ad' }}>
                      {gpu.vramGb > 0 ? `${gpu.vramGb.toFixed(1)} GB VRAM` : 'VRAM não informada'}
                      {gpu.cudaSupported ? ' • CUDA pronto' : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Serviços locais detectados */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: '#9ba1ad' }}>Serviços locais ativos:</span>
          <span style={pillStyle(services.kokoro)}>
            Kokoro {services.kokoro ? 'online' : 'offline'}
          </span>
          <span style={pillStyle(services.ollama)}>
            Ollama {services.ollama ? 'online' : 'offline'}
          </span>
          <span style={pillStyle(services.lmStudio)}>
            LM Studio {services.lmStudio ? 'online' : 'offline'}
          </span>
          <span style={pillStyle(services.whisper)}>
            Whisper {services.whisper ? 'online' : 'offline'}
          </span>
        </div>
      </section>

      {/* Toggle de jogos pesados */}
      <section style={cardStyle}>
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            cursor: 'pointer',
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#f3f4f6' }}>
              Vou rodar jogos pesados junto com a live?
            </div>
            <div style={{ fontSize: 12, color: '#9ba1ad', marginTop: 2 }}>
              Reserva ~6 GB de VRAM e ajusta a recomendação para evitar engasgos no jogo ou no OBS.
            </div>
          </div>
          <input
            type="checkbox"
            checked={systemSettings.concurrentGaming}
            onChange={(event) =>
              onUpdateSystemSettings({ concurrentGaming: event.target.checked })
            }
          />
        </label>
      </section>

      {/* Perfil Recomendado */}
      {recommendation && (
        <section style={cardStyle}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconSparkles size={16} style={{ color: '#1fb5a3' }} />
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#f3f4f6' }}>
                  Perfil recomendado: {recommendation.label}
                </div>
                <div style={{ fontSize: 12, color: '#9ba1ad' }}>
                  {recommendation.summary}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="settings-primary-button"
              onClick={() => onApplyRecommendation(recommendation)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: '#1fb5a3',
                color: '#111214',
                border: 'none',
                borderRadius: 8,
                padding: '7px 12px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconCheck size={14} />
              Aplicar perfil recomendado
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 8,
              fontSize: 12,
            }}
          >
            <div style={{ background: '#202228', borderRadius: 8, padding: 8 }}>
              <div style={{ color: '#9ba1ad' }}>Cérebro (LLM)</div>
              <div style={{ color: '#f3f4f6', marginTop: 2 }}>{recommendation.llm}</div>
            </div>
            <div style={{ background: '#202228', borderRadius: 8, padding: 8 }}>
              <div style={{ color: '#9ba1ad' }}>Voz (TTS)</div>
              <div style={{ color: '#f3f4f6', marginTop: 2 }}>{recommendation.tts}</div>
            </div>
            <div style={{ background: '#202228', borderRadius: 8, padding: 8 }}>
              <div style={{ color: '#9ba1ad' }}>Microfone (STT)</div>
              <div style={{ color: '#f3f4f6', marginTop: 2 }}>{recommendation.stt}</div>
            </div>
            <div style={{ background: '#202228', borderRadius: 8, padding: 8 }}>
              <div style={{ color: '#9ba1ad' }}>3D / Visão</div>
              <div style={{ color: '#f3f4f6', marginTop: 2 }}>
                {recommendation.vrmFpsCap} FPS • {Math.round(recommendation.vrmPixelRatioScale * 100)}% • {recommendation.vision}
              </div>
            </div>
          </div>

          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {recommendation.reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Controles manuais livres de qualidade 3D + orçamento */}
      <section style={cardStyle}>
        <strong style={{ fontSize: 13, color: '#f3f4f6' }}>
          Qualidade 3D do avatar (controle manual livre)
        </strong>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12,
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
            Limite de FPS do avatar 3D
            <select
              value={systemSettings.vrmFpsCap}
              onChange={(event) =>
                onUpdateSystemSettings({
                  vrmFpsCap: Number(event.target.value) === 30 ? 30 : 60,
                  profileMode: 'custom',
                })
              }
            >
              <option value={60}>60 FPS (padrão fluido)</option>
              <option value={30}>30 FPS (economia de GPU/bateria)</option>
            </select>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
            Escala de resolução 3D
            <select
              value={systemSettings.vrmPixelRatioScale}
              onChange={(event) =>
                onUpdateSystemSettings({
                  vrmPixelRatioScale: Number(event.target.value),
                  profileMode: 'custom',
                })
              }
            >
              {VRM_PIXEL_RATIO_OPTIONS.map((scale) => (
                <option key={scale} value={scale}>
                  {Math.round(scale * 100)}% {scale === 1 ? '(nativo)' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        {budget && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, color: '#9ba1ad', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <span>
                RAM estimada: <strong style={{ color: '#f3f4f6' }}>{budget.estimatedRamGb.toFixed(1)} GB</strong>
                {budget.availableRamGb > 0 ? ` / ${budget.availableRamGb.toFixed(1)} GB` : ''}
              </span>
              {budget.availableVramGb > 0 && (
                <span>
                  VRAM estimada: <strong style={{ color: '#f3f4f6' }}>{budget.estimatedVramGb.toFixed(1)} GB</strong>
                  {` / ${budget.availableVramGb.toFixed(1)} GB`}
                </span>
              )}
            </div>

            {budget.warnings.map((warning, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 12,
                  color: '#fde68a',
                  background: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  borderRadius: 8,
                  padding: '8px 10px',
                }}
              >
                <IconAlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quadro transparente de Módulos locais */}
      <section style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconInfo size={15} style={{ color: '#1fb5a3' }} />
          <strong style={{ fontSize: 13, color: '#f3f4f6' }}>
            Módulos locais e estrutura extensível
          </strong>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div style={{ background: '#202228', borderRadius: 8, padding: 9 }}>
            <div style={{ fontWeight: 600, color: '#f3f4f6' }}>Kokoro-FastAPI (TTS)</div>
            <div style={{ color: '#9ba1ad', marginTop: 2 }}>
              {profile?.installedModules.kokoro ? 'Instalado em kokoro-fastapi/' : 'Não instalado (opcional)'}
            </div>
          </div>

          <div style={{ background: '#202228', borderRadius: 8, padding: 9 }}>
            <div style={{ fontWeight: 600, color: '#f3f4f6' }}>Ollama / LM Studio</div>
            <div style={{ color: '#9ba1ad', marginTop: 2 }}>
              {services.ollama || services.lmStudio ? 'Detectado localmente' : 'Opcional (externo)'}
            </div>
          </div>

          <div style={{ background: '#202228', borderRadius: 8, padding: 9 }}>
            <div style={{ fontWeight: 600, color: '#f3f4f6' }}>Whisper local (STT)</div>
            <div style={{ color: '#9ba1ad', marginTop: 2 }}>
              {profile?.installedModules.whisper ? 'Instalado em modules/whisper/' : 'Slot preparado em modules/'}
            </div>
          </div>

          <div style={{ background: '#202228', borderRadius: 8, padding: 9 }}>
            <div style={{ fontWeight: 600, color: '#f3f4f6' }}>Chatterbox (TTS)</div>
            <div style={{ color: '#9ba1ad', marginTop: 2 }}>
              {profile?.installedModules.chatterbox ? 'Instalado em modules/chatterbox/' : 'Slot preparado em modules/'}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
