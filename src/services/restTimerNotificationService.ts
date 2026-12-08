import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

const CHANNEL_ID = 'vcad-rest-timer';
const STICKY_ID = 'vcad-rest-sticky';
const DONE_ID = 'vcad-rest-done';

let channelReady = false;
let permissionAsked = false;

function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

async function ensureReady(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  if (!permissionAsked) {
    permissionAsked = true;
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted) {
      const asked = await Notifications.requestPermissionsAsync();
      if (!asked.granted) return false;
    }
  } else {
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted) return false;
  }

  if (Platform.OS === 'android' && !channelReady) {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Cronômetro de descanso',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 120, 250],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: false,
    });
    channelReady = true;
  }

  return true;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

Notifications.addNotificationReceivedListener((notification) => {
  if (notification.request.identifier === DONE_ID) {
    void Notifications.dismissNotificationAsync(STICKY_ID).catch(() => undefined);
  }
});

export type RestTimerNotifyPayload = {
  label: string;
  secondsLeft: number;
  endsAtMs: number | null;
  paused: boolean;
};

/** Mostra notificação sticky + agenda alerta de fim (se estiver rodando). */
export async function showRestTimerInNotification(
  payload: RestTimerNotifyPayload
): Promise<void> {
  const ok = await ensureReady();
  if (!ok) return;

  const title = payload.paused
    ? `Vcad · ${payload.label} (pausado)`
    : `Vcad · ${payload.label}`;
  const body = payload.paused
    ? `Pausado em ${formatMmSs(payload.secondsLeft)}`
    : `Restam ${formatMmSs(payload.secondsLeft)}`;

  await Notifications.dismissNotificationAsync(STICKY_ID).catch(() => undefined);
  await Notifications.scheduleNotificationAsync({
    identifier: STICKY_ID,
    content: {
      title,
      body,
      sticky: true,
      autoDismiss: false,
      priority: Notifications.AndroidNotificationPriority.DEFAULT,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null),
    },
    trigger: null,
  });

  await Notifications.cancelScheduledNotificationAsync(DONE_ID).catch(
    () => undefined
  );

  if (!payload.paused && payload.endsAtMs && payload.endsAtMs > Date.now() + 800) {
    await Notifications.scheduleNotificationAsync({
      identifier: DONE_ID,
      content: {
        title: 'Descanso finalizado',
        body: 'Hora de voltar à série.',
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(payload.endsAtMs),
      },
    });
  }
}

export async function clearRestTimerNotifications(): Promise<void> {
  await Notifications.dismissNotificationAsync(STICKY_ID).catch(() => undefined);
  await Notifications.cancelScheduledNotificationAsync(DONE_ID).catch(
    () => undefined
  );
}
