import * as SQLite from 'expo-sqlite';
import {
  AiChatMessage,
  AiConversation,
  AiSuggestedMeal,
  AiSuggestedRecipe,
  AiSuggestedWorkoutPlan,
  AiSuggestedWorkoutSession,
  BioimpedanceRecord,
  BleOffsetConfig,
  DiaryEntry,
  Exercise,
  ExerciseCategory,
  FoodItem,
  HealthDailyRecord,
  MealSlot,
  MuscleId,
  PreviousSetRecord,
  Recipe,
  RecipeIngredient,
  SingleWorkoutPlanExportPayload,
  UserProfile,
  ActivityLevel,
  BodyType,
  FitnessGoal,
  VcadBackupPayload,
  WaterLog,
  WorkoutPlan,
  WorkoutPlanItem,
  WorkoutSession,
  WorkoutSessionSet,
} from '../types/models';
import { SEED_EXERCISES } from '../data/seedExercises';
import { SEED_FOODS } from '../data/seedFoods';
import { estimateEpley1Rm, generateId, getTodayIso } from '../utils/format';
import {
  computeProfileTargets,
  ProfileAnswers,
} from '../utils/profileTargets';
import { computeFullOkokComposition } from '../utils/okokBioimpedance';

let dbInstance: SQLite.SQLiteDatabase | null = null;

const DEFAULT_BLE_CONFIG: BleOffsetConfig = {
  useCustomOffset: false,
  weightByteIndex: 2,
  weightDivisor: 100,
  impedanceByteIndex: 4,
  littleEndian: false,
};

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('vcad_offline_v1.db');
  await initializeSchema(dbInstance);
  return dbInstance;
}

