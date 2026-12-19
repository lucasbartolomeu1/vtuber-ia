# Pesquisa de Provedores de TTS (Camada Gratuita) e Endpoints de LLM

**Data da pesquisa:** 16/12/2026  
**Objetivo:** Selecionar de 2 a 4 provedores de TTS com camada gratuita para compor a lista de reserva da **Fase 4.5** (além do **Gemini TTS** como principal e do **Kokoro local** sempre por último), usando apenas APIs oficiais e respeitando os termos de uso de cada serviço.

---

## 1. Tabela comparativa de provedores de TTS

> Critérios avaliados com base na documentação oficial e páginas de preços de cada provedor em **16/12/2026**.

| Provedor | Cota grátis mensal | Exige cartão ou faturamento? | Cota é recorrente? | Plano grátis permite uso em live / comercial? | Qualidade em pt-BR | Latência | CORS no navegador (ou precisa proxy local?) | Suporte no `@aituber-onair/voice` |
|---|---|---|---|---|---|---|---|---|
| **Gemini TTS** *(principal)* | Limites diários do AI Studio (RPD/RPM por projeto; reinicia à meia-noite PT) | Não | Sim (diária) | Sim (verificar termos do AI Studio; Google pode usar dados da camada grátis) | Muito boa (aceita `voice_...` e 30 vozes) | Média (áudio completo, sem streaming) | Direto no navegador | **Sim** (`GeminiTtsEngine`) |
| **Inworld TTS** (`inworld-tts-2` / `inworld-tts-2-flash`) | **Cota única de teste** (até ~70 min de TTS no plano On-Demand; **não renova mensalmente** no plano grátis) | Não para testar (cartão só ao assinar planos pagos ou comprar créditos) | **Não** (cota única de teste; renovação mensal só em planos pagos) | **Sim** (licença comercial incluída) | Muito boa (pt-BR é idioma Tier 1; vozes `Davi`, `Caio`) | Baixa (~150–300 ms) | Recomenda proxy local (`/api/inworld`) | **Sim** (`InworldEngine`) |
| **Azure AI Speech (Tier F0)** | **500.000 caracteres/mês** em vozes Neurais | **Sim** (cartão obrigatório para criar conta Azure; tier F0 trava em HTTP 429 e **não cobra** excedente) | Sim (mensal, sem expiração) | **Sim** (uso comercial/live permitido) | Excelente (`pt-BR-FranciscaNeural`, `pt-BR-ThalitaMultilingualNeural`, `pt-BR-AntonioNeural`) | Baixa (~200–400 ms) | Recomenda proxy local ou chamada REST com `Ocp-Apim-Subscription-Key` | **Não** (REST SSML simples implementado no app) |
| **Cartesia (Sonic 3.6)** | **20.000 créditos/mês** (~20 mil caracteres / ~27 min de áudio) | Não | Sim (mensal) | **Não** (apenas uso pessoal/testes; comercial a partir do plano Pro) | Boa (suporte nativo a `pt`) | Ultrabaixa (<100–200 ms) | Pode exigir proxy local (`/api/cartesia`) conforme origem | **Sim** (`CartesiaEngine`) |
| **ElevenLabs** (`eleven_flash_v2_5` / `eleven_multilingual_v2`) | **10.000 créditos/mês** (~10 mil caracteres; ~10–20 min com Flash) | Não | Sim (mensal) | **Não** (apenas testes/não-comercial e exige atribuição; comercial a partir do Starter) | Excelente (referência em naturalidade pt-BR) | Baixa (Flash v2.5 ~150–300 ms) | Pode sofrer bloqueio de CORS; recomenda proxy local (`/api/elevenlabs`) | **Sim** (`ElevenLabsEngine`) |
| **Google Cloud TTS** | 4M Standard, 4M WaveNet, 1M Neural2, 1M Chirp 3 HD | **Sim** (conta de faturamento ativa obrigatória; **cobra automaticamente** se passar da cota) | Sim (mensal) | **Sim** | Excelente (Neural2 e Chirp 3 HD em pt-BR) | Baixa (~200–400 ms) | Requer proxy/backend autenticado | **Não** |
| **Deepgram (Aura-2 / Flux TTS)** | US$ 200 em créditos iniciais (não renova mensalmente) | Não | **Não** (crédito único até acabar) | Sim (enquanto houver crédito) | Limitada no pacote: `DeepgramEngine` do `@aituber-onair/voice` suporta só `en` e `ja`; pt-BR só no Flux mais recente | Baixa (~200 ms) | **Não** — requer proxy local (`/api/deepgram`, já no `vite.config.ts`) | **Sim** (`DeepgramEngine`, apenas `en`/`ja`) |
| **Fish Audio** | 8.000 créditos/mês no app web (NÃO vale na API); modelo grátis `s2.1-pro-free` encerrou em 30/11/2026 | Para uso contínuo na API, exige saldo pré-pago | Web: sim / API: não | **Não** no plano gratuito | Muito boa (suporte a pt-BR e tags de emoção) | Média/Baixa | **Não** — requer proxy local (`/api/fish-audio`, já no `vite.config.ts`) | **Sim** (`FishAudioEngine`) |
| **Kokoro local** (`Kokoro-FastAPI v0.10.0`) *(sempre por último)* | **Ilimitado** (roda na sua GPU/CPU) | Não | Ilimitado | **Sim** (Apache 2.0) | Boa (`pf_dora`, `pm_alex`, `pm_santa` + mistura de vozes) | Muito baixa (~450 ms em GPU NVIDIA) | **Sim** (`http://localhost:8880/v1`, CORS liberado) | **Sim** (`OpenAiCompatibleEngine`) |
| **Piper TTS (local)** | **Ilimitado** (roda localmente em CPU) | Não | Ilimitado | **Sim** (MIT) | Razoável/Boa (`pt_BR-faber-medium`, `cadu`, `jeff`, `edresson`) | Ultrabaixa mesmo em CPU (<150 ms) | Requer servidor HTTP local (ou WASM) | Parcial (`PiperPlusEngine` é voltado a japonês/WASM) |

