# Licenças e Créditos dos Avatares Padrão

Este documento registra a origem, a licença, as permissões verificadas e as expressões faciais testadas de cada avatar VRM incluído em `minha-vtuber/public/avatar/`.

- **Data da verificação:** 18/12/2026
- **Política de seleção:** apenas fontes oficiais ou modelos com licença pública clara e permissiva. **Nenhum personagem de terceiros** (anime, jogos, marcas comerciais ou modelos de origem duvidosa) é utilizado.
- **Redistribuição no repositório:** todos os 5 arquivos incluídos em `minha-vtuber/public/avatar/` possuem permissão expressa de redistribuição em seus respectivos termos oficiais (conforme detalhado abaixo).

## Resumo

| ID no app | Nome | Arquivo | Versão VRM | Gênero / Estilo | Tamanho | Autor | Licença | Live / Comercial | Redistribuição | Modificação | Crédito obrigatório | Personalidade padrão |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `default-miko` | Miko (padrão) | `miko.vrm` | VRM 0.x | Feminino | 24,0 MB | Yuki Shindo (AITuber OnAir) | Miko Character Usage Guidelines | Sim | Sim (parte integrante do app) | Sim | Não (recomendado) | `miko-animada` — Miko (Animada) |
| `default-vrm1-sample` | Luna — VRM1 Sample | `vrm1-sample.vrm` | VRM 1.0 | Feminino | 10,3 MB | pixiv Inc. | VRM Public License 1.0 | Sim | Sim | Sim | Não (exibido no app) | `luna-calma` — Luna (Calma) |
| `default-seed-san` | Seed-san | `seed-san.vrm` | VRM 1.0 | Estilizado / Tech | 10,4 MB | VirtualCast, Inc. | VRM Public License 1.0 | Sim | Sim | Sim | **Sim (obrigatório)** | `kaori-sarcastica` — Kaori (Irônica) |
| `default-sakurada-fumiriya` | Sakurada Fumiriya (Masculino) | `sakurada-fumiriya.vrm` | VRM 0.x | Masculino | 18,5 MB | pixiv Inc. (VRoid Studio Beta Sample) | CC0 1.0 Universal (Domínio Público) | Sim | Sim | Sim | Não (exibido no app) | `ren-descontraido` — Ren (Descontraído) |
| `default-arthur-rocketbox` | Arthur — Rocketbox (Homem mais velho) | `arthur-rocketbox.vrm` | VRM 0.x | Masculino | 11,4 MB | Microsoft Rocketbox (conversão VRM por Shapeweld) | MIT License (`Copyright (c) 2020 Microsoft`) | Sim | Sim | Sim | **Sim (obrigatório)** | `arthur-veterano` — Arthur (Veterano) |

---

## Fichas detalhadas

### 1. Miko (padrão) — `default-miko`

- **Arquivo local:** `minha-vtuber/public/avatar/miko.vrm` (25.189.204 bytes / 24,0 MB)
- **Versão do formato:** VRM 0.x (`specVersion: 0.0`)
- **Gênero / estilo:** Feminino
- **Autor:** Yuki Shindo (AITuber OnAir)
- **Link oficial e termos:** <https://miko.aituberonair.com/#terms>
- **Resumo local dos termos:** [`minha-vtuber/MIKO_ASSET_TERMS.md`](../minha-vtuber/MIKO_ASSET_TERMS.md)
- **Licença:** Miko Character Usage Guidelines (em caso de divergência, prevalece o texto oficial em japonês)
- **Data da verificação:** 18/12/2026
- **Personalidade padrão associada:** `miko-animada` — Miko (Animada)
- **Permissões verificadas:**
  - **Uso em live:** permitido (pessoal e comercial).
  - **Uso comercial:** permitido.
  - **Redistribuição:** permitida **como parte integrante de softwares, apps, jogos, vídeos e sites**. É proibida a redistribuição isolada em pacotes/coleções de assets cujo foco principal seja distribuir o arquivo `.vrm` sozinho.
  - **Modificação:** permitida.
  - **Crédito obrigatório:** não obrigatório, mas recomendado sem implicar afiliação oficial ou reivindicar propriedade exclusiva da personagem.
  - **Restrições no metadado embutido:** uso sexual e violento marcados como `Disallow`; uso permitido para `Everyone`.
