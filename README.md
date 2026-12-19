# IA VTuber

Aplicativo local de **IA VTuber** com avatar 3D em VRM, leitura do chat da Twitch, microfone em português do Brasil, voz local reserva (**Kokoro-FastAPI**) e **Modo Palco** pronto para o OBS Studio — sem Docker e sem serviços pagos obrigatórios.

![Interface principal do estúdio IA VTuber](docs/screenshots/studio-principal.png)

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/studio-arthur.png" alt="Avatar masculino mais velho acenando no estúdio" />
      <br /><sub>Múltiplos avatares VRM com expressões e gestos</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/configuracoes-avatar.png" alt="Configurações de avatar, créditos e controles" />
      <br /><sub>Configurações de estúdio, créditos e mapeamento facial</sub>
    </td>
  </tr>
</table>

---

## Recursos

- **Avatares VRM 3D com presença viva:** 5 modelos licenciados inclusos (femininos, estilizado, masculino jovem e homem mais velho) + importação de `.vrm` local em IndexedDB, lip-sync por visemas reais (`aa`, `ih`, `ou`, `ee`, `oh`), expressões faciais automáticas e mapeáveis, balanço corporal/gesticulação expressiva durante a fala, 11 gestos (também usados em ações espontâneas em repouso), *Thinking Pose*, olhar dinâmico (`vrm.lookAt`), suporte a `.vrma` e Soundboard/SFX.
- **IA e Voz com streaming e reserva automática:** lista ordenada de provedores grátis (Gemini, Groq, Cerebras, Mistral, OpenRouter, OpenAI-compatível/local) + provedores pagos opcionais **BYOK** desligados por padrão (Anthropic Claude com Prompt Caching via proxy local, OpenAI, Grok e DeepSeek). Na voz: streaming frase a frase com trimming de silêncio, pausas naturais e micro-respiração, fallback entre Gemini TTS, Azure, Cartesia, ElevenLabs e Inworld, e **Kokoro local** sempre como último recurso offline.
- **Auto-detecção de hardware e perfis recomendados:** detecta CPU, RAM, GPU/VRAM e serviços locais (Kokoro, Ollama, LM Studio, Whisper) e sugere 5 perfis de desempenho — inclusive reservando VRAM para jogos pesados em paralelo e ajustando FPS/escala 3D.
- **Visão de Tela segura e OBS WebSocket local:** captura de janela específica, Câmera Virtual OBS ou captura direta de fonte via OBS WebSocket v5 (`127.0.0.1`), com máscaras de privacidade, detecção local de mudança (`dHash`), modos Passivo/Proativo e VLM local opcional em 2 estágios.
- **Chat da Twitch + Microfone com VAD/STT e *barge-in*:** leitura anônima via WebSocket IRC com cargos (Streamer, Mod, VIP, Sub/Fundador, Viewer), filtro de bots/comandos, microfone em pt-BR (Web Speech, Groq Whisper, Whisper local ou Deepgram) com interrupção natural (*barge-in*) opcional e árbitro de prioridades.
- **Personalidades, camada cognitiva e memórias locais:** editor completo de personalidades, humor contínuo (*Mood Decay*), anti-repetição em pt-BR, resumo *rolling* da live, busca híbrida local (BM25 + trigrams) sobre memórias no IndexedDB e comando `esquece de mim` no chat.
- **Segurança:** filtro editável na entrada e antes da voz, proteção contra injeção de prompt (inclusive para texto visto na tela), bloqueio de dados pessoais/chaves, proxies travados em `127.0.0.1` e botão de parada imediata (`Parar tudo`).
- **Modo Palco para OBS:** tela limpa (`?palco=1`) sincronizada em tempo real com fundo verde Chroma Key, cor sólida ou transparente e legendas opcionais.

> **Uso estritamente local:** o app roda exclusivamente em `127.0.0.1`, as chaves de API ficam salvas apenas no navegador (`localStorage`) e nunca são enviadas para o Git. Não hospede este aplicativo na internet.

---

## Instalação rápida

Os scripts verificam apenas `Node.js` e `uv` (pedindo confirmação antes de instalar qualquer dependência) e detectam automaticamente **GPU NVIDIA (CUDA)** ou **CPU**.

### Opção recomendada: baixar `.zip` pronto (sem precisar de Git)

1. Baixe o arquivo `ia-vtuber-v*.zip` mais recente na aba **Releases** do repositório e extraia a pasta.
2. **Windows:** dê duplo clique em `instalar.bat` e depois execute `iniciar.bat`.
3. **Linux:** abra o terminal na pasta extraída e execute:

```bash
chmod +x instalar.sh iniciar.sh
./instalar.sh
./iniciar.sh
```

