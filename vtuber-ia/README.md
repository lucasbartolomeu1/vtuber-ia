# IA VTuber — Frontend (`vtuber-ia`)

Aplicação web local (React + TypeScript + Vite + Three.js / VRM) do projeto **IA VTuber**.

Para instalação rápida com um clique (incluindo **Kokoro-FastAPI** local), guia de OBS Studio, atalhos e documentação completa, consulte o [`README.md`](../README.md) na raiz do repositório.

## Comandos de desenvolvimento

Execute os comandos abaixo dentro da pasta `vtuber-ia/` (no PowerShell do Windows, use `npm.cmd` se a política de execução bloquear `npm.ps1`):

```bash
npm ci           # instala dependências com versões travadas
npm run dev      # inicia o servidor local em http://127.0.0.1:5173
npm run lint     # roda ESLint em todo o código-fonte
npm run build    # checa tipos (tsc -b) e gera build de produção em dist/
npm test         # executa toda a suíte de testes unitários (Vitest)
```

## Estrutura principal

- `src/components/`: interface de estúdio (`AvatarPanel`, `ChatPanel`, `StageView`, `SettingsPanel` e abas em `src/components/settings/`).
- `src/hooks/`: estado da aplicação (`useAituberCore`, `useSettings`, `useArbitrator`, `useMemoryManager`, `useVoiceInput`, `useScreenVisionController`, `useObsWebsocket`, etc.).
- `src/lib/`: módulos puros e testados (`chatPipeline`, `settingsSchema`, `safety`, `providerFallback`, `speechPipeline`, `audioProsody`, `visemeLipsync`, `vrmMotionController`, `emotionParser`, `memoryStorage`, `memorySearch`, `cognitiveEngine`, `hardwareProfile`, etc.).
- `server/`: middlewares locais do Vite travados em `127.0.0.1` (`localOrigin`, `stageSyncMiddleware`, `systemProfileMiddleware`, `anthropicProxyMiddleware`).
- `public/avatar/`: 5 avatares VRM padrão licenciados (créditos em [`../docs/licencas-avatares.md`](../docs/licencas-avatares.md) e termos da Miko em [`MIKO_ASSET_TERMS.md`](MIKO_ASSET_TERMS.md)).

> **Uso estritamente local:** o servidor escuta apenas em `127.0.0.1` e rejeita origens externas nos endpoints `/api/*`. Não exponha esta aplicação na internet.
