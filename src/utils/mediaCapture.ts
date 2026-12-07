import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

export type CapturedImage = {
  uri: string;
  base64: string;
  mimeType: string;
};

async function ensureCameraPermission(): Promise<boolean> {
  const current = await ImagePicker.getCameraPermissionsAsync();
  if (current.granted) return true;
  const asked = await ImagePicker.requestCameraPermissionsAsync();
  if (asked.granted) return true;
  Alert.alert(
    'Câmera necessária',
    'Libere a câmera nas configurações do Android para fotografar alimentos e rótulos.'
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
  asset: ImagePicker.ImagePickerAsset | undefined
): CapturedImage | null {
  if (!asset?.base64) return null;
  const mimeType =
    asset.mimeType ||
    (asset.uri?.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  return {
    uri: asset.uri,
    base64: asset.base64,
    mimeType,
  };
}

/** Foto na hora (APK nativo). */
export async function captureImageFromCamera(): Promise<CapturedImage | null> {
  const ok = await ensureCameraPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    base64: true,
    exif: false,
  });
  if (result.canceled) return null;
  return assetToCaptured(result.assets?.[0]);
}

/** Escolher da galeria (APK nativo). */
export async function pickImageFromLibrary(): Promise<CapturedImage | null> {
  const ok = await ensureLibraryPermission();
  if (!ok) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.7,
    base64: true,
    exif: false,
    selectionLimit: 1,
  });
  if (result.canceled) return null;
  return assetToCaptured(result.assets?.[0]);
}

/** Menu rápido: câmera ou galeria. */
export function askCameraOrGallery(
  onCamera: () => void,
  onGallery: () => void
): void {
  Alert.alert('Ler por foto', 'De onde vem a imagem?', [
    { text: 'Câmera', onPress: onCamera },
    { text: 'Galeria', onPress: onGallery },
    { text: 'Cancelar', style: 'cancel' },
  ]);
}