async function initializeSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS user_profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nome TEXT NOT NULL,
      sexo TEXT NOT NULL,
      idade INTEGER NOT NULL,
      altura_cm REAL NOT NULL,
      meta_peso_kg REAL NOT NULL,
      meta_gordura_pct REAL NOT NULL,
      meta_kcal INTEGER NOT NULL,
      meta_proteina_g INTEGER NOT NULL,
      meta_carbo_g INTEGER NOT NULL,
      meta_gordura_g INTEGER NOT NULL,
      meta_agua_ml INTEGER NOT NULL,
      meta_passos INTEGER NOT NULL,
      atalhos_agua_json TEXT NOT NULL,
      ble_offset_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS exercises (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL,
      equipamento TEXT NOT NULL,
      musculos_primarios_json TEXT NOT NULL,
      musculos_secundarios_json TEXT NOT NULL,
      instrucoes TEXT NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS workout_plans (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      descricao TEXT NOT NULL,
      dias_semana TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workout_plan_items (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      ordem INTEGER NOT NULL,
      series_esperadas INTEGER NOT NULL,
      reps_esperadas TEXT NOT NULL,
      descanso_seg INTEGER NOT NULL,
      observacoes TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (plan_id) REFERENCES workout_plans(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_sessions (
      id TEXT PRIMARY KEY,
      plan_id TEXT,
      nome_treino TEXT NOT NULL,
      iniciado_em TEXT NOT NULL,
      finalizado_em TEXT NOT NULL,
      data_iso TEXT NOT NULL,
      duracao_seg INTEGER NOT NULL,
      volume_total_kg REAL NOT NULL,
      series_totais INTEGER NOT NULL,
      notas TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS workout_session_sets (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      numero_serie INTEGER NOT NULL,
      series_esperadas_snapshot INTEGER NOT NULL,
      reps_esperadas_snapshot TEXT NOT NULL,
      peso_kg REAL NOT NULL,
      reps_feitas INTEGER NOT NULL,
      concluida INTEGER NOT NULL DEFAULT 1,
      is_pr INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES workout_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS foods (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL,
      porcao_padrao_g REAL NOT NULL,
      unidade_nome TEXT NOT NULL,
      peso_unidade_g REAL NOT NULL,
      kcal_100g REAL NOT NULL,
      proteina_100g REAL NOT NULL,
      carbo_100g REAL NOT NULL,
      gordura_100g REAL NOT NULL,
      fibra_100g REAL NOT NULL DEFAULT 0,
      is_custom INTEGER NOT NULL DEFAULT 0,
      barcode TEXT NOT NULL DEFAULT '',
      marca TEXT NOT NULL DEFAULT '',
      fonte TEXT NOT NULL DEFAULT 'taco',
      serving_size TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      rendimento_porcoes REAL NOT NULL DEFAULT 1,
      preparo_notas TEXT NOT NULL DEFAULT '',
      peso_total_g REAL NOT NULL,
      kcal_total REAL NOT NULL,
      proteina_total REAL NOT NULL,
      carbo_total REAL NOT NULL,
      gordura_total REAL NOT NULL,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_ingredients (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL,
      food_id TEXT NOT NULL,
      nome_alimento TEXT NOT NULL,
      gramas REAL NOT NULL,
      kcal REAL NOT NULL,
      proteina REAL NOT NULL,
      carbo REAL NOT NULL,
      gordura REAL NOT NULL,
      FOREIGN KEY (recipe_id) REFERENCES recipes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS diary_entries (
      id TEXT PRIMARY KEY,
      data_iso TEXT NOT NULL,
      refeicao TEXT NOT NULL,
      item_tipo TEXT NOT NULL,
      ref_id TEXT NOT NULL,
      nome_item TEXT NOT NULL,
      gramas_consumidas REAL NOT NULL,
      quantidade_texto TEXT NOT NULL,
      kcal REAL NOT NULL,
      proteina REAL NOT NULL,
      carbo REAL NOT NULL,
      gordura REAL NOT NULL,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS water_logs (
      id TEXT PRIMARY KEY,
      data_iso TEXT NOT NULL,
      ml INTEGER NOT NULL,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bioimpedance_records (
      id TEXT PRIMARY KEY,
      data_hora_iso TEXT NOT NULL,
      data_iso TEXT NOT NULL,
      origem TEXT NOT NULL,
      peso_kg REAL NOT NULL,
      imc REAL NOT NULL,
      gordura_pct REAL NOT NULL,
      massa_muscular_kg REAL NOT NULL,
      massa_magra_kg REAL NOT NULL,
      agua_pct REAL NOT NULL,
      gordura_visceral INTEGER NOT NULL,
      massa_ossea_kg REAL NOT NULL,
      tmb_kcal INTEGER NOT NULL,
      impedancia_ohm REAL,
      raw_hex TEXT
    );

    CREATE TABLE IF NOT EXISTS health_daily_records (
      data_iso TEXT PRIMARY KEY,
      passos INTEGER NOT NULL DEFAULT 0,
      calorias_ativas_kcal REAL NOT NULL DEFAULT 0,
      calorias_totais_kcal REAL NOT NULL DEFAULT 0,
      minutos_exercicio INTEGER NOT NULL DEFAULT 0,
      fc_media_bpm INTEGER,
      fc_min_bpm INTEGER,
      fc_max_bpm INTEGER,
      sono_minutos INTEGER NOT NULL DEFAULT 0,
      peso_hc_kg REAL,
      sessoes_json TEXT NOT NULL DEFAULT '[]',
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      plans_json TEXT NOT NULL DEFAULT '[]',
      saved_indexes_json TEXT NOT NULL DEFAULT '[]',
      criado_em TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_diary_date ON diary_entries(data_iso);
    CREATE INDEX IF NOT EXISTS idx_water_date ON water_logs(data_iso);
    CREATE INDEX IF NOT EXISTS idx_sessions_date ON workout_sessions(data_iso);
    CREATE INDEX IF NOT EXISTS idx_sets_exercise ON workout_session_sets(exercise_id);
    CREATE INDEX IF NOT EXISTS idx_bio_date ON bioimpedance_records(data_iso);
    CREATE INDEX IF NOT EXISTS idx_ai_msg_conv ON ai_messages(conversation_id);
  `);

  // Migrações seguras para colunas adicionais da Bioimpedância OKOK (16 métricas)
  const extraBioColumns = [
    'gordura_kg REAL',
    'smm_pct REAL',
    'smm_kg REAL',
    'musculo_total_pct REAL',
    'agua_kg REAL',
    'proteina_pct REAL',
    'grau_obesidade_pct REAL',
    'idade_metabolica INTEGER',
    'foto_uri TEXT',
  ];
  for (const colDef of extraBioColumns) {
    try {
      await db.execAsync(`ALTER TABLE bioimpedance_records ADD COLUMN ${colDef};`);
    } catch {
      // Coluna já existe
    }
  }

  const extraProfileColumns = [
    'peso_atual_kg REAL NOT NULL DEFAULT 0',
    "tipo_corpo TEXT NOT NULL DEFAULT ''",
    "nivel_atividade TEXT NOT NULL DEFAULT ''",
    "objetivo TEXT NOT NULL DEFAULT ''",
    'onboarding_completo INTEGER NOT NULL DEFAULT 0',
    "registered_scale_json TEXT NOT NULL DEFAULT ''",
  ];
  for (const colDef of extraProfileColumns) {
    try {
      await db.execAsync(`ALTER TABLE user_profile ADD COLUMN ${colDef};`);
    } catch {
      // Coluna já existe
    }
  }

  const extraFoodColumns = [
    "barcode TEXT NOT NULL DEFAULT ''",
    "marca TEXT NOT NULL DEFAULT ''",
    "fonte TEXT NOT NULL DEFAULT 'taco'",
    "serving_size TEXT NOT NULL DEFAULT ''",
  ];
  for (const colDef of extraFoodColumns) {
    try {
      await db.execAsync(`ALTER TABLE foods ADD COLUMN ${colDef};`);
    } catch {
      // Coluna já existe
    }
  }
  try {
    await db.execAsync(
      `CREATE INDEX IF NOT EXISTS idx_foods_barcode ON foods(barcode);`
    );
  } catch {
    // ignore
  }

  await seedInitialDataIfEmpty(db);
}

async function seedInitialDataIfEmpty(db: SQLite.SQLiteDatabase): Promise<void> {
  // Sempre INSERT OR IGNORE: usuários antigos ganham novos itens do catálogo
  // sem apagar alimentos/exercícios customizados.
  for (const ex of SEED_EXERCISES) {
    await db.runAsync(
      `INSERT OR IGNORE INTO exercises (
        id, nome, categoria, equipamento, musculos_primarios_json,
        musculos_secundarios_json, instrucoes, is_custom
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ex.id,
        ex.nome,
        ex.categoria,
        ex.equipamento,
        JSON.stringify(ex.musculosPrimarios),
        JSON.stringify(ex.musculosSecundarios),
        ex.instrucoes,
        0,
      ]
    );
  }

  for (const fd of SEED_FOODS) {
    await db.runAsync(
      `INSERT OR IGNORE INTO foods (
        id, nome, categoria, porcao_padrao_g, unidade_nome, peso_unidade_g,
        kcal_100g, proteina_100g, carbo_100g, gordura_100g, fibra_100g, is_custom,
        barcode, marca, fonte, serving_size
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fd.id,
        fd.nome,
        fd.categoria,
        fd.porcaoPadraoG,
        fd.unidadeNome,
        fd.pesoUnidadeG,
        fd.kcal100g,
        fd.proteina100g,
        fd.carbo100g,
        fd.gordura100g,
        fd.fibra100g,
        0,
        fd.barcode || '',
        fd.marca || '',
        fd.fonte || 'taco',
        fd.servingSize || '',
      ]
    );
  }

  await removeSeededDemoContent(db);
}

async function removeSeededDemoContent(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.runAsync(
    `DELETE FROM user_profile
     WHERE id = 1
       AND nome = 'Atleta Vcad'
       AND idade = 28
       AND altura_cm = 178
       AND ABS(meta_peso_kg - 78) < 0.01
       AND meta_kcal = 2350
       AND IFNULL(onboarding_completo, 0) = 0`
  );

  const demoPlanIds = ['plan_push_a', 'plan_pull_b', 'plan_legs_c'];
  for (const planId of demoPlanIds) {
    await db.runAsync('DELETE FROM workout_plan_items WHERE plan_id = ?', [planId]);
    await db.runAsync('DELETE FROM workout_plans WHERE id = ?', [planId]);
  }

  await db.runAsync('DELETE FROM recipe_ingredients WHERE recipe_id = ?', [
    'rec_panqueca_proteica',
  ]);
  await db.runAsync('DELETE FROM recipes WHERE id = ?', ['rec_panqueca_proteica']);
}

// ======================= PERFIL =======================

const BODY_TYPES: BodyType[] = ['ectomorfo', 'mesomorfo', 'endomorfo'];
const ACTIVITY_LEVELS: ActivityLevel[] = [
  'sedentario',
  'leve',
  'moderado',
  'intenso',
  'atleta',
];
const FITNESS_GOALS: FitnessGoal[] = [
  'emagrecer',
  'hipertrofia',
  'manter',
  'recomposicao',
];

function asEnum<T extends string>(value: unknown, allowed: T[]): T | '' {
  return allowed.includes(value as T) ? (value as T) : '';
}

function mapProfileRow(row: any): UserProfile {
  let atalhos = [250, 500, 710];
  try {
    const parsed = JSON.parse(row.atalhos_agua_json);
    if (Array.isArray(parsed) && parsed.length > 0) {
      atalhos = parsed.map(Number).filter((n: number) => n > 0);
    }
  } catch {}

  let bleConfig = DEFAULT_BLE_CONFIG;
  try {
    const parsedBle = JSON.parse(row.ble_offset_json);
    if (parsedBle && typeof parsedBle === 'object') {
      bleConfig = { ...DEFAULT_BLE_CONFIG, ...parsedBle };
    }
  } catch {}

  let registeredScale: UserProfile['registeredScale'] = null;
  try {
    const rawScale = String(row.registered_scale_json || '').trim();
    if (rawScale) {
      const parsedScale = JSON.parse(rawScale);
      if (
        parsedScale &&
        typeof parsedScale === 'object' &&
        typeof parsedScale.deviceId === 'string' &&
        parsedScale.deviceId.trim()
      ) {
        registeredScale = {
          deviceId: String(parsedScale.deviceId).trim(),
          deviceName: String(parsedScale.deviceName || 'Minha balança').trim(),
          registeredAt: String(
            parsedScale.registeredAt || new Date().toISOString()
          ),
        };
      }
    }
  } catch {}

  return {
    id: 1,
    nome: String(row.nome || ''),
    sexo: row.sexo === 'F' ? 'F' : 'M',
    idade: Number(row.idade) || 0,
    alturaCm: Number(row.altura_cm) || 0,
    pesoAtualKg: Number(row.peso_atual_kg) || 0,
    tipoCorpo: asEnum(row.tipo_corpo, BODY_TYPES),
    nivelAtividade: asEnum(row.nivel_atividade, ACTIVITY_LEVELS),
    objetivo: asEnum(row.objetivo, FITNESS_GOALS),
    onboardingCompleto: Number(row.onboarding_completo) === 1,
    metaPesoKg: Number(row.meta_peso_kg) || 0,
    metaGorduraPct: Number(row.meta_gordura_pct) || 0,
    metaKcal: Number(row.meta_kcal) || 0,
    metaProteinaG: Number(row.meta_proteina_g) || 0,
    metaCarboG: Number(row.meta_carbo_g) || 0,
    metaGorduraG: Number(row.meta_gordura_g) || 0,
    metaAguaMl: Number(row.meta_agua_ml) || 0,
    metaPassos: Number(row.meta_passos) || 0,
    atalhosAguaMl: atalhos,
    bleOffsetConfig: bleConfig,
    registeredScale,
  };
}

export async function getStoredUserProfile(): Promise<UserProfile | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<any>('SELECT * FROM user_profile WHERE id = 1');
  return row ? mapProfileRow(row) : null;
}

export async function isProfileConfigured(): Promise<boolean> {
  const profile = await getStoredUserProfile();
  return Boolean(profile?.onboardingCompleto);
}

export async function getUserProfile(): Promise<UserProfile> {
  const profile = await getStoredUserProfile();
  if (!profile) {
    throw new Error('Perfil não encontrado');
  }
  return profile;
}

function resolveOnboardingFlag(
  profile: UserProfile,
  existing: UserProfile | null
): number {
  if (profile.onboardingCompleto === true) return 1;
  if (profile.onboardingCompleto === false) return 0;
  if (existing?.onboardingCompleto) return 1;
  return existing ? 0 : 1;
}

export async function updateUserProfile(profile: UserProfile): Promise<void> {
  const db = await getDb();
  const existing = await getStoredUserProfile();
  const atalhos =
    Array.isArray(profile.atalhosAguaMl) && profile.atalhosAguaMl.length > 0
      ? profile.atalhosAguaMl
      : existing?.atalhosAguaMl || [250, 500, 710];
  const bleConfig = {
    ...DEFAULT_BLE_CONFIG,
    ...(existing?.bleOffsetConfig || {}),
    ...(profile.bleOffsetConfig || {}),
  };
  const registeredScale =
    profile.registeredScale === undefined
      ? existing?.registeredScale ?? null
      : profile.registeredScale;
  const onboardingCompleto = resolveOnboardingFlag(profile, existing);

  await db.runAsync(
    `INSERT INTO user_profile (
      id, nome, sexo, idade, altura_cm, meta_peso_kg, meta_gordura_pct,
      meta_kcal, meta_proteina_g, meta_carbo_g, meta_gordura_g,
      meta_agua_ml, meta_passos, atalhos_agua_json, ble_offset_json,
      peso_atual_kg, tipo_corpo, nivel_atividade, objetivo, onboarding_completo,
      registered_scale_json
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      nome = excluded.nome,
      sexo = excluded.sexo,
      idade = excluded.idade,
      altura_cm = excluded.altura_cm,
      meta_peso_kg = excluded.meta_peso_kg,
      meta_gordura_pct = excluded.meta_gordura_pct,
      meta_kcal = excluded.meta_kcal,
      meta_proteina_g = excluded.meta_proteina_g,
      meta_carbo_g = excluded.meta_carbo_g,
      meta_gordura_g = excluded.meta_gordura_g,
      meta_agua_ml = excluded.meta_agua_ml,
      meta_passos = excluded.meta_passos,
      atalhos_agua_json = excluded.atalhos_agua_json,
      ble_offset_json = excluded.ble_offset_json,
      peso_atual_kg = excluded.peso_atual_kg,
      tipo_corpo = excluded.tipo_corpo,
      nivel_atividade = excluded.nivel_atividade,
      objetivo = excluded.objetivo,
      onboarding_completo = excluded.onboarding_completo,
      registered_scale_json = excluded.registered_scale_json`,
    [
      (profile.nome || existing?.nome || '').trim(),
      profile.sexo === 'F' ? 'F' : 'M',
      Number(profile.idade) || existing?.idade || 0,
      Number(profile.alturaCm) || existing?.alturaCm || 0,
      Number(profile.metaPesoKg) || 0,
      Number(profile.metaGorduraPct) || 0,
      Number(profile.metaKcal) || 0,
      Number(profile.metaProteinaG) || 0,
      Number(profile.metaCarboG) || 0,
      Number(profile.metaGorduraG) || 0,
      Number(profile.metaAguaMl) || 0,
      Number(profile.metaPassos) || 0,
      JSON.stringify(atalhos),
      JSON.stringify(bleConfig),
      Number(profile.pesoAtualKg) || existing?.pesoAtualKg || 0,
      asEnum(profile.tipoCorpo, BODY_TYPES),
      asEnum(profile.nivelAtividade, ACTIVITY_LEVELS),
      asEnum(profile.objetivo, FITNESS_GOALS),
      onboardingCompleto,
      registeredScale ? JSON.stringify(registeredScale) : '',
    ]
  );
}

export async function completeOnboarding(answers: ProfileAnswers): Promise<void> {
  const existing = await getStoredUserProfile();
  const targets = computeProfileTargets(answers);
  await updateUserProfile({
    id: 1,
    nome: answers.nome.trim(),
    sexo: answers.sexo,
    idade: answers.idade,
    alturaCm: answers.alturaCm,
    pesoAtualKg: answers.pesoAtualKg,
    tipoCorpo: answers.tipoCorpo,
    nivelAtividade: answers.nivelAtividade,
    objetivo: answers.objetivo,
    onboardingCompleto: true,
    metaPesoKg: targets.metaPesoKg,
    metaGorduraPct: targets.metaGorduraPct,
    metaKcal: targets.metaKcal,
    metaProteinaG: targets.metaProteinaG,
    metaCarboG: targets.metaCarboG,
    metaGorduraG: targets.metaGorduraG,
    metaAguaMl: targets.metaAguaMl,
    metaPassos: targets.metaPassos,
    atalhosAguaMl: existing?.atalhosAguaMl?.length
      ? existing.atalhosAguaMl
      : [250, 500, 710],
    bleOffsetConfig: existing?.bleOffsetConfig || DEFAULT_BLE_CONFIG,
    registeredScale: existing?.registeredScale ?? null,
  });
}

export async function saveRegisteredScale(scale: {
  deviceId: string;
  deviceName: string;
}): Promise<UserProfile> {
  const existing = await getUserProfile();
  const next = {
    ...existing,
    registeredScale: {
      deviceId: scale.deviceId.trim(),
      deviceName: (scale.deviceName || 'Minha balança').trim(),
      registeredAt: new Date().toISOString(),
    },
  };
  await updateUserProfile(next);
  return next;
}

export async function clearRegisteredScale(): Promise<UserProfile> {
  const existing = await getUserProfile();
  const next = { ...existing, registeredScale: null };
  await updateUserProfile(next);
  return next;
}

// ======================= EXERCÍCIOS & FICHAS =======================

function mapExerciseRow(row: any): Exercise {
  let prim: MuscleId[] = [];
  let sec: MuscleId[] = [];
  try {
    prim = JSON.parse(row.musculos_primarios_json);
  } catch {}
  try {
    sec = JSON.parse(row.musculos_secundarios_json);
  } catch {}
  return {
    id: row.id,
    nome: row.nome,
    categoria: row.categoria as ExerciseCategory,
    equipamento: row.equipamento,
    musculosPrimarios: prim,
    musculosSecundarios: sec,
    instrucoes: row.instrucoes || '',
    isCustom: Boolean(row.is_custom),
  };
}

export async function getAllExercises(): Promise<Exercise[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM exercises ORDER BY categoria ASC, nome ASC'
  );
  return rows.map(mapExerciseRow);
}

export async function saveExercise(exercise: Omit<Exercise, 'id'> & { id?: string }): Promise<Exercise> {
  const db = await getDb();
  const id = exercise.id || generateId('ex_custom');
  await db.runAsync(
    `INSERT OR REPLACE INTO exercises (
      id, nome, categoria, equipamento, musculos_primarios_json,
      musculos_secundarios_json, instrucoes, is_custom
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      exercise.nome.trim(),
      exercise.categoria,
      exercise.equipamento.trim() || 'Livre',
      JSON.stringify(exercise.musculosPrimarios),
      JSON.stringify(exercise.musculosSecundarios),
      exercise.instrucoes.trim(),
      exercise.isCustom ? 1 : 0,
    ]
  );
  return { ...exercise, id };
}

export async function deleteCustomExercise(exerciseId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM exercises WHERE id = ? AND is_custom = 1', [exerciseId]);
}

export async function getWorkoutPlans(): Promise<WorkoutPlan[]> {
  const db = await getDb();
  const exercises = await getAllExercises();
  const exMap = new Map(exercises.map((e) => [e.id, e]));

  const planRows = await db.getAllAsync<any>(
    'SELECT * FROM workout_plans ORDER BY criado_em ASC'
  );
  const itemRows = await db.getAllAsync<any>(
    'SELECT * FROM workout_plan_items ORDER BY ordem ASC'
  );

  const itemsByPlan = new Map<string, WorkoutPlanItem[]>();
  for (const r of itemRows) {
    const item: WorkoutPlanItem = {
      id: r.id,
      planId: r.plan_id,
      exerciseId: r.exercise_id,
      ordem: Number(r.ordem),
      seriesEsperadas: Number(r.series_esperadas),
      repsEsperadas: r.reps_esperadas,
      descansoSeg: Number(r.descanso_seg),
      observacoes: r.observacoes || '',
      exercise: exMap.get(r.exercise_id),
    };
    const arr = itemsByPlan.get(r.plan_id) || [];
    arr.push(item);
    itemsByPlan.set(r.plan_id, arr);
  }

  return planRows.map((p) => ({
    id: p.id,
    nome: p.nome,
    descricao: p.descricao || '',
    diasSemana: p.dias_semana || '',
    criadoEm: p.criado_em,
    items: itemsByPlan.get(p.id) || [],
  }));
}

export async function saveWorkoutPlan(params: {
  id?: string;
  nome: string;
  descricao: string;
  diasSemana: string;
  items: {
    exerciseId: string;
    seriesEsperadas: number;
    repsEsperadas: string;
    descansoSeg: number;
    observacoes?: string;
  }[];
}): Promise<string> {
  const db = await getDb();
  const planId = params.id || generateId('plan');
  const nowIso = new Date().toISOString();

  const existing = await db.getFirstAsync<{ criado_em: string }>(
    'SELECT criado_em FROM workout_plans WHERE id = ?',
    [planId]
  );

  await db.runAsync(
    `INSERT OR REPLACE INTO workout_plans (id, nome, descricao, dias_semana, criado_em)
     VALUES (?, ?, ?, ?, ?)`,
    [
      planId,
      params.nome.trim(),
      params.descricao.trim(),
      params.diasSemana.trim(),
      existing?.criado_em || nowIso,
    ]
  );

  await db.runAsync('DELETE FROM workout_plan_items WHERE plan_id = ?', [planId]);

  for (let i = 0; i < params.items.length; i++) {
    const it = params.items[i];
    await db.runAsync(
      `INSERT INTO workout_plan_items (
        id, plan_id, exercise_id, ordem, series_esperadas, reps_esperadas, descanso_seg, observacoes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        generateId('pitem'),
        planId,
        it.exerciseId,
        i + 1,
        Math.max(1, it.seriesEsperadas),
        it.repsEsperadas.trim() || '10-12',
        Math.max(10, it.descansoSeg),
        it.observacoes?.trim() || '',
      ]
    );
  }

  return planId;
}

export async function deleteWorkoutPlan(planId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM workout_plan_items WHERE plan_id = ?', [planId]);
  await db.runAsync('DELETE FROM workout_plans WHERE id = ?', [planId]);
}

// ======================= HISTÓRICO DE SÉRIES ("ANTERIOR" & PR) =======================

export async function getExerciseHistoricalContext(exerciseId: string): Promise<{
  previousSets: PreviousSetRecord[];
  historicalMaxWeight: number;
  historicalBest1Rm: number;
}> {
  const db = await getDb();
  const lastSessionRow = await db.getFirstAsync<{ session_id: string; data_iso: string }>(
    `SELECT s.id as session_id, s.data_iso
     FROM workout_sessions s
     INNER JOIN workout_session_sets ws ON ws.session_id = s.id
     WHERE ws.exercise_id = ? AND ws.concluida = 1
     ORDER BY s.finalizado_em DESC
     LIMIT 1`,
    [exerciseId]
  );

  const previousSets: PreviousSetRecord[] = [];
  if (lastSessionRow) {
    const setRows = await db.getAllAsync<any>(
      `SELECT numero_serie, peso_kg, reps_feitas
       FROM workout_session_sets
       WHERE session_id = ? AND exercise_id = ? AND concluida = 1
       ORDER BY numero_serie ASC`,
      [lastSessionRow.session_id, exerciseId]
    );
    for (const sr of setRows) {
      previousSets.push({
        numeroSerie: Number(sr.numero_serie),
        pesoKg: Number(sr.peso_kg),
        repsFeitas: Number(sr.reps_feitas),
        dataIso: lastSessionRow.data_iso,
      });
    }
  }

  const allCompletedSets = await db.getAllAsync<{ peso_kg: number; reps_feitas: number }>(
    `SELECT peso_kg, reps_feitas
     FROM workout_session_sets
     WHERE exercise_id = ? AND concluida = 1`,
    [exerciseId]
  );

  let historicalMaxWeight = 0;
  let historicalBest1Rm = 0;
  for (const row of allCompletedSets) {
    const w = Number(row.peso_kg);
    const r = Number(row.reps_feitas);
    if (w > historicalMaxWeight && r >= 1) {
      historicalMaxWeight = w;
    }
    const est1Rm = estimateEpley1Rm(w, r);
    if (est1Rm > historicalBest1Rm) {
      historicalBest1Rm = est1Rm;
    }
  }

  return { previousSets, historicalMaxWeight, historicalBest1Rm };
}

export async function saveCompletedWorkoutSession(params: {
  id?: string;
  planId: string | null;
  nomeTreino: string;
  iniciadoEm: string;
  finalizadoEm: string;
  dataIso: string;
  duracaoSeg: number;
  notas: string;
  sets: Omit<WorkoutSessionSet, 'id' | 'sessionId'>[];
}): Promise<WorkoutSession> {
  const db = await getDb();
  const sessionId = params.id || generateId('sess');

  const completedSets = params.sets.filter((s) => s.concluida);
  const volumeTotalKg = completedSets.reduce(
    (acc, s) => acc + s.pesoKg * Math.max(1, s.repsFeitas),
    0
  );
  const seriesTotais = completedSets.length;

  await db.runAsync(
    `INSERT OR REPLACE INTO workout_sessions (
      id, plan_id, nome_treino, iniciado_em, finalizado_em,
      data_iso, duracao_seg, volume_total_kg, series_totais, notas
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sessionId,
      params.planId,
      params.nomeTreino,
      params.iniciadoEm,
      params.finalizadoEm,
      params.dataIso,
      params.duracaoSeg,
      Number(volumeTotalKg.toFixed(1)),
      seriesTotais,
      params.notas || '',
    ]
  );

  await db.runAsync('DELETE FROM workout_session_sets WHERE session_id = ?', [sessionId]);

  const savedSets: WorkoutSessionSet[] = [];
  for (const st of completedSets) {
    const setId = generateId('wset');
    await db.runAsync(
      `INSERT INTO workout_session_sets (
        id, session_id, exercise_id, numero_serie,
        series_esperadas_snapshot, reps_esperadas_snapshot,
        peso_kg, reps_feitas, concluida, is_pr, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        setId,
        sessionId,
        st.exerciseId,
        st.numeroSerie,
        st.seriesEsperadasSnapshot,
        st.repsEsperadasSnapshot,
        st.pesoKg,
        st.repsFeitas,
        1,
        st.isPr ? 1 : 0,
        st.criadoEm,
      ]
    );
    savedSets.push({ ...st, id: setId, sessionId });
  }

  return {
    id: sessionId,
    planId: params.planId,
    nomeTreino: params.nomeTreino,
    iniciadoEm: params.iniciadoEm,
    finalizadoEm: params.finalizadoEm,
    dataIso: params.dataIso,
    duracaoSeg: params.duracaoSeg,
    volumeTotalKg: Number(volumeTotalKg.toFixed(1)),
    seriesTotais,
    notas: params.notas,
    sets: savedSets,
  };
}

export async function getWorkoutDayCountsInRange(
  startDateIso: string,
  endDateIso: string
): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data_iso: string; c: number }>(
    `SELECT data_iso, COUNT(*) as c
     FROM workout_sessions
     WHERE data_iso >= ? AND data_iso <= ?
     GROUP BY data_iso`,
    [startDateIso, endDateIso]
  );
  const map: Record<string, number> = {};
  for (const row of rows) {
    map[row.data_iso] = Number(row.c || 0);
  }
  return map;
}

export async function getWorkoutSessions(limit = 50): Promise<WorkoutSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM workout_sessions ORDER BY finalizado_em DESC LIMIT ?',
    [limit]
  );
  const result: WorkoutSession[] = [];
  for (const r of rows) {
    const setRows = await db.getAllAsync<any>(
      'SELECT * FROM workout_session_sets WHERE session_id = ? ORDER BY criado_em ASC, numero_serie ASC',
      [r.id]
    );
    result.push({
      id: r.id,
      planId: r.plan_id,
      nomeTreino: r.nome_treino,
      iniciadoEm: r.iniciado_em,
      finalizadoEm: r.finalizado_em,
      dataIso: r.data_iso,
      duracaoSeg: Number(r.duracao_seg),
      volumeTotalKg: Number(r.volume_total_kg),
      seriesTotais: Number(r.series_totais),
      notas: r.notas || '',
      sets: setRows.map((sr) => ({
        id: sr.id,
        sessionId: sr.session_id,
        exerciseId: sr.exercise_id,
        numeroSerie: Number(sr.numero_serie),
        seriesEsperadasSnapshot: Number(sr.series_esperadas_snapshot),
        repsEsperadasSnapshot: sr.reps_esperadas_snapshot,
        pesoKg: Number(sr.peso_kg),
        repsFeitas: Number(sr.reps_feitas),
        concluida: Boolean(sr.concluida),
        isPr: Boolean(sr.is_pr),
        criadoEm: sr.criado_em,
      })),
    });
  }
  return result;
}

export async function deleteWorkoutSession(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM workout_session_sets WHERE session_id = ?', [sessionId]);
  await db.runAsync('DELETE FROM workout_sessions WHERE id = ?', [sessionId]);
}

/** Exercícios que já tiveram pelo menos uma série concluída em treino. */
export async function getExercisesWithLoggedSets(): Promise<
  {
    exercise: Exercise;
    lastDataIso: string;
    sessionsCount: number;
    bestPesoKg: number;
  }[]
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    exercise_id: string;
    last_data_iso: string;
    sessions_count: number;
    best_peso_kg: number;
  }>(
    `SELECT
       ws.exercise_id AS exercise_id,
       MAX(s.data_iso) AS last_data_iso,
       COUNT(DISTINCT s.id) AS sessions_count,
       MAX(ws.peso_kg) AS best_peso_kg
     FROM workout_session_sets ws
     INNER JOIN workout_sessions s ON s.id = ws.session_id
     WHERE ws.concluida = 1
     GROUP BY ws.exercise_id
     ORDER BY last_data_iso DESC, sessions_count DESC`
  );

  const all = await getAllExercises();
  const byId = new Map(all.map((ex) => [ex.id, ex]));
  const result: {
    exercise: Exercise;
    lastDataIso: string;
    sessionsCount: number;
    bestPesoKg: number;
  }[] = [];

  for (const row of rows) {
    const exercise = byId.get(row.exercise_id);
    if (!exercise) continue;
    result.push({
      exercise,
      lastDataIso: row.last_data_iso,
      sessionsCount: Number(row.sessions_count) || 0,
      bestPesoKg: Number(row.best_peso_kg) || 0,
    });
  }
  return result;
}

export async function getExerciseProgressionSeries(exerciseId: string): Promise<
  {
    dataIso: string;
    maxPesoKg: number;
    volumeKg: number;
    est1RmKg: number;
    seriesFeitas: number;
  }[]
> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    `SELECT s.data_iso, ws.peso_kg, ws.reps_feitas
     FROM workout_session_sets ws
     INNER JOIN workout_sessions s ON s.id = ws.session_id
     WHERE ws.exercise_id = ? AND ws.concluida = 1
     ORDER BY s.data_iso ASC, s.finalizado_em ASC`,
    [exerciseId]
  );

  const grouped = new Map<
    string,
    { maxPesoKg: number; volumeKg: number; est1RmKg: number; seriesFeitas: number }
  >();

  for (const r of rows) {
    const dateKey = r.data_iso as string;
    const w = Number(r.peso_kg);
    const reps = Number(r.reps_feitas);
    const cur = grouped.get(dateKey) || {
      maxPesoKg: 0,
      volumeKg: 0,
      est1RmKg: 0,
      seriesFeitas: 0,
    };
    cur.maxPesoKg = Math.max(cur.maxPesoKg, w);
    cur.volumeKg += w * Math.max(1, reps);
    cur.est1RmKg = Math.max(cur.est1RmKg, estimateEpley1Rm(w, reps));
    cur.seriesFeitas += 1;
    grouped.set(dateKey, cur);
  }

  return Array.from(grouped.entries()).map(([dataIso, val]) => ({
    dataIso,
    maxPesoKg: Number(val.maxPesoKg.toFixed(1)),
    volumeKg: Number(val.volumeKg.toFixed(1)),
    est1RmKg: Number(val.est1RmKg.toFixed(1)),
    seriesFeitas: val.seriesFeitas,
  }));
}

// ======================= ALIMENTOS & RECEITAS POR GRAMAS =======================

function mapFoodRow(r: any): FoodItem {
  const fonteRaw = String(r.fonte || '').trim();
  const fonte =
    fonteRaw === 'off' ||
    fonteRaw === 'custom' ||
    fonteRaw === 'vision' ||
    fonteRaw === 'taco'
      ? fonteRaw
      : r.is_custom
        ? 'custom'
        : 'taco';
  return {
    id: r.id,
    nome: r.nome,
    categoria: r.categoria,
    porcaoPadraoG: Number(r.porcao_padrao_g),
    unidadeNome: r.unidade_nome,
    pesoUnidadeG: Number(r.peso_unidade_g),
    kcal100g: Number(r.kcal_100g),
    proteina100g: Number(r.proteina_100g),
    carbo100g: Number(r.carbo_100g),
    gordura100g: Number(r.gordura_100g),
    fibra100g: Number(r.fibra_100g || 0),
    isCustom: Boolean(r.is_custom),
    barcode: String(r.barcode || '') || undefined,
    marca: String(r.marca || '') || undefined,
    fonte,
    servingSize: String(r.serving_size || '') || undefined,
  };
}

export async function getAllFoods(): Promise<FoodItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM foods ORDER BY nome ASC');
  return rows.map(mapFoodRow);
}

export async function findFoodByBarcode(
  barcode: string
): Promise<FoodItem | null> {
  const code = String(barcode || '').replace(/\D/g, '');
  if (!code) return null;
  const db = await getDb();
  const row = await db.getFirstAsync<any>(
    'SELECT * FROM foods WHERE barcode = ? LIMIT 1',
    [code]
  );
  return row ? mapFoodRow(row) : null;
}

export async function saveCustomFood(
  food: Omit<FoodItem, 'id' | 'isCustom'> & { id?: string }
): Promise<FoodItem> {
  const db = await getDb();
  const id = food.id || generateId('fd_custom');
  const fonte = food.fonte || 'custom';
  await db.runAsync(
    `INSERT OR REPLACE INTO foods (
      id, nome, categoria, porcao_padrao_g, unidade_nome, peso_unidade_g,
      kcal_100g, proteina_100g, carbo_100g, gordura_100g, fibra_100g, is_custom,
      barcode, marca, fonte, serving_size
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    [
      id,
      food.nome.trim(),
      food.categoria.trim() || 'Personalizado',
      food.porcaoPadraoG || 100,
      food.unidadeNome.trim() || 'Unidade',
      food.pesoUnidadeG || 100,
      food.kcal100g,
      food.proteina100g,
      food.carbo100g,
      food.gordura100g,
      food.fibra100g || 0,
      food.barcode ? String(food.barcode).replace(/\D/g, '') : '',
      food.marca?.trim() || '',
      fonte,
      food.servingSize?.trim() || '',
    ]
  );
  return {
    ...food,
    id,
    isCustom: true,
    fonte,
    barcode: food.barcode ? String(food.barcode).replace(/\D/g, '') : undefined,
  };
}

/** Cache local de produto OFF / visão (idempotente por barcode quando houver). */
export async function upsertCachedFood(
  food: Omit<FoodItem, 'id' | 'isCustom'> & { id?: string }
): Promise<FoodItem> {
  const barcode = food.barcode ? String(food.barcode).replace(/\D/g, '') : '';
  if (barcode) {
    const existing = await findFoodByBarcode(barcode);
    if (existing) {
      return saveCustomFood({
        ...food,
        id: existing.id,
        barcode,
      });
    }
  }
  return saveCustomFood({
    ...food,
    id: food.id || (barcode ? `fd_off_${barcode}` : undefined),
    barcode: barcode || undefined,
  });
}

export type OffPackTuple = [
  string, // barcode
  string, // nome
  string, // marca
  number, // porcaoG
  number, // kcal100g
  number, // proteina100g
  number, // carbo100g
  number, // gordura100g
  number, // fibra100g
];

/**
 * Importa o pacote OFF Brasil em lote (offline).
 * Não sobrescreve alimentos personalizados (is_custom=1).
 */
export async function bulkImportOffPack(
  items: OffPackTuple[],
  onProgress?: (done: number, total: number) => void
): Promise<{ inserted: number; total: number }> {
  const db = await getDb();
  const total = items.length;
  let inserted = 0;
  const chunkSize = 250;

  await db.execAsync('BEGIN TRANSACTION');
  try {
    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      for (const row of chunk) {
        const barcode = String(row[0] || '').replace(/\D/g, '');
        if (barcode.length < 8) continue;
        const nome = String(row[1] || '').trim() || `Produto ${barcode}`;
        const marca = String(row[2] || '').trim();
        const porcaoG = Math.max(1, Number(row[3]) || 100);
        const kcal = Math.max(0, Number(row[4]) || 0);
        if (kcal <= 0) continue;

        const id = `fd_off_${barcode}`;
        // Mantém custom do usuário; só grava/atualiza entradas OFF
        await db.runAsync(
          `INSERT INTO foods (
            id, nome, categoria, porcao_padrao_g, unidade_nome, peso_unidade_g,
            kcal_100g, proteina_100g, carbo_100g, gordura_100g, fibra_100g, is_custom,
            barcode, marca, fonte, serving_size
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'off', ?)
          ON CONFLICT(id) DO UPDATE SET
            nome=excluded.nome,
            categoria=excluded.categoria,
            porcao_padrao_g=excluded.porcao_padrao_g,
            unidade_nome=excluded.unidade_nome,
            peso_unidade_g=excluded.peso_unidade_g,
            kcal_100g=excluded.kcal_100g,
            proteina_100g=excluded.proteina_100g,
            carbo_100g=excluded.carbo_100g,
            gordura_100g=excluded.gordura_100g,
            fibra_100g=excluded.fibra_100g,
            barcode=excluded.barcode,
            marca=excluded.marca,
            fonte='off',
            serving_size=excluded.serving_size
          WHERE foods.is_custom = 0`,
          [
            id,
            marca ? `${nome} (${marca})` : nome,
            'Open Food Facts',
            porcaoG,
            'Porção',
            porcaoG,
            kcal,
            Math.max(0, Number(row[5]) || 0),
            Math.max(0, Number(row[6]) || 0),
            Math.max(0, Number(row[7]) || 0),
            Math.max(0, Number(row[8]) || 0),
            barcode,
            marca,
            porcaoG !== 100 ? `${porcaoG}g` : '',
          ]
        );
        inserted++;
      }
      onProgress?.(Math.min(i + chunk.length, total), total);
    }
    await db.execAsync('COMMIT');
  } catch (e) {
    await db.execAsync('ROLLBACK');
    throw e;
  }

  return { inserted, total };
}

export async function countOffCachedFoods(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM foods WHERE fonte = 'off' AND barcode != ''`
  );
  return Number(row?.c || 0);
}

export async function deleteCustomFood(foodId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM foods WHERE id = ? AND is_custom = 1', [foodId]);
}

async function createOrUpdateRecipeInternal(
  db: SQLite.SQLiteDatabase,
  params: {
    id?: string;
    nome: string;
    rendimentoPorcoes: number;
    preparoNotas: string;
    ingredientesInput: { foodId: string; gramas: number }[];
  }
): Promise<Recipe> {
  const recipeId = params.id || generateId('rec');
  const nowIso = new Date().toISOString();

  let pesoTotalG = 0;
  let kcalTotal = 0;
  let proteinaTotal = 0;
  let carboTotal = 0;
  let gorduraTotal = 0;

  const computedIngredients: RecipeIngredient[] = [];

  for (const ing of params.ingredientesInput) {
    const foodRow = await db.getFirstAsync<any>(
      'SELECT * FROM foods WHERE id = ?',
      [ing.foodId]
    );
    if (!foodRow) continue;
    const fd = mapFoodRow(foodRow);
    const g = Math.max(0.1, ing.gramas);
    const factor = g / 100;
    const kcal = Number((fd.kcal100g * factor).toFixed(1));
    const prot = Number((fd.proteina100g * factor).toFixed(1));
    const carb = Number((fd.carbo100g * factor).toFixed(1));
    const fat = Number((fd.gordura100g * factor).toFixed(1));

    pesoTotalG += g;
    kcalTotal += kcal;
    proteinaTotal += prot;
    carboTotal += carb;
    gorduraTotal += fat;

    computedIngredients.push({
      id: generateId('ring'),
      recipeId,
      foodId: fd.id,
      nomeAlimento: fd.nome,
      gramas: Number(g.toFixed(1)),
      kcal,
      proteina: prot,
      carbo: carb,
      gordura: fat,
    });
  }

  const porcoes = Math.max(1, params.rendimentoPorcoes || 1);

  await db.runAsync(
    `INSERT OR REPLACE INTO recipes (
      id, nome, rendimento_porcoes, preparo_notas,
      peso_total_g, kcal_total, proteina_total, carbo_total, gordura_total, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      recipeId,
      params.nome.trim(),
      porcoes,
      params.preparoNotas.trim(),
      Number(pesoTotalG.toFixed(1)),
      Number(kcalTotal.toFixed(1)),
      Number(proteinaTotal.toFixed(1)),
      Number(carboTotal.toFixed(1)),
      Number(gorduraTotal.toFixed(1)),
      nowIso,
    ]
  );

  await db.runAsync('DELETE FROM recipe_ingredients WHERE recipe_id = ?', [recipeId]);

  for (const ci of computedIngredients) {
    await db.runAsync(
      `INSERT INTO recipe_ingredients (
        id, recipe_id, food_id, nome_alimento, gramas, kcal, proteina, carbo, gordura
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ci.id,
        recipeId,
        ci.foodId,
        ci.nomeAlimento,
        ci.gramas,
        ci.kcal,
        ci.proteina,
        ci.carbo,
        ci.gordura,
      ]
    );
  }

  return {
    id: recipeId,
    nome: params.nome.trim(),
    rendimentoPorcoes: porcoes,
    preparoNotas: params.preparoNotas.trim(),
    pesoTotalG: Number(pesoTotalG.toFixed(1)),
    kcalTotal: Number(kcalTotal.toFixed(1)),
    proteinaTotal: Number(proteinaTotal.toFixed(1)),
    carboTotal: Number(carboTotal.toFixed(1)),
    gorduraTotal: Number(gorduraTotal.toFixed(1)),
    criadoEm: nowIso,
    ingredientes: computedIngredients,
  };
}

export async function saveRecipe(params: {
  id?: string;
  nome: string;
  rendimentoPorcoes: number;
  preparoNotas: string;
  ingredientesInput: { foodId: string; gramas: number }[];
}): Promise<Recipe> {
  const db = await getDb();
  return createOrUpdateRecipeInternal(db, params);
}

export async function getAllRecipes(): Promise<Recipe[]> {
  const db = await getDb();
  const recRows = await db.getAllAsync<any>(
    'SELECT * FROM recipes ORDER BY criado_em DESC'
  );
  const ingRows = await db.getAllAsync<any>('SELECT * FROM recipe_ingredients');

  const ingMap = new Map<string, RecipeIngredient[]>();
  for (const r of ingRows) {
    const item: RecipeIngredient = {
      id: r.id,
      recipeId: r.recipe_id,
      foodId: r.food_id,
      nomeAlimento: r.nome_alimento,
      gramas: Number(r.gramas),
      kcal: Number(r.kcal),
      proteina: Number(r.proteina),
      carbo: Number(r.carbo),
      gordura: Number(r.gordura),
    };
    const arr = ingMap.get(r.recipe_id) || [];
    arr.push(item);
    ingMap.set(r.recipe_id, arr);
  }

  return recRows.map((r) => ({
    id: r.id,
    nome: r.nome,
    rendimentoPorcoes: Number(r.rendimento_porcoes),
    preparoNotas: r.preparo_notas || '',
    pesoTotalG: Number(r.peso_total_g),
    kcalTotal: Number(r.kcal_total),
    proteinaTotal: Number(r.proteina_total),
    carboTotal: Number(r.carbo_total),
    gorduraTotal: Number(r.gordura_total),
    criadoEm: r.criado_em,
    ingredientes: ingMap.get(r.id) || [],
  }));
}

export async function deleteRecipe(recipeId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM recipe_ingredients WHERE recipe_id = ?', [recipeId]);
  await db.runAsync('DELETE FROM recipes WHERE id = ?', [recipeId]);
}

// ======================= DIÁRIO ALIMENTAR & ÁGUA =======================

export async function getDiaryEntriesByDate(dataIso: string): Promise<DiaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM diary_entries WHERE data_iso = ? ORDER BY criado_em ASC',
    [dataIso]
  );
  return rows.map((r) => ({
    id: r.id,
    dataIso: r.data_iso,
    refeicao: r.refeicao as MealSlot,
    itemTipo: r.item_tipo as 'food' | 'recipe',
    refId: r.ref_id,
    nomeItem: r.nome_item,
    gramasConsumidas: Number(r.gramas_consumidas),
    quantidadeTexto: r.quantidade_texto,
    kcal: Number(r.kcal),
    proteina: Number(r.proteina),
    carbo: Number(r.carbo),
    gordura: Number(r.gordura),
    criadoEm: r.criado_em,
  }));
}

export async function addDiaryEntry(
  entry: Omit<DiaryEntry, 'id' | 'criadoEm'>
): Promise<DiaryEntry> {
  const db = await getDb();
  const id = generateId('diary');
  const criadoEm = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO diary_entries (
      id, data_iso, refeicao, item_tipo, ref_id, nome_item,
      gramas_consumidas, quantidade_texto, kcal, proteina, carbo, gordura, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      entry.dataIso,
      entry.refeicao,
      entry.itemTipo,
      entry.refId,
      entry.nomeItem,
      Number(entry.gramasConsumidas.toFixed(1)),
      entry.quantidadeTexto,
      Number(entry.kcal.toFixed(1)),
      Number(entry.proteina.toFixed(1)),
      Number(entry.carbo.toFixed(1)),
      Number(entry.gordura.toFixed(1)),
      criadoEm,
    ]
  );
  return { ...entry, id, criadoEm };
}

export async function deleteDiaryEntry(entryId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM diary_entries WHERE id = ?', [entryId]);
}

export async function updateDiaryEntry(
  entryId: string,
  patch: Partial<
    Pick<
      DiaryEntry,
      | 'refeicao'
      | 'nomeItem'
      | 'gramasConsumidas'
      | 'quantidadeTexto'
      | 'kcal'
      | 'proteina'
      | 'carbo'
      | 'gordura'
    >
  >
): Promise<void> {
  const db = await getDb();
  const current = await db.getFirstAsync<any>(
    'SELECT * FROM diary_entries WHERE id = ?',
    [entryId]
  );
  if (!current) return;

  const next = {
    refeicao: patch.refeicao ?? current.refeicao,
    nomeItem: patch.nomeItem ?? current.nome_item,
    gramasConsumidas:
      patch.gramasConsumidas ?? Number(current.gramas_consumidas),
    quantidadeTexto: patch.quantidadeTexto ?? current.quantidade_texto,
    kcal: patch.kcal ?? Number(current.kcal),
    proteina: patch.proteina ?? Number(current.proteina),
    carbo: patch.carbo ?? Number(current.carbo),
    gordura: patch.gordura ?? Number(current.gordura),
  };

  await db.runAsync(
    `UPDATE diary_entries SET
      refeicao = ?,
      nome_item = ?,
      gramas_consumidas = ?,
      quantidade_texto = ?,
      kcal = ?,
      proteina = ?,
      carbo = ?,
      gordura = ?
     WHERE id = ?`,
    [
      next.refeicao,
      String(next.nomeItem).slice(0, 80),
      Number(Number(next.gramasConsumidas).toFixed(1)),
      String(next.quantidadeTexto).slice(0, 80),
      Number(Number(next.kcal).toFixed(1)),
      Number(Number(next.proteina).toFixed(1)),
      Number(Number(next.carbo).toFixed(1)),
      Number(Number(next.gordura).toFixed(1)),
      entryId,
    ]
  );
}

export async function getWaterLogsByDate(dataIso: string): Promise<WaterLog[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM water_logs WHERE data_iso = ? ORDER BY criado_em DESC',
    [dataIso]
  );
  return rows.map((r) => ({
    id: r.id,
    dataIso: r.data_iso,
    ml: Number(r.ml),
    criadoEm: r.criado_em,
  }));
}

export async function addWaterLog(dataIso: string, ml: number): Promise<WaterLog> {
  const db = await getDb();
  const id = generateId('wat');
  const criadoEm = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO water_logs (id, data_iso, ml, criado_em) VALUES (?, ?, ?, ?)',
    [id, dataIso, Math.round(ml), criadoEm]
  );
  return { id, dataIso, ml: Math.round(ml), criadoEm };
}

export async function removeLatestWaterLog(dataIso: string): Promise<void> {
  const db = await getDb();
  const latest = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM water_logs WHERE data_iso = ? ORDER BY criado_em DESC LIMIT 1',
    [dataIso]
  );
  if (latest) {
    await db.runAsync('DELETE FROM water_logs WHERE id = ?', [latest.id]);
  }
}

// ======================= BIOIMPEDÂNCIA (16 MÉTRICAS OKOK) =======================

export async function getBioimpedanceRecords(limit = 120): Promise<BioimpedanceRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM bioimpedance_records ORDER BY data_hora_iso DESC LIMIT ?',
    [limit]
  );
  return rows.map((r) => ({
    id: r.id,
    dataHoraIso: r.data_hora_iso,
    dataIso: r.data_iso,
    origem: r.origem,
    pesoKg: Number(r.peso_kg),
    imc: Number(r.imc),
    gorduraPct: Number(r.gordura_pct),
    gorduraKg: r.gordura_kg !== null && r.gordura_kg !== undefined ? Number(r.gordura_kg) : undefined,
    massaMuscularEsqueleticaPct:
      r.smm_pct !== null && r.smm_pct !== undefined ? Number(r.smm_pct) : undefined,
    massaMuscularEsqueleticaKg:
      r.smm_kg !== null && r.smm_kg !== undefined ? Number(r.smm_kg) : undefined,
    massaMuscularKg: Number(r.massa_muscular_kg),
    massaMuscularPct:
      r.musculo_total_pct !== null && r.musculo_total_pct !== undefined
        ? Number(r.musculo_total_pct)
        : undefined,
    massaMagraKg: Number(r.massa_magra_kg),
    aguaPct: Number(r.agua_pct),
    aguaKg: r.agua_kg !== null && r.agua_kg !== undefined ? Number(r.agua_kg) : undefined,
    gorduraVisceral: Number(r.gordura_visceral),
    massaOsseaKg: Number(r.massa_ossea_kg),
    proteinaPct:
      r.proteina_pct !== null && r.proteina_pct !== undefined
        ? Number(r.proteina_pct)
        : undefined,
    grauObesidadePct:
      r.grau_obesidade_pct !== null && r.grau_obesidade_pct !== undefined
        ? Number(r.grau_obesidade_pct)
        : undefined,
    tmbKcal: Number(r.tmb_kcal),
    idadeMetabolica:
      r.idade_metabolica !== null && r.idade_metabolica !== undefined
        ? Number(r.idade_metabolica)
        : undefined,
    impedanciaOhm: r.impedancia_ohm !== null ? Number(r.impedancia_ohm) : null,
    rawHex: r.raw_hex || null,
    fotoUri: r.foto_uri || null,
  }));
}

export async function addBioimpedanceRecord(
  record: Omit<BioimpedanceRecord, 'id'>
): Promise<BioimpedanceRecord> {
  const db = await getDb();
  const prof = await getUserProfile();
  const full = computeFullOkokComposition({
    pesoKg: record.pesoKg,
    alturaCm: prof.alturaCm,
    idade: prof.idade,
    sexo: prof.sexo,
    impedanciaOhm: record.impedanciaOhm,
    gorduraPctOverride: record.gorduraPct,
  });

  const merged: Omit<BioimpedanceRecord, 'id'> = {
    ...record,
    imc: record.imc || full.imc,
    gorduraPct: record.gorduraPct || full.gorduraPct,
    gorduraKg: record.gorduraKg ?? full.gorduraKg,
    massaMuscularEsqueleticaPct:
      record.massaMuscularEsqueleticaPct ?? full.massaMuscularEsqueleticaPct,
    massaMuscularEsqueleticaKg:
      record.massaMuscularEsqueleticaKg ?? full.massaMuscularEsqueleticaKg,
    massaMuscularKg: record.massaMuscularKg || full.massaMuscularKg,
    massaMuscularPct: record.massaMuscularPct ?? full.massaMuscularPct,
    massaMagraKg: record.massaMagraKg || full.massaMagraKg,
    aguaPct: record.aguaPct || full.aguaPct,
    aguaKg: record.aguaKg ?? full.aguaKg,
    gorduraVisceral: record.gorduraVisceral || full.gorduraVisceral,
    massaOsseaKg: record.massaOsseaKg || full.massaOsseaKg,
    proteinaPct: record.proteinaPct ?? full.proteinaPct,
    grauObesidadePct: record.grauObesidadePct ?? full.grauObesidadePct,
    tmbKcal: record.tmbKcal || full.tmbKcal,
    idadeMetabolica: record.idadeMetabolica ?? full.idadeMetabolica,
  };

  const id = generateId('bio');
  await db.runAsync(
    `INSERT INTO bioimpedance_records (
      id, data_hora_iso, data_iso, origem, peso_kg, imc, gordura_pct,
      gordura_kg, smm_pct, smm_kg, massa_muscular_kg, musculo_total_pct,
      massa_magra_kg, agua_pct, agua_kg, gordura_visceral,
      massa_ossea_kg, proteina_pct, grau_obesidade_pct, tmb_kcal,
      idade_metabolica, impedancia_ohm, raw_hex, foto_uri
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      merged.dataHoraIso,
      merged.dataIso,
      merged.origem,
      merged.pesoKg,
      merged.imc,
      merged.gorduraPct,
      merged.gorduraKg ?? null,
      merged.massaMuscularEsqueleticaPct ?? null,
      merged.massaMuscularEsqueleticaKg ?? null,
      merged.massaMuscularKg,
      merged.massaMuscularPct ?? null,
      merged.massaMagraKg,
      merged.aguaPct,
      merged.aguaKg ?? null,
      merged.gorduraVisceral,
      merged.massaOsseaKg,
      merged.proteinaPct ?? null,
      merged.grauObesidadePct ?? null,
      merged.tmbKcal,
      merged.idadeMetabolica ?? null,
      merged.impedanciaOhm,
      merged.rawHex,
      merged.fotoUri ?? null,
    ]
  );
  return { ...merged, id };
}

export async function updateBioimpedancePhoto(
  recordId: string,
  fotoUri: string | null
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE bioimpedance_records SET foto_uri = ? WHERE id = ?',
    [fotoUri, recordId]
  );
}

export async function deleteBioimpedanceRecord(recordId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM bioimpedance_records WHERE id = ?', [recordId]);
}

export async function clearAllBioimpedanceRecords(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM bioimpedance_records');
}

export async function clearAllWorkoutSessions(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM workout_session_sets');
  await db.runAsync('DELETE FROM workout_sessions');
}

export async function clearDiaryEntriesByDate(dataIso: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM diary_entries WHERE data_iso = ?', [dataIso]);
}

export async function clearWaterLogsByDate(dataIso: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM water_logs WHERE data_iso = ?', [dataIso]);
}

export async function clearAllAiConversations(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM ai_messages');
  await db.runAsync('DELETE FROM ai_conversations');
}

// ======================= HEALTH CONNECT CACHE =======================

export async function upsertHealthDailyRecord(record: HealthDailyRecord): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO health_daily_records (
      data_iso, passos, calorias_ativas_kcal, calorias_totais_kcal,
      minutos_exercicio, fc_media_bpm, fc_min_bpm, fc_max_bpm,
      sono_minutos, peso_hc_kg, sessoes_json, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.dataIso,
      record.passos,
      record.caloriasAtivasKcal,
      record.caloriasTotaisKcal,
      record.minutosExercicio,
      record.fcMediaBpm,
      record.fcMinBpm,
      record.fcMaxBpm,
      record.sonoMinutos,
      record.pesoHcKg,
      JSON.stringify(record.sessoesExercicio),
      record.atualizadoEm,
    ]
  );
}

export async function getHealthDailyRecord(dataIso: string): Promise<HealthDailyRecord | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<any>(
    'SELECT * FROM health_daily_records WHERE data_iso = ?',
    [dataIso]
  );
  if (!r) return null;
  let sessoes = [];
  try {
    sessoes = JSON.parse(r.sessoes_json);
  } catch {}
  return {
    dataIso: r.data_iso,
    passos: Number(r.passos),
    caloriasAtivasKcal: Number(r.calorias_ativas_kcal),
    caloriasTotaisKcal: Number(r.calorias_totais_kcal),
    minutosExercicio: Number(r.minutos_exercicio),
    fcMediaBpm: r.fc_media_bpm !== null ? Number(r.fc_media_bpm) : null,
    fcMinBpm: r.fc_min_bpm !== null ? Number(r.fc_min_bpm) : null,
    fcMaxBpm: r.fc_max_bpm !== null ? Number(r.fc_max_bpm) : null,
    sonoMinutos: Number(r.sono_minutos),
    pesoHcKg: r.peso_hc_kg !== null ? Number(r.peso_hc_kg) : null,
    sessoesExercicio: sessoes,
    atualizadoEm: r.atualizado_em,
  };
}

// ======================= SÉRIES PARA GRÁFICOS & HEATMAP =======================

export async function getEnergyAndConsistencyRange(
  startDateIso: string,
  endDateIso: string
): Promise<
  {
    dataIso: string;
    kcalIngeridas: number;
    proteinaG: number;
    carboG: number;
    gorduraG: number;
    gastoTotalKcal: number;
    caloriasAtivasKcal: number;
    passos: number;
    aguaMl: number;
    treinosCount: number;
    scoreConsistencia: number; // 0 a 4 para o Heatmap P&B
  }[]
> {
  const db = await getDb();

  const diaryRows = await db.getAllAsync<any>(
    `SELECT data_iso,
            SUM(kcal) as kcal,
            SUM(proteina) as prot,
            SUM(carbo) as carb,
            SUM(gordura) as fat
     FROM diary_entries
     WHERE data_iso >= ? AND data_iso <= ?
     GROUP BY data_iso`,
    [startDateIso, endDateIso]
  );
  const diaryMap = new Map<
    string,
    { kcal: number; prot: number; carb: number; fat: number }
  >();
  for (const r of diaryRows) {
    diaryMap.set(r.data_iso, {
      kcal: Number(r.kcal || 0),
      prot: Number(r.prot || 0),
      carb: Number(r.carb || 0),
      fat: Number(r.fat || 0),
    });
  }

  const waterRows = await db.getAllAsync<any>(
    `SELECT data_iso, SUM(ml) as total_ml
     FROM water_logs
     WHERE data_iso >= ? AND data_iso <= ?
     GROUP BY data_iso`,
    [startDateIso, endDateIso]
  );
  const waterMap = new Map<string, number>();
  for (const r of waterRows) {
    waterMap.set(r.data_iso, Number(r.total_ml || 0));
  }

  const workoutRows = await db.getAllAsync<any>(
    `SELECT data_iso, COUNT(*) as c
     FROM workout_sessions
     WHERE data_iso >= ? AND data_iso <= ?
     GROUP BY data_iso`,
    [startDateIso, endDateIso]
  );
  const workoutMap = new Map<string, number>();
  for (const r of workoutRows) {
    workoutMap.set(r.data_iso, Number(r.c || 0));
  }

  const healthRows = await db.getAllAsync<any>(
    `SELECT data_iso, passos, calorias_ativas_kcal, calorias_totais_kcal
     FROM health_daily_records
     WHERE data_iso >= ? AND data_iso <= ?`,
    [startDateIso, endDateIso]
  );
  const healthMap = new Map<
    string,
    { passos: number; ativas: number; totais: number }
  >();
  for (const r of healthRows) {
    healthMap.set(r.data_iso, {
      passos: Number(r.passos || 0),
      ativas: Number(r.calorias_ativas_kcal || 0),
      totais: Number(r.calorias_totais_kcal || 0),
    });
  }

  const result = [];
  const [sy, sm, sd] = startDateIso.split('-').map(Number);
  const [ey, em, ed] = endDateIso.split('-').map(Number);
  const cursor = new Date(sy, sm - 1, sd);
  const endDt = new Date(ey, em - 1, ed);

  while (cursor <= endDt) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;

    const dm = diaryMap.get(iso);
    const wm = waterMap.get(iso) || 0;
    const tr = workoutMap.get(iso) || 0;
    const hm = healthMap.get(iso);

    const ativas = hm ? hm.ativas : 0;
    const gastoTotal = hm
      ? Math.round(hm.totais > 0 ? hm.totais : ativas)
      : 0;

    let score = 0;
    if (tr > 0) score += 2;
    if (dm && dm.kcal > 0) score += 1;
    if (wm >= 2000 || (hm && hm.passos >= 6000)) score += 1;
    score = Math.min(4, score);

    result.push({
      dataIso: iso,
      kcalIngeridas: Math.round(dm?.kcal || 0),
      proteinaG: Math.round(dm?.prot || 0),
      carboG: Math.round(dm?.carb || 0),
      gorduraG: Math.round(dm?.fat || 0),
      gastoTotalKcal: gastoTotal,
      caloriasAtivasKcal: Math.round(ativas),
      passos: hm?.passos || 0,
      aguaMl: wm,
      treinosCount: tr,
      scoreConsistencia: score,
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}

// ======================= BACKUP EXPORT / IMPORT JSON =======================

export async function exportFullBackupPayload(): Promise<VcadBackupPayload> {
  const db = await getDb();
  const profile = await getUserProfile();
  const allEx = await getAllExercises();
  const customExercises = allEx.filter((e) => e.isCustom);
  const workoutPlans = await getWorkoutPlans();
  const workoutSessions = await getWorkoutSessions(1000);
  const allFoods = await getAllFoods();
  const customFoods = allFoods.filter((f) => f.isCustom);
  const recipes = await getAllRecipes();

  const diaryRows = await db.getAllAsync<any>(
    'SELECT * FROM diary_entries ORDER BY criado_em ASC'
  );
  const diaryEntries: DiaryEntry[] = diaryRows.map((r) => ({
    id: r.id,
    dataIso: r.data_iso,
    refeicao: r.refeicao as MealSlot,
    itemTipo: r.item_tipo as 'food' | 'recipe',
    refId: r.ref_id,
    nomeItem: r.nome_item,
    gramasConsumidas: Number(r.gramas_consumidas),
    quantidadeTexto: r.quantidade_texto,
    kcal: Number(r.kcal),
    proteina: Number(r.proteina),
    carbo: Number(r.carbo),
    gordura: Number(r.gordura),
    criadoEm: r.criado_em,
  }));

  const waterRows = await db.getAllAsync<any>(
    'SELECT * FROM water_logs ORDER BY criado_em ASC'
  );
  const waterLogs: WaterLog[] = waterRows.map((r) => ({
    id: r.id,
    dataIso: r.data_iso,
    ml: Number(r.ml),
    criadoEm: r.criado_em,
  }));

  const bioimpedanceRecords = await getBioimpedanceRecords(2000);

  const healthRows = await db.getAllAsync<any>(
    'SELECT * FROM health_daily_records ORDER BY data_iso ASC'
  );
  const healthDailyRecords: HealthDailyRecord[] = healthRows.map((r) => {
    let sessoes = [];
    try {
      sessoes = JSON.parse(r.sessoes_json);
    } catch {}
    return {
      dataIso: r.data_iso,
      passos: Number(r.passos),
      caloriasAtivasKcal: Number(r.calorias_ativas_kcal),
      caloriasTotaisKcal: Number(r.calorias_totais_kcal),
      minutosExercicio: Number(r.minutos_exercicio),
      fcMediaBpm: r.fc_media_bpm !== null ? Number(r.fc_media_bpm) : null,
      fcMinBpm: r.fc_min_bpm !== null ? Number(r.fc_min_bpm) : null,
      fcMaxBpm: r.fc_max_bpm !== null ? Number(r.fc_max_bpm) : null,
      sonoMinutos: Number(r.sono_minutos),
      pesoHcKg: r.peso_hc_kg !== null ? Number(r.peso_hc_kg) : null,
      sessoesExercicio: sessoes,
      atualizadoEm: r.atualizado_em || getTodayIso(),
    };
  });

  return {
    app: 'Vcad',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    customExercises,
    workoutPlans,
    workoutSessions,
    customFoods,
    recipes,
    diaryEntries,
    waterLogs,
    bioimpedanceRecords,
    healthDailyRecords,
  };
}

export async function importFullBackupPayload(payload: VcadBackupPayload): Promise<void> {
  if (!payload || payload.app !== 'Vcad' || !payload.profile) {
    throw new Error('Arquivo JSON inválido ou incompatível com o formato Vcad.');
  }

  const db = await getDb();

  await updateUserProfile(payload.profile);

  if (Array.isArray(payload.customExercises)) {
    for (const ex of payload.customExercises) {
      await saveExercise({ ...ex, isCustom: true });
    }
  }

  if (Array.isArray(payload.customFoods)) {
    for (const fd of payload.customFoods) {
      await saveCustomFood(fd);
    }
  }

  if (Array.isArray(payload.workoutPlans) && payload.workoutPlans.length > 0) {
    await db.runAsync('DELETE FROM workout_plan_items');
    await db.runAsync('DELETE FROM workout_plans');
    for (const pl of payload.workoutPlans) {
      await saveWorkoutPlan({
        id: pl.id,
        nome: pl.nome,
        descricao: pl.descricao,
        diasSemana: pl.diasSemana,
        items: (pl.items || []).map((i) => ({
          exerciseId: i.exerciseId,
          seriesEsperadas: i.seriesEsperadas,
          repsEsperadas: i.repsEsperadas,
          descansoSeg: i.descansoSeg,
          observacoes: i.observacoes,
        })),
      });
    }
  }

  if (Array.isArray(payload.workoutSessions)) {
    await db.runAsync('DELETE FROM workout_session_sets');
    await db.runAsync('DELETE FROM workout_sessions');
    for (const sess of payload.workoutSessions) {
      await saveCompletedWorkoutSession({
        id: sess.id,
        planId: sess.planId,
        nomeTreino: sess.nomeTreino,
        iniciadoEm: sess.iniciadoEm,
        finalizadoEm: sess.finalizadoEm,
        dataIso: sess.dataIso,
        duracaoSeg: sess.duracaoSeg,
        notas: sess.notas,
        sets: (sess.sets || []).map((s) => ({
          exerciseId: s.exerciseId,
          numeroSerie: s.numeroSerie,
          seriesEsperadasSnapshot: s.seriesEsperadasSnapshot,
          repsEsperadasSnapshot: s.repsEsperadasSnapshot,
          pesoKg: s.pesoKg,
          repsFeitas: s.repsFeitas,
          concluida: s.concluida,
          isPr: s.isPr,
          criadoEm: s.criadoEm,
        })),
      });
    }
  }

  if (Array.isArray(payload.recipes)) {
    await db.runAsync('DELETE FROM recipe_ingredients');
    await db.runAsync('DELETE FROM recipes');
    for (const rec of payload.recipes) {
      await db.runAsync(
        `INSERT OR REPLACE INTO recipes (
          id, nome, rendimento_porcoes, preparo_notas, peso_total_g,
          kcal_total, proteina_total, carbo_total, gordura_total, criado_em
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rec.id,
          rec.nome,
          rec.rendimentoPorcoes,
          rec.preparoNotas || '',
          rec.pesoTotalG,
          rec.kcalTotal,
          rec.proteinaTotal,
          rec.carboTotal,
          rec.gorduraTotal,
          rec.criadoEm,
        ]
      );
      for (const ing of rec.ingredientes || []) {
        await db.runAsync(
          `INSERT OR REPLACE INTO recipe_ingredients (
            id, recipe_id, food_id, nome_alimento, gramas, kcal, proteina, carbo, gordura
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            ing.id || generateId('ring'),
            rec.id,
            ing.foodId,
            ing.nomeAlimento,
            ing.gramas,
            ing.kcal,
            ing.proteina,
            ing.carbo,
            ing.gordura,
          ]
        );
      }
    }
  }

  if (Array.isArray(payload.diaryEntries)) {
    await db.runAsync('DELETE FROM diary_entries');
    for (const de of payload.diaryEntries) {
      await db.runAsync(
        `INSERT OR REPLACE INTO diary_entries (
          id, data_iso, refeicao, item_tipo, ref_id, nome_item,
          gramas_consumidas, quantidade_texto, kcal, proteina, carbo, gordura, criado_em
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          de.id,
          de.dataIso,
          de.refeicao,
          de.itemTipo,
          de.refId,
          de.nomeItem,
          de.gramasConsumidas,
          de.quantidadeTexto,
          de.kcal,
          de.proteina,
          de.carbo,
          de.gordura,
          de.criadoEm,
        ]
      );
    }
  }

  if (Array.isArray(payload.waterLogs)) {
    await db.runAsync('DELETE FROM water_logs');
    for (const wl of payload.waterLogs) {
      await db.runAsync(
        'INSERT OR REPLACE INTO water_logs (id, data_iso, ml, criado_em) VALUES (?, ?, ?, ?)',
        [wl.id, wl.dataIso, wl.ml, wl.criadoEm]
      );
    }
  }

  if (Array.isArray(payload.bioimpedanceRecords)) {
    await db.runAsync('DELETE FROM bioimpedance_records');
    for (const br of payload.bioimpedanceRecords) {
      await db.runAsync(
        `INSERT OR REPLACE INTO bioimpedance_records (
          id, data_hora_iso, data_iso, origem, peso_kg, imc, gordura_pct,
          massa_muscular_kg, massa_magra_kg, agua_pct, gordura_visceral,
          massa_ossea_kg, tmb_kcal, impedancia_ohm, raw_hex
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          br.id,
          br.dataHoraIso,
          br.dataIso,
          br.origem,
          br.pesoKg,
          br.imc,
          br.gorduraPct,
          br.massaMuscularKg,
          br.massaMagraKg,
          br.aguaPct,
          br.gorduraVisceral,
          br.massaOsseaKg,
          br.tmbKcal,
          br.impedanciaOhm,
          br.rawHex,
        ]
      );
    }
  }

  if (Array.isArray(payload.healthDailyRecords)) {
    for (const hr of payload.healthDailyRecords) {
      await upsertHealthDailyRecord(hr);
    }
  }
}

// ======================= EXPORTAR / IMPORTAR FICHA INDIVIDUAL EM JSON =======================

function normalizeNameForMatch(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const DEFAULT_MUSCLES_BY_CATEGORY: Record<ExerciseCategory, MuscleId[]> = {
  Peito: ['chest'],
  Costas: ['lats', 'upper_back'],
  Pernas: ['quads', 'glutes'],
  Ombros: ['front_delts', 'side_delts'],
  Bíceps: ['biceps'],
  Tríceps: ['triceps'],
  'Abdômen/Core': ['abs'],
  Cardio: ['quads', 'calves'],
};

export async function exportSingleWorkoutPlanPayload(
  planId: string
): Promise<SingleWorkoutPlanExportPayload> {
  const plans = await getWorkoutPlans();
  const target = plans.find((p) => p.id === planId);
  if (!target) {
    throw new Error('Ficha de treino não encontrada.');
  }

  const allExercises = await getAllExercises();
  const exMap = new Map(allExercises.map((e) => [e.id, e]));
  const embeddedExercises: Exercise[] = [];
  const seen = new Set<string>();

  for (const it of target.items) {
    const ex = it.exercise || exMap.get(it.exerciseId);
    if (ex && !seen.has(ex.id)) {
      seen.add(ex.id);
      embeddedExercises.push(ex);
    }
  }

  return {
    app: 'Vcad',
    type: 'vcad_workout_plan',
    version: 1,
    exportedAt: new Date().toISOString(),
    plan: {
      nome: target.nome,
      descricao: target.descricao,
      diasSemana: target.diasSemana,
      items: target.items.map((it) => ({
        exerciseId: it.exerciseId,
        exerciseNome: it.exercise?.nome || exMap.get(it.exerciseId)?.nome || 'Exercício',
        seriesEsperadas: it.seriesEsperadas,
        repsEsperadas: it.repsEsperadas,
        descansoSeg: it.descansoSeg,
        observacoes: it.observacoes || '',
      })),
    },
    embeddedExercises,
  };
}

/**
 * Importa uma ficha individual (seja do formato SingleWorkoutPlanExportPayload ou
 * formato estruturado retornado pelo Coach IA) adicionando-a ao SQLite sem apagar outros dados.
 */
export async function importSingleWorkoutPlanPayload(
  rawObj: any
): Promise<{ planId: string; nome: string; itemCount: number }> {
  // Aceita tanto SingleWorkoutPlanExportPayload quanto AiSuggestedWorkoutPlan direto
  if (rawObj && Array.isArray(rawObj.exercicios) && rawObj.nome) {
    return saveAiSuggestedWorkoutPlan(rawObj as AiSuggestedWorkoutPlan);
  }

  if (
    !rawObj ||
    rawObj.type !== 'vcad_workout_plan' ||
    !rawObj.plan ||
    !Array.isArray(rawObj.plan.items)
  ) {
    throw new Error(
      'Este arquivo JSON não é uma ficha individual válida do Vcad.'
    );
  }

  const payload = rawObj as SingleWorkoutPlanExportPayload;
  const existingExercises = await getAllExercises();
  const byId = new Map(existingExercises.map((e) => [e.id, e]));
  const byNormName = new Map(
    existingExercises.map((e) => [normalizeNameForMatch(e.nome), e])
  );

  // Insere exercícios embutidos caso não existam neste aparelho
  if (Array.isArray(payload.embeddedExercises)) {
    for (const emb of payload.embeddedExercises) {
      if (!byId.has(emb.id) && !byNormName.has(normalizeNameForMatch(emb.nome))) {
        const created = await saveExercise({
          id: emb.id,
          nome: emb.nome,
          categoria: emb.categoria || 'Peito',
          equipamento: emb.equipamento || 'Livre',
          musculosPrimarios:
            emb.musculosPrimarios && emb.musculosPrimarios.length > 0
              ? emb.musculosPrimarios
              : ['chest'],
          musculosSecundarios: emb.musculosSecundarios || [],
          instrucoes: emb.instrucoes || 'Execução controlada.',
          isCustom: true,
        });
        byId.set(created.id, created);
        byNormName.set(normalizeNameForMatch(created.nome), created);
      }
    }
  }

  const resolvedItems: {
    exerciseId: string;
    seriesEsperadas: number;
    repsEsperadas: string;
    descansoSeg: number;
    observacoes?: string;
  }[] = [];

  for (const item of payload.plan.items) {
    let matched =
      byId.get(item.exerciseId) ||
      byNormName.get(normalizeNameForMatch(item.exerciseNome));

    if (!matched) {
      matched = await saveExercise({
        nome: item.exerciseNome || 'Exercício Importado',
        categoria: 'Peito',
        equipamento: 'Livre',
        musculosPrimarios: ['chest'],
        musculosSecundarios: [],
        instrucoes: 'Exercício criado na importação de ficha.',
        isCustom: true,
      });
      byId.set(matched.id, matched);
      byNormName.set(normalizeNameForMatch(matched.nome), matched);
    }

    resolvedItems.push({
      exerciseId: matched.id,
      seriesEsperadas: Math.max(1, Number(item.seriesEsperadas) || 3),
      repsEsperadas: String(item.repsEsperadas || '10-12'),
      descansoSeg: Math.max(15, Number(item.descansoSeg) || 90),
      observacoes: item.observacoes || '',
    });
  }

  if (resolvedItems.length === 0) {
    throw new Error('A ficha selecionada não possui exercícios válidos.');
  }

  const newPlanId = await saveWorkoutPlan({
    nome: payload.plan.nome,
    descricao: payload.plan.descricao || 'Ficha importada via JSON',
    diasSemana: payload.plan.diasSemana || '',
    items: resolvedItems,
  });

  return {
    planId: newPlanId,
    nome: payload.plan.nome,
    itemCount: resolvedItems.length,
  };
}

export async function saveAiSuggestedWorkoutPlan(
  suggested: AiSuggestedWorkoutPlan
): Promise<{ planId: string; nome: string; itemCount: number }> {
  const existing = await getAllExercises();
  const byNorm = new Map(
    existing.map((e) => [normalizeNameForMatch(e.nome), e])
  );

  const validCategories = new Set<ExerciseCategory>([
    'Peito',
    'Costas',
    'Pernas',
    'Ombros',
    'Bíceps',
    'Tríceps',
    'Abdômen/Core',
    'Cardio',
  ]);

  const validMuscles = new Set<MuscleId>([
    'chest',
    'front_delts',
    'side_delts',
    'rear_delts',
    'traps',
    'lats',
    'upper_back',
    'lower_back',
    'biceps',
    'triceps',
    'forearms',
    'abs',
    'obliques',
    'quads',
    'hamstrings',
    'glutes',
    'adductors',
    'calves',
  ]);

  const planItems: {
    exerciseId: string;
    seriesEsperadas: number;
    repsEsperadas: string;
    descansoSeg: number;
    observacoes?: string;
  }[] = [];

  for (const exInput of suggested.exercicios || []) {
    if (!exInput.nome) continue;
    const norm = normalizeNameForMatch(exInput.nome);

    // Tenta match exato normalizado ou match por substring forte
    let targetEx = byNorm.get(norm);
    if (!targetEx) {
      for (const [k, candidate] of byNorm.entries()) {
        if (k.length >= 6 && (norm.includes(k) || k.includes(norm))) {
          targetEx = candidate;
          break;
        }
      }
    }

    if (!targetEx) {
      const cat: ExerciseCategory =
        exInput.categoria && validCategories.has(exInput.categoria)
          ? exInput.categoria
          : 'Peito';

      const prim = (exInput.musculosPrimarios || []).filter((m) =>
        validMuscles.has(m)
      );
      const sec = (exInput.musculosSecundarios || []).filter(
        (m) => validMuscles.has(m) && !prim.includes(m)
      );

      targetEx = await saveExercise({
        nome: exInput.nome.trim(),
        categoria: cat,
        equipamento: exInput.equipamento?.trim() || 'Livre',
        musculosPrimarios:
          prim.length > 0 ? prim : DEFAULT_MUSCLES_BY_CATEGORY[cat],
        musculosSecundarios: sec,
        instrucoes:
          exInput.observacoes?.trim() ||
          'Exercício sugerido e adicionado pelo seu coach.',
        isCustom: true,
      });
      byNorm.set(norm, targetEx);
    }

    planItems.push({
      exerciseId: targetEx.id,
      seriesEsperadas: Math.max(1, Math.round(Number(exInput.seriesEsperadas) || 3)),
      repsEsperadas: String(exInput.repsEsperadas || '10-12'),
      descansoSeg: Math.max(15, Math.round(Number(exInput.descansoSeg) || 90)),
      observacoes: exInput.observacoes || '',
    });
  }

  if (planItems.length === 0) {
    throw new Error('Nenhum exercício válido encontrado na ficha sugerida.');
  }

  const planId = await saveWorkoutPlan({
    nome: suggested.nome.trim() || 'Ficha do coach',
    descricao: suggested.descricao?.trim() || 'Gerada pelo seu coach',
    diasSemana: suggested.diasSemana?.trim() || '',
    items: planItems,
  });

  return {
    planId,
    nome: suggested.nome.trim() || 'Ficha do coach',
    itemCount: planItems.length,
  };
}

// ======================= COACH IA: HISTÓRICO SQLITE & SNAPSHOT DE CONTEXTO =======================

export async function getAiConversations(): Promise<AiConversation[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM ai_conversations ORDER BY atualizado_em DESC'
  );
  return rows.map((r) => ({
    id: r.id,
    titulo: r.titulo,
    criadoEm: r.criado_em,
    atualizadoEm: r.atualizado_em,
  }));
}

export async function createAiConversation(titulo = 'Nova Conversa'): Promise<AiConversation> {
  const db = await getDb();
  const id = generateId('aiconv');
  const now = new Date().toISOString();
  await db.runAsync(
    'INSERT INTO ai_conversations (id, titulo, criado_em, atualizado_em) VALUES (?, ?, ?, ?)',
    [id, titulo, now, now]
  );
  return { id, titulo, criadoEm: now, atualizadoEm: now };
}

export async function deleteAiConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM ai_messages WHERE conversation_id = ?', [
    conversationId,
  ]);
  await db.runAsync('DELETE FROM ai_conversations WHERE id = ?', [
    conversationId,
  ]);
}

function encodeAiMessagePayload(params: {
  plans: AiSuggestedWorkoutPlan[];
  meals: AiSuggestedMeal[];
  sessions: AiSuggestedWorkoutSession[];
  recipes: AiSuggestedRecipe[];
}): string {
  return JSON.stringify({
    plans: params.plans,
    meals: params.meals,
    sessions: params.sessions,
    recipes: params.recipes,
  });
}

function decodeAiMessagePayload(raw: string): {
  plans: AiSuggestedWorkoutPlan[];
  meals: AiSuggestedMeal[];
  sessions: AiSuggestedWorkoutSession[];
  recipes: AiSuggestedRecipe[];
} {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) {
      return { plans: parsed, meals: [], sessions: [], recipes: [] };
    }
    return {
      plans: Array.isArray(parsed?.plans) ? parsed.plans : [],
      meals: Array.isArray(parsed?.meals) ? parsed.meals : [],
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      recipes: Array.isArray(parsed?.recipes) ? parsed.recipes : [],
    };
  } catch {
    return { plans: [], meals: [], sessions: [], recipes: [] };
  }
}

function encodeAiSavedIndexes(params: {
  plans: number[];
  meals: number[];
  sessions: number[];
  recipes: number[];
}): string {
  return JSON.stringify({
    plans: params.plans,
    meals: params.meals,
    sessions: params.sessions,
    recipes: params.recipes,
  });
}

function decodeAiSavedIndexes(raw: string): {
  plans: number[];
  meals: number[];
  sessions: number[];
  recipes: number[];
} {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) {
      return { plans: parsed, meals: [], sessions: [], recipes: [] };
    }
    return {
      plans: Array.isArray(parsed?.plans) ? parsed.plans : [],
      meals: Array.isArray(parsed?.meals) ? parsed.meals : [],
      sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
      recipes: Array.isArray(parsed?.recipes) ? parsed.recipes : [],
    };
  } catch {
    return { plans: [], meals: [], sessions: [], recipes: [] };
  }
}

export async function getAiMessages(conversationId: string): Promise<AiChatMessage[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY criado_em ASC',
    [conversationId]
  );
  return rows.map((r) => {
    const payload = decodeAiMessagePayload(r.plans_json || '[]');
    const saved = decodeAiSavedIndexes(r.saved_indexes_json || '[]');
    return {
      id: r.id,
      conversationId: r.conversation_id,
      role: r.role === 'user' ? 'user' : 'assistant',
      content: r.content,
      suggestedPlans: payload.plans,
      savedPlanIndexes: saved.plans,
      suggestedMeals: payload.meals,
      savedMealIndexes: saved.meals,
      suggestedSessions: payload.sessions,
      savedSessionIndexes: saved.sessions,
      suggestedRecipes: payload.recipes,
      savedRecipeIndexes: saved.recipes,
      criadoEm: r.criado_em,
    };
  });
}

export async function addAiMessage(params: {
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedPlans?: AiSuggestedWorkoutPlan[];
  suggestedMeals?: AiSuggestedMeal[];
  suggestedSessions?: AiSuggestedWorkoutSession[];
  suggestedRecipes?: AiSuggestedRecipe[];
  updateTitleWith?: string;
}): Promise<AiChatMessage> {
  const db = await getDb();
  const id = generateId('aimsg');
  const now = new Date().toISOString();
  const plans = params.suggestedPlans || [];
  const meals = params.suggestedMeals || [];
  const sessions = params.suggestedSessions || [];
  const recipes = params.suggestedRecipes || [];

  await db.runAsync(
    `INSERT INTO ai_messages (
      id, conversation_id, role, content, plans_json, saved_indexes_json, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.conversationId,
      params.role,
      params.content,
      encodeAiMessagePayload({ plans, meals, sessions, recipes }),
      encodeAiSavedIndexes({ plans: [], meals: [], sessions: [], recipes: [] }),
      now,
    ]
  );

  if (params.updateTitleWith) {
    const cleanTitle = params.updateTitleWith.trim().slice(0, 44);
    await db.runAsync(
      'UPDATE ai_conversations SET titulo = ?, atualizado_em = ? WHERE id = ?',
      [cleanTitle, now, params.conversationId]
    );
  } else {
    await db.runAsync(
      'UPDATE ai_conversations SET atualizado_em = ? WHERE id = ?',
      [now, params.conversationId]
    );
  }

  return {
    id,
    conversationId: params.conversationId,
    role: params.role,
    content: params.content,
    suggestedPlans: plans,
    savedPlanIndexes: [],
    suggestedMeals: meals,
    savedMealIndexes: [],
    suggestedSessions: sessions,
    savedSessionIndexes: [],
    suggestedRecipes: recipes,
    savedRecipeIndexes: [],
    criadoEm: now,
  };
}

export async function markAiPlanSavedInMessage(
  messageId: string,
  planIndex: number
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ saved_indexes_json: string }>(
    'SELECT saved_indexes_json FROM ai_messages WHERE id = ?',
    [messageId]
  );
  const saved = decodeAiSavedIndexes(row?.saved_indexes_json || '[]');
  if (!saved.plans.includes(planIndex)) {
    saved.plans.push(planIndex);
  }
  await db.runAsync(
    'UPDATE ai_messages SET saved_indexes_json = ? WHERE id = ?',
    [encodeAiSavedIndexes(saved), messageId]
  );
}

export async function markAiMealSavedInMessage(
  messageId: string,
  mealIndex: number
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ saved_indexes_json: string }>(
    'SELECT saved_indexes_json FROM ai_messages WHERE id = ?',
    [messageId]
  );
  const saved = decodeAiSavedIndexes(row?.saved_indexes_json || '[]');
  if (!saved.meals.includes(mealIndex)) {
    saved.meals.push(mealIndex);
  }
  await db.runAsync(
    'UPDATE ai_messages SET saved_indexes_json = ? WHERE id = ?',
    [encodeAiSavedIndexes(saved), messageId]
  );
}

export async function markAiSessionSavedInMessage(
  messageId: string,
  sessionIndex: number
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ saved_indexes_json: string }>(
    'SELECT saved_indexes_json FROM ai_messages WHERE id = ?',
    [messageId]
  );
  const saved = decodeAiSavedIndexes(row?.saved_indexes_json || '[]');
  if (!saved.sessions.includes(sessionIndex)) {
    saved.sessions.push(sessionIndex);
  }
  await db.runAsync(
    'UPDATE ai_messages SET saved_indexes_json = ? WHERE id = ?',
    [encodeAiSavedIndexes(saved), messageId]
  );
}

export async function markAiRecipeSavedInMessage(
  messageId: string,
  recipeIndex: number
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ saved_indexes_json: string }>(
    'SELECT saved_indexes_json FROM ai_messages WHERE id = ?',
    [messageId]
  );
  const saved = decodeAiSavedIndexes(row?.saved_indexes_json || '[]');
  if (!saved.recipes.includes(recipeIndex)) {
    saved.recipes.push(recipeIndex);
  }
  await db.runAsync(
    'UPDATE ai_messages SET saved_indexes_json = ? WHERE id = ?',
    [encodeAiSavedIndexes(saved), messageId]
  );
}

export async function saveAiSuggestedRecipe(
  recipe: AiSuggestedRecipe
): Promise<Recipe> {
  const db = await getDb();
  const recipeId = generateId('rec');
  const nowIso = new Date().toISOString();
  const porcoes = Math.max(1, Math.round(recipe.rendimentoPorcoes || 1));

  let pesoTotalG = 0;
  let kcalTotal = 0;
  let proteinaTotal = 0;
  let carboTotal = 0;
  let gorduraTotal = 0;

  const computedIngredients: RecipeIngredient[] = [];
  for (const ing of recipe.ingredientes || []) {
    const gramas = Math.max(1, Number(ing.gramas) || 100);
    const kcal = Math.max(0, Number(ing.kcal) || 0);
    const proteina = Math.max(0, Number(ing.proteina) || 0);
    const carbo = Math.max(0, Number(ing.carbo) || 0);
    const gordura = Math.max(0, Number(ing.gordura) || 0);

    pesoTotalG += gramas;
    kcalTotal += kcal;
    proteinaTotal += proteina;
    carboTotal += carbo;
    gorduraTotal += gordura;

    computedIngredients.push({
      id: generateId('ri'),
      recipeId,
      foodId: 'ai_recipe_item',
      nomeAlimento: (ing.nome || 'Ingrediente').trim(),
      gramas: Number(gramas.toFixed(1)),
      kcal: Number(kcal.toFixed(1)),
      proteina: Number(proteina.toFixed(1)),
      carbo: Number(carbo.toFixed(1)),
      gordura: Number(gordura.toFixed(1)),
    });
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO recipes (
      id, nome, rendimento_porcoes, preparo_notas,
      peso_total_g, kcal_total, proteina_total, carbo_total, gordura_total, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      recipeId,
      (recipe.nome || 'Receita Coach IA').trim(),
      porcoes,
      (recipe.preparoNotas || '').trim(),
      Number(pesoTotalG.toFixed(1)),
      Number(kcalTotal.toFixed(1)),
      Number(proteinaTotal.toFixed(1)),
      Number(carboTotal.toFixed(1)),
      Number(gorduraTotal.toFixed(1)),
      nowIso,
    ]
  );

  for (const ci of computedIngredients) {
    await db.runAsync(
      `INSERT INTO recipe_ingredients (
        id, recipe_id, food_id, nome_alimento, gramas, kcal, proteina, carbo, gordura
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        ci.id,
        recipeId,
        ci.foodId,
        ci.nomeAlimento,
        ci.gramas,
        ci.kcal,
        ci.proteina,
        ci.carbo,
        ci.gordura,
      ]
    );
  }

  return {
    id: recipeId,
    nome: (recipe.nome || 'Receita Coach IA').trim(),
    rendimentoPorcoes: porcoes,
    preparoNotas: (recipe.preparoNotas || '').trim(),
    pesoTotalG: Number(pesoTotalG.toFixed(1)),
    kcalTotal: Number(kcalTotal.toFixed(1)),
    proteinaTotal: Number(proteinaTotal.toFixed(1)),
    carboTotal: Number(carboTotal.toFixed(1)),
    gorduraTotal: Number(gorduraTotal.toFixed(1)),
    criadoEm: nowIso,
    ingredientes: computedIngredients,
  };
}

