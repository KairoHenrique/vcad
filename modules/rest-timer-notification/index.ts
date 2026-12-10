import { requireOptionalNativeModule } from 'expo-modules-core';

type NativeRestTimerNotification = {
  showCountdown: (
    title: string,
    body: string,
    endsAtMs: number,
    paused: boolean
  ) => boolean;
  dismiss: () => void;
};

const nativeModule = requireOptionalNativeModule<NativeRestTimerNotification>(
  'RestTimerNotification'
);

export function showNativeRestCountdown(
  title: string,
  body: string,
  endsAtMs: number,
  paused: boolean
): boolean {
  if (!nativeModule) return false;
  try {
    return nativeModule.showCountdown(title, body, endsAtMs, paused);
  } catch {
    return false;
  }
}

export function dismissNativeRestCountdown(): void {
  if (!nativeModule) return;
  try {
    nativeModule.dismiss();
  } catch {
    // ignore
  }
}
