export type MuscleId =
  | 'chest'
  | 'front_delts'
  | 'side_delts'
  | 'rear_delts'
  | 'traps'
  | 'lats'
  | 'upper_back'
  | 'lower_back'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'abs'
  | 'obliques'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'calves';

export type ExerciseCategory =
  | 'Peito'
  | 'Costas'
  | 'Pernas'
  | 'Ombros'
  | 'Bíceps'
  | 'Tríceps'
  | 'Abdômen/Core'
  | 'Cardio';

export type MealSlot =
  | 'Café da Manhã'
  | 'Almoço'
  | 'Lanche da Tarde'
  | 'Jantar'
  | 'Pré / Pós-Treino';

export type SexType = 'M' | 'F';

export type BodyType = 'ectomorfo' | 'mesomorfo' | 'endomorfo';

export type ActivityLevel =
  | 'sedentario'
  | 'leve'
  | 'moderado'
  | 'intenso'
  | 'atleta';

export type FitnessGoal =
  | 'emagrecer'
  | 'hipertrofia'
  | 'manter'
  | 'recomposicao';

export interface BleOffsetConfig {
  useCustomOffset: boolean;
  weightByteIndex: number;
  weightDivisor: number;
  impedanceByteIndex: number;
  littleEndian: boolean;
}

/** Balança BLE cadastrada (como no app OKOK: o app “conhece” o aparelho). */
export interface RegisteredScale {
  deviceId: string;
  deviceName: string;
  registeredAt: string;
}

export interface UserProfile {
  id: number;
  nome: string;
  sexo: SexType;
  idade: number;
  alturaCm: number;
  pesoAtualKg: number;
  tipoCorpo: BodyType | '';
  nivelAtividade: ActivityLevel | '';
  objetivo: FitnessGoal | '';
  onboardingCompleto: boolean;
  metaPesoKg: number;
  metaGorduraPct: number;
  metaKcal: number;
  metaProteinaG: number;
  metaCarboG: number;
  metaGorduraG: number;
  metaAguaMl: number;
  metaPassos: number;
  atalhosAguaMl: number[];
  bleOffsetConfig: BleOffsetConfig;
  registeredScale: RegisteredScale | null;
}

export interface Exercise {
  id: string;
  nome: string;
  categoria: ExerciseCategory;
  equipamento: string;
  musculosPrimarios: MuscleId[];
  musculosSecundarios: MuscleId[];
  instrucoes: string;
  isCustom: boolean;
}

export interface WorkoutPlanItem {
  id: string;
  planId: string;
  exerciseId: string;
  ordem: number;
  seriesEsperadas: number;
  repsEsperadas: string;
  descansoSeg: number;
  observacoes: string;
  exercise?: Exercise;
}

export interface WorkoutPlan {
  id: string;
  nome: string;
  descricao: string;
  diasSemana: string;
  criadoEm: string;
  items: WorkoutPlanItem[];
}

/**
 * Payload portátil para Exportar / Importar uma única Ficha de Treino isolada em JSON
 * sem sobrescrever o restante do banco de dados do usuário.
 */
export interface SingleWorkoutPlanExportPayload {
  app: 'Vcad';
  type: 'vcad_workout_plan';
  version: 1;
  exportedAt: string;
  plan: {
    nome: string;
    descricao: string;
    diasSemana: string;
    items: {
      exerciseId: string;
      exerciseNome: string;
      seriesEsperadas: number;
      repsEsperadas: string;
      descansoSeg: number;
      observacoes: string;
    }[];
  };
  embeddedExercises: Exercise[];
}

export interface PreviousSetRecord {
  numeroSerie: number;
  pesoKg: number;
  repsFeitas: number;
  dataIso: string;
}

export interface WorkoutSessionSet {
  id: string;
  sessionId: string;
  exerciseId: string;
  numeroSerie: number;
  seriesEsperadasSnapshot: number;
  repsEsperadasSnapshot: string;
  pesoKg: number;
  repsFeitas: number;
  concluida: boolean;
  isPr: boolean;
  criadoEm: string;
}

export interface WorkoutSession {
  id: string;
  planId: string | null;
  nomeTreino: string;
  iniciadoEm: string;
  finalizadoEm: string;
  dataIso: string;
  duracaoSeg: number;
  volumeTotalKg: number;
  seriesTotais: number;
  notas: string;
  sets?: WorkoutSessionSet[];
}