export async function saveAiSuggestedMealToDiary(
  meal: AiSuggestedMeal
): Promise<number> {
  const dataIso = meal.dataIso || getTodayIso();
  let count = 0;
  for (const item of meal.itens) {
    await addDiaryEntry({
      dataIso,
      refeicao: meal.refeicao,
      itemTipo: 'food',
      refId: generateId('ai_food'),
      nomeItem: item.nome,
      gramasConsumidas: item.gramas,
      quantidadeTexto: item.quantidadeTexto,
      kcal: item.kcal,
      proteina: item.proteina,
      carbo: item.carbo,
      gordura: item.gordura,
    });
    count += 1;
  }
  return count;
}

/** Registra no histórico um treino já feito sugerido pelo coach. */
export async function saveAiSuggestedWorkoutSession(
  suggested: AiSuggestedWorkoutSession
): Promise<WorkoutSession> {
  const existing = await getAllExercises();
  const byNorm = new Map(
    existing.map((e) => [normalizeNameForMatch(e.nome), e])
  );

  const validCategories = new Set<ExerciseCategory>([
    'Peito',
    'Costas',
    'Pernas',
    'Ombros',
    'Bíceps',
    'Tríceps',
    'Abdômen/Core',
    'Cardio',
  ]);
  const validMuscles = new Set<MuscleId>([
    'chest',
    'front_delts',
    'side_delts',
    'rear_delts',
    'traps',
    'lats',
    'upper_back',
    'lower_back',
    'biceps',
    'triceps',
    'forearms',
    'abs',
    'obliques',
    'quads',
    'hamstrings',
    'glutes',
    'adductors',
    'calves',
  ]);

  const flatSets: Omit<WorkoutSessionSet, 'id' | 'sessionId'>[] = [];
  const nowIso = new Date().toISOString();

  for (const exInput of suggested.exercicios || []) {
    if (!exInput.nome || !exInput.series?.length) continue;
    const norm = normalizeNameForMatch(exInput.nome);
    let targetEx = byNorm.get(norm);
    if (!targetEx) {
      for (const [k, candidate] of byNorm.entries()) {
        if (k.length >= 6 && (norm.includes(k) || k.includes(norm))) {
          targetEx = candidate;
          break;
        }
      }
    }
    if (!targetEx) {
      const cat: ExerciseCategory =
        exInput.categoria && validCategories.has(exInput.categoria)
          ? exInput.categoria
          : 'Peito';
      const prim = (exInput.musculosPrimarios || []).filter((m) =>
        validMuscles.has(m)
      );
      const sec = (exInput.musculosSecundarios || []).filter(
        (m) => validMuscles.has(m) && !prim.includes(m)
      );
      targetEx = await saveExercise({
        nome: exInput.nome.trim(),
        categoria: cat,
        equipamento: exInput.equipamento?.trim() || 'Livre',
        musculosPrimarios:
          prim.length > 0 ? prim : DEFAULT_MUSCLES_BY_CATEGORY[cat],
        musculosSecundarios: sec,
        instrucoes: 'Exercício registrado via Seu Coach.',
        isCustom: true,
      });
      byNorm.set(norm, targetEx);
    }

    exInput.series.forEach((s, idx) => {
      flatSets.push({
        exerciseId: targetEx!.id,
        numeroSerie: idx + 1,
        seriesEsperadasSnapshot: exInput.series.length,
        repsEsperadasSnapshot: String(s.reps),
        pesoKg: Math.max(0, Number(s.pesoKg) || 0),
        repsFeitas: Math.max(1, Math.round(Number(s.reps) || 1)),
        concluida: true,
        isPr: false,
        criadoEm: nowIso,
      });
    });
  }

  if (flatSets.length === 0) {
    throw new Error('Nenhuma série válida para registrar no histórico.');
  }

  const dataIso = (suggested.dataIso || getTodayIso()).slice(0, 10);
  const duracaoSeg = Math.max(
    60,
    Math.round((suggested.duracaoMin || Math.max(20, flatSets.length * 3)) * 60)
  );
  const end = new Date(`${dataIso}T12:00:00`);
  const start = new Date(end.getTime() - duracaoSeg * 1000);

  return saveCompletedWorkoutSession({
    planId: null,
    nomeTreino: suggested.nomeTreino.trim() || 'Treino pelo coach',
    iniciadoEm: start.toISOString(),
    finalizadoEm: end.toISOString(),
    dataIso,
    duracaoSeg,
    notas: suggested.notas?.trim() || 'Registrado pelo Seu Coach',
    sets: flatSets,
  });
}

