import {
  ActivityLevel,
  BodyType,
  FitnessGoal,
  SexType,
} from '../types/models';

export interface ProfileAnswers {
  nome: string;
  sexo: SexType;
  idade: number;
  alturaCm: number;
  pesoAtualKg: number;
  tipoCorpo: BodyType;
  objetivo: FitnessGoal;
  nivelAtividade: ActivityLevel;
  metaPesoKg: number;
}

export interface ComputedTargets {
  metaPesoKg: number;
  metaGorduraPct: number;
  metaKcal: number;
  metaProteinaG: number;
  metaCarboG: number;
  metaGorduraG: number;
  metaAguaMl: number;
  metaPassos: number;
  tmbKcal: number;
  tdeeKcal: number;
}

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  intenso: 1.725,
  atleta: 1.9,
};

const STEP_GOAL: Record<ActivityLevel, number> = {
  sedentario: 6000,
  leve: 8000,
  moderado: 10000,
  intenso: 12000,
  atleta: 14000,
};

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function suggestGoalWeight(
  pesoAtualKg: number,
  objetivo: FitnessGoal
): number {
  if (objetivo === 'emagrecer') return round1(pesoAtualKg * 0.9);
  if (objetivo === 'hipertrofia') return round1(pesoAtualKg * 1.06);
  if (objetivo === 'recomposicao') return round1(pesoAtualKg * 0.97);
  return round1(pesoAtualKg);
}

function proteinGramsPerKg(objetivo: FitnessGoal): number {
  if (objetivo === 'emagrecer' || objetivo === 'recomposicao') return 2.2;
  if (objetivo === 'hipertrofia') return 2.0;
  return 1.8;
}

function applyGoalCalories(tdee: number, objetivo: FitnessGoal): number {
  if (objetivo === 'emagrecer') return tdee * 0.82;
  if (objetivo === 'hipertrofia') return tdee * 1.12;
  if (objetivo === 'recomposicao') return tdee * 0.92;
  return tdee;
}

function suggestBodyFat(sexo: SexType, objetivo: FitnessGoal): number {
  if (sexo === 'M') return objetivo === 'manter' ? 15 : 12;
  if (objetivo === 'manter') return 24;
  if (objetivo === 'hipertrofia') return 22;
  return 20;
}

/**
 * Metas a partir de Mifflin-St Jeor, nível de atividade, tipo de corpo e objetivo.
 * O dia a dia (consumo, água, treino) continua zerado até o usuário registrar.
 */
export function computeProfileTargets(answers: ProfileAnswers): ComputedTargets {
  const base =
    10 * answers.pesoAtualKg +
    6.25 * answers.alturaCm -
    5 * answers.idade +
    (answers.sexo === 'M' ? 5 : -161);

  let tdee = base * ACTIVITY_FACTOR[answers.nivelAtividade];
  if (answers.tipoCorpo === 'ectomorfo') tdee *= 1.05;
  if (answers.tipoCorpo === 'endomorfo') tdee *= 0.95;

  const minKcal = answers.sexo === 'M' ? 1500 : 1200;
  const metaKcal = Math.max(minKcal, Math.round(applyGoalCalories(tdee, answers.objetivo)));
  const metaProteinaG = Math.round(answers.pesoAtualKg * proteinGramsPerKg(answers.objetivo));
  const metaGorduraG = Math.round(
    answers.pesoAtualKg * (answers.objetivo === 'emagrecer' ? 0.8 : 1)
  );
  const metaCarboG = Math.max(
    0,
    Math.round((metaKcal - metaProteinaG * 4 - metaGorduraG * 9) / 4)
  );
  const metaAguaMl = Math.max(
    2000,
    Math.round((answers.pesoAtualKg * 35) / 50) * 50
  );

  return {
    metaPesoKg: round1(answers.metaPesoKg),
    metaGorduraPct: suggestBodyFat(answers.sexo, answers.objetivo),
    metaKcal,
    metaProteinaG,
    metaCarboG,
    metaGorduraG,
    metaAguaMl,
    metaPassos: STEP_GOAL[answers.nivelAtividade],
    tmbKcal: Math.round(base),
    tdeeKcal: Math.round(tdee),
  };
}

