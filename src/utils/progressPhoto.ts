import { Directory, File, Paths } from 'expo-file-system';
import {
  askCameraOrGallery,
  captureImageFromCamera,
  pickImageFromLibrary,
} from './mediaCapture';

function ensureProgressDir(): Directory {
  const dir = new Directory(Paths.document, 'progress-photos');
  if (!dir.exists) {
    dir.create();
  }
  return dir;
}

/** Copia a foto para pasta persistente do app e devolve o URI local. */
export async function persistProgressPhoto(
  sourceUri: string,
  recordId: string
): Promise<string> {
  const dir = ensureProgressDir();
  const ext = sourceUri.toLowerCase().includes('.png') ? 'png' : 'jpg';
  const dest = new File(dir, `${recordId}.${ext}`);
  if (dest.exists) {
    dest.delete();
  }
  const source = new File(sourceUri);
  await source.copy(dest);
  return dest.uri;
}

export function askProgressPhotoSource(
  onCamera: () => void,
  onGallery: () => void
): void {
  askCameraOrGallery(onCamera, onGallery, {
    title: 'Foto de progresso',
    message: 'Opcional — para acompanhar a evolução do corpo.',
  });
}

export async function captureProgressPhotoUri(): Promise<string | null> {
  const img = await captureImageFromCamera({ needBase64: false });
  return img?.uri ?? null;
}

export async function pickProgressPhotoUri(): Promise<string | null> {
  const img = await pickImageFromLibrary({ needBase64: false });
  return img?.uri ?? null;
}
