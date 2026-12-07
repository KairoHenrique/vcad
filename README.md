# Vcad

App Android de **treino, dieta, bioimpedância e evolução** — offline-first, em português (BR), visual monocromático preto e branco.

> Dados ficam no celular (SQLite). Sem login obrigatório. O coach de IA usa a **sua** chave (BYOK).

![Android](https://img.shields.io/badge/Android-8%2B-black)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-black)
![License](https://img.shields.io/badge/license-see%20repo-lightgrey)

---

## O que o app faz

| Módulo | Destaques |
|--------|-----------|
| **Início** | Saldo do dia, Samsung Health / Health Connect, calendário de treinos, backup JSON |
| **Treino** | Fichas, treino ao vivo por etapas, timer de descanso, PRs, import/export de ficha |
| **Dieta** | Diário, metas, TACO offline (~623 alimentos), receitas, scanner de código, Open Food Facts, leitura de rótulo/prato por foto |
| **Peso** | BLE (OKOK), 16 métricas, histórico, organizar métricas arrastando |
| **Coach** | **Seu Coach** (Gemini/OpenAI BYOK), fichas e refeições com 1 toque |
| **Dados** | Gráficos de peso, macros, carga e consistência |

---

## Atualizações no app

O Vcad consulta um manifesto público neste repositório:

[`updates/latest.json`](./updates/latest.json)

Quando existe versão mais nova:

1. Mostra o aviso ao abrir o app  
2. **Atualizar agora** — abre o link do APK (GitHub Release)  
3. **Depois** — lembra de novo em ~24 h  
4. **Pular esta versão** — não insiste nessa versão (até sair outra)

Para forçar atualização crítica, use `"force": true` ou `minVersionCode` maior que o build instalado.

### Como publicar uma versão nova

1. Suba o APK em **GitHub → Releases** com o asset nomeado `Vcad.apk` (ou ajuste `apkUrl`).  
2. Atualize `updates/latest.json` (`version`, `versionCode`, `notes`, `apkUrl`).  
3. Alinhe `app.json`, `package.json` e `src/config/appVersion.ts`.  
4. Faça commit + push — o app detecta sozinho.

Manifesto usado pelo app:

`https://raw.githubusercontent.com/KairoHenrique/vcad/master/updates/latest.json`

---

## Stack

- Expo **SDK 58** / React Native / TypeScript  
- SQLite (`expo-sqlite`) + AsyncStorage + Secure Store (BYOK)  
- Health Connect, BLE (`react-native-ble-plx`)  
- Câmera / galeria (`expo-camera`, `expo-image-picker`) para código de barras e visão nutricional  

> Precisa de **APK / development build** (módulos nativos). Não roda completo no Expo Go.

---

## Desenvolvimento

```bash
npm install
npm run typecheck
npx expo prebuild --platform android
npx expo run:android
```

APK release (Gradle, após prebuild):

```bash
cd android
./gradlew assembleRelease
```

O artefato sai em `android/app/build/outputs/apk/release/`.

---

## Privacidade (resumo)

- Treino, dieta e pesagens: **locais**  
- Health Connect / BLE: só no dispositivo  
- Coach: só se a pessoa colar a própria API key; contexto enviado é opt-in  
- Atualização: só baixa o JSON público de versão; o APK só abre se a pessoa tocar em **Atualizar**

---

## Estrutura útil

```
src/
  screens/          # abas do app
  database/db.ts    # SQLite
  services/         # BLE, Health, OFF, visão, update
  data/seedFoods.ts # base TACO offline
updates/
  latest.json       # canal público de versão
```

---

## Licença

Veja [`LICENSE`](./LICENSE).
