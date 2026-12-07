import { FoodItem } from '../types/models';
import {
  getStoredApiKey,
  loadAiCoachSettings,
  listUsableGeminiModels,
} from './aiCoachService';

export type FoodVisionDraft = {
  nome: string;
  marca: string;
  porcaoG: number;
  kcal100g: number;
  proteina100g: number;
  carbo100g: number;
  gordura100g: number;
  servingSize: string;
  confianca: 'alta' | 'media' | 'baixa';
  observacao: string;
};

const VISION_PROMPT = `Você é o leitor nutricional do app Vcad (Brasil).
Analise a imagem: pode ser TABELA NUTRICIONAL de embalagem OU um PRATO de comida.

Responda SOMENTE com um JSON válido (sem markdown, sem \`\`\`):
{
  "nome": "string",
  "marca": "string ou vazio",
  "porcaoG": number,
  "kcal100g": number,
  "proteina100g": number,
  "carbo100g": number,
  "gordura100g": number,
  "servingSize": "ex: 30g ou 1 unidade",
  "confianca": "alta" | "media" | "baixa",
  "observacao": "frase curta em PT-BR"
}

Regras:
- Valores nutricionais SEMPRE normalizados por 100g.
- Se a tabela for por porção, converta para 100g.
- Se for prato, estime porção em gramas e macros/100g com bom senso BR.
- Não invente marca se não aparecer.
- Sem texto fora do JSON.`;

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) throw new Error('A IA não devolveu JSON legível.');
    return JSON.parse(match[0]);
  }
}

async function callGeminiVision(params: {
  apiKey: string;
  modelName: string;
  base64: string;
  mimeType: string;
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.modelName
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: VISION_PROMPT },
            {
              inlineData: {
                mimeType: params.mimeType || 'image/jpeg',
                data: params.base64.replace(/^data:[^;]+;base64,/, ''),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 1024,
        responseMimeType: 'application/json',
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Gemini Vision HTTP ${response.status}`
    );
  }
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p: any) => p.text || '')
      .join('\n') || '';
  if (!text.trim()) {
    throw new Error('Gemini Vision respondeu vazio.');
  }
  return text;
}

export async function analyzeFoodImageWithGemini(params: {
  base64: string;
  mimeType: string;
}): Promise<FoodVisionDraft> {
  const settings = await loadAiCoachSettings();
  const apiKey = await getStoredApiKey(settings.provider);
  if (!apiKey.trim()) {
    throw new Error(
      'Configure a chave Gemini do seu coach (BYOK) para ler alimentos por foto.'
    );
  }
  if (settings.provider !== 'gemini') {
    throw new Error(
      'Leitura por foto usa Gemini Vision. Troque o provedor do coach para Gemini.'
    );
  }

  let models: string[] = [];
  try {
    models = await listUsableGeminiModels(apiKey);
  } catch {
    models = [];
  }
  const queue = [
    settings.model,
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
    ...models,
  ]
    .map((m) => m.replace(/^models\//, '').trim())
    .filter((m, i, arr) => m && arr.indexOf(m) === i);

  let lastError: Error | null = null;
  for (const modelName of queue) {
    try {
      const raw = await callGeminiVision({
        apiKey,
        modelName,
        base64: params.base64,
        mimeType: params.mimeType,
      });
      const parsed = extractJsonObject(raw);
      const porcaoG = Math.max(1, num(parsed.porcaoG, 100));
      const conf =
        parsed.confianca === 'alta' ||
        parsed.confianca === 'media' ||
        parsed.confianca === 'baixa'
          ? parsed.confianca
          : 'media';
      return {
        nome: String(parsed.nome || 'Alimento (visão)').trim(),
        marca: String(parsed.marca || '').trim(),
        porcaoG,
        kcal100g: Math.max(0, num(parsed.kcal100g, 0)),
        proteina100g: Math.max(0, num(parsed.proteina100g, 0)),
        carbo100g: Math.max(0, num(parsed.carbo100g, 0)),
        gordura100g: Math.max(0, num(parsed.gordura100g, 0)),
        servingSize: String(parsed.servingSize || `${porcaoG}g`).trim(),
        confianca: conf,
        observacao: String(parsed.observacao || '').trim(),
      };
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
    }
  }

  throw lastError || new Error('Falha na leitura por visão.');
}

export function visionDraftToFoodForm(
  draft: FoodVisionDraft
): Omit<FoodItem, 'id' | 'isCustom'> {
  const nome = draft.marca ? `${draft.nome} (${draft.marca})` : draft.nome;
  return {
    nome,
    categoria: 'Visão IA',
    porcaoPadraoG: draft.porcaoG,
    unidadeNome: draft.servingSize || 'Porção',
    pesoUnidadeG: draft.porcaoG,
    kcal100g: draft.kcal100g,
    proteina100g: draft.proteina100g,
    carbo100g: draft.carbo100g,
    gordura100g: draft.gordura100g,
    fibra100g: 0,
    marca: draft.marca,
    fonte: 'vision',
    servingSize: draft.servingSize,
  };
}
