<p align="center">
  <img src="assets/logo.png" alt="Vcad" width="140" />
</p>

<h1 align="center">Vcad</h1>

<p align="center">
  <strong>Treino, dieta, bioimpedância e evolução</strong> — no seu celular,<br />
  em português (BR), offline-first, visual preto e branco.
</p>

<p align="center">
  <a href="https://github.com/KairoHenrique/vcad/releases"><img src="https://img.shields.io/badge/versão-2.1.9-e9b949?style=for-the-badge" alt="Versão 2.1.9" /></a>
  <a href="https://github.com/KairoHenrique/vcad"><img src="https://img.shields.io/badge/Android-APK%20nativo-black?style=for-the-badge&logo=android&logoColor=white" alt="Android" /></a>
  <a href="https://github.com/KairoHenrique/vcad/blob/master/updates/latest.json"><img src="https://img.shields.io/badge/atualização-automática-0B3D91?style=for-the-badge" alt="Update" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-ativo-success" alt="status" />
  <img src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white" alt="Expo" />
  <img src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?logo=react&logoColor=black" alt="RN" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TS" />
  <img src="https://img.shields.io/badge/SQLite-local-003B57?logo=sqlite&logoColor=white" alt="SQLite" />
  <a href="https://github.com/KairoHenrique"><img src="https://img.shields.io/badge/GitHub-KairoHenrique-181717?logo=github" alt="GitHub" /></a>
</p>