---

## 2. Provedores escolhidos para a lista de reserva (Fase 4.5)

Ordem padrão na fila de voz do app (totalmente editável, exceto o **Kokoro**, que permanece sempre como último recurso):

1. **Gemini TTS** *(principal — ligado por padrão)*
2. **Azure AI Speech (Tier F0)** *(reserva 1 — desligado por padrão até configurar chave)*
   - **Justificativa:** Maior cota gratuita recorrente com **uso comercial/live permitido** (**500.000 caracteres/mês** em vozes neurais excelentes como `pt-BR-FranciscaNeural`) e **teto rígido** no plano F0 (retorna HTTP 429 ao atingir o limite, **sem cobrança automática**). Como **exige cartão de crédito na criação da conta Azure**, entra **desligado por padrão** com aviso explícito no app.
3. **Cartesia (Sonic)** *(reserva 2 — desligado por padrão com aviso)*
   - **Justificativa:** **20.000 créditos/mês recorrentes**, sem cartão, latência ultrabaixa e suporte nativo no `@aituber-onair/voice` (`CartesiaEngine`) com idioma `pt`. Entra **desligado por padrão** com aviso claro de que o **plano gratuito NÃO permite uso comercial/live monetizada**.
4. **ElevenLabs** *(reserva 3 — desligado por padrão com aviso)*
   - **Justificativa:** Qualidade referência em português do Brasil (`eleven_flash_v2_5`), **10.000 créditos/mês recorrentes**, sem cartão e suporte nativo no `@aituber-onair/voice` (`ElevenLabsEngine`). Entra **desligado por padrão** com aviso claro de que o **plano gratuito NÃO permite uso comercial** e exige atribuição.
5. **Inworld TTS** *(reserva 4 — desligado por padrão com aviso)*
   - **Justificativa:** Suporta **pt-BR Tier 1** (`Davi`, `Caio`), permite uso comercial e já é nativo no `@aituber-onair/voice` (`InworldEngine`). Porém, conforme verificado em `inworld.ai/pricing` em 16/12/2026, o saldo gratuito de até ~70 min de TTS é uma **cota única de teste** (sem renovação mensal no plano grátis), por isso entra **desligado por padrão** com esse aviso explícito.
6. **Kokoro local (`Kokoro-FastAPI`)** *(sempre último recurso — obrigatório, ligado por padrão)*
   - **Justificativa:** Ilimitado, 100% gratuito, offline, licença Apache 2.0 e já integrado ao instalador portátil (`iniciar.bat` / `./iniciar.sh`). Garante que a VTuber nunca fique muda.

