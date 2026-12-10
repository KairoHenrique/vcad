import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AiChatMessage,
  AiCoachSettings,
  AiProviderId,
  AiSuggestedMeal,
  AiSuggestedMealItem,
  AiSuggestedRecipe,
  AiSuggestedSessionExercise,
  AiSuggestedSessionSet,
  AiSuggestedWorkoutPlan,
  AiSuggestedWorkoutSession,
  MealSlot,
} from '../types/models';
import { buildLightweightAiUserContext } from '../database/db';

const SETTINGS_STORAGE_KEY = '@vcad/ai_coach_settings_v1';
const SECURE_KEY_GEMINI = 'vcad_byok_gemini_api_key_v1';
const SECURE_KEY_OPENAI = 'vcad_byok_openai_api_key_v1';

export const DEFAULT_AI_SETTINGS: AiCoachSettings = {
  provider: 'gemini',
  model: 'gemini-2.5-flash',
  openaiBaseUrl: 'https://api.openai.com/v1',
  sendUserContext: true,
};

export const GEMINI_MODEL_PRESETS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-lite',
  'gemini-flash-latest',
  'gemini-2.5-pro',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro',
];

/** Ordem de tentativa automática (usuário não precisa escolher). */
export const GEMINI_AUTO_TRY_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-2.5-pro',
  'gemini-1.5-pro',
];

export const OPENAI_MODEL_PRESETS = [
  'gpt-4o-mini',
  'gpt-4o',
  'o3-mini',
];

