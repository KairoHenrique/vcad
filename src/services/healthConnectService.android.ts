import { Platform } from 'react-native';
import {
  getGrantedPermissions,
  getSdkStatus,
  initialize,
  openHealthConnectDataManagement,
  openHealthConnectSettings,
  readRecords,
  requestPermission,
  SdkAvailabilityStatus,
  type Permission,
} from 'react-native-health-connect';
import {
  HealthDailyRecord,
  HealthExerciseSummary,
  UserProfile,
} from '../types/models';
import {
  addBioimpedanceRecord,
  getBioimpedanceRecords,
  upsertHealthDailyRecord,
} from '../database/db';
import {
  calculateBodyComposition,
  dateToIsoLocal,
  getTodayIso,
  shiftIsoDate,
} from '../utils/format';

export const VCAD_HEALTH_PERMISSIONS: Permission[] = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'Weight' },
];

const EXERCISE_TYPE_PT: Record<number, string> = {
  0: 'Treino Geral',
  6: 'Supino',
  8: 'Ciclismo',
  9: 'Bicicleta Ergométrica',
  11: 'Boxe',
  13: 'Calistenia',
  17: 'Levantamento Terra',
  25: 'Elíptico',
  36: 'Treino HIIT',
  37: 'Trilha / Caminhada',
  41: 'Pular Corda',
  44: 'Artes Marciais',
  48: 'Pilates',
  53: 'Remo',
  54: 'Remo Ergométrico',
  56: 'Corrida ao Ar Livre',
  57: 'Corrida na Esteira',
  64: 'Futebol',
  67: 'Agachamento',
  68: 'Escada',
  69: 'Escada Ergométrica',
  70: 'Musculação / Treino de Força',
  71: 'Alongamento',
  74: 'Natação',
  79: 'Caminhada',
  81: 'Levantamento de Peso',
  83: 'Yoga',
};

export interface HealthConnectStatusInfo {
  isAndroid: boolean;
  sdkStatus: number;
  statusLabel: string;
  isAvailable: boolean;
  grantedCount: number;
  totalRequired: number;
  grantedRecordTypes: string[];
}

export async function checkHealthConnectAvailability(): Promise<HealthConnectStatusInfo> {
  if (Platform.OS !== 'android') {
    return {
      isAndroid: false,
      sdkStatus: 1,
      statusLabel: 'Disponível apenas no Android',
      isAvailable: false,
      grantedCount: 0,
      totalRequired: VCAD_HEALTH_PERMISSIONS.length,
      grantedRecordTypes: [],
    };
  }

  try {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE) {
      return {
        isAndroid: true,
        sdkStatus: status,
        statusLabel: 'Health Connect não instalado no aparelho',
        isAvailable: false,
        grantedCount: 0,
        totalRequired: VCAD_HEALTH_PERMISSIONS.length,
        grantedRecordTypes: [],
      };
    }
    if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
      return {
        isAndroid: true,
        sdkStatus: status,
        statusLabel: 'Atualização do Health Connect necessária na Play Store',
        isAvailable: false,
        grantedCount: 0,
        totalRequired: VCAD_HEALTH_PERMISSIONS.length,
        grantedRecordTypes: [],
      };
    }

    await initialize();
    const granted = await getGrantedPermissions();
    const grantedTypes = granted
      .filter((p): p is Permission => 'recordType' in p && p.accessType === 'read')
      .map((p) => p.recordType);

    const requiredSet = new Set(VCAD_HEALTH_PERMISSIONS.map((p) => p.recordType));
    const matched = grantedTypes.filter((t) => requiredSet.has(t as any));

    return {
      isAndroid: true,
      sdkStatus: status,
      statusLabel:
        matched.length === VCAD_HEALTH_PERMISSIONS.length
          ? 'Conectado e autorizado'
          : matched.length > 0
          ? `Parcialmente autorizado (${matched.length}/${VCAD_HEALTH_PERMISSIONS.length})`
          : 'Aguardando permissão de leitura',
      isAvailable: true,
      grantedCount: matched.length,
      totalRequired: VCAD_HEALTH_PERMISSIONS.length,
      grantedRecordTypes: matched,
    };
  } catch (err: any) {
    return {
      isAndroid: true,
      sdkStatus: 0,
      statusLabel: `Módulo nativo aguardando Development Build (${err?.message || 'offline'})`,
      isAvailable: false,
      grantedCount: 0,
      totalRequired: VCAD_HEALTH_PERMISSIONS.length,
      grantedRecordTypes: [],
    };
  }
}