### Alternativa: clonar o repositório

**Windows:**

```powershell
git clone https://github.com/lucasbartolomeu1/vtuber-ia.git
cd vtuber-ia
.\instalar.bat
.\iniciar.bat
```

**Linux:**

```bash
git clone https://github.com/lucasbartolomeu1/vtuber-ia.git
cd vtuber-ia
chmod +x instalar.sh iniciar.sh
./instalar.sh
./iniciar.sh
```

O iniciador sobe juntos o **Kokoro-FastAPI** (`http://localhost:8880/v1`, se instalado) e o **app** (`http://localhost:5173`), abre o navegador automaticamente e encerra ambos os processos ao fechar. Em PCs ultra-leves ou com pouco espaço em disco, você pode pular o Kokoro local rodando `.\instalar.bat -SkipKokoro` (Windows) ou `./instalar.sh --sem-kokoro` (Linux).

<details>
<summary>Espaço em disco e versões fixadas</summary>

| Modo | Download local (ignorado pelo Git) | Espaço aproximado |
|---|---|---|
| **GPU NVIDIA (CUDA)** | `vtuber-ia/node_modules/` + `kokoro-fastapi/` (Python 3.12, PyTorch 2.8.0+cu126, Kokoro-82M v1.0) | ~7,7 GB |
| **Somente CPU** | `vtuber-ia/node_modules/` + `kokoro-fastapi/` (Python 3.12, PyTorch 2.8.0 CPU, Kokoro-82M v1.0) | ~1,5 a 2,5 GB |
| **Somente nuvem (`-SkipKokoro` / `--sem-kokoro`)** | `vtuber-ia/node_modules/` | ~350 MB |

- **Kokoro-FastAPI:** `v0.10.0` (vozes pt-BR `pf_dora`, `pm_alex`, `pm_santa`)
- **Python (via `uv`):** `3.12`
- **Frontend:** versões travadas em `vtuber-ia/package-lock.json`

</details>

---

## Uso no OBS Studio

Deixe o **Painel de controle** aberto no **Google Chrome** (`http://localhost:5173/`, onde funciona o microfone via Web Speech API) e capture apenas o **Modo Palco** (`http://localhost:5173/?palco=1`):

| Modo de captura | Como usar |
|---|---|
| **Captura de Janela + Chroma Key** *(recomendado)* | Clique em **Palco OBS** no painel e aplique o filtro **Chroma Key (Verde)** no OBS. Suporta avatares `.vrm` importados localmente. |
| **Fonte de Navegador (Transparente)** | Em **Configurações → Palco (OBS)** escolha fundo **Transparente** e crie uma Fonte de Navegador apontando para `http://localhost:5173/?palco=1`. |

<details>
<summary>Passo a passo de áudio, Chroma Key e checklist pré-live</summary>

- **Chroma Key:** similaridade `380–420`, suavidade `70–100`, redução de derramamento `90–120`. No Windows 10/11, use o método de captura **Windows 10 (1903 e posterior)**.
- **Áudio da IA no Windows:** adicione **Captura de Áudio de Aplicativo** selecionando o Google Chrome (`chrome.exe`).
- **Áudio da IA no Linux:** use **PipeWire Audio Capture** (`obs-pipewire-audio-capture`) selecionando o Chrome/Chromium ou um sink virtual no PulseAudio.
- **Evitar eco:** use fone de ouvido, mantenha o **Monitoramento desativado** na fonte de áudio da IA no OBS e ative **Supressão de Ruído (RNNoise)** no seu microfone.
- **Checklist pré-live:** `iniciar.bat` / `./iniciar.sh` rodando, fone conectado, provedores de IA/Voz verificados, Twitch conectada, microfone testado, Modo Palco enquadrado e atalhos de emergência conferidos.

</details>

---

## Atalhos de teclado

| Atalho | Ação |
|---|---|
| `Alt + M` | Mutar / ativar voz da IA |
| `Alt + S` | Pular fala atual |
| `Alt + P` ou `Shift + Esc` | Parar tudo / retomar (emergência) |
| `Alt + O` | Abrir janela do Modo Palco (`?palco=1`) |
| `?` ou `Alt + H` | Abrir ajuda de atalhos |

---

## Documentação e licença

- **Licença do código:** [MIT](LICENSE) *(os avatares VRM inclusos seguem suas respectivas licenças oficiais)*
- **Licenças e créditos dos avatares padrão:** [`docs/licencas-avatares.md`](docs/licencas-avatares.md)
- **Comparativo de provedores de voz (TTS):** [`docs/provedores-tts.md`](docs/provedores-tts.md)