### Por que os demais ficaram de fora da reserva padrão?
- **Google Cloud TTS:** Embora tenha cota mensal grande, **exige conta de faturamento ativa e cobra automaticamente** se o limite mensal for ultrapassado, contrariando a regra de custo zero sem risco de cobrança surpresa.
- **Deepgram:** Crédito inicial de US$ 200 não é recorrente e o `DeepgramEngine` do `@aituber-onair/voice` suporta apenas inglês e japonês.
- **Fish Audio:** Créditos gratuitos do app web não valem na API de desenvolvedor, o modelo gratuito `s2.1-pro-free` expirou em 30/11/2026 e o plano gratuito não permite uso comercial.
- **Piper local:** Excelente alternativa offline em CPU, mas com qualidade em pt-BR inferior ao Kokoro já instalado localmente; pode ser usado opcionalmente via servidor HTTP compatível caso o usuário queira.

---

## 3. Referência rápida dos provedores de LLM (Fase 4.5)

Todos os provedores de LLM abaixo usam a mesma personalidade, regras de segurança e filtro de saída da Fase 4:

| Provedor | Endpoint oficial | Modelo padrão sugerido | Limites da camada gratuita (ref. 16/12/2026) | Reset / Observações |
|---|---|---|---|---|
| **Gemini** *(principal)* | Google AI Studio (`@aituber-onair/core` nativo) | `gemini-3.5-flash-lite` | RPM/RPD por projeto e modelo (conferir no AI Studio) | Cota diária (RPD) reinicia à **meia-noite do horário do Pacífico (`America/Los_Angeles`)**. |
| **Groq** | `https://api.groq.com/openai/v1/chat/completions` | `llama-3.1-8b-instant` (ou `llama-3.3-70b-versatile`) | Camada grátis sem cartão; limites por modelo variam no console Groq (`console.groq.com/docs/rate-limits`) | OpenAI-compatível; `GET /openai/v1/models` lista modelos ao vivo. |
| **Cerebras** | `https://api.cerebras.ai/v1/chat/completions` | `qwen-3.8-27b` (ou `gpt-oss-120b`) | Trial de US$ 5 por 30 dias (exige verificação de pagamento; pausa ao acabar) | OpenAI-compatível; entra **desligado por padrão** com aviso de cartão/trial. |
| **Mistral** | `https://api.mistral.ai/v1/chat/completions` | `mistral-small-latest` | Conta Free no Mistral Studio pode exigir créditos pré-pagos na API (HTTP 402/429) | Nativo no `@aituber-onair/core` / OpenAI-compatível; entra **desligado por padrão** com aviso. |
| **OpenRouter** | `https://openrouter.ai/api/v1/chat/completions` | `openrouter/free` | 20 RPM e 50 RPD para contas sem US$ 10 em créditos (1.000 RPD com US$ 10+ comprados) | Reinicia às **00:00 UTC**. Sem cartão para os 50 RPD gratuitos. |
| **OpenAI-compatível (genérico)** | Configurável (ex.: `http://localhost:11434/v1/chat/completions` para Ollama) | Configurável (ex.: `llama3.2`) | Sem cota (se local) ou conforme provedor escolhido | Aceita URL, modelo e chave opcional. |

---

## 4. Fontes oficiais consultadas (16/12/2026)
- Google AI Studio / Gemini API Rate Limits: `ai.google.dev/gemini-api/docs/rate-limits`
- Google Cloud Text-to-Speech Pricing: `cloud.google.com/text-to-speech/pricing`
- Microsoft Azure AI Speech Pricing (F0): `azure.microsoft.com/pricing/details/cognitive-services/speech-services`
- Inworld AI Pricing & TTS Docs: `inworld.ai/pricing`, `docs.inworld.ai/docs/tts`
- Cartesia Pricing & Sonic Docs: `cartesia.ai/pricing`, `docs.cartesia.ai`
- ElevenLabs Pricing & Terms: `elevenlabs.io/pricing`
- Deepgram Pricing & Aura/Flux Docs: `deepgram.com/pricing`, `developers.deepgram.com`
- Fish Audio Pricing & Docs: `fish.audio/pricing`, `docs.fish.audio`
- Groq Rate Limits: `console.groq.com/docs/rate-limits`
- Cerebras Inference Limits: `inference-docs.cerebras.ai/support/rate-limits`
- Mistral API & Rate Limits: `docs.mistral.ai`
- OpenRouter Rate Limits: `openrouter.ai/docs/api-reference/limits`
- Piper Voices (`rhasspy/piper-voices`): `huggingface.co/rhasspy/piper-voices/tree/main/pt/pt_BR`
- Pacote local `@aituber-onair/voice` (`v0.26.33` via `@aituber-onair/core`)
