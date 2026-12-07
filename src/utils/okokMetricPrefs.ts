import AsyncStorage from '@react-native-async-storage/async-storage';
import { OkokMetricItem } from '../types/models';

const STORAGE_KEY = '@vcad/okok_metric_prefs_v1';

/** Ordem padrão das 16 métricas (mesma do laudo OKOK). */
export const DEFAULT_OKOK_METRIC_ORDER = [
  'peso_kg',
  'imc',
  'gordura_pct',
  'gordura_kg',
  'smm_pct',
  'smm_kg',
  'musc_total_pct',
  'musc_total_kg',
  'lbm_kg',
  'agua_corporal',
  'gordura_visceral',
  'massa_ossea_kg',
  'proteina_pct',
  'grau_obesidade_pct',
  'tmb_kcal',
  'idade_metabolica',
] as const;

export type OkokMetricKey = (typeof DEFAULT_OKOK_METRIC_ORDER)[number];

export interface OkokMetricPrefs {
  order: string[];
  /** Mantido só por compatibilidade de storage legado — sempre vazio. */
  hidden: string[];
}

export const DEFAULT_OKOK_METRIC_PREFS: OkokMetricPrefs = {
  order: [...DEFAULT_OKOK_METRIC_ORDER],
  hidden: [],
};

export function normalizeOkokMetricPrefs(
  raw?: Partial<OkokMetricPrefs> | null
): OkokMetricPrefs {
  const known = new Set<string>(DEFAULT_OKOK_METRIC_ORDER);
  const orderIn: string[] = Array.isArray(raw?.order) ? raw!.order : [];

  const seen = new Set<string>();
  const order: string[] = [];
  for (const key of [...orderIn, ...DEFAULT_OKOK_METRIC_ORDER]) {
    if (!known.has(key) || seen.has(key)) continue;
    seen.add(key);
    order.push(key);
  }

  // Ocultar foi removido: todas as métricas ficam visíveis.
  return { order, hidden: [] };
}

export async function loadOkokMetricPrefs(): Promise<OkokMetricPrefs> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OKOK_METRIC_PREFS };
    return normalizeOkokMetricPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_OKOK_METRIC_PREFS };
  }
}

export async function saveOkokMetricPrefs(
  prefs: OkokMetricPrefs
): Promise<OkokMetricPrefs> {
  const next = normalizeOkokMetricPrefs(prefs);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function moveOkokMetric(
  order: string[],
  key: string,
  direction: 'up' | 'down'
): string[] {
  const idx = order.indexOf(key);
  if (idx < 0) return order;
  const swapWith = direction === 'up' ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= order.length) return order;
  const next = [...order];
  [next[idx], next[swapWith]] = [next[swapWith], next[idx]];
  return next;
}

export function moveOkokMetricToIndex(
  order: string[],
  key: string,
  toIndex: number
): string[] {
  const from = order.indexOf(key);
  if (from < 0) return order;
  const clamped = Math.max(0, Math.min(order.length - 1, toIndex));
  if (from === clamped) return order;
  const next = [...order];
  const [item] = next.splice(from, 1);
  next.splice(clamped, 0, item);
  return next;
}

/** Remove "1. ", "12. " do título para renumerar conforme a ordem da pessoa. */
export function stripMetricTitleNumber(titulo: string): string {
  return titulo.replace(/^\d+\.\s*/, '').trim();
}

export function applyOkokMetricPrefs(
  metrics: OkokMetricItem[],
  prefs: OkokMetricPrefs
): OkokMetricItem[] {
  const byKey = new Map(metrics.map((m) => [m.key, m]));
  const normalized = normalizeOkokMetricPrefs(prefs);
  const ordered: OkokMetricItem[] = [];

  for (const key of normalized.order) {
    const item = byKey.get(key);
    if (item) ordered.push(item);
  }

  // Inclui métricas novas que ainda não estão no prefs
  for (const item of metrics) {
    if (!normalized.order.includes(item.key)) {
      ordered.push(item);
    }
  }

  return ordered.map((item, index) => ({
    ...item,
    titulo: `${index + 1}. ${stripMetricTitleNumber(item.titulo)}`,
  }));
}

export function metricLabelFromKey(
  key: string,
  metrics: OkokMetricItem[]
): string {
  const found = metrics.find((m) => m.key === key);
  if (found) return stripMetricTitleNumber(found.titulo);
  return key;
}