/**
 * Monta um resumo leve em JSON do SQLite local para injetar no contexto do Coach IA
 * quando o toggle "Enviar meus dados atuais para a IA" estiver ativado.
 */
export async function buildLightweightAiUserContext(): Promise<Record<string, any>> {
  const todayIso = getTodayIso();
  const [profile, bioList, todayDiary, todayWater, todayHealth, plans, sessions, exercises] =
    await Promise.all([
      getUserProfile(),
      getBioimpedanceRecords(3),
      getDiaryEntriesByDate(todayIso),
      getWaterLogsByDate(todayIso),
      getHealthDailyRecord(todayIso),
      getWorkoutPlans(),
      getWorkoutSessions(5),
      getAllExercises(),
    ]);

  const exNameMap = new Map(exercises.map((e) => [e.id, e.nome]));

  const latestBio = bioList[0] || null;
  const fullBio = latestBio
    ? computeFullOkokComposition({
        pesoKg: latestBio.pesoKg,
        alturaCm: profile.alturaCm,
        idade: profile.idade,
        sexo: profile.sexo,
        impedanciaOhm: latestBio.impedanciaOhm,
        gorduraPctOverride: latestBio.gorduraPct,
      })
    : null;

  const dietTotals = todayDiary.reduce(
    (acc, item) => {
      acc.kcal += item.kcal;
      acc.proteinaG += item.proteina;
      acc.carboG += item.carbo;
      acc.gorduraG += item.gordura;
      return acc;
    },
    { kcal: 0, proteinaG: 0, carboG: 0, gorduraG: 0 }
  );

  const waterMl = todayWater.reduce((s, w) => s + w.ml, 0);
  const tmb = fullBio?.tmbKcal || 1750;
  const ativas = todayHealth?.caloriasAtivasKcal || 0;
  const gastoTotal =
    todayHealth && todayHealth.caloriasTotaisKcal > tmb
      ? Math.round(todayHealth.caloriasTotaisKcal)
      : Math.round(tmb + ativas);

  return {
    dataAtual: todayIso,
    perfil: {
      nome: profile.nome,
      sexo: profile.sexo === 'M' ? 'Masculino' : 'Feminino',
      idade: profile.idade,
      alturaCm: profile.alturaCm,
      metas: {
        pesoKg: profile.metaPesoKg,
        gorduraPct: profile.metaGorduraPct,
        kcalDiaria: profile.metaKcal,
        proteinaG: profile.metaProteinaG,
        carboG: profile.metaCarboG,
        gorduraG: profile.metaGorduraG,
        aguaMl: profile.metaAguaMl,
        passos: profile.metaPassos,
      },
    },
    ultimaBioimpedancia: latestBio && fullBio
      ? {
          data: latestBio.dataIso,
          origem: latestBio.origem,
          ...fullBio,
        }
      : 'Sem bioimpedância registrada',
    hoje: {
      caloriasConsumidas: Math.round(dietTotals.kcal),
      proteinaConsumidaG: Math.round(dietTotals.proteinaG),
      carboConsumidoG: Math.round(dietTotals.carboG),
      gorduraConsumidaG: Math.round(dietTotals.gorduraG),
      aguaBebidaMl: waterMl,
      gastoTotalEstimadoKcal: gastoTotal,
      saldoCaloricoKcal: Math.round(dietTotals.kcal - gastoTotal),
      healthConnect: todayHealth
        ? {
            passos: todayHealth.passos,
            caloriasAtivasKcal: todayHealth.caloriasAtivasKcal,
            sonoMinutos: todayHealth.sonoMinutos,
            fcMediaBpm: todayHealth.fcMediaBpm,
          }
        : null,
    },
    fichasAtuais: plans.map((p) => ({
      nome: p.nome,
      dias: p.diasSemana,
      exercicios: p.items.map(
        (it) =>
          `${it.exercise?.nome || it.exerciseId} (${it.seriesEsperadas}x ${
            it.repsEsperadas
          })`
      ),
    })),
    ultimosTreinosRealizados: sessions.map((s) => ({
      data: s.dataIso,
      treino: s.nomeTreino,
      duracaoMin: Math.round(s.duracaoSeg / 60),
      volumeTotalKg: s.volumeTotalKg,
      seriesFeitas: s.seriesTotais,
      principaisCargas: (s.sets || []).slice(0, 8).map((st) => ({
        exercicio: exNameMap.get(st.exerciseId) || st.exerciseId,
        pesoKg: st.pesoKg,
        reps: st.repsFeitas,
        pr: st.isPr,
      })),
    })),
  };
}
