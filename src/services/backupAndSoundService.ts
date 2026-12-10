import { Vibration } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import {
  exportFullBackupPayload,
  exportSingleWorkoutPlanPayload,
  importFullBackupPayload,
  importSingleWorkoutPlanPayload,
} from '../database/db';
import { VcadBackupPayload } from '../types/models';
import { getTodayIso } from '../utils/format';
import { isAppSoundEnabled } from './soundPreferencesService';

/**
 * Gera um arquivo WAV PCM 16-bit mono sintético (triplo bipe de cronômetro em 880Hz/1174Hz)
 * diretamente no cache local para tocar alerta sonoro 100% offline sem depender de internet.
 */
function buildAlertBeepWavBytes(): Uint8Array {
  const sampleRate = 22050;
  const durationSec = 0.72;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let amp = 0;
    // 3 bipes nítidos: 0.00-0.14s (880Hz), 0.22-0.36s (880Hz), 0.44-0.70s (1174Hz)
    if (t >= 0 && t <= 0.14) {
      const env = Math.sin((Math.PI * t) / 0.14);
      amp = Math.sin(2 * Math.PI * 880 * t) * env * 0.55;
    } else if (t >= 0.22 && t <= 0.36) {
      const env = Math.sin((Math.PI * (t - 0.22)) / 0.14);
      amp = Math.sin(2 * Math.PI * 880 * t) * env * 0.55;
    } else if (t >= 0.44 && t <= 0.70) {
      const env = Math.sin((Math.PI * (t - 0.44)) / 0.26);
      amp = Math.sin(2 * Math.PI * 1174.66 * t) * env * 0.65;
    }
    const pcm = Math.max(-32767, Math.min(32767, Math.floor(amp * 32767)));
    view.setInt16(44 + i * 2, pcm, true);
  }

  return new Uint8Array(buffer);
}

let cachedBeepUri: string | null = null;

async function ensureBeepFileUri(): Promise<string> {
  if (cachedBeepUri) return cachedBeepUri;
  const wavFile = new File(Paths.cache, 'vcad_rest_timer_beep.wav');
  if (!wavFile.exists) {
    wavFile.create({ overwrite: true });
    await wavFile.write(buildAlertBeepWavBytes());
  }
  cachedBeepUri = wavFile.uri;
  return cachedBeepUri;
}

export async function triggerRestTimerAlarm(): Promise<void> {
  try {
    Vibration.vibrate([0, 320, 140, 320, 140, 460]);
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } catch {}

  const soundEnabled = await isAppSoundEnabled();
  if (!soundEnabled) return;

  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: false,
    });
    const uri = await ensureBeepFileUri();
    const player = createAudioPlayer(uri);
    player.play();
    setTimeout(() => {
      try {
        player.remove();
      } catch {}
    }, 1800);
  } catch {}
}

export async function exportBackupJsonAndShare(): Promise<string> {
  const payload = await exportFullBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const fileName = `vcad-backup-${getTodayIso()}.json`;
  const backupFile = new File(Paths.cache, fileName);
  if (!backupFile.exists) {
    backupFile.create({ overwrite: true });
  }
  await backupFile.write(jsonText);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(backupFile.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Exportar Backup Vcad (JSON)',
      UTI: 'public.json',
    });
  }
  return fileName;
}

export async function pickAndParseBackupJson(): Promise<VcadBackupPayload | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const pickedFile = new File(asset.uri);
  const rawContent = await pickedFile.text();
  const parsed = JSON.parse(rawContent) as VcadBackupPayload;

  if (!parsed || parsed.app !== 'Vcad' || !parsed.profile) {
    throw new Error('O arquivo selecionado não é um backup válido do Vcad.');
  }
  return parsed;
}

export async function applyImportedBackup(payload: VcadBackupPayload): Promise<void> {
  await importFullBackupPayload(payload);
}

// ======================= EXPORTAR / IMPORTAR FICHA INDIVIDUAL (.JSON) =======================

function slugifyFileName(text: string): string {
  return (text || 'ficha')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

export async function exportSinglePlanJsonAndShare(planId: string): Promise<string> {
  const payload = await exportSingleWorkoutPlanPayload(planId);
  const jsonText = JSON.stringify(payload, null, 2);
  const slug = slugifyFileName(payload.plan.nome);
  const fileName = `vcad-ficha-${slug}-${getTodayIso()}.json`;

  const planFile = new File(Paths.cache, fileName);
  if (!planFile.exists) {
    planFile.create({ overwrite: true });
  }
  await planFile.write(jsonText);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(planFile.uri, {
      mimeType: 'application/json',
      dialogTitle: `Compartilhar Ficha: ${payload.plan.nome}`,
      UTI: 'public.json',
    });
  }
  return fileName;
}

export async function pickSinglePlanJsonForPreview(): Promise<{
  rawPayload: any;
  nome: string;
  itemCount: number;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || !result.assets.length) {
    return null;
  }

  const pickedFile = new File(result.assets[0].uri);
  const rawContent = await pickedFile.text();
  const parsed = JSON.parse(rawContent);

  if (
    parsed &&
    parsed.type === 'vcad_workout_plan' &&
    parsed.plan &&
    Array.isArray(parsed.plan.items)
  ) {
    return {
      rawPayload: parsed,
      nome: parsed.plan.nome || 'Ficha Importada',
      itemCount: parsed.plan.items.length,
    };
  }

  if (parsed && parsed.nome && Array.isArray(parsed.exercicios)) {
    return {
      rawPayload: parsed,
      nome: parsed.nome,
      itemCount: parsed.exercicios.length,
    };
  }

  throw new Error(
    'Arquivo JSON não reconhecido como uma ficha individual do Vcad. Para restaurar um backup completo, use Perfil > Importar JSON.'
  );
}

export async function applyImportedSinglePlan(
  rawPayload: any
): Promise<{ planId: string; nome: string; itemCount: number }> {
  return importSingleWorkoutPlanPayload(rawPayload);
}
