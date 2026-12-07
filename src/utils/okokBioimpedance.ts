import {
  BioimpedanceRecord,
  BioStatusLabel,
  OkokMetricItem,
  SexType,
  UserProfile,
} from '../types/models';
import { formatNumBr } from './format';

export interface FullBodyCompositionValues {
  pesoKg: number;
  imc: number;
  gorduraPct: number;
  gorduraKg: number;
  massaMuscularEsqueleticaPct: number;
  massaMuscularEsqueleticaKg: number;
  massaMuscularKg: number; // Total (kg)
  massaMuscularPct: number; // Total (%)
  massaMagraKg: number; // LBM (kg)
  aguaPct: number;
  aguaKg: number;
  gorduraVisceral: number;
  massaOsseaKg: number;
  proteinaPct: number;
  grauObesidadePct: number; // ex: +4.5 ou -3.2 (% relativo ao peso padrão)
  tmbKcal: number;
  idadeMetabolica: number;
}

/**
 * Calcula todas as 16 métricas estilo OKOK International / Chipsea a partir de
 * Peso (kg) + Impedância (Ohms, opcional) + Perfil (Sexo, Altura, Idade),
 * com fallback antropométrico automático caso a balança envie apenas o peso.
 */
export function computeFullOkokComposition(params: {
  pesoKg: number;
  alturaCm: number;
  idade: number;
  sexo: SexType;
  impedanciaOhm?: number | null;
  gorduraPctOverride?: number | null;
}): FullBodyCompositionValues {
  const peso = Number(Math.max(25, Math.min(300, params.pesoKg)).toFixed(2));
  const alturaCm = Math.max(120, Math.min(230, params.alturaCm));
  const alturaM = alturaCm / 100;
  const idade = Math.max(10, Math.min(100, params.idade));
  const isMale = params.sexo === 'M';

  const imc = Number((peso / (alturaM * alturaM)).toFixed(1));

  // 1. % de Gordura Corporal (BIA com Impedância H²/R ou Fallback Antropométrico Deurenberg)
  let gorduraPct: number;
  const hasValidImpedance =
    typeof params.impedanciaOhm === 'number' &&
    params.impedanciaOhm >= 150 &&
    params.impedanciaOhm <= 1200;

  if (
    typeof params.gorduraPctOverride === 'number' &&
    params.gorduraPctOverride > 2 &&
    params.gorduraPctOverride < 65
  ) {
    gorduraPct = Number(params.gorduraPctOverride.toFixed(1));
  } else if (hasValidImpedance) {
    const r = params.impedanciaOhm!;
    const h2r = (alturaCm * alturaCm) / r;
    const lbmEst = isMale
      ? 12.29 + 0.524 * h2r + 0.295 * peso - 0.11 * idade
      : 9.15 + 0.474 * h2r + 0.255 * peso - 0.095 * idade;
    const clampedLbm = Math.min(peso * 0.96, Math.max(peso * 0.42, lbmEst));
    gorduraPct = Number((((peso - clampedLbm) / peso) * 100).toFixed(1));
  } else {
    const sexFactor = isMale ? 1 : 0;
    const estBf = 1.2 * imc + 0.23 * idade - 10.8 * sexFactor - 5.4;
    gorduraPct = Number(Math.min(55, Math.max(4, estBf)).toFixed(1));
  }

  // 2. Gordura Corporal em kg & LBM / Massa Magra (kg)
  const gorduraKg = Number(((peso * gorduraPct) / 100).toFixed(2));
  const massaMagraKg = Number(Math.max(15, peso - gorduraKg).toFixed(2));

  // 3. Massa Óssea (kg) calibrada por sexo e massa magra (padrão OKOK/Tanita)
  const massaOsseaKg = Number(
    Math.max(1.6, Math.min(5.2, massaMagraKg * (isMale ? 0.051 : 0.047))).toFixed(2)
  );

  // 4. Massa Muscular Total (kg e %) — No protocolo OKOK, Músculo Total = LBM - Massa Óssea
  const massaMuscularKg = Number(
    Math.max(12, massaMagraKg - massaOsseaKg).toFixed(2)
  );
  const massaMuscularPct = Number(
    Math.min(92, Math.max(25, (massaMuscularKg / peso) * 100)).toFixed(1)
  );

  // 5. Massa Muscular Esquelética - SMM (kg e %) — Equação de Janssen BIA (H²/R) ou fração de LBM
  let smmKg: number;
  if (hasValidImpedance) {
    const r = params.impedanciaOhm!;
    const h2r = (alturaCm * alturaCm) / r;
    smmKg =
      h2r * 0.401 + (isMale ? 3.825 : 0) - idade * 0.071 + 5.102;
    smmKg = Math.min(massaMuscularKg * 0.78, Math.max(massaMagraKg * 0.42, smmKg));
  } else {
    smmKg = massaMagraKg * (isMale ? 0.565 : 0.515);
  }
  const massaMuscularEsqueleticaKg = Number(smmKg.toFixed(2));
  const massaMuscularEsqueleticaPct = Number(
    Math.min(68, Math.max(18, (massaMuscularEsqueleticaKg / peso) * 100)).toFixed(1)
  );

  // 6. Água Corporal Total (% e kg) — Hidratação fisiológica ~73.2% da Massa Magra
  const aguaKgRaw = Math.min(peso * 0.76, Math.max(peso * 0.34, massaMagraKg * 0.732));
  const aguaKg = Number(aguaKgRaw.toFixed(2));
  const aguaPct = Number(((aguaKg / peso) * 100).toFixed(1));

  // 7. Proteína Corporal (%) — Padrão OKOK: LBM% - Água% - Osso%
  const ossoPct = (massaOsseaKg / peso) * 100;
  const lbmPct = (massaMagraKg / peso) * 100;
  const proteinaPct = Number(
    Math.min(26, Math.max(8, lbmPct - aguaPct - ossoPct)).toFixed(1)
  );

  // 8. Gordura Visceral (nível 1 a 20)
  const visceralRaw = isMale
    ? (imc - 18) * 0.72 + (gorduraPct - 12) * 0.28 + (idade - 25) * 0.09
    : (imc - 19) * 0.58 + (gorduraPct - 20) * 0.25 + (idade - 25) * 0.08;
  const gorduraVisceral = Math.round(Math.min(20, Math.max(1, visceralRaw)));

  // 9. Grau de Obesidade (%) — Padrão OKOK: ((Peso Atual - Peso Padrão) / Peso Padrão) * 100
  // Peso Padrão OMS/OKOK: IMC 22.0 (Homem) e IMC 21.0 (Mulher)
  const pesoPadrao = (isMale ? 22.0 : 21.0) * alturaM * alturaM;
  const grauObesidadePct = Number(
    (((peso - pesoPadrao) / pesoPadrao) * 100).toFixed(1)
  );

  // 10. Taxa Metabólica Basal / TMB (kcal) — Média Mifflin-St Jeor & Katch-McArdle
  const mifflin =
    10 * peso + 6.25 * alturaCm - 5 * idade + (isMale ? 5 : -161);
  const katch = 370 + 21.6 * massaMagraKg;
  const tmbKcal = Math.round((mifflin + katch) / 2);

  // 11. Idade Metabólica (anos)
  const bfIdeal = isMale ? 15.0 : 23.0;
  const smmIdealPct = isMale ? 40.0 : 33.0;
  const deltaAge =
    (gorduraPct - bfIdeal) * 0.65 -
    (massaMuscularEsqueleticaPct - smmIdealPct) * 0.45;
  const idadeMetabolica = Math.round(
    Math.min(85, Math.max(15, idade + deltaAge))
  );

  return {
    pesoKg: peso,
    imc,
    gorduraPct,
    gorduraKg,
    massaMuscularEsqueleticaPct,
    massaMuscularEsqueleticaKg,
    massaMuscularKg,
    massaMuscularPct,
    massaMagraKg,
    aguaPct,
    aguaKg,
    gorduraVisceral,
    massaOsseaKg,
    proteinaPct,
    grauObesidadePct,
    tmbKcal,
    idadeMetabolica,
  };
}

