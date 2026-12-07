import AsyncStorage from '@react-native-async-storage/async-storage';
import { gunzipSync } from 'fflate';
import {
  OFF_BR_PACK_JSON_URL,
  OFF_BR_PACK_URL,
} from '../config/appVersion';
import {
  OffPackTuple,
  bulkImportOffPack,
  countOffCachedFoods,
} from '../database/db';

const META_KEY = '@vcad/off_br_pack_meta_v1';

export type OffPackMeta = {
  count: number;
  importedAt: string;
  source: string;
  packCount?: number;
};

export type OffPackProgress = {
  phase: 'download' | 'decode' | 'import' | 'done';
  ratio: number; // 0..1
  message: string;
};

type CompactPack = {
  v: number;
  count?: number;
  items: OffPackTuple[];
};

function uint8ToString(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(`${url}?t=${Date.now()}`, {
    headers: {
      Accept: 'application/gzip, application/json, */*',
      'User-Agent': 'VcadFitness/2.1.7',
    },
  });
  if (!res.ok) {
    throw new Error(`Falha no download (${res.status})`);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

function parsePackJson(text: string): CompactPack {
  const parsed = JSON.parse(text);
  if (!parsed || !Array.isArray(parsed.items)) {
    throw new Error('Pacote OFF inválido');
  }
  return parsed as CompactPack;
}

export async function getOffPackMeta(): Promise<OffPackMeta | null> {
  try {
    const raw = await AsyncStorage.getItem(META_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as OffPackMeta;
  } catch {
    return null;
  }
}

/**
 * Baixa o pacote BR compacto (JSON.gz preferencial; JSON puro como fallback),
 * descompacta e importa no SQLite local para scanner offline.
 */
export async function downloadAndImportOffBrPack(
  onProgress?: (p: OffPackProgress) => void
): Promise<OffPackMeta> {
  onProgress?.({
    phase: 'download',
    ratio: 0.05,
    message: 'Baixando base Open Food Facts BR…',
  });

  let pack: CompactPack | null = null;
  try {
    const gzBytes = await fetchBytes(OFF_BR_PACK_URL);
    onProgress?.({
      phase: 'decode',
      ratio: 0.35,
      message: 'Descompactando pacote…',
    });
    const raw = gunzipSync(gzBytes);
    const text = uint8ToString(raw);
    pack = parsePackJson(text);
  } catch {
    onProgress?.({
      phase: 'download',
      ratio: 0.2,
      message: 'Baixando JSON (fallback)…',
    });
    const jsonBytes = await fetchBytes(OFF_BR_PACK_JSON_URL);
    onProgress?.({
      phase: 'decode',
      ratio: 0.4,
      message: 'Lendo pacote…',
    });
    pack = parsePackJson(uint8ToString(jsonBytes));
  }

  const items = pack.items || [];
  if (items.length === 0) {
    throw new Error('Pacote OFF veio vazio');
  }

  onProgress?.({
    phase: 'import',
    ratio: 0.45,
    message: `Importando ${items.length} produtos no banco local…`,
  });

  const result = await bulkImportOffPack(items, (done, total) => {
    const ratio = 0.45 + (done / Math.max(1, total)) * 0.5;
    onProgress?.({
      phase: 'import',
      ratio,
      message: `Importando… ${done}/${total}`,
    });
  });

  const cached = await countOffCachedFoods();
  const meta: OffPackMeta = {
    count: cached,
    importedAt: new Date().toISOString(),
    source: 'openfoodfacts-br-pack',
    packCount: result.total,
  };
  await AsyncStorage.setItem(META_KEY, JSON.stringify(meta));

  onProgress?.({
    phase: 'done',
    ratio: 1,
    message: `${cached} produtos OFF prontos offline`,
  });

  return meta;
}