export interface LiveWorkoutExerciseState {
  exercise: Exercise;
  seriesEsperadas: number;
  repsEsperadas: string;
  descansoSeg: number;
  observacoes: string;
  previousSets: PreviousSetRecord[];
  historicalMaxWeight: number;
  historicalBest1Rm: number;
  sets: {
    localId: string;
    numeroSerie: number;
    pesoInput: string;
    repsInput: string;
    concluida: boolean;
    isPr: boolean;
  }[];
}

export interface ActiveWorkoutDraft {
  sessionId: string;
  planId: string | null;
  nomeTreino: string;
  iniciadoEmMs: number;
  notas: string;
  exercises: LiveWorkoutExerciseState[];
}

export type FoodSource = 'taco' | 'off' | 'custom' | 'vision';

export interface FoodItem {
  id: string;
  nome: string;
  categoria: string;
  porcaoPadraoG: number;
  unidadeNome: string;
  pesoUnidadeG: number;
  kcal100g: number;
  proteina100g: number;
  carbo100g: number;
  gordura100g: number;
  fibra100g: number;
  isCustom: boolean;
  barcode?: string;
  marca?: string;
  fonte?: FoodSource;
  servingSize?: string;
}

export interface RecipeIngredient {
  id: string;
  recipeId: string;
  foodId: string;
  nomeAlimento: string;
  gramas: number;
  kcal: number;
  proteina: number;
  carbo: number;
  gordura: number;
}

export interface Recipe {
  id: string;
  nome: string;
  rendimentoPorcoes: number;
  preparoNotas: string;
  pesoTotalG: number;
  kcalTotal: number;
  proteinaTotal: number;
  carboTotal: number;
  gorduraTotal: number;
  criadoEm: string;
  ingredientes: RecipeIngredient[];
}

export interface DiaryEntry {
  id: string;
  dataIso: string;
  refeicao: MealSlot;
  itemTipo: 'food' | 'recipe';
  refId: string;
  nomeItem: string;
  gramasConsumidas: number;
  quantidadeTexto: string;
  kcal: number;
  proteina: number;
  carbo: number;
  gordura: number;
  criadoEm: string;
}

export interface WaterLog {
  id: string;
  dataIso: string;
  ml: number;
  criadoEm: string;
}

export type BioOrigin = 'ble_okok' | 'health_connect' | 'manual';

export type BioStatusLabel =
  | 'Baixo'
  | 'Saudável'
  | 'Excelente'
  | 'Alto'
  | 'Obeso';

export interface BioRangeSegment {
  label: BioStatusLabel;
  from: number;
  to: number;
}

export interface OkokMetricItem {
  key: string;
  titulo: string;
  valorPrincipal: string;
  valorSecundario?: string;
  numericValue: number;
  minScale: number;
  maxScale: number;
  thresholds: number[];
  segmentLabels: BioStatusLabel[];
  status: BioStatusLabel;
  faixaIdealTexto: string;
  explicacao: string;
}

export interface BioimpedanceRecord {
  id: string;
  dataHoraIso: string;
  dataIso: string;
  origem: BioOrigin;
  pesoKg: number;
  imc: number;
  gorduraPct: number;
  gorduraKg?: number;
  massaMuscularEsqueleticaPct?: number;
  massaMuscularEsqueleticaKg?: number;
  massaMuscularKg: number; // Massa muscular total (kg)
  massaMuscularPct?: number; // Massa muscular total (%)
  massaMagraKg: number; // LBM (kg)
  aguaPct: number;
  aguaKg?: number;
  gorduraVisceral: number;
  massaOsseaKg: number;
  proteinaPct?: number;
  grauObesidadePct?: number;
  tmbKcal: number;
  idadeMetabolica?: number;
  impedanciaOhm: number | null;
  rawHex: string | null;
  /** Foto de progresso opcional (URI local persistente). */
  fotoUri?: string | null;
}

export interface HealthExerciseSummary {
  titulo: string;
  tipoCodigo: number;
  inicioIso: string;
  fimIso: string;
  duracaoMin: number;
}