function classifyByThresholds(
  value: number,
  thresholds: number[],
  labels: BioStatusLabel[]
): BioStatusLabel {
  for (let i = 0; i < thresholds.length; i++) {
    if (value < thresholds[i]) {
      return labels[i];
    }
  }
  return labels[labels.length - 1];
}

/**
 * Gera o relatório completo estilo OKOK International com as 16 métricas,
 * faixas ideais personalizadas para altura/sexo/idade do perfil, selos e escalas P&B.
 */
export function buildOkok16MetricsReport(
  record: BioimpedanceRecord,
  profile: UserProfile
): {
  values: FullBodyCompositionValues;
  metrics: OkokMetricItem[];
} {
  // Hidrata campos derivados caso seja um registro antigo do SQLite
  const baseComputed = computeFullOkokComposition({
    pesoKg: record.pesoKg,
    alturaCm: profile.alturaCm,
    idade: profile.idade,
    sexo: profile.sexo,
    impedanciaOhm: record.impedanciaOhm,
    gorduraPctOverride: record.gorduraPct,
  });

  const v: FullBodyCompositionValues = {
    ...baseComputed,
    pesoKg: record.pesoKg,
    imc: record.imc || baseComputed.imc,
    gorduraPct: record.gorduraPct || baseComputed.gorduraPct,
    gorduraKg: record.gorduraKg ?? baseComputed.gorduraKg,
    massaMuscularEsqueleticaPct:
      record.massaMuscularEsqueleticaPct ??
      baseComputed.massaMuscularEsqueleticaPct,
    massaMuscularEsqueleticaKg:
      record.massaMuscularEsqueleticaKg ??
      baseComputed.massaMuscularEsqueleticaKg,
    massaMuscularKg: record.massaMuscularKg || baseComputed.massaMuscularKg,
    massaMuscularPct: record.massaMuscularPct ?? baseComputed.massaMuscularPct,
    massaMagraKg: record.massaMagraKg || baseComputed.massaMagraKg,
    aguaPct: record.aguaPct || baseComputed.aguaPct,
    aguaKg: record.aguaKg ?? baseComputed.aguaKg,
    gorduraVisceral: record.gorduraVisceral || baseComputed.gorduraVisceral,
    massaOsseaKg: record.massaOsseaKg || baseComputed.massaOsseaKg,
    proteinaPct: record.proteinaPct ?? baseComputed.proteinaPct,
    grauObesidadePct: record.grauObesidadePct ?? baseComputed.grauObesidadePct,
    tmbKcal: record.tmbKcal || baseComputed.tmbKcal,
    idadeMetabolica: record.idadeMetabolica ?? baseComputed.idadeMetabolica,
  };

  const isMale = profile.sexo === 'M';
  const sexoTxt = isMale ? 'Masculino' : 'Feminino';
  const hM = Math.max(1.2, profile.alturaCm / 100);
  const idade = profile.idade;

  // Limites personalizados pela altura e idade
  const pesoMinSaudavel = Number((18.5 * hM * hM).toFixed(1));
  const pesoExcelenteMax = Number(((isMale ? 23.0 : 22.0) * hM * hM).toFixed(1));
  const pesoMaxSaudavel = Number((24.9 * hM * hM).toFixed(1));
  const pesoObeso = Number((30.0 * hM * hM).toFixed(1));

  // Faixas de BF% ajustadas por sexo e idade (padrão OKOK / Gallagher)
  const bfThresholds = isMale
    ? idade < 40
      ? [8, 14, 20, 25]
      : [11, 17, 22, 28]
    : idade < 40
    ? [16, 22, 30, 35]
    : [19, 25, 33, 38];

  const fatKgThresholds = bfThresholds.map((pct) =>
    Number(((pesoExcelenteMax * pct) / 100).toFixed(1))
  );

  // Faixas de Músculo Esquelético (%)
  const smmPctThresholds = isMale ? [34, 40, 48] : [26, 32, 40];
  const smmKgMin = Number(((pesoMinSaudavel * smmPctThresholds[0]) / 100).toFixed(1));
  const smmKgExc = Number(((pesoExcelenteMax * smmPctThresholds[1]) / 100).toFixed(1));

  // Faixas de Músculo Total (%) e (kg)
  const totalMuscPctThresholds = isMale ? [68, 76] : [60, 68];
  const totalMuscKgMin = Number(( (isMale ? 15.2 : 12.8) * hM * hM ).toFixed(1));
  const totalMuscKgExc = Number(( (isMale ? 17.5 : 14.8) * hM * hM ).toFixed(1));

  // LBM / Massa Magra ideal p/ altura
  const lbmMin = Number(((isMale ? 16.2 : 13.8) * hM * hM).toFixed(1));
  const lbmExc = Number(((isMale ? 18.6 : 15.6) * hM * hM).toFixed(1));

  // Água Corporal (%)
  const waterThresholds = isMale ? [50, 58, 66] : [45, 53, 61];
  const waterKgMin = Number(((pesoMinSaudavel * waterThresholds[0]) / 100).toFixed(1));
  const waterKgMax = Number(((pesoMaxSaudavel * waterThresholds[2]) / 100).toFixed(1));

  // Massa Óssea ideal (OKOK brackets)
  const boneIdeal = isMale
    ? v.pesoKg < 60
      ? 2.5
      : v.pesoKg <= 75
      ? 2.9
      : 3.2
    : v.pesoKg < 45
    ? 1.8
    : v.pesoKg <= 60
    ? 2.2
    : 2.5;
  const boneThresholds = [
    Number((boneIdeal - 0.35).toFixed(2)),
    Number((boneIdeal + 0.15).toFixed(2)),
  ];

  // TMB esperada p/ peso padrão na altura e idade
  const pesoPadrao = (isMale ? 22.0 : 21.0) * hM * hM;
  const tmbEsperada = Math.round(
    10 * pesoPadrao +
      6.25 * profile.alturaCm -
      5 * idade +
      (isMale ? 5 : -161)
  );
  const tmbThresholds = [
    Math.round(tmbEsperada * 0.92),
    Math.round(tmbEsperada * 1.06),
  ];

  const metrics: OkokMetricItem[] = [
    // 1. Peso (kg)
    {
      key: 'peso_kg',
      titulo: '1. Peso',
      valorPrincipal: `${formatNumBr(v.pesoKg, 2)} kg`,
       valorSecundario: `Meta: ${formatNumBr(profile.metaPesoKg, 1)} kg`,
      numericValue: v.pesoKg,
      minScale: Math.max(30, Math.round(pesoMinSaudavel - 15)),
      maxScale: Math.round(pesoObeso + 20),
      thresholds: [pesoMinSaudavel, pesoExcelenteMax, pesoMaxSaudavel, pesoObeso],
      segmentLabels: ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(
        v.pesoKg,
        [pesoMinSaudavel, pesoExcelenteMax, pesoMaxSaudavel, pesoObeso],
        ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso']
      ),
      faixaIdealTexto: `Faixa saudável p/ ${profile.alturaCm} cm: ${formatNumBr(
        pesoMinSaudavel,
        1
      )} a ${formatNumBr(pesoMaxSaudavel, 1)} kg`,
      explicacao: `Calculada para ${profile.alturaCm} cm de altura. Peso padrão de referência: ${formatNumBr(
        pesoPadrao,
        1
      )} kg.`,
    },

    // 2. IMC
    {
      key: 'imc',
      titulo: '2. IMC',
      valorPrincipal: `${formatNumBr(v.imc, 1)} kg/m²`,
      numericValue: v.imc,
      minScale: 14,
      maxScale: 38,
      thresholds: [18.5, 22.5, 25.0, 30.0],
      segmentLabels: ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(
        v.imc,
        [18.5, 22.5, 25.0, 30.0],
        ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso']
      ),
      faixaIdealTexto: 'Faixa saudável OMS: 18,5 a 24,9 kg/m²',
      explicacao:
        'Relação peso/altura². Em praticantes de musculação com alta massa magra, avalie sempre em conjunto com % de Gordura.',
    },

    // 3. Gordura Corporal (%)
    {
      key: 'gordura_pct',
      titulo: '3. Gordura %',
      valorPrincipal: `${formatNumBr(v.gorduraPct, 1)}%`,
      valorSecundario: `${formatNumBr(v.gorduraKg, 2)} kg`,
      numericValue: v.gorduraPct,
      minScale: 4,
      maxScale: 45,
      thresholds: bfThresholds,
      segmentLabels: ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(v.gorduraPct, bfThresholds, [
        'Baixo',
        'Excelente',
        'Saudável',
        'Alto',
        'Obeso',
      ]),
      faixaIdealTexto: `Ideal (${sexoTxt}, ${idade} anos): ${bfThresholds[0]}% a ${bfThresholds[2]}%`,
      explicacao: `Atlético/Excelente entre ${bfThresholds[0]}% e ${bfThresholds[1]}%; Saudável até ${bfThresholds[2]}%.`,
    },

    // 4. Massa de Gordura Corporal (kg)
    {
      key: 'gordura_kg',
      titulo: '4. Gordura kg',
      valorPrincipal: `${formatNumBr(v.gorduraKg, 2)} kg`,
      valorSecundario: `${formatNumBr(v.gorduraPct, 1)}% do peso`,
      numericValue: v.gorduraKg,
      minScale: 2,
      maxScale: Math.round(fatKgThresholds[3] * 1.6),
      thresholds: fatKgThresholds,
      segmentLabels: ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(v.gorduraKg, fatKgThresholds, [
        'Baixo',
        'Excelente',
        'Saudável',
        'Alto',
        'Obeso',
      ]),
      faixaIdealTexto: `Ideal p/ ${profile.alturaCm} cm: ${formatNumBr(
        fatKgThresholds[0],
        1
      )} a ${formatNumBr(fatKgThresholds[2], 1)} kg`,
      explicacao:
        'Peso absoluto de tecido adiposo subcutâneo e visceral estimado no corpo.',
    },

    // 5. Massa Muscular Esquelética (%)
    {
      key: 'smm_pct',
      titulo: '5. Músculo esquelético %',
      valorPrincipal: `${formatNumBr(v.massaMuscularEsqueleticaPct, 1)}%`,
      valorSecundario: `${formatNumBr(v.massaMuscularEsqueleticaKg, 2)} kg`,
      numericValue: v.massaMuscularEsqueleticaPct,
      minScale: 20,
      maxScale: 60,
      thresholds: [smmPctThresholds[0], smmPctThresholds[1]],
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(
        v.massaMuscularEsqueleticaPct,
        [smmPctThresholds[0], smmPctThresholds[1]],
        ['Baixo', 'Saudável', 'Excelente']
      ),
      faixaIdealTexto: `Ideal (${sexoTxt}): acima de ${smmPctThresholds[0]}% (Excelente ≥ ${smmPctThresholds[1]}%)`,
      explicacao:
        'Músculos estriados ligados aos ossos responsáveis pela força, hipertrofia e locomoção.',
    },

    // 6. Massa Muscular Esquelética (kg)
    {
      key: 'smm_kg',
      titulo: '6. Músculo esquelético kg',
      valorPrincipal: `${formatNumBr(v.massaMuscularEsqueleticaKg, 2)} kg`,
      numericValue: v.massaMuscularEsqueleticaKg,
      minScale: Math.max(10, Math.round(smmKgMin * 0.65)),
      maxScale: Math.round(smmKgExc * 1.45),
      thresholds: [smmKgMin, smmKgExc],
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(
        v.massaMuscularEsqueleticaKg,
        [smmKgMin, smmKgExc],
        ['Baixo', 'Saudável', 'Excelente']
      ),
      faixaIdealTexto: `Referência p/ ${profile.alturaCm} cm: ≥ ${formatNumBr(
        smmKgMin,
        1
      )} kg (Excelente ≥ ${formatNumBr(smmKgExc, 1)} kg)`,
      explicacao:
        'Volume absoluto de musculatura esquelética. Principal indicador de ganho real na academia.',
    },

    // 7. Massa Muscular Total (%)
    {
      key: 'musc_total_pct',
      titulo: '7. Músculo %',
      valorPrincipal: `${formatNumBr(v.massaMuscularPct, 1)}%`,
      valorSecundario: `${formatNumBr(v.massaMuscularKg, 2)} kg`,
      numericValue: v.massaMuscularPct,
      minScale: 45,
      maxScale: 90,
      thresholds: totalMuscPctThresholds,
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(
        v.massaMuscularPct,
        totalMuscPctThresholds,
        ['Baixo', 'Saudável', 'Excelente']
      ),
      faixaIdealTexto: `Ideal (${sexoTxt}): ≥ ${totalMuscPctThresholds[0]}% (Excelente ≥ ${totalMuscPctThresholds[1]}%)`,
      explicacao:
        'Soma da musculatura esquelética, lisa e cardíaca + água intramuscular em proporção ao peso.',
    },

    // 8. Massa Muscular Total (kg)
    {
      key: 'musc_total_kg',
      titulo: '8. Músculo kg',
      valorPrincipal: `${formatNumBr(v.massaMuscularKg, 2)} kg`,
      numericValue: v.massaMuscularKg,
      minScale: Math.max(20, Math.round(totalMuscKgMin * 0.7)),
      maxScale: Math.round(totalMuscKgExc * 1.35),
      thresholds: [totalMuscKgMin, totalMuscKgExc],
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(
        v.massaMuscularKg,
        [totalMuscKgMin, totalMuscKgExc],
        ['Baixo', 'Saudável', 'Excelente']
      ),
      faixaIdealTexto: `Ideal p/ ${profile.alturaCm} cm: ≥ ${formatNumBr(
        totalMuscKgMin,
        1
      )} kg (Excelente ≥ ${formatNumBr(totalMuscKgExc, 1)} kg)`,
      explicacao:
        'Padrão OKOK de massa muscular total (Massa Livre de Gordura descontando minerais ósseos).',
    },

    // 9. LBM / Massa Magra (kg)
    {
      key: 'lbm_kg',
      titulo: '9. Massa magra',
      valorPrincipal: `${formatNumBr(v.massaMagraKg, 2)} kg`,
      numericValue: v.massaMagraKg,
      minScale: Math.max(25, Math.round(lbmMin * 0.72)),
      maxScale: Math.round(lbmExc * 1.35),
      thresholds: [lbmMin, lbmExc],
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(v.massaMagraKg, [lbmMin, lbmExc], [
        'Baixo',
        'Saudável',
        'Excelente',
      ]),
      faixaIdealTexto: `Ideal p/ ${profile.alturaCm} cm: ≥ ${formatNumBr(
        lbmMin,
        1
      )} kg (Excelente ≥ ${formatNumBr(lbmExc, 1)} kg)`,
      explicacao:
        'Todo o peso corporal exceto gordura (músculos, ossos, órgãos e água corporal). Base direta da sua TMB.',
    },

    // 10. Água Corporal (% e kg)
    {
      key: 'agua_corporal',
      titulo: '10. Água',
      valorPrincipal: `${formatNumBr(v.aguaPct, 1)}%`,
      valorSecundario: `${formatNumBr(v.aguaKg, 2)} kg`,
      numericValue: v.aguaPct,
      minScale: 35,
      maxScale: 75,
      thresholds: waterThresholds,
      segmentLabels: ['Baixo', 'Saudável', 'Excelente', 'Alto'],
      status: classifyByThresholds(v.aguaPct, waterThresholds, [
        'Baixo',
        'Saudável',
        'Excelente',
        'Alto',
      ]),
      faixaIdealTexto: `Ideal (${sexoTxt}): ${waterThresholds[0]}% a ${
        waterThresholds[2]
      }% (${formatNumBr(waterKgMin, 1)}–${formatNumBr(waterKgMax, 1)} kg)`,
      explicacao:
        'Hidratação celular total. Músculos retêm ~73% de água, logo maior massa magra eleva sua % hídrica.',
    },

    // 11. Gordura Visceral (nível)
    {
      key: 'gordura_visceral',
      titulo: '11. Gordura visceral',
      valorPrincipal: `Nível ${v.gorduraVisceral}`,
      numericValue: v.gorduraVisceral,
      minScale: 1,
      maxScale: 20,
      thresholds: [6, 10, 15],
      segmentLabels: ['Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(v.gorduraVisceral, [6, 10, 15], [
        'Excelente',
        'Saudável',
        'Alto',
        'Obeso',
      ]),
      faixaIdealTexto: 'Faixa saudável: Nível 1 a 9 (Excelente ≤ 5)',
      explicacao:
        'Gordura intra-abdominal ao redor dos órgãos vitais. Manter abaixo de 10 reduz risco cardiometabólico.',
    },

    // 12. Massa Óssea (kg)
    {
      key: 'massa_ossea_kg',
      titulo: '12. Osso',
      valorPrincipal: `${formatNumBr(v.massaOsseaKg, 2)} kg`,
      numericValue: v.massaOsseaKg,
      minScale: 1.2,
      maxScale: 4.8,
      thresholds: boneThresholds,
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(v.massaOsseaKg, boneThresholds, [
        'Baixo',
        'Saudável',
        'Excelente',
      ]),
      faixaIdealTexto: `Referência p/ seu peso (${sexoTxt}): ~${formatNumBr(
        boneIdeal,
        1
      )} kg`,
      explicacao:
        'Estimativa de cálcio e minerais ósseos estruturais. Treino resistido pesado estimula a densidade óssea.',
    },

    // 13. Proteína (%)
    {
      key: 'proteina_pct',
      titulo: '13. Proteína',
      valorPrincipal: `${formatNumBr(v.proteinaPct, 1)}%`,
      numericValue: v.proteinaPct,
      minScale: 10,
      maxScale: 25,
      thresholds: [16.0, 18.5],
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(v.proteinaPct, [16.0, 18.5], [
        'Baixo',
        'Saudável',
        'Excelente',
      ]),
      faixaIdealTexto: 'Faixa ideal OKOK: 16,0% a 20,0% (Excelente ≥ 18,5%)',
      explicacao:
        'Fração sólida proteica intracelular. Níveis abaixo de 16% indicam baixa reserva muscular ou déficit proteico.',
    },

    // 14. Grau de Obesidade (%)
    {
      key: 'grau_obesidade_pct',
      titulo: '14. Grau obesidade',
      valorPrincipal: `${v.grauObesidadePct > 0 ? '+' : ''}${formatNumBr(
        v.grauObesidadePct,
        1
      )}%`,
      numericValue: v.grauObesidadePct,
      minScale: -25,
      maxScale: 45,
      thresholds: [-10, 5, 10, 20],
      segmentLabels: ['Baixo', 'Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(v.grauObesidadePct, [-10, 5, 10, 20], [
        'Baixo',
        'Excelente',
        'Saudável',
        'Alto',
        'Obeso',
      ]),
      faixaIdealTexto: `Faixa normal: -10% a +10% do peso padrão (${formatNumBr(
        pesoPadrao,
        1
      )} kg)`,
      explicacao:
        'Desvio percentual entre seu peso atual e o peso padrão para sua altura. Acima de +20% caracteriza obesidade ponderal.',
    },

    // 15. Taxa Metabólica Basal / TMB (kcal)
    {
      key: 'tmb_kcal',
      titulo: '15. TMB',
      valorPrincipal: `${v.tmbKcal} kcal`,
      numericValue: v.tmbKcal,
      minScale: Math.max(1000, Math.round(tmbEsperada * 0.7)),
      maxScale: Math.round(tmbEsperada * 1.35),
      thresholds: tmbThresholds,
      segmentLabels: ['Baixo', 'Saudável', 'Excelente'],
      status: classifyByThresholds(v.tmbKcal, tmbThresholds, [
        'Baixo',
        'Saudável',
        'Excelente',
      ]),
      faixaIdealTexto: `Referência (${idade} anos, ${profile.alturaCm} cm): ~${tmbEsperada} kcal/dia`,
      explicacao:
        'Energia gasta pelo corpo em repouso absoluto em 24h. Somada às calorias ativas define seu Gasto Total.',
    },

    // 16. Idade Metabólica
    {
      key: 'idade_metabolica',
      titulo: '16. Idade metabólica',
      valorPrincipal: `${v.idadeMetabolica} anos`,
      valorSecundario: `Real: ${idade} anos`,
      numericValue: v.idadeMetabolica,
      minScale: Math.max(15, idade - 15),
      maxScale: Math.min(85, idade + 15),
      thresholds: [idade - 1, idade + 2, idade + 8],
      segmentLabels: ['Excelente', 'Saudável', 'Alto', 'Obeso'],
      status: classifyByThresholds(
        v.idadeMetabolica,
        [idade - 1, idade + 2, idade + 8],
        ['Excelente', 'Saudável', 'Alto', 'Obeso']
      ),
      faixaIdealTexto: `Meta ideal: igual ou menor que sua idade real (${idade} anos)`,
      explicacao:
        'Compara sua eficiência metabólica (TMB, massa muscular e % de gordura) com a média fisiológica da sua faixa etária.',
    },
  ];

  return { values: v, metrics };
}