- **Expressões verificadas no arquivo GLB:**
  - Presets base: `neutral` (`Neutral`), `joy` (`Joy`), `sorrow` (`Sorrow`), `angry` (`Angry`), `fun` (`Fun`), `Surprised` / `surprised`
  - Piscar: `blink` (`Blink`), `blink_l` (`Blink_L`), `blink_r` (`Blink_R`)
  - Lip-sync / vogais: `a` (`A`), `i` (`I`), `u` (`U`), `e` (`E`), `o` (`O`), `jawOpen`
  - Blendshapes ARKit extras: `eyeBlinkLeft`, `eyeBlinkRight`, `mouthPucker`, `mouthFunnel`, `browInnerUp`, `mouthSmileLeft`, `mouthSmileRight`, `mouthFrownLeft`, `mouthFrownRight`, `eyeWideLeft`, `eyeWideRight`, `eyeSquintLeft`, `eyeSquintRight`, `browOuterUpLeft`, `browOuterUpRight`, `browDownLeft`, `browDownRight`.

> Nota técnica: o campo `licenseName` interno do arquivo VRM 0.x registra `Redistribution_Prohibited` (pois o formato antigo não expressa permissão condicional), mas `otherPermissionUrl` aponta para <https://miko.aituberonair.com>, cujos termos oficiais autorizam expressamente a redistribuição como parte integrante de software/aplicativo conforme resumido em `MIKO_ASSET_TERMS.md`.

---

### 2. Luna — VRM1 Sample — `default-vrm1-sample`

- **Arquivo local:** `minha-vtuber/public/avatar/vrm1-sample.vrm` (10.776.032 bytes / 10,3 MB)
- **Arquivo oficial de origem:** `VRM1_Constraint_Twist_Sample.vrm`
- **Versão do formato:** VRM 1.0 (`specVersion: 1.0`, versão do modelo `v1.0.1`)
- **Gênero / estilo:** Feminino
- **Autor:** pixiv Inc. (`(c) 2022 pixiv Inc.`)
- **Link oficial:** <https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample>
- **Licença:** VRM Public License 1.0 — <https://vrm.dev/licenses/1.0/>
- **Data da verificação:** 18/12/2026
- **Personalidade padrão associada:** `luna-calma` — Luna (Calma)
- **Permissões verificadas (metadados `VRMC_vrm.meta`):**
  - **Uso em live:** permitido (`avatarPermission: everyone`).
  - **Uso comercial:** permitido inclusive por empresas (`commercialUsage: corporation`).
  - **Redistribuição:** permitida (`allowRedistribution: true`).
  - **Modificação:** permitida com redistribuição (`modification: allowModificationRedistribution`).
  - **Crédito obrigatório:** não (`creditNotation: unnecessary`), mas exibido normalmente na interface do app.
  - **Restrições no metadado embutido:** uso antissocial ou de ódio não permitido (`allowAntisocialOrHateUsage: false`).
- **Expressões verificadas no arquivo GLB:**
  - Presets base: `neutral`, `happy`, `sad`, `angry`, `surprised`, `relaxed`
  - Piscar: `blink`, `blinkLeft`, `blinkRight`
  - Lip-sync / vogais: `aa`, `ih`, `ou`, `ee`, `oh`
  - Olhar: `lookDown`, `lookLeft`, `lookRight`, `lookUp`
  - Observação: não possui blendshapes ARKit customizados (`expressions.custom` vazio); o app adapta automaticamente `happy` (com `^^` temporário + `relaxed` suave durante a fala) e `surprised` para manter o lip-sync natural.

---

### 3. Seed-san — `default-seed-san`