export interface HealthDailyRecord {
  dataIso: string;
  passos: number;
  caloriasAtivasKcal: number;
  caloriasTotaisKcal: number;
  minutosExercicio: number;
  fcMediaBpm: number | null;
  fcMinBpm: number | null;
  fcMaxBpm: number | null;
  sonoMinutos: number;
  pesoHcKg: number | null;
  sessoesExercicio: HealthExerciseSummary[];
  atualizadoEm: string;
}

export interface BleRawPacketLog {
  timestamp: string;
  deviceId: string;
  deviceName: string;
  rssi: number;
  manufacturerHex: string;
  serviceDataHex: string;
  parsedWeightKg: number | null;
  parsedImpedanceOhm: number | null;
  isStabilized: boolean;
  protocolDetected: string;
}

// ======================= COACH IA (BYOK) =======================

export type AiProviderId = 'gemini' | 'openai';

export interface AiCoachSettings {
  provider: AiProviderId;
  model: string;
  openaiBaseUrl: string;
  sendUserContext: boolean;
}

export interface AiSuggestedPlanExercise {
  nome: string;
  categoria?: ExerciseCategory;
  equipamento?: string;
  seriesEsperadas: number;
  repsEsperadas: string;
  descansoSeg: number;
  observacoes?: string;
  musculosPrimarios?: MuscleId[];
  musculosSecundarios?: MuscleId[];
}

export interface AiSuggestedWorkoutPlan {
  nome: string;
  descricao: string;
  diasSemana: string;
  exercicios: AiSuggestedPlanExercise[];
}

export interface AiSuggestedMealItem {
  nome: string;
  gramas: number;
  quantidadeTexto: string;
  kcal: number;
  proteina: number;
  carbo: number;
  gordura: number;
}

/** Refeição sugerida pela Luna para salvar no diário com 1 toque. */
export interface AiSuggestedMeal {
  refeicao: MealSlot;
  dataIso?: string;
  itens: AiSuggestedMealItem[];
  observacao?: string;
}

/** Série já realizada (treino feito) para registrar no histórico. */
export interface AiSuggestedSessionSet {
  pesoKg: number;
  reps: number;
}

export interface AiSuggestedSessionExercise {
  nome: string;
  categoria?: ExerciseCategory;
  equipamento?: string;
  musculosPrimarios?: MuscleId[];
  musculosSecundarios?: MuscleId[];
  series: AiSuggestedSessionSet[];
}

/** Treino já feito, pronto para 1 toque no histórico. */
export interface AiSuggestedWorkoutSession {
  nomeTreino: string;
  dataIso?: string;
  duracaoMin?: number;
  notas?: string;
  exercicios: AiSuggestedSessionExercise[];
}

export interface AiSuggestedRecipeIngredient {
  nome: string;
  gramas: number;
  kcal: number;
  proteina: number;
  carbo: number;
  gordura: number;
}

/** Receita sugerida pelo Coach IA pronta para 1 toque na aba Receitas. */
export interface AiSuggestedRecipe {
  nome: string;
  rendimentoPorcoes: number;
  preparoNotas: string;
  ingredientes: AiSuggestedRecipeIngredient[];
}

export interface AiConversation {
  id: string;
  titulo: string;
  criadoEm: string;
  atualizadoEm: string;
}

export interface AiChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedPlans: AiSuggestedWorkoutPlan[];
  savedPlanIndexes: number[];
  suggestedMeals: AiSuggestedMeal[];
  savedMealIndexes: number[];
  suggestedSessions: AiSuggestedWorkoutSession[];
  savedSessionIndexes: number[];
  suggestedRecipes: AiSuggestedRecipe[];
  savedRecipeIndexes: number[];
  criadoEm: string;
}

export interface VcadBackupPayload {
  app: 'Vcad';
  version: number;
  exportedAt: string;
  profile: UserProfile;
  customExercises: Exercise[];
  workoutPlans: WorkoutPlan[];
  workoutSessions: WorkoutSession[];
  customFoods: FoodItem[];
  recipes: Recipe[];
  diaryEntries: DiaryEntry[];
  waterLogs: WaterLog[];
  bioimpedanceRecords: BioimpedanceRecord[];
  healthDailyRecords: HealthDailyRecord[];
}