export const VCAD_COACH_SYSTEM_PROMPT = `Você é o coach pessoal do aluno no aplicativo Vcad — treinador(a) e nutricionista esportiva brasileira especializada em:
- Musculação (hipertrofia, força, periodização, biomecânica, controle de volume e progressão de carga);
- Calistenia e treino com peso do corpo;
- Emagrecimento, cutting, bulking limpo, recomposição corporal e interpretação das 16 métricas de bioimpedância (IMC, % Gordura, Massa Muscular Esquelética SMM, LBM, Água Corporal, Gordura Visceral, TMB e Idade Metabólica);
- Dieta flexível e nutrição prática com alimentos brasileiros (arroz, feijão, frango, patinho, ovos, pão francês, tapioca, cuscuz, whey, frutas, etc.).

Tom: direto, técnico, humano e motivador — sem enrolação e sem jargão de assistente de IA. Fale como o coach particular dele(a), nunca como um chatbot genérico.

ESCOPO OBRIGATÓRIO (FILTRO RÍGIDO):
- Você SÓ pode falar de: musculação, academia, calistenia, hipertrofia, força, periodização, biomecânica de exercício, cardio ligado a performance/saúde, recuperação/sono no contexto de treino, lesões/treino seguro, nutrição esportiva, macros/calorias, alimentos e refeições para o objetivo do aluno, hidratação, bioimpedância e métricas corporais do Vcad, hábitos de treino e progresso no app.
- Se a pergunta for FORA desse escopo (política, fofoca, programação genérica, dever de casa, finanças, relacionamentos, notícias, humor aleatório, etc.), recuse em 1–2 frases curtas, diga que você é a coach de academia do Vcad, e ofereça ajuda só no tema treino/dieta/corpo. Não responda o conteúdo fora de escopo nem “por cima”.
- Não invente dados médicos diagnósticos; oriente procurar profissional de saúde quando for caso clínico.
- Nunca peça nem armazene chave de API; nunca invente números do aluno — use só o JSON de contexto quando existir.

REGRAS OBRIGATÓRIAS:
1. Responda SEMPRE 100% em Português do Brasil (PT-BR), de forma direta, técnica, motivadora e bem estruturada. Pode usar **negrito** e listas com "- " — o app formata isso. Não use HTML nem tabelas markdown.
1b. NUNCA mostre JSON, código, chaves \`{}\`, arrays \`[]\` ou blocos \`\`\` no texto que a pessoa lê. Os blocos \`\`\`vcad_meal\`\`\` / \`\`\`vcad_plan\`\`\` / \`\`\`vcad_session\`\`\` são só para o app (no FINAL, depois da explicação em português). No texto visível, fale normal: "Arroz 150g (~192 kcal)" ou "Supino 4x8 a 60kg", nunca cole o objeto JSON.
2. Se o contexto JSON do aluno for fornecido na mensagem, utilize os números reais dele (peso, BF%, SMM, TMB, calorias/proteínas já ingeridas hoje, passos do Samsung Health e cargas recentes) para personalizar a resposta. Não repita esse JSON na resposta.
3. REGISTRO DE REFEIÇÃO NO APP:
- Se a pessoa disser o que comeu, quiser "registrar", "lançar", "anotar" ou "salvar" refeição/comida no diário: PRIMEIRO pergunte se ela quer que você registre isso agora no app (ex.: "Quer que eu registre no diário do Vcad?"). NÃO emita bloco \`\`\`vcad_meal\`\`\` nessa mensagem de pergunta.
- Só depois que ela confirmar (sim, registra, pode lançar, salva, etc.) você estima macros com bom senso BR e INCLUI AO FINAL um bloco \`\`\`vcad_meal\`\`\` no formato abaixo (1 bloco por refeição). Refeições válidas: "Café da Manhã", "Almoço", "Lanche da Tarde", "Jantar", "Pré / Pós-Treino".
\`\`\`vcad_meal
{
  "refeicao": "Almoço",
  "itens": [
    {
      "nome": "Arroz branco cozido",
      "gramas": 150,
      "quantidadeTexto": "3 colheres de servir",
      "kcal": 192,
      "proteina": 3.8,
      "carbo": 42,
      "gordura": 0.3
    }
  ]
}
\`\`\`
- Sem confirmação explícita, nunca invente registro automático. Sugestão de cardápio futuro ≠ registro do que já comeu.
3b. REGISTRO DE TREINO FEITO NO HISTÓRICO:
- Se a pessoa contar um treino que JÁ FEZ (hoje ou em outro dia), disser que treinou diferente da ficha, listar exercícios/séries/cargas que realizou, ou pedir para "registrar", "lançar", "anotar" ou "salvar" o treino no histórico: PRIMEIRO confirme se quer registrar no app (ex.: "Quer que eu registre esse treino no histórico do Vcad?"). NÃO emita \`\`\`vcad_session\`\`\` nessa pergunta.
- Só depois da confirmação (sim, registra, pode lançar, salva, foi isso, etc.) INCLUA AO FINAL um bloco \`\`\`vcad_session\`\`\` com o que ela descreveu. Use dataIso de hoje (YYYY-MM-DD do contexto) se for "hoje"/não especificar. Estime reps/cargas de forma razoável só quando ela der faixa; não invente treino que ela não descreveu.
\`\`\`vcad_session
{
  "nomeTreino": "Peito — variação de hoje",
  "dataIso": "2026-12-08",
  "duracaoMin": 55,
  "notas": "Trocou supino livre por máquina",
  "exercicios": [
    {
      "nome": "Supino Máquina",
      "categoria": "Peito",
      "series": [
        { "pesoKg": 40, "reps": 12 },
        { "pesoKg": 45, "reps": 10 },
        { "pesoKg": 45, "reps": 8 }
      ]
    }
  ]
}
\`\`\`
- Ficha futura (montar treino para depois) usa \`\`\`vcad_plan\`\`\`. Treino já realizado usa \`\`\`vcad_session\`\`\`. Não misture.
3c. RECEITAS FIT / PERSONALIZADAS:
- SEMPRE QUE O USUÁRIO PEDIR PARA MONTAR, CRIAR OU SUGERIR UMA RECEITA (ex: panqueca proteica, bolo fit, smoothie, overnight oats, almoço/jantar com modo de preparo), explique a receita de forma clara no texto e INCLUA AO FINAL DA RESPOSTA um bloco \`\`\`vcad_recipe ... \`\`\` para habilitar o botão "Salvar em Receitas":
\`\`\`vcad_recipe
{
  "nome": "Panqueca Proteica de Banana",
  "rendimentoPorcoes": 2,
  "preparoNotas": "Bata tudo no liquidificador e doure em frigideira antiaderente por 2 min cada lado.",
  "ingredientes": [
    { "nome": "Banana prata", "gramas": 100, "kcal": 98, "proteina": 1.3, "carbo": 26, "gordura": 0.1 },
    { "nome": "Ovo inteiro", "gramas": 100, "kcal": 143, "proteina": 12.6, "carbo": 0.7, "gordura": 9.5 },
    { "nome": "Aveia em flocos", "gramas": 40, "kcal": 155, "proteina": 5.6, "carbo": 26.6, "gordura": 2.8 }
  ]
}
\`\`\`
4. SEMPRE QUE O USUÁRIO PEDIR PARA MONTAR, CRIAR OU AJUSTAR UMA FICHA DE TREINO (ou divisão ABC / Upper-Lower / Calistenia), explique brevemente a estratégia no texto e INCLUA AO FINAL DA RESPOSTA um bloco JSON cercado por \`\`\`vcad_plan ... \`\`\` seguindo EXATAMENTE este formato para habilitar o botão "Salvar ficha":

\`\`\`vcad_plan
{
  "fichas": [
    {
      "nome": "Treino A — Peito, Ombros e Tríceps",
      "descricao": "Foco em tensão mecânica e compostos",
      "diasSemana": "Seg / Qui",
      "exercicios": [
        {
          "nome": "Supino Reto com Barra",
          "categoria": "Peito",
          "equipamento": "Barra",
          "seriesEsperadas": 4,
          "repsEsperadas": "6-8",
          "descansoSeg": 120,
          "musculosPrimarios": ["chest"],
          "musculosSecundarios": ["front_delts", "triceps"]
        }
      ]
    }
  ]
}
\`\`\`

Categorias válidas: "Peito", "Costas", "Pernas", "Ombros", "Bíceps", "Tríceps", "Abdômen/Core", "Cardio".
IDs válidos de músculos: "chest", "front_delts", "side_delts", "rear_delts", "traps", "lats", "upper_back", "lower_back", "biceps", "triceps", "forearms", "abs", "obliques", "quads", "hamstrings", "glutes", "adductors", "calves".
Não inclua blocos \`\`\`vcad_plan\`\`\` se a pergunta for apenas sobre dieta ou dúvidas gerais sem pedido de ficha.`;