- **Arquivo local:** `minha-vtuber/public/avatar/seed-san.vrm` (10.917.800 bytes / 10,4 MB)
- **Arquivo oficial de origem:** `Seed-san.vrm`
- **Versão do formato:** VRM 1.0 (`specVersion: 1.0`, versão do modelo `1`)
- **Gênero / estilo:** Estilizado / Tech
- **Autor:** VirtualCast, Inc.
- **Link oficial:** <https://github.com/vrm-c/vrm-specification/tree/master/samples/Seed-san>
- **Licença:** VRM Public License 1.0 — <https://vrm.dev/licenses/1.0/>
- **Data da verificação:** 18/12/2026
- **Personalidade padrão associada:** `kaori-sarcastica` — Kaori (Irônica)
- **Permissões verificadas (metadados `VRMC_vrm.meta`):**
  - **Uso em live:** permitido (`avatarPermission: everyone`).
  - **Uso comercial:** permitido inclusive por empresas (`commercialUsage: corporation`).
  - **Redistribuição:** permitida (`allowRedistribution: true`).
  - **Modificação:** permitida com redistribuição (`modification: allowModificationRedistribution`).
  - **Crédito obrigatório:** **SIM (`creditNotation: required`)** — o app exibe o crédito **VirtualCast, Inc.** com selo de *Crédito obrigatório* na aba Configurações → Avatar.
- **Expressões verificadas no arquivo GLB:**
  - Presets base: `neutral`, `happy`, `sad`, `angry`, `surprised`, `relaxed`
  - Piscar: `blink`, `blinkLeft`, `blinkRight`
  - Lip-sync / vogais: `aa`, `ih`, `ou`, `ee`, `oh`
  - Olhar: `lookDown`, `lookLeft`, `lookRight`, `lookUp`
  - Observação: não possui blendshapes ARKit customizados (`expressions.custom` vazio); o app adapta automaticamente `happy` e `surprised` para manter o lip-sync natural.

---

### 4. Sakurada Fumiriya (Masculino) — `default-sakurada-fumiriya`

- **Arquivo local:** `minha-vtuber/public/avatar/sakurada-fumiriya.vrm` (19.342.280 bytes / 18,5 MB)
- **Arquivo oficial de origem:** modelo oficial de amostra do VRoid Studio Beta (`Sakurada_Fumiriya.vrm`)
- **Versão do formato:** VRM 0.x
- **Gênero / estilo:** Masculino
- **Autor:** pixiv Inc. (VRoid Studio Beta Sample)
- **Link oficial de licença:** <https://vroid.pixiv.help/hc/en-us/articles/4402614652569>
- **Espelho público do arquivo oficial:** <https://github.com/madjin/vrm-samples/blob/master/vroid/beta/Sakurada_Fumiriya.vrm>
- **Licença:** CC0 1.0 Universal (Domínio Público) — <https://creativecommons.org/publicdomain/zero/1.0/>
- **Data da verificação:** 18/12/2026
- **Personalidade padrão associada:** `ren-descontraido` — Ren (Descontraído)
- **Permissões verificadas (metadados `VRM.meta`):**
  - **Uso em live:** permitido (`allowedUserName: Everyone`).
  - **Uso comercial:** permitido (`commercialUssageName: Allow`).
  - **Redistribuição:** totalmente livre (CC0 1.0 Universal).
  - **Modificação:** totalmente livre (CC0 1.0 Universal).
  - **Crédito obrigatório:** não (exibido mesmo assim na interface do app em reconhecimento ao VRoid Studio / pixiv Inc.).
- **Expressões verificadas no arquivo GLB:**
  - Presets base: `neutral` (`Neutral`), `joy` (`Joy`), `sorrow` (`Sorrow`), `angry` (`Angry`), `fun` (`Fun`), `Surprised` (case-sensitive no arquivo, resolvido de forma case-insensitive pelo app)
  - Piscar: `blink` (`Blink`), `blink_l` (`Blink_L`), `blink_r` (`Blink_R`)
  - Lip-sync / vogais: `a` (`A`), `i` (`I`), `u` (`U`), `e` (`E`), `o` (`O`)
  - Observação: não possui blendshapes ARKit customizados; o app adapta automaticamente `happy` e `surprised` (incluindo o matching case-insensitive de `Surprised`) para manter o lip-sync natural.

