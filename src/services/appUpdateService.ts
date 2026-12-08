import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  APP_UPDATE_MANIFEST_URL,
  APP_VERSION,
  APP_VERSION_CODE,
} from '../config/appVersion';

const SKIPPED_VERSION_KEY = '@vcad/update_skipped_version';
const POSTPONE_UNTIL_KEY = '@vcad/update_postpone_until';

export type AppUpdateManifest = {
  version: string;
  versionCode: number;
  minVersionCode?: number;
  title?: string;
  notes?: string;
  publishedAt?: string;
  apkUrl: string;
  force?: boolean;
};

export type UpdateCheckResult =
  | { status: 'up_to_date' }
  | { status: 'skipped' | 'postponed' | 'unavailable' | 'error'; message?: string }
  | { status: 'available'; manifest: AppUpdateManifest; force: boolean };

function parseVersionCode(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? Math.floor(n) : 0;
}

export function getInstalledVersion(): { version: string; versionCode: number } {
  return { version: APP_VERSION, versionCode: APP_VERSION_CODE };
}

export async function fetchUpdateManifest(
  url: string = APP_UPDATE_MANIFEST_URL
): Promise<AppUpdateManifest | null> {
  try {
    const res = await fetch(`${url}?t=${Date.now()}`, {
      headers: {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const version = String(data?.version || '').trim();
    const versionCode = parseVersionCode(data?.versionCode);
    const apkUrl = String(data?.apkUrl || '').trim();
    if (!version || versionCode <= 0 || !apkUrl) return null;
    return {
      version,
      versionCode,
      minVersionCode: parseVersionCode(data?.minVersionCode) || undefined,
      title: data?.title ? String(data.title) : undefined,
      notes: data?.notes ? String(data.notes) : undefined,
      publishedAt: data?.publishedAt ? String(data.publishedAt) : undefined,
      apkUrl,
      force: Boolean(data?.force),
    };
  } catch {
    return null;
  }
}

export async function skipUpdateVersion(version: string): Promise<void> {
  await AsyncStorage.setItem(SKIPPED_VERSION_KEY, version);
}

export async function postponeUpdate(hours = 24): Promise<void> {
  const until = Date.now() + Math.max(1, hours) * 60 * 60 * 1000;
  await AsyncStorage.setItem(POSTPONE_UNTIL_KEY, String(until));
}

export async function clearUpdateReminders(): Promise<void> {
  await AsyncStorage.multiRemove([SKIPPED_VERSION_KEY, POSTPONE_UNTIL_KEY]);
}

/**
 * Compara o build instalado com o manifesto público.
 * Respeita "pular esta versão" e "deixar para depois",
 * a menos que `ignoreReminders` (busca manual nas configs).
 */
export async function checkForAppUpdate(options?: {
  ignoreReminders?: boolean;
}): Promise<UpdateCheckResult> {
  const manifest = await fetchUpdateManifest();
  if (!manifest) {
    return {
      status: 'unavailable',
      message: 'Manifesto de atualização indisponível.',
    };
  }

  const installed = getInstalledVersion();
  if (manifest.versionCode <= installed.versionCode) {
    return { status: 'up_to_date' };
  }

  const forceByMin =
    typeof manifest.minVersionCode === 'number' &&
    manifest.minVersionCode > installed.versionCode;
  const force = Boolean(manifest.force) || forceByMin;

  if (!force && !options?.ignoreReminders) {
    const skipped = await AsyncStorage.getItem(SKIPPED_VERSION_KEY);
    if (skipped && skipped === manifest.version) {
      return { status: 'skipped' };
    }
    const postponeRaw = await AsyncStorage.getItem(POSTPONE_UNTIL_KEY);
    const postponeUntil = Number(postponeRaw || 0);
    if (postponeUntil > Date.now()) {
      return { status: 'postponed' };
    }
  }

  return { status: 'available', manifest, force };
}
