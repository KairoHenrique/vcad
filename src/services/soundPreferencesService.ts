import AsyncStorage from '@react-native-async-storage/async-storage';

const SOUND_ENABLED_KEY = 'vcad_sound_enabled';

let cachedSoundEnabled: boolean | null = null;

export async function isAppSoundEnabled(): Promise<boolean> {
  if (cachedSoundEnabled !== null) return cachedSoundEnabled;
  try {
    const raw = await AsyncStorage.getItem(SOUND_ENABLED_KEY);
    cachedSoundEnabled = raw === null ? true : raw !== 'false';
    return cachedSoundEnabled;
  } catch {
    return true;
  }
}

export async function setAppSoundEnabled(enabled: boolean): Promise<void> {
  cachedSoundEnabled = enabled;
  try {
    await AsyncStorage.setItem(SOUND_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}