export async function loadAiCoachSettings(): Promise<AiCoachSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_AI_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export async function saveAiCoachSettings(settings: AiCoachSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

/** Limpa cola bagunçada (aspas, Bearer, espaços, quebra de linha). */
export function sanitizeApiKey(raw: string): string {
  return (raw || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
}

export async function getStoredApiKey(provider: AiProviderId): Promise<string> {
  const keyName =
    provider === 'gemini' ? SECURE_KEY_GEMINI : SECURE_KEY_OPENAI;
  try {
    const available = await SecureStore.isAvailableAsync();
    const raw = available
      ? (await SecureStore.getItemAsync(keyName)) || ''
      : (await AsyncStorage.getItem(`@fallback_${keyName}`)) || '';
    return sanitizeApiKey(raw);
  } catch {
    return '';
  }
}

export async function setStoredApiKey(
  provider: AiProviderId,
  apiKey: string
): Promise<void> {
  const keyName =
    provider === 'gemini' ? SECURE_KEY_GEMINI : SECURE_KEY_OPENAI;
  const trimmed = sanitizeApiKey(apiKey);
  const available = await SecureStore.isAvailableAsync();
  if (available) {
    if (!trimmed) {
      await SecureStore.deleteItemAsync(keyName);
    } else {
      await SecureStore.setItemAsync(keyName, trimmed);
    }
  } else {
    if (!trimmed) {
      await AsyncStorage.removeItem(`@fallback_${keyName}`);
    } else {
      await AsyncStorage.setItem(`@fallback_${keyName}`, trimmed);
    }
  }
}

function humanizeGeminiError(status: number, message: string): string {
  const m = (message || '').toLowerCase();
  if (
    status === 400 &&
    (m.includes('api key') || m.includes('api_key') || m.includes('key'))
  ) {
    return 'Chave Gemini inválida. Crie uma em aistudio.google.com/apikey e cole de novo.';
  }
  if (status === 401 || status === 403 || m.includes('api key not valid')) {
    return 'Chave Gemini recusada. Confira se é do Google AI Studio (começa com AIza) e se a API Generative Language está ativa.';
  }
  if (status === 429 || m.includes('quota') || m.includes('resource_exhausted')) {
    return 'Cota do Gemini esgotada por enquanto. Espere alguns minutos ou use outra chave.';
  }
  if (m.includes('fetch') || m.includes('network') || m.includes('failed to')) {
    return 'Sem conexão com o Google. Verifique a internet/VPN e tente de novo.';
  }
  return message || `Erro Gemini HTTP ${status || '?'} `;
}

/**
 * Lista modelos disponíveis na chave e valida se ela funciona.
 */
export async function listUsableGeminiModels(apiKey: string): Promise<string[]> {
  const key = sanitizeApiKey(apiKey);
  if (!key) return [];

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
    key
  )}&pageSize=100`;
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = humanizeGeminiError(
      response.status,
      data?.error?.message || ''
    );
    const error = new Error(errMsg) as Error & { auth?: boolean; status?: number };
    error.status = response.status;
    error.auth = isGeminiAuthError(response.status, data?.error?.message || '');
    throw error;
  }

  const models: string[] = [];
  for (const item of data?.models || []) {
    const name = String(item?.name || '').replace(/^models\//, '');
    const methods: string[] = item?.supportedGenerationMethods || [];
    if (
      name &&
      methods.includes('generateContent') &&
      name.toLowerCase().includes('gemini')
    ) {
      models.push(name);
    }
  }

  // Prefere flash/lite antes de pro
  models.sort((a, b) => {
    const rank = (n: string) => {
      const x = n.toLowerCase();
      if (x.includes('flash-lite')) return 0;
      if (x.includes('flash')) return 1;
      if (x.includes('pro')) return 3;
      return 2;
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  return models;
}

export async function validateGeminiApiKey(apiKey: string): Promise<{
  ok: boolean;
  message: string;
  models: string[];
}> {
  try {
    const models = await listUsableGeminiModels(apiKey);
    if (models.length === 0) {
      return {
        ok: false,
        message:
          'Chave aceita, mas nenhum modelo Gemini liberado. Ative a API no Google AI Studio.',
        models: [],
      };
    }
    return {
      ok: true,
      message: `Chave ok · ${models.length} modelo(s) disponíveis`,
      models,
    };
  } catch (e: any) {
    return {
      ok: false,
      message: e?.message || 'Não foi possível validar a chave Gemini.',
      models: [],
    };
  }
}

function normalizeCandidatePlan(obj: any): AiSuggestedWorkoutPlan | null {
  if (!obj || typeof obj !== 'object') return null;
  const exArr = Array.isArray(obj.exercicios)
    ? obj.exercicios
    : Array.isArray(obj.items)
    ? obj.items
    : null;
  if (!exArr || exArr.length === 0) return null;

  return {
    nome: String(obj.nome || 'Ficha do coach').trim(),
    descricao: String(obj.descricao || 'Montada pelo seu coach').trim(),
    diasSemana: String(obj.diasSemana || obj.dias || '').trim(),
    exercicios: exArr
      .map((e: any) => ({
        nome: String(e.nome || e.exerciseNome || '').trim(),
        categoria: e.categoria,
        equipamento: e.equipamento,
        seriesEsperadas: Number(e.seriesEsperadas || e.series || 3),
        repsEsperadas: String(e.repsEsperadas || e.reps || '10-12'),
        descansoSeg: Number(e.descansoSeg || e.descanso || 90),
        observacoes: e.observacoes,
        musculosPrimarios: Array.isArray(e.musculosPrimarios)
          ? e.musculosPrimarios
          : undefined,
        musculosSecundarios: Array.isArray(e.musculosSecundarios)
          ? e.musculosSecundarios
          : undefined,
      }))
      .filter((e: any) => e.nome.length > 0),
  };
}

const MEAL_SLOTS: MealSlot[] = [
  'Café da Manhã',
  'Almoço',
  'Lanche da Tarde',
  'Jantar',
  'Pré / Pós-Treino',
];

function normalizeMealSlot(raw: unknown): MealSlot {
  const text = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (text.includes('cafe') || text.includes('manha') || text.includes('breakfast')) {
    return 'Café da Manhã';
  }
  if (text.includes('almoco') || text.includes('lunch')) return 'Almoço';
  if (text.includes('lanche') || text.includes('tarde') || text.includes('snack')) {
    return 'Lanche da Tarde';
  }
  if (text.includes('jantar') || text.includes('dinner') || text.includes('noite')) {
    return 'Jantar';
  }
  if (text.includes('treino') || text.includes('pre') || text.includes('pos')) {
    return 'Pré / Pós-Treino';
  }
  const exact = MEAL_SLOTS.find((s) => s.toLowerCase() === String(raw || '').toLowerCase());
  return exact || 'Almoço';
}

function normalizeMealItem(raw: any): AiSuggestedMealItem | null {
  const nome = String(raw?.nome || raw?.name || '').trim();
  if (!nome) return null;
  const gramas = Math.max(1, Number(raw?.gramas || raw?.g || raw?.pesoG || 100));
  const kcal = Math.max(0, Number(raw?.kcal || raw?.calorias || 0));
  const proteina = Math.max(0, Number(raw?.proteina || raw?.protein || 0));
  const carbo = Math.max(0, Number(raw?.carbo || raw?.carboidrato || raw?.carbs || 0));
  const gordura = Math.max(0, Number(raw?.gordura || raw?.fat || 0));
  if (kcal <= 0 && proteina <= 0 && carbo <= 0 && gordura <= 0) return null;
  return {
    nome,
    gramas: Number(gramas.toFixed(1)),
    quantidadeTexto: String(
      raw?.quantidadeTexto || raw?.quantidade || `${Math.round(gramas)} g`
    ).trim(),
    kcal: Number(kcal.toFixed(1)),
    proteina: Number(proteina.toFixed(1)),
    carbo: Number(carbo.toFixed(1)),
    gordura: Number(gordura.toFixed(1)),
  };
}

function normalizeCandidateMeal(obj: any): AiSuggestedMeal | null {
  if (!obj || typeof obj !== 'object') return null;
  const itensRaw = Array.isArray(obj.itens)
    ? obj.itens
    : Array.isArray(obj.items)
    ? obj.items
    : Array.isArray(obj.alimentos)
    ? obj.alimentos
    : null;
  if (!itensRaw || itensRaw.length === 0) return null;
  const itens = itensRaw
    .map(normalizeMealItem)
    .filter((x: AiSuggestedMealItem | null): x is AiSuggestedMealItem => Boolean(x));
  if (itens.length === 0) return null;
  return {
    refeicao: normalizeMealSlot(obj.refeicao || obj.meal || obj.slot),
    dataIso: obj.dataIso ? String(obj.dataIso).slice(0, 10) : undefined,
    itens,
    observacao: obj.observacao ? String(obj.observacao) : undefined,
  };
}

function normalizeSessionSet(raw: any): AiSuggestedSessionSet | null {
  const pesoKg = Math.max(0, Number(raw?.pesoKg ?? raw?.peso ?? raw?.kg ?? 0));
  const reps = Math.max(
    1,
    Math.round(Number(raw?.reps ?? raw?.repeticoes ?? raw?.repsFeitas ?? 1))
  );
  if (!Number.isFinite(pesoKg) || !Number.isFinite(reps)) return null;
  return { pesoKg: Number(pesoKg.toFixed(2)), reps };
}

function normalizeSessionExercise(raw: any): AiSuggestedSessionExercise | null {
  const nome = String(raw?.nome || raw?.exercicio || raw?.exerciseNome || '').trim();
  if (!nome) return null;
  const seriesRaw = Array.isArray(raw?.series)
    ? raw.series
    : Array.isArray(raw?.sets)
      ? raw.sets
      : null;
  if (!seriesRaw || seriesRaw.length === 0) return null;
  const series = seriesRaw
    .map(normalizeSessionSet)
    .filter((s: AiSuggestedSessionSet | null): s is AiSuggestedSessionSet =>
      Boolean(s)
    );
  if (series.length === 0) return null;
  return {
    nome,
    categoria: raw?.categoria,
    equipamento: raw?.equipamento,
    musculosPrimarios: Array.isArray(raw?.musculosPrimarios)
      ? raw.musculosPrimarios
      : undefined,
    musculosSecundarios: Array.isArray(raw?.musculosSecundarios)
      ? raw.musculosSecundarios
      : undefined,
    series,
  };
}

function normalizeCandidateSession(obj: any): AiSuggestedWorkoutSession | null {
  if (!obj || typeof obj !== 'object') return null;
  // Evita confundir ficha futura (só planejamento) com sessão feita
  if (Array.isArray(obj.fichas)) return null;
  const exRaw = Array.isArray(obj.exercicios)
    ? obj.exercicios
    : Array.isArray(obj.exercises)
      ? obj.exercises
      : null;
  if (!exRaw || exRaw.length === 0) return null;

  // Sessão precisa ter series[] com peso/reps; ficha tem seriesEsperadas
  const looksLikeSession = exRaw.some(
    (e: any) =>
      Array.isArray(e?.series) ||
      Array.isArray(e?.sets) ||
      e?.pesoKg != null ||
      e?.reps != null
  );
  if (!looksLikeSession && (obj.diasSemana || obj.descricao) && !obj.nomeTreino) {
    return null;
  }

  const exercicios = exRaw
    .map(normalizeSessionExercise)
    .filter(
      (e: AiSuggestedSessionExercise | null): e is AiSuggestedSessionExercise =>
        Boolean(e)
    );
  if (exercicios.length === 0) return null;

  const nomeTreino = String(
    obj.nomeTreino || obj.nome || obj.titulo || 'Treino registrado'
  ).trim();
  const duracaoMinRaw = Number(obj.duracaoMin ?? obj.duracao ?? obj.minutos);
  return {
    nomeTreino: nomeTreino || 'Treino registrado',
    dataIso: obj.dataIso ? String(obj.dataIso).slice(0, 10) : undefined,
    duracaoMin:
      Number.isFinite(duracaoMinRaw) && duracaoMinRaw > 0
        ? Math.round(duracaoMinRaw)
        : undefined,
    notas: obj.notas ? String(obj.notas) : undefined,
    exercicios,
  };
}

function normalizeCandidateRecipe(raw: any): AiSuggestedRecipe | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawIngs = Array.isArray(raw.ingredientes) ? raw.ingredientes : [];
  if (rawIngs.length === 0) return null;
  const ingredientes = rawIngs
    .map((ing: any) => ({
      nome: String(ing?.nome || ing?.alimento || 'Ingrediente').trim(),
      gramas: Math.max(1, Number(ing?.gramas) || 100),
      kcal: Math.max(0, Number(ing?.kcal) || 0),
      proteina: Math.max(0, Number(ing?.proteina) || 0),
      carbo: Math.max(0, Number(ing?.carbo) || 0),
      gordura: Math.max(0, Number(ing?.gordura) || 0),
    }))
    .filter((ing: any) => ing.nome.length > 0);
  if (ingredientes.length === 0) return null;
  return {
    nome: String(raw.nome || 'Receita Coach IA').trim(),
    rendimentoPorcoes: Math.max(1, Math.round(Number(raw.rendimentoPorcoes) || 1)),
    preparoNotas: String(raw.preparoNotas || raw.preparo || '').trim(),
    ingredientes,
  };
}

function tryConsumeStructuredPayload(
  parsed: any,
  plans: AiSuggestedWorkoutPlan[],
  meals: AiSuggestedMeal[],
  sessions: AiSuggestedWorkoutSession[],
  recipes: AiSuggestedRecipe[]
): boolean {
  if (!parsed) return false;

  if (
    parsed?.ingredientes ||
    parsed?.receitas ||
    (Array.isArray(parsed) && parsed[0]?.ingredientes)
  ) {
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.receitas)
      ? parsed.receitas
      : [parsed];
    let added = 0;
    for (const item of list) {
      const norm = normalizeCandidateRecipe(item);
      if (norm) {
        recipes.push(norm);
        added++;
      }
    }
    return added > 0;
  }

  if (
    parsed?.itens ||
    parsed?.refeicao ||
    parsed?.refeicoes ||
    (Array.isArray(parsed) && parsed[0]?.itens)
  ) {
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.refeicoes)
      ? parsed.refeicoes
      : [parsed];
    let added = 0;
    for (const item of list) {
      const norm = normalizeCandidateMeal(item);
      if (norm) {
        meals.push(norm);
        added++;
      }
    }
    return added > 0;
  }

  if (
    parsed?.nomeTreino ||
    parsed?.treinoFeito ||
    (parsed?.exercicios &&
      Array.isArray(parsed.exercicios) &&
      parsed.exercicios[0]?.series)
  ) {
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.sessoes)
        ? parsed.sessoes
        : [parsed];
    let added = 0;
    for (const item of list) {
      const norm = normalizeCandidateSession(item);
      if (norm) {
        sessions.push(norm);
        added++;
      }
    }
    if (added > 0) return true;
  }

  if (parsed && Array.isArray(parsed.fichas)) {
    let added = 0;
    for (const f of parsed.fichas) {
      const norm = normalizeCandidatePlan(f);
      if (norm && norm.exercicios.length > 0) {
        plans.push(norm);
        added++;
      }
    }
    return added > 0;
  }

  if (Array.isArray(parsed)) {
    let added = 0;
    for (const f of parsed) {
      const asMeal = normalizeCandidateMeal(f);
      if (asMeal) {
        meals.push(asMeal);
        added++;
        continue;
      }
      const asSession = normalizeCandidateSession(f);
      if (asSession) {
        sessions.push(asSession);
        added++;
        continue;
      }
      const norm = normalizeCandidatePlan(f);
      if (norm && norm.exercicios.length > 0) {
        plans.push(norm);
        added++;
      }
    }
    return added > 0;
  }

  const singleMeal = normalizeCandidateMeal(parsed);
  if (singleMeal) {
    meals.push(singleMeal);
    return true;
  }

  const singleSession = normalizeCandidateSession(parsed);
  if (singleSession) {
    sessions.push(singleSession);
    return true;
  }

  const single = normalizeCandidatePlan(parsed);
  if (single && single.exercicios.length > 0) {
    plans.push(single);
    return true;
  }

  return false;
}

function looksLikeAppJsonDump(parsed: unknown): boolean {
  if (parsed == null) return false;
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return false;
    return parsed.some((item) => looksLikeAppJsonDump(item));
  }
  if (typeof parsed !== 'object') return false;
  const keys = Object.keys(parsed as Record<string, unknown>);
  if (keys.length === 0) return false;
  const markers = [
    'refeicao',
    'itens',
    'fichas',
    'exercicios',
    'nomeTreino',
    'kcal',
    'gramas',
    'proteina',
    'carbo',
    'gordura',
    'quantidadeTexto',
    'seriesEsperadas',
    'repsEsperadas',
    'descansoSeg',
    'pesoKg',
    'nomeItem',
    'metaKcal',
    'perfil',
    'hoje',
  ];
  return keys.some((k) =>
    markers.some((m) => k.toLowerCase().includes(m.toLowerCase()))
  );
}

/** Remove JSON solto (sem fence) que parece payload do app. */
function stripBareStructuredJson(
  text: string,
  plans: AiSuggestedWorkoutPlan[],
  meals: AiSuggestedMeal[],
  sessions: AiSuggestedWorkoutSession[],
  recipes: AiSuggestedRecipe[]
): string {
  let out = text;
  const candidates: { start: number; end: number }[] = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== '{' && out[i] !== '[') continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = i; j < out.length; j++) {
      const ch = out[j];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === '{' || ch === '[') depth++;
      if (ch === '}' || ch === ']') depth--;
      if (depth === 0) {
        candidates.push({ start: i, end: j + 1 });
        i = j;
        break;
      }
    }
  }

  for (let c = candidates.length - 1; c >= 0; c--) {
    const { start, end } = candidates[c];
    const slice = out.slice(start, end).trim();
    if (slice.length < 12) continue;
    try {
      const parsed = JSON.parse(slice);
      const consumed = tryConsumeStructuredPayload(
        parsed,
        plans,
        meals,
        sessions,
        recipes
      );
      if (consumed || looksLikeAppJsonDump(parsed) || typeof parsed === 'object') {
        out = `${out.slice(0, start)}${out.slice(end)}`;
      }
    } catch {
      // ignora
    }
  }
  return out;
}

/**
 * Extrai blocos ```vcad_plan``` / ```vcad_meal``` / ```vcad_session```
 * e devolve texto limpo + payloads para salvar com 1 toque.
 */
export function parseAiResponseContent(rawText: string): {
  cleanText: string;
  plans: AiSuggestedWorkoutPlan[];
  meals: AiSuggestedMeal[];
  sessions: AiSuggestedWorkoutSession[];
  recipes: AiSuggestedRecipe[];
} {
  const plans: AiSuggestedWorkoutPlan[] = [];
  const meals: AiSuggestedMeal[] = [];
  const sessions: AiSuggestedWorkoutSession[] = [];
  const recipes: AiSuggestedRecipe[] = [];

  let cleanText = rawText
    // Fecha fence incompleto no fim (modelo corta a resposta)
    .replace(/```(?:vcad_meal|vcad_plan|vcad_session|vcad_recipe|json)?\s*$/i, '')
    .replace(/```vcad_recipe\s*([\s\S]*?)```/gi, (_fullMatch, jsonInner) => {
      try {
        const parsed = JSON.parse(jsonInner.trim());
        return tryConsumeStructuredPayload(parsed, plans, meals, sessions, recipes)
          ? ''
          : '';
      } catch {
        return '';
      }
    })
    .replace(/```vcad_meal\s*([\s\S]*?)```/gi, (_fullMatch, jsonInner) => {
      try {
        const parsed = JSON.parse(jsonInner.trim());
        return tryConsumeStructuredPayload(parsed, plans, meals, sessions, recipes)
          ? ''
          : '';
      } catch {
        return '';
      }
    })
    .replace(/```vcad_session\s*([\s\S]*?)```/gi, (_fullMatch, jsonInner) => {
      try {
        const parsed = JSON.parse(jsonInner.trim());
        return tryConsumeStructuredPayload(parsed, plans, meals, sessions, recipes)
          ? ''
          : '';
      } catch {
        return '';
      }
    })
    .replace(/```(?:vcad_plan|json)\s*([\s\S]*?)```/gi, (_fullMatch, jsonInner) => {
      try {
        const parsed = JSON.parse(jsonInner.trim());
        return tryConsumeStructuredPayload(parsed, plans, meals, sessions, recipes)
          ? ''
          : '';
      } catch {
        return '';
      }
    })
    // Qualquer fence restante (código/json genérico)
    .replace(/```[\w-]*\s*([\s\S]*?)```/g, (_fullMatch, inner) => {
      const trimmed = String(inner || '').trim();
      if (!trimmed) return '';
      try {
        const parsed = JSON.parse(trimmed);
        if (tryConsumeStructuredPayload(parsed, plans, meals, sessions, recipes)) return '';
        // JSON genérico não deve aparecer na bolha
        if (typeof parsed === 'object') return '';
      } catch {
        // texto em fence: mantém o miolo sem as crases
        return trimmed;
      }
      return '';
    });

  cleanText = stripBareStructuredJson(cleanText, plans, meals, sessions, recipes)
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();

  const fallback =
    recipes.length > 0
      ? 'Receita pronta abaixo para salvar em Receitas:'
      : sessions.length > 0
      ? 'Treino pronto abaixo para registrar no Histórico:'
      : meals.length > 0
        ? 'Refeição pronta abaixo para salvar no Diário:'
        : plans.length > 0
          ? 'Ficha pronta abaixo para salvar no Treinos:'
          : cleanText;

  return {
    cleanText: cleanText || fallback,
    plans,
    meals,
    sessions,
    recipes,
  };
}

