import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

export type CapturedImage = {
  uri: string;
  base64?: string;
  mimeType: string;
};

type CaptureOptions = {
  needBase64?: boolean;
  quality?: number;
};

async function ensureCameraPermission(): Promise<boolean> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) return true;
  const asked = await ImagePicker.requestCameraPermissionsAsync();
  if (asked.granted) return true;
  Alert.alert(
    'Câmera necessária',
    'Libere a câmera nas configurações do Android para fotografar alimentos, rótulos e fotos de progresso.'
  );
  return false;
}

async function ensureLibraryPermission(): Promise<boolean> {
  const current = await ImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;
  const asked = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (asked.granted) return true;
  Alert.alert(
    'Galeria necessária',
    'Libere o acesso às fotos para escolher imagens da galeria.'
  );
  return false;
}

function assetToCaptured(
  asset: ImagePicker.ImagePickerAsset | undefined,
  needBase64: boolean
): CapturedImage | null {
  if (!asset?.uri) return null;
  if (needBase64 && !asset.base64) return null;
  const mimeType =
    asset.mimeType ||
    (asset.uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  return {
    uri: asset.uri,
    base64: asset.base64 ?? undefined,
    mimeType,
  };
}

/** Foto na hora (APK nativo). */
export async function captureImageFromCamera(
  options: CaptureOptions = {}
): Promise<CapturedImage | null> {
  const needBase64 = options.needBase64 !== false;
  const ok = await ensureCameraPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: options.quality ?? 0.7,
    base64: needBase64,
    exif: false,
  });
  if (result.canceled) return null;
  return assetToCaptured(result.assets?.[0], needBase64);
}

/** Escolher da galeria (APK nativo). */
export async function pickImageFromLibrary(
  options: CaptureOptions = {}
): Promise<CapturedImage | null> {
  const needBase64 = options.needBase64 !== false;
  const ok = await ensureLibraryPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: options.quality ?? 0.7,
    base64: needBase64,
    exif: false,
    selectionLimit: 1,
  });
  if (result.canceled) return null;
  return assetToCaptured(result.assets?.[0], needBase64);
}

/** Menu rápido: câmera ou galeria. */
export function askCameraOrGallery(
  onCamera: () => void,
  onGallery: () => void,
  copy?: { title?: string; message?: string }
): void {
  Alert.alert(
    copy?.title || 'Ler por foto',
    copy?.message || 'De onde vem a imagem?',
    [
      { text: 'Câmera', onPress: onCamera },
      { text: 'Galeria', onPress: onGallery },
      { text: 'Cancelar', style: 'cancel' },
    ]
  );
}