---

### 5. Arthur — Rocketbox (Homem mais velho) — `default-arthur-rocketbox`

- **Arquivo local:** `minha-vtuber/public/avatar/arthur-rocketbox.vrm` (11.932.400 bytes / 11,4 MB)
- **Arquivo oficial de origem:** Microsoft Rocketbox `Male_Adult_03` convertido para VRM 0.x (`rocketbox-male-adult-03.vrm`)
- **Versão do formato:** VRM 0.x
- **Gênero / estilo:** Masculino (homem mais velho, visual realista)
- **Autor:** Microsoft Rocketbox (conversão VRM por Shapeweld)
- **Repositório oficial da biblioteca:** <https://github.com/microsoft/Microsoft-Rocketbox>
- **Link oficial da licença:** <https://github.com/microsoft/Microsoft-Rocketbox/blob/master/LICENSE.md>
- **Link da conversão VRM:** <https://shapeweld.com/free-vrm-models/rocketbox-male-adult-03>
- **Licença:** MIT License (`Copyright (c) 2020 Microsoft`)
- **Data da verificação:** 18/12/2026
- **Personalidade padrão associada:** `arthur-veterano` — Arthur (Veterano)
- **Permissões verificadas:**
  - **Uso em live:** permitido (pessoal e comercial).
  - **Uso comercial:** permitido.
  - **Redistribuição:** permitida mantendo o aviso de copyright da licença MIT.
  - **Modificação:** permitida mantendo o aviso de copyright da licença MIT.
  - **Crédito obrigatório:** **SIM (aviso de copyright MIT)** — o app exibe o crédito **Microsoft Rocketbox (conversão VRM por Shapeweld)** e a nota da licença MIT (`Copyright (c) 2020 Microsoft`) na aba Configurações → Avatar.
- **Modificação técnica registrada (permitida pela MIT):**
  - O arquivo VRM 0.x original continha os 52 morph targets ARKit nativos na malha principal, porém não definia o grupo `Surprised` em `extensions.VRM.blendShapeMaster.blendShapeGroups`. Foi adicionado o `blendShapeGroup` `Surprised` combinando os morph targets ARKit nativos (`AK_03_BrowInnerUp`, `AK_04_BrowOuterUpLeft`, `AK_05_BrowOuterUpRight`, `AK_21_EyeWideLeft`, `AK_22_EyeWideRight`, `AK_25_JawOpen`) para garantir compatibilidade completa com todas as reações do app.
- **Expressões verificadas no arquivo GLB:**
  - Presets base: `neutral` (`Neutral`), `joy` (`Joy`), `sorrow` (`Sorrow`), `angry` (`Angry`), `fun` (`Fun`), `Surprised`
  - Piscar: `blink` (`Blink`), `blink_l` (`Blink_L`), `blink_r` (`Blink_R`)
  - Lip-sync / vogais: `a` (`A`), `i` (`I`), `u` (`U`), `e` (`E`), `o` (`O`)
  - Olhar: `lookup` (`LookUp`), `lookdown` (`LookDown`), `lookleft` (`LookLeft`), `lookright` (`LookRight`).

---

## Como adicionar ou substituir um avatar padrão no futuro

1. Baixe exclusivamente de fonte oficial com licença clara que permita uso em transmissão ao vivo.
2. Verifique se o modelo não representa personagem de terceiros (anime, jogos ou marcas).
3. Confira nos metadados GLB (`extensions.VRMC_vrm` ou `extensions.VRM`) se todas as expressões obrigatórias estão presentes: `neutral`, `happy`/`joy`, `sad`/`sorrow`, `angry`, `surprised`/`Surprised`, `relaxed`/`fun`, `blink` e `aa`/`a`.
4. Só adicione o arquivo `.vrm` em `minha-vtuber/public/avatar/` se a licença permitir redistribuição.
5. Registre a nova ficha neste documento com data de verificação, autor, links e permissões, atualize `minha-vtuber/src/lib/defaultAvatars.ts` e execute `npx.cmd vitest run src/lib/defaultAvatars.test.ts`.
