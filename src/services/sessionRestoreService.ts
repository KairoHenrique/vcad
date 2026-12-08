import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MainTabKey } from '../screens/DashboardScreen';

const STORAGE_KEY = '@vcad/last_session_v1';
/** Janela para voltar na mesma aba ao reabrir o app. */
export const SESSION_RESTORE_TTL_MS = 12 * 60 * 1000;

const VALID_TABS: ReadonlySet<string> = new Set([
  'home',
  'workouts',
  'diet',
  'scale',
  'coach',
  'analytics',
]);

type SessionSnapshot = {
  tab: MainTabKey;
  savedAt: number;
};

export async function saveLastSessionTab(tab: MainTabKey): Promise<void> {
  const payload: SessionSnapshot = {
    tab,
    savedAt: Date.now(),
  };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export async function loadLastSessionTab(): Promise<MainTabKey | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionSnapshot;
    if (!parsed?.tab || !VALID_TABS.has(parsed.tab)) return null;
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > SESSION_RESTORE_TTL_MS
    ) {
      return null;
    }
    return parsed.tab;
  } catch {
    return null;
  }
}

export async function touchLastSessionTab(tab: MainTabKey): Promise<void> {
  await saveLastSessionTab(tab);
}