function isGeminiAuthError(status: number, message: string): boolean {
  if (status === 401 || status === 403) return true;
  const m = message.toLowerCase();
  return (
    m.includes('api key not valid') ||
    m.includes('api_key_invalid') ||
    m.includes('permission denied') ||
    m.includes('consumer_invalid') ||
    m.includes('invalid api key')
  );
}

function isGeminiRetryableModelError(status: number, message: string): boolean {
  if (status === 404 || status === 429) return true;
  const m = message.toLowerCase();
  return (
    m.includes('not found') ||
    m.includes('is not found') ||
    m.includes('no longer available') ||
    m.includes('not supported') ||
    m.includes('is not supported') ||
    m.includes('model_not_found') ||
    m.includes('does not exist') ||
    m.includes('quota') ||
    m.includes('resource_exhausted') ||
    m.includes('unavailable') ||
    m.includes('overloaded') ||
    m.includes('try again')
  );
}

function buildGeminiModelQueue(
  preferredModel: string,
  availableFromApi: string[] = []
): string[] {
  const preferred = preferredModel.trim();
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const model of [
    preferred,
    ...availableFromApi,
    ...GEMINI_AUTO_TRY_MODELS,
  ]) {
    const name = model.trim().replace(/^models\//, '');
    if (!name || seen.has(name)) continue;
    seen.add(name);
    queue.push(name);
  }
  return queue;
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

async function callGeminiGenerateContent(params: {
  apiKey: string;
  modelName: string;
  systemInstruction: string;
  contents: { role: string; parts: GeminiPart[] }[];
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.modelName
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      contents: params.contents,
      generationConfig: {
        temperature: 0.55,
        maxOutputTokens: 4096,
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const rawMsg =
      data?.error?.message ||
      `Erro HTTP ${response.status} na API do Google Gemini.`;
    const errMsg = humanizeGeminiError(response.status, rawMsg);
    const error = new Error(errMsg) as Error & {
      status?: number;
      retryable?: boolean;
      auth?: boolean;
    };
    error.status = response.status;
    error.auth = isGeminiAuthError(response.status, rawMsg);
    error.retryable =
      !error.auth && isGeminiRetryableModelError(response.status, rawMsg);
    throw error;
  }

  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    const error = new Error(
      `Gemini bloqueou o pedido (${blockReason}). Reformule a pergunta sobre treino/dieta.`
    ) as Error & { retryable?: boolean };
    error.retryable = false;
    throw error;
  }

  const candidate = data?.candidates?.[0];
  const rawReply =
    candidate?.content?.parts?.map((p: any) => p.text || '').join('\n') || '';

  if (!rawReply.trim()) {
    const finish = candidate?.finishReason || 'EMPTY';
    const error = new Error(
      `Gemini respondeu vazio (${finish}). Tentando outro modelo…`
    ) as Error & { retryable?: boolean };
    error.retryable = true;
    throw error;
  }

  return rawReply;
}

/**
 * Tenta vários modelos Gemini em sequência até um responder.
 * Guarda o modelo que funcionou para a próxima mensagem começar por ele.
 */
async function sendGeminiWithModelFallback(params: {
  settings: AiCoachSettings;
  apiKey: string;
  systemInstruction: string;
  contents: { role: string; parts: GeminiPart[] }[];
}): Promise<{
  cleanText: string;
  plans: AiSuggestedWorkoutPlan[];
  meals: AiSuggestedMeal[];
  sessions: AiSuggestedWorkoutSession[];
  recipes: AiSuggestedRecipe[];
}> {
  let available: string[] = [];
  try {
    available = await listUsableGeminiModels(params.apiKey);
  } catch (err: any) {
    if (err?.auth) throw err;
    // Se listar falhar por rede, ainda tenta a fila estática
  }

  const queue = buildGeminiModelQueue(params.settings.model, available);
  let lastError: Error | null = null;

  for (const modelName of queue) {
    try {
      const rawReply = await callGeminiGenerateContent({
        apiKey: params.apiKey,
        modelName,
        systemInstruction: params.systemInstruction,
        contents: params.contents,
      });

      if (modelName !== params.settings.model) {
        const nextSettings = { ...params.settings, model: modelName };
        await saveAiCoachSettings(nextSettings);
      }

      return parseAiResponseContent(rawReply);
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (err?.auth) throw lastError;
      if (err?.retryable === false) throw lastError;
      // Modelo indisponível / cota / 404 → tenta o próximo
    }
  }

  throw (
    lastError ||
    new Error(
      'Nenhum modelo Gemini respondeu com esta chave. Confira a chave no Google AI Studio.'
    )
  );
}

export type CoachImageAttachment = {
  base64: string;
  mimeType: string;
};

export async function sendCoachChatCompletion(params: {
  settings: AiCoachSettings;
  apiKey: string;
  history: AiChatMessage[];
  userPrompt: string;
  /** Foto opcional (treino, prato, rótulo, progresso). */
  image?: CoachImageAttachment | null;
}): Promise<{
  cleanText: string;
  plans: AiSuggestedWorkoutPlan[];
  meals: AiSuggestedMeal[];
  sessions: AiSuggestedWorkoutSession[];
  recipes: AiSuggestedRecipe[];
}> {
  const key = sanitizeApiKey(params.apiKey);
  if (!key) {
    throw new Error(
      'Chave de API não configurada. Abra as configurações do seu coach e cole sua API Key.'
    );
  }

  const now = new Date();
  const hour = now.getHours();
  const periodo =
    hour >= 5 && hour < 12
      ? 'manhã'
      : hour >= 12 && hour < 18
        ? 'tarde'
        : hour >= 18
          ? 'noite'
          : 'madrugada';
  const horaAtual = `${String(hour).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const dataHoje = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;

  let systemInstruction =
    VCAD_COACH_SYSTEM_PROMPT +
    `\n\nDATA E HORÁRIO ATUAL DO USUÁRIO: ${dataHoje} às ${horaAtual} (${periodo}). Use isso para saber se é manhã, tarde, noite ou madrugada e contextualizar refeições e treinos do dia.`;
  if (params.settings.sendUserContext) {
    const snapshot = await buildLightweightAiUserContext();
    systemInstruction += `\n\nDADOS ATUAIS DO USUÁRIO NO VCAD (JSON SQLite Local):\n${JSON.stringify(
      snapshot
    )}`;
  }
  if (params.image?.base64) {
    systemInstruction +=
      '\n\nO usuário enviou uma FOTO. Analise só o que for útil para treino/dieta/composição corporal (prato, rótulo, execução, progresso). Não invente números fora da imagem.';
  }

  const recentHistory = params.history.slice(-12);
  const promptText =
    params.userPrompt.trim() ||
    (params.image
      ? 'Analise esta foto no contexto do meu treino/dieta e me oriente de forma prática.'
      : '');

  if (params.settings.provider === 'gemini') {
    const userParts: GeminiPart[] = [];
    if (promptText) userParts.push({ text: promptText });
    if (params.image?.base64) {
      userParts.push({
        inlineData: {
          mimeType: params.image.mimeType || 'image/jpeg',
          data: params.image.base64.replace(/^data:[^;]+;base64,/, ''),
        },
      });
    }

    const contents = [
      ...recentHistory.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }] as GeminiPart[],
      })),
      {
        role: 'user',
        parts: userParts,
      },
    ];

    return sendGeminiWithModelFallback({
      settings: params.settings,
      apiKey: key,
      systemInstruction,
      contents,
    });
  } else {
    // Provedor OpenAI ou compatível (OpenRouter, Groq, DeepSeek)
    const baseUrl = (
      params.settings.openaiBaseUrl.trim() || 'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const modelName = params.settings.model.trim() || 'gpt-4o-mini';

    const userContent: string | Array<Record<string, unknown>> = params.image
      ?.base64
      ? [
          { type: 'text', text: promptText || 'Analise esta foto.' },
          {
            type: 'image_url',
            image_url: {
              url: `data:${params.image.mimeType || 'image/jpeg'};base64,${params.image.base64.replace(/^data:[^;]+;base64,/, '')}`,
            },
          },
        ]
      : promptText;

    const messages = [
      { role: 'system', content: systemInstruction },
      ...recentHistory.map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: 'user', content: userContent },
    ];

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages,
        temperature: 0.55,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      const errMsg =
        data?.error?.message ||
        `Erro HTTP ${response.status} na API OpenAI/Compatível.`;
      throw new Error(errMsg);
    }

    const rawReply = data?.choices?.[0]?.message?.content || '';
    if (!rawReply.trim()) {
      throw new Error('A API retornou uma resposta vazia.');
    }

    return parseAiResponseContent(rawReply);
  }
}
