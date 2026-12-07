<p align="center">
  <img src="assets/logo.png" alt="Vcad" width="140" />
</p>

<h1 align="center">Vcad</h1>

<p align="center">
  <strong>Treino, dieta, bioimpedância e evolução</strong> — no seu celular,<br />
  em português (BR), offline-first, visual preto e branco.
</p>

<p align="center">
  <a href="https://github.com/KairoHenrique/vcad/releases"><img src="https://img.shields.io/badge/versão-2.1.6-e9b949?style=for-the-badge" alt="Versão 2.1.6" /></a>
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
| **Versão** | `2.1.6` (`versionCode` 10) |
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
3. [O que o app faz](#3-o-que-o-app-faz)
4. [Fluxo do dia a dia](#4-fluxo-do-dia-a-dia)
5. [Seu Coach (IA)](#5-seu-coach-ia)
6. [Dieta inteligente](#6-dieta-inteligente)

</td>
<td width="50%" valign="top">

7. [Peso e bioimpedância](#7-peso-e-bioimpedância)
8. [Atualizações no celular](#8-atualizações-no-celular)
9. [Privacidade](#9-privacidade)
10. [Stack e build](#10-stack-e-build)
11. [Estrutura do repo](#11-estrutura-do-repo)
12. [Autor](#12-autor)

</td>
</tr>
</table>

---

## 1. Visão geral

O **Vcad** é um app de academia feito para quem treina de verdade e quer acompanhar o corpo sem depender de planilha, WhatsApp ou cinco apps diferentes.

Ele concentra no mesmo lugar:

- **treino** (fichas, execução ao vivo, descanso, PRs)
- **dieta** (diário, metas, alimentos BR, receitas)
- **peso / bioimpedância** (balança BLE estilo OKOK + histórico)
- **evolução** (gráficos de peso, macros, carga e consistência)
- **Seu Coach** (IA com a sua chave — BYOK)

Tudo roda **offline-first**: o banco fica no aparelho. Sem conta obrigatória, sem nuvem obrigatória. O visual é **monocromático preto e branco** — direto, sem distração.

### Em uma frase

> Treino + dieta + balança + evolução + coach pessoal, no Android, com dados seus no seu celular.

---

## 2. Para quem é

| Perfil | O que resolve |
|--------|----------------|
| Quem treina musculação / calistenia | Ficha, séries feitas vs esperadas, timer, histórico de carga |
| Quem acompanha dieta | Diário por refeição, macros, água, meta calórica e déficit |
| Quem usa balança de bioimpedância | Pesagem BLE, 16 métricas, comparação com a última |
| Quem quer IA sem vender dado | Cola a própria API key (Gemini / OpenAI) e usa o **Seu Coach** |

---

## 3. O que o app faz

### Início

- Resumo do dia: comido × gasto, macros, água
- Limite de kcal do dia + noção de déficit/superávit (manutenção média)
- Samsung Health via **Health Connect** (passos, calorias ativas, etc.)
- Calendário de treinos
- Backup / restore em JSON

### Treino

- Fichas com exercícios, séries, reps e descanso
- **Treino ao vivo por etapas** (não é um scroll infinito)
- Pode voltar e corrigir séries; o fluxo segue sozinho depois
- Timer de descanso flutuante
- Coluna “anterior”, PR automático
- Importar / exportar ficha em JSON

### Dieta

- Diário por refeição (café, almoço, lanche, jantar, pré/pós)
- Editar item: botão no grupo ou segurando o lançamento
- Metas de kcal e macros
- Banco **TACO / BR offline** (~623 alimentos)
- Receitas montadas por gramas
- Scanner de código de barras + Open Food Facts
- Ler rótulo ou prato por foto (visão Gemini → formulário para confirmar)

### Peso

- Conexão Bluetooth com balança OKOK
- Laudo completo de **16 métricas** (peso, IMC, gordura, SMM, TMB…)
- Organizar a ordem das métricas **segurando e arrastando** (estilo ícone de app)
- Histórico e comparação com a última pesagem

### Dados

- Evolução de peso e % gordura
- Calorias ingeridas × gasto
- Carga / volume por exercício (só o que você registrou)
- Distribuição de macros e consistência

---

## 4. Fluxo do dia a dia

```mermaid
flowchart LR
  A[Abrir o Vcad] --> B[Início: saldo do dia]
  B --> C{O que fazer?}
  C -->|Treinar| D[Treino ao vivo]
  C -->|Comer| E[Diário / scanner / foto]
  C -->|Pesar| F[Balança BLE]
  C -->|Tirar dúvida| G[Seu Coach]
  D --> H[Timer + séries]
  E --> I[Macros atualizados]
  F --> J[16 métricas]
  G --> K[Ficha ou refeição com 1 toque]
```

1. Abre o app → vê o dia.  
2. Treina na ficha → registra séries.  
3. Lança comida (busca, código ou foto).  
4. Pesa quando quiser → compara evolução.  
5. Se precisar de plano ou ajuste, fala com o **Seu Coach**.

---

## 5. Seu Coach (IA)

Não é um chatbot genérico: é o **coach pessoal** do aluno no Vcad.

- Usa a **sua** chave (Gemini ou OpenAI / compatível), guardada no Secure Store  
- Pode usar (se você deixar) peso, dieta de hoje, treinos e metas do SQLite  
- Monta ficha → botão **salvar no Treinos**  
- Estima refeição → pergunta se registra → salva no Diário  
- Só fala de academia, dieta e corpo (filtro de escopo)

Na tela vazia ele te cumprimenta pelo nome do perfil:  
*“Oi, Kairo — eu sou seu coach”*.

> Prints / fotos aleatórias no chat **não** entram. Foto é só na Dieta, para rótulo ou prato.

---

## 6. Dieta inteligente

| Caminho | Como funciona |
|---------|----------------|
| **Busca local** | TACO + alimentos que você cadastrou |
| **Marca / nome online** | Open Food Facts (BR), com cache no SQLite |
| **Código de barras** | Câmera → OFF → se não achar, abre cadastro com o EAN preenchido |
| **Foto** | Câmera ou galeria → Gemini Vision → preenche kcal/macros/100g para você confirmar |

Tudo que entra no banco fica disponível offline nas próximas vezes.

---

## 7. Peso e bioimpedância

- Escaneia e registra a balança BLE  
- Mostra peso ao vivo e salva o histórico  
- Relatório OKOK com faixas (baixo / saudável / excelente / alto…)  
- Em **Organizar**: segura a métrica e arrasta para cima/baixo  
- Sem “ocultar” — só ordem modular, do seu jeito  

---

## 8. Atualizações no celular

O app consulta o manifesto público deste repositório:

**[`updates/latest.json`](./updates/latest.json)**

```
https://raw.githubusercontent.com/KairoHenrique/vcad/master/updates/latest.json
```

Quando tem versão nova:

| Botão | Efeito |
|-------|--------|
| **Atualizar agora** | Abre o link do APK (GitHub Release) |
| **Depois** | Lembra de novo em ~24 h |
| **Pular esta versão** | Não insiste nessa versão |

Atualização crítica: `"force": true` ou `minVersionCode` maior que o build instalado.

### Publicar uma versão nova

1. Gere o APK e anexe no **GitHub Release** como `Vcad.apk` (ou ajuste `apkUrl`).  
2. Atualize `updates/latest.json` (`version`, `versionCode`, `notes`).  
3. Alinhe `app.json`, `package.json` e `src/config/appVersion.ts`.  
4. `git push` — o app detecta sozinho.

---

## 9. Privacidade

| Dado | Onde fica |
|------|-----------|
| Treino, dieta, pesagens | SQLite no aparelho |
| Health Connect / BLE | Só no dispositivo |
| Chave da IA | Secure Store (BYOK) |
| Contexto enviado ao coach | Opt-in (“Usar meus dados”) |
| Checagem de update | Só baixa o JSON público de versão; o APK só abre se a pessoa tocar em **Atualizar** |

Sem login obrigatório. Sem vender dado de treino/dieta.

---

## 10. Stack e build

| Camada | Tecnologia |
|--------|------------|
| App | Expo SDK 58 · React Native · TypeScript |
| Banco | `expo-sqlite` + AsyncStorage |
| Saúde | Health Connect |
| Balança | `react-native-ble-plx` |
| Câmera / foto | `expo-camera` · `expo-image-picker` |
| Coach | Gemini / OpenAI via REST (BYOK) |

> Precisa de **APK nativo** (módulos nativos). Não roda completo no Expo Go.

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

---

## 11. Estrutura do repo

```
vcad/
├── App.tsx                 # shell, abas, checagem de update
├── app.json                # Expo + permissões
├── updates/latest.json     # canal público de versão
├── assets/                 # logo e ícones
├── fichas/                 # exemplos de fichas JSON
├── plugins/                # config nativa Android
└── src/
    ├── screens/            # Início, Treino, Dieta, Peso, Coach, Dados
    ├── database/db.ts      # SQLite
    ├── data/seedFoods.ts   # TACO offline
    ├── services/           # BLE, Health, OFF, visão, update, coach
    └── components/         # UI (scanner, update modal, charts…)
```

---

## 12. Autor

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