| | |
|---|---|
| **Repositório** | [github.com/KairoHenrique/vcad](https://github.com/KairoHenrique/vcad) |
| **Versão** | `2.1.9` (`versionCode` 13) |
| **Plataforma** | Android (APK / development build) |
| **Idioma** | Português (BR) |
| **Dados** | 100% locais (SQLite + AsyncStorage) |
| **Atualização** | [`updates/latest.json`](./updates/latest.json) |
| **Contato** | [kairohenrique293@gmail.com](mailto:kairohenrique293@gmail.com) |

---

## Índice

<table>
<tr>
<td width="50%" valign="top">

1. [Visão geral](#1-visão-geral)
2. [Para quem é](#2-para-quem-é)
3. [Primeiros passos](#3-primeiros-passos)
4. [Abas do app](#4-abas-do-app)
5. [Exemplos de uso](#5-exemplos-de-uso)
6. [Início e saldo do dia](#6-início-e-saldo-do-dia)
7. [Treino](#7-treino)

</td>
<td width="50%" valign="top">

8. [Dieta](#8-dieta)
9. [Peso e bioimpedância](#9-peso-e-bioimpedância)
10. [Seu Coach (IA)](#10-seu-coach-ia)
11. [Dados e evolução](#11-dados-e-evolução)
12. [Atualizações no celular](#12-atualizações-no-celular)
13. [Privacidade](#13-privacidade)
14. [Stack, build e estrutura](#14-stack-build-e-estrutura)
15. [Autor](#15-autor)

</td>
</tr>
</table>

---

## 1. Visão geral

O **Vcad** junta no mesmo app o que normalmente fica espalhado em planilha, WhatsApp e três aplicativos diferentes:

- **treino** — fichas, execução ao vivo, descanso, recordes
- **dieta** — diário, metas, alimentos brasileiros, receitas
- **peso / bioimpedância** — balança BLE + 16 métricas
- **evolução** — gráficos do que você realmente registrou
- **Seu Coach** — IA com a *sua* chave (BYOK), falando só de academia

Tudo é **offline-first**: o banco fica no aparelho. Sem login obrigatório. Visual **preto e branco**, direto, sem distração.

### Em uma frase

> Treino + dieta + balança + evolução + coach pessoal, no Android, com os seus dados no seu celular.

---

## 2. Para quem é

| Perfil | O que resolve |
|--------|----------------|
| Quem treina musculação / calistenia | Ficha, séries feitas vs esperadas, timer, histórico de carga |
| Quem acompanha dieta de verdade | Diário por refeição, macros, água, meta e déficit |
| Quem tem balança de bioimpedância | Pesagem BLE, 16 métricas, comparação com a última |
| Quem quer IA sem entregar conta do app | Cola a própria API key e usa o **Seu Coach** |

---

## 3. Primeiros passos

1. Instale o APK (Release do GitHub ou build local).  
2. No onboarding, informe nome, sexo, idade, altura, peso, atividade e objetivo.  
3. O app calcula **meta de kcal**, macros, água e passos.  
4. (Opcional) Conecte **Health Connect / Samsung Health** no Início.  
5. (Opcional) Em **Coach**, cole sua chave Gemini (ou OpenAI) — é a *sua* chave.  
6. Monte uma ficha ou importe um JSON de `fichas/`.  
7. Comece a lançar comida e treinos — o dashboard passa a fazer sentido.

> Na primeira abertura o banco SQLite é criado e o catálogo TACO (~623 alimentos) é semeado localmente.

---

## 4. Abas do app

| Aba | Função |
|-----|--------|
| **Início** | Saldo do dia, Health Connect, calendário, perfil, backup |
| **Treino** | Fichas, treino ao vivo, exercícios, timer |
| **Dieta** | Diário, receitas, alimentos, metas |
| **Peso** | BLE, métricas, histórico |
| **Coach** | Seu Coach (chat + ações 1 toque) |
| **Dados** | Gráficos de evolução |

---

## 5. Exemplos de uso

### Exemplo A — Segunda-feira de treino + almoço

1. **Treino** → abre a ficha “Full Body A” → inicia treino ao vivo.  
2. Faz agachamento `4×8`: preenche carga/reps; o app sugere a série anterior.  
3. Ao terminar a série, usa o **timer** (ex.: 90s).  
4. Depois do treino, **Dieta** → Almoço → **Alimento** → busca “Arroz branco cozido” → 150 g.  
5. Lança “Peito de frango grelhado” 120 g.  
6. No **Início**, vê kcal restantes e macros do dia.

### Exemplo B — Lanche industrial com código de barras

1. **Dieta** → **Alimentos** → **Escanear código**.  
2. Mira o EAN da barra de proteína.  
3. Se existir no Open Food Facts → salva no cache local e abre o lançamento.  
4. Se não achar → abre **Novo alimento** já com o código preenchido → você completa kcal/macros e salva.

### Exemplo C — Rótulo pela foto

1. **Dieta** → **Ler por foto** → Câmera (ou Galeria).  
2. Fotografa a tabela nutricional.  
3. O Gemini Vision devolve nome, porção e macros **por 100 g**.  
4. Você confere o formulário e salva no banco.

### Exemplo D — Pedir ficha ao Seu Coach

1. **Coach** → “Monta um ABC full body 3× na semana, foco hipertrofia, 45 min.”  
2. Ele explica a lógica e manda a ficha estruturada.  
3. Você toca **Salvar ficha** → ela aparece em **Treino**.

### Exemplo E — Registrar o que comeu via chat

1. “Almocei 4 colheres de arroz, feijão, 150 g de patinho e salada.”  
2. O coach pergunta se pode registrar.  
3. Você confirma → ele estima macros e oferece **Registrar no app**.  
4. O item entra no diário da refeição certa.

### Exemplo F — Pesagem na balança

1. **Peso** → conectar / pesar na balança OKOK.  
2. O app mostra o peso e grava bioimpedância.  
3. Em **Métricas**, vê as 16 faixas.  
4. Em **Organizar**, segura “Gordura %” e arrasta para cima se quiser ela no topo.

---

## 6. Início e saldo do dia

O card principal mostra:

- **Comido** vs **limite do dia** (sua meta de kcal)
- **Gasto** (TMB / Health Connect quando disponível)
- Texto do tipo “X kcal abaixo/acima”
- Linha de guia: déficit ou superávit alvo vs manutenção média (TDEE)

### Water e Health

- Atalhos de água (+250 / +500 / …) editáveis em **Metas**
- Sync Samsung Health via Health Connect (passos, kcal ativas, etc.)

### Backup

No perfil: exportar / importar JSON completo do app (treino, dieta, pesagens, preferências).

---

## 7. Treino

### Fichas

- Crie fichas com exercícios, séries esperadas, reps e descanso.  
- Importe exemplos em `fichas/` (JSON).  
- Exporte uma ficha para mandar para outro celular.

### Treino ao vivo (por etapas)

Não é uma lista eterna: você foca **um exercício por vez**.

- Preenche séries (carga × reps)
- Apaga série se errou
- Volta no exercício anterior para corrigir
- O app avança sozinho depois; setas também funcionam
- Coluna **Anterior** = último treino daquele exercício
- **PR** quando bate recorde

### Timer de descanso

Flutuante, com atalhos (25s, 30s, 50s, 90s, 120s, ±15s). Vibra / alerta ao zerar.

---

## 8. Dieta

### Diário

Refeições fixas:

`Café da Manhã` · `Almoço` · `Lanche da Tarde` · `Jantar` · `Pré / Pós-Treino`

Em cada grupo:

- **Alimento** — busca no banco / receita  
- **Só kcal** — lançamento rápido sem detalhar o alimento  
- **Editar** — liga modo edição do grupo; toque ou lápis abrem o item  
- **Segurar** o item também abre edição (nome, gramas, macros, refeição)  
- Lixeira vermelha com confirmação

### Metas

- Limite de kcal do dia  
- Proteína / carbo / gordura (g)  
- Água (ml) e botões rápidos  

O card do diário mostra **limite**, **restante**, manutenção média e faixa de déficit/superávit ideal pro objetivo (emagrecer, hipertrofia, etc.).

### Alimentos (TACO + cache)

- Busca por nome, categoria, marca ou código  
- Badges: `TACO`, `OFF`, `SEU`  
- Resultados online do Open Food Facts aparecem abaixo; ao tocar, grava no SQLite  
- **Baixar OFF BR** — pacote compacto (`updates/off-br-pack.json.gz`) só com EAN BR (`789`/`790`) + macros; gera com `npm run offpack:build` e importa no SQLite para scanner offline  

### Scanner e foto

| Botão | Fluxo |
|-------|--------|
| **Escanear código** | Câmera + mira + lanterna → cache local (TACO/OFF BR) → API OFF se online → cadastro com EAN |
| **Ler por foto** | Câmera ou galeria → visão → formulário para confirmar |

Códigos suportados no scanner: `ean13`, `ean8`, `upc_a`, `upc_e`.

---

## 9. Peso e bioimpedância

### Pesagem

1. Registre a balança (BLE).  
2. Pese — o app lê o pacote e calcula / completa as métricas.  
3. Compara com a última: diferença de peso, melhor dos 30 dias, falta para a meta.

### 16 métricas (OKOK)

Peso, IMC, gordura %, gordura kg, SMM %, SMM kg, músculo total, LBM, água, visceral, óssea, proteína, obesidade, TMB, idade metabólica…

Cada card tem barra de faixa (baixo → excelente → alto) em P&B.

### Organizar

- **Organizar** → segura a linha → arrasta para cima/baixo (como ícone de app).  
- As outras abrem espaço.  
- **Salvar ordem**.  
- Sem ocultar: todas ficam visíveis; só a ordem muda.

---

## 10. Seu Coach (IA)

Identidade na UI: **Seu Coach** (não é um bot genérico).  
Cumprimento: *“Oi, {seu nome} — eu sou seu coach”*.

### Como conectar

1. Íque na chave (escudo) no topo do Coach.  
2. Escolha Gemini (recomendado) ou OpenAI / compatível.  
3. Cole a API key — fica no **Secure Store**.  
4. Modelo Gemini: o app tenta vários automaticamente se um falhar.

### O que ele faz bem

| Pedido (exemplo) | Resultado |
|------------------|-----------|
| “Monta upper/lower 4×” | Explica + botão salvar ficha |
| “Ajusta meu volume de peito” | Usa seus treinos recentes (se “Usar meus dados” estiver on) |
| “Registra esse almoço…” | Pergunta confirmação → card no diário |
| “Estou em déficit de 400 kcal, ok?” | Cruza meta + o que você já comeu hoje |

### O que ele *não* faz

- Não analisa print do Samsung Health / balança no chat  
- Não responde assunto fora de academia / dieta / corpo  
- Não inventa seus números se o contexto estiver desligado  

Toggle **Usar meus dados** + **Ver**: mostra o resumo humano (sem JSON cru) do que seria enviado.

---

## 11. Dados e evolução

Gráficos monocromáticos:

1. Peso e % gordura ao longo do tempo  
2. Kcal ingeridas × gasto (7 / 30 dias)  
3. Carga máxima e volume — **só exercícios com séries registradas**  
4. Macros do dia + heatmap de consistência  

Se não treinou o exercício, ele não aparece na evolução (evita lista poluída).

---

## 12. Atualizações no celular

O app consulta o manifesto público:

**[`updates/latest.json`](./updates/latest.json)**

```
https://raw.githubusercontent.com/KairoHenrique/vcad/master/updates/latest.json
```

Quando a `versionCode` do manifesto for **maior** que a instalada:

| Botão | Efeito |
|-------|--------|
| **Atualizar agora** | Abre o APK do Release |
| **Depois** | Silencia ~24 h |
| **Pular esta versão** | Não insiste nessa versão |

Forçar update: `"force": true` ou `minVersionCode` > build atual.

### Publicar versão nova

1. Bump em `app.json`, `package.json`, `src/config/appVersion.ts`.  
2. Build do APK → Release no GitHub com asset `Vcad.apk`.  
3. Atualize `updates/latest.json` (`version`, `versionCode`, `notes`, `apkUrl`).  
4. `git push` — quem já tem o checador recebe o aviso.

---

## 13. Privacidade

| Dado | Onde fica |
|------|-----------|
| Treino, dieta, pesagens | SQLite no aparelho |
| Health Connect / BLE | Só no dispositivo |
| Chave da IA | Secure Store (BYOK) |
| Contexto do coach | Opt-in |
| Update check | Só o JSON público; APK só se a pessoa tocar em Atualizar |

Sem login obrigatório. Sem nuvem obrigatória de treino/dieta.

---

## 14. Stack, build e estrutura

| Camada | Tecnologia |
|--------|------------|
| App | Expo SDK 58 · React Native · TypeScript |
| Banco | `expo-sqlite` + AsyncStorage |
| Saúde | Health Connect |
| Balança | `react-native-ble-plx` |
| Câmera / foto | `expo-camera` · `expo-image-picker` |
| Coach | Gemini / OpenAI REST (BYOK) |

> Precisa de **APK nativo**. Expo Go não carrega BLE / Health / câmera completa deste projeto.

```bash
npm install
npm run typecheck
npx expo prebuild --platform android
npx expo run:android
```

Release:

```bash
cd android
./gradlew assembleRelease
```

Artefato: `android/app/build/outputs/apk/release/`.

### Estrutura

```
vcad/
├── App.tsx                 # shell, abas, modal de update
├── app.json
├── updates/latest.json     # canal público de versão
├── assets/
├── fichas/                 # exemplos de fichas JSON
├── plugins/
└── src/
    ├── screens/
    ├── database/db.ts
    ├── data/seedFoods.ts
    ├── services/
    └── components/
```

---

## 15. Autor

<div align="center">
  <a href="https://github.com/KairoHenrique">
    <img src="https://github.com/KairoHenrique.png?size=120" width="120" alt="Kairo Henrique" />
  </a>
  <br />
  <strong>Kairo Henrique Ferreira Martins</strong>
  <br />
  Estudante de Engenharia de Computação — CEFET-MG, Campus Divinópolis
  <br />
  <a href="https://github.com/KairoHenrique">github.com/KairoHenrique</a>
  ·
  <a href="mailto:kairohenrique293@gmail.com">kairohenrique293@gmail.com</a>
</div>

---

© Kairo Henrique Ferreira Martins — Vcad
