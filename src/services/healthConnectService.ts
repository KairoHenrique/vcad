import { HealthDailyRecord, UserProfile } from '../types/models';

/**
 * Stub multiplataforma (iOS/web).
 * No Android, o Metro usa `healthConnectService.android.ts`.
 * Health Connect / Samsung Health não existem no iPhone.
 */

export const VCAD_HEALTH_PERMISSIONS = [
  { accessType: 'read' as const, recordType: 'Steps' },
  { accessType: 'read' as const, recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read' as const, recordType: 'TotalCaloriesBurned' },
  { accessType: 'read' as const, recordType: 'ExerciseSession' },
  { accessType: 'read' as const, recordType: 'HeartRate' },
  { accessType: 'read' as const, recordType: 'SleepSession' },
  { accessType: 'read' as const, recordType: 'Weight' },
];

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
  return {
    isAndroid: false,
    sdkStatus: 1,
    statusLabel: 'Disponível apenas no Android (Health Connect / Samsung Health)',
    isAvailable: false,
    grantedCount: 0,
    totalRequired: VCAD_HEALTH_PERMISSIONS.length,
    grantedRecordTypes: [],
  };
}

export async function requestHealthConnectPermissions(): Promise<HealthConnectStatusInfo> {
  return checkHealthConnectAvailability();
}

export function launchHealthConnectSettings(): void {
  // no-op no iOS
}

export async function syncHealthConnectDays(
  _daysBack: number,
  _profile?: UserProfile | null
): Promise<{
  syncedDays: number;
  todayRecord: HealthDailyRecord | null;
  importedWeightKg: number | null;
}> {
  return { syncedDays: 0, todayRecord: null, importedWeightKg: null };
}

export async function readLatestWeightFromHealthConnect(): Promise<{
  pesoKg: number;
  timeIso: string;
} | null> {
  return null;
}