export async function requestHealthConnectPermissions(): Promise<HealthConnectStatusInfo> {
  if (Platform.OS !== 'android') {
    return checkHealthConnectAvailability();
  }
  const initialized = await initialize();
  if (!initialized) {
    throw new Error('Não foi possível inicializar o SDK do Health Connect.');
  }
  await requestPermission(VCAD_HEALTH_PERMISSIONS);
  return checkHealthConnectAvailability();
}

export function launchHealthConnectSettings(): void {
  if (Platform.OS !== 'android') return;
  try {
    openHealthConnectSettings();
  } catch {
    try {
      openHealthConnectDataManagement();
    } catch {}
  }
}

async function readSingleDayFromHealthConnect(dateIso: string): Promise<HealthDailyRecord> {
  const [y, m, d] = dateIso.split('-').map(Number);
  const startOfDay = new Date(y, m - 1, d, 0, 0, 0, 0);
  const endOfDay = new Date(y, m - 1, d, 23, 59, 59, 999);
  // Para sono que iniciou na noite anterior (18h do dia anterior até 14h do dia atual)
  const sleepWindowStart = new Date(y, m - 1, d - 1, 18, 0, 0, 0);
  const sleepWindowEnd = new Date(y, m - 1, d, 15, 0, 0, 0);

  const dayFilter = {
    operator: 'between' as const,
    startTime: startOfDay.toISOString(),
    endTime: endOfDay.toISOString(),
  };

  let passos = 0;
  try {
    const stepsRes = await readRecords('Steps', { timeRangeFilter: dayFilter });
    // Evitar dupla contagem caso Samsung Health e Google Fit gravem simultaneamente: prioriza Samsung Health se presente
    const samsungSteps = stepsRes.records.filter(
      (r) => r.metadata?.dataOrigin === 'com.sec.android.app.shealth'
    );
    const targetRecords = samsungSteps.length > 0 ? samsungSteps : stepsRes.records;
    passos = targetRecords.reduce((sum, r) => sum + (r.count || 0), 0);
  } catch {}

  let caloriasAtivasKcal = 0;
  try {
    const activeRes = await readRecords('ActiveCaloriesBurned', {
      timeRangeFilter: dayFilter,
    });
    const samsungActive = activeRes.records.filter(
      (r) => r.metadata?.dataOrigin === 'com.sec.android.app.shealth'
    );
    const target = samsungActive.length > 0 ? samsungActive : activeRes.records;
    caloriasAtivasKcal = Math.round(
      target.reduce((sum, r) => sum + (r.energy?.inKilocalories || 0), 0)
    );
  } catch {}

  let caloriasTotaisKcal = 0;
  try {
    const totalRes = await readRecords('TotalCaloriesBurned', {
      timeRangeFilter: dayFilter,
    });
    const samsungTotal = totalRes.records.filter(
      (r) => r.metadata?.dataOrigin === 'com.sec.android.app.shealth'
    );
    const target = samsungTotal.length > 0 ? samsungTotal : totalRes.records;
    caloriasTotaisKcal = Math.round(
      target.reduce((sum, r) => sum + (r.energy?.inKilocalories || 0), 0)
    );
  } catch {}

  let minutosExercicio = 0;
  const sessoesExercicio: HealthExerciseSummary[] = [];
  try {
    const exRes = await readRecords('ExerciseSession', {
      timeRangeFilter: dayFilter,
    });
    for (const rec of exRes.records) {
      const st = new Date(rec.startTime).getTime();
      const et = new Date(rec.endTime).getTime();
      const durMin = Math.max(1, Math.round((et - st) / 60000));
      minutosExercicio += durMin;
      sessoesExercicio.push({
        titulo:
          rec.title ||
          EXERCISE_TYPE_PT[rec.exerciseType] ||
          `Exercício (#${rec.exerciseType})`,
        tipoCodigo: rec.exerciseType,
        inicioIso: rec.startTime,
        fimIso: rec.endTime,
        duracaoMin: durMin,
      });
    }
  } catch {}

  let fcMediaBpm: number | null = null;
  let fcMinBpm: number | null = null;
  let fcMaxBpm: number | null = null;
  try {
    const hrRes = await readRecords('HeartRate', { timeRangeFilter: dayFilter });
    const allBpm: number[] = [];
    for (const r of hrRes.records) {
      for (const s of r.samples || []) {
        if (s.beatsPerMinute > 25 && s.beatsPerMinute < 240) {
          allBpm.push(s.beatsPerMinute);
        }
      }
    }
    if (allBpm.length > 0) {
      const sum = allBpm.reduce((a, b) => a + b, 0);
      fcMediaBpm = Math.round(sum / allBpm.length);
      fcMinBpm = Math.min(...allBpm);
      fcMaxBpm = Math.max(...allBpm);
    }
  } catch {}

  let sonoMinutos = 0;
  try {
    const sleepRes = await readRecords('SleepSession', {
      timeRangeFilter: {
        operator: 'between',
        startTime: sleepWindowStart.toISOString(),
        endTime: sleepWindowEnd.toISOString(),
      },
    });
    for (const sl of sleepRes.records) {
      const endLocalIso = dateToIsoLocal(new Date(sl.endTime));
      if (endLocalIso === dateIso) {
        const dur = Math.round(
          (new Date(sl.endTime).getTime() - new Date(sl.startTime).getTime()) / 60000
        );
        if (dur > 0) sonoMinutos += dur;
      }
    }
  } catch {}

  let pesoHcKg: number | null = null;
  try {
    const weightRes = await readRecords('Weight', { timeRangeFilter: dayFilter });
    if (weightRes.records.length > 0) {
      const last = weightRes.records[weightRes.records.length - 1];
      if (last.weight?.inKilograms) {
        pesoHcKg = Number(last.weight.inKilograms.toFixed(2));
      }
    }
  } catch {}

  return {
    dataIso: dateIso,
    passos,
    caloriasAtivasKcal,
    caloriasTotaisKcal,
    minutosExercicio,
    fcMediaBpm,
    fcMinBpm,
    fcMaxBpm,
    sonoMinutos,
    pesoHcKg,
    sessoesExercicio,
    atualizadoEm: new Date().toISOString(),
  };
}