export type DailyEnergyGuide = {
  tmbKcal: number;
  tdeeKcal: number;
  metaKcal: number;
  /** Positivo = déficit planejado vs manutenção; negativo = superávit. */
  plannedDeltaKcal: number;
  mode: 'deficit' | 'surplus' | 'maintenance';
  idealMinKcal: number;
  idealMaxKcal: number;
  summaryLine: string;
  detailLine: string;
};

const IDEAL_DELTA: Record<
  FitnessGoal,
  { mode: DailyEnergyGuide['mode']; min: number; max: number }
> = {
  emagrecer: { mode: 'deficit', min: 300, max: 500 },
  recomposicao: { mode: 'deficit', min: 200, max: 350 },
  hipertrofia: { mode: 'surplus', min: 200, max: 350 },
  manter: { mode: 'maintenance', min: 0, max: 100 },
};

/**
 * Guia de kcal do dia: limite (meta), manutenção média (TDEE) e faixa
 * de déficit/superávit ideal para o objetivo — só leitura para o usuário.
 */
export function estimateDailyEnergyGuide(profile: {
  sexo: SexType;
  idade: number;
  alturaCm: number;
  pesoAtualKg: number;
  tipoCorpo: BodyType | '';
  nivelAtividade: ActivityLevel | '';
  objetivo: FitnessGoal | '';
  metaKcal: number;
}): DailyEnergyGuide | null {
  if (
    !profile.sexo ||
    !profile.nivelAtividade ||
    !profile.objetivo ||
    !profile.tipoCorpo ||
    profile.idade <= 0 ||
    profile.alturaCm <= 0 ||
    profile.pesoAtualKg <= 0
  ) {
    return null;
  }

  const computed = computeProfileTargets({
    nome: '',
    sexo: profile.sexo,
    idade: profile.idade,
    alturaCm: profile.alturaCm,
    pesoAtualKg: profile.pesoAtualKg,
    tipoCorpo: profile.tipoCorpo,
    objetivo: profile.objetivo,
    nivelAtividade: profile.nivelAtividade,
    metaPesoKg: profile.pesoAtualKg,
  });

  const metaKcal = Math.max(0, Math.round(profile.metaKcal || computed.metaKcal));
  const tdeeKcal = computed.tdeeKcal;
  const plannedDeltaKcal = Math.round(tdeeKcal - metaKcal);
  const ideal = IDEAL_DELTA[profile.objetivo];
  const absPlanned = Math.abs(plannedDeltaKcal);

  let mode: DailyEnergyGuide['mode'] = 'maintenance';
  if (plannedDeltaKcal >= 80) mode = 'deficit';
  else if (plannedDeltaKcal <= -80) mode = 'surplus';

  const summaryLine =
    mode === 'deficit'
      ? `Déficit alvo ~${absPlanned} kcal/dia`
      : mode === 'surplus'
        ? `Superávit alvo ~${absPlanned} kcal/dia`
        : 'Perto da manutenção';

  const detailLine =
    ideal.mode === 'maintenance'
      ? `Manutenção média ~${tdeeKcal} kcal · ideal ficar ±${ideal.max} kcal`
      : ideal.mode === 'deficit'
        ? `Manutenção média ~${tdeeKcal} kcal · déficit ideal ${ideal.min}–${ideal.max} kcal/dia`
        : `Manutenção média ~${tdeeKcal} kcal · superávit ideal ${ideal.min}–${ideal.max} kcal/dia`;

  return {
    tmbKcal: computed.tmbKcal,
    tdeeKcal,
    metaKcal,
    plannedDeltaKcal,
    mode,
    idealMinKcal: ideal.min,
    idealMaxKcal: ideal.max,
    summaryLine,
    detailLine,
  };
}