export async function syncHealthConnectDays(
  daysBack = 7,
  profile?: UserProfile
): Promise<{
  syncedDays: number;
  todayRecord: HealthDailyRecord | null;
  importedWeightKg: number | null;
}> {
  const status = await checkHealthConnectAvailability();
  if (!status.isAvailable || status.grantedCount === 0) {
    return { syncedDays: 0, todayRecord: null, importedWeightKg: null };
  }

  const todayIso = getTodayIso();
  let todayRecord: HealthDailyRecord | null = null;
  let latestWeightKg: number | null = null;
  let latestWeightIso = '';

  for (let i = 0; i < daysBack; i++) {
    const targetIso = shiftIsoDate(todayIso, -i);
    const rec = await readSingleDayFromHealthConnect(targetIso);
    await upsertHealthDailyRecord(rec);
    if (i === 0) {
      todayRecord = rec;
    }
    if (rec.pesoHcKg && !latestWeightKg) {
      latestWeightKg = rec.pesoHcKg;
      latestWeightIso = targetIso;
    }
  }

  // Se houver peso novo no Health Connect hoje e não existir pesagem registrada no dia, importa automaticamente
  let importedWeightKg: number | null = null;
  if (latestWeightKg && latestWeightIso === todayIso && profile) {
    const existingBio = await getBioimpedanceRecords(20);
    const alreadyLoggedToday = existingBio.some(
      (b) => b.dataIso === todayIso && Math.abs(b.pesoKg - latestWeightKg!) < 0.05
    );
    if (!alreadyLoggedToday) {
      const comp = calculateBodyComposition({
        pesoKg: latestWeightKg,
        alturaCm: profile.alturaCm,
        idade: profile.idade,
        sexo: profile.sexo,
      });
      await addBioimpedanceRecord({
        dataHoraIso: new Date().toISOString(),
        dataIso: todayIso,
        origem: 'health_connect',
        ...comp,
        pesoKg: latestWeightKg,
        impedanciaOhm: null,
        rawHex: null,
      });
      importedWeightKg = latestWeightKg;
    }
  }

  return {
    syncedDays: daysBack,
    todayRecord,
    importedWeightKg,
  };
}

export async function readLatestWeightFromHealthConnect(): Promise<{
  pesoKg: number;
  timeIso: string;
} | null> {
  const status = await checkHealthConnectAvailability();
  if (!status.isAvailable) return null;

  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 30);

  const res = await readRecords('Weight', {
    timeRangeFilter: {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    },
  });
  if (!res.records || res.records.length === 0) return null;
  const sorted = [...res.records].sort(
    (a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()
  );
  const top = sorted[0];
  if (!top.weight?.inKilograms) return null;
  return {
    pesoKg: Number(top.weight.inKilograms.toFixed(2)),
    timeIso: top.time,
  };
}
