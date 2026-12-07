import { FoodItem } from '../types/models';

const OFF_PRODUCT_URL = 'https://br.openfoodfacts.org/api/v2/product';
const OFF_SEARCH_URL = 'https://br.openfoodfacts.org/cgi/search.pl';

export type OffLookupResult =
  | { ok: true; food: Omit<FoodItem, 'id' | 'isCustom'> & { barcode: string } }
  | { ok: false; barcode: string; reason: 'not_found' | 'network' | 'invalid' };

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function parseServingGrams(servingSize?: string): number {
  if (!servingSize) return 100;
  const match = String(servingSize).match(/(\d+(?:[.,]\d+)?)\s*g/i);
  if (!match) return 100;
  const g = Number(String(match[1]).replace(',', '.'));
  return Number.isFinite(g) && g > 0 ? g : 100;
}

export function mapOffProductToFoodDraft(
  product: any,
  barcode: string
): Omit<FoodItem, 'id' | 'isCustom'> & { barcode: string } {
  const nutriments = product?.nutriments || {};
  const nome =
    String(
      product?.product_name_pt ||
        product?.product_name ||
        product?.generic_name_pt ||
        product?.generic_name ||
        ''
    ).trim() || `Produto ${barcode}`;
  const marca = String(product?.brands || '').trim();
  const servingSize = String(product?.serving_size || '').trim();
  const weightG = parseServingGrams(servingSize);

  return {
    nome: marca ? `${nome} (${marca})` : nome,
    categoria: 'Open Food Facts',
    porcaoPadraoG: weightG,
    unidadeNome: servingSize ? `Porção (${servingSize})` : 'Porção',
    pesoUnidadeG: weightG,
    kcal100g: num(nutriments['energy-kcal_100g'], 0),
    proteina100g: num(nutriments.proteins_100g, 0),
    carbo100g: num(nutriments.carbohydrates_100g, 0),
    gordura100g: num(nutriments.fat_100g, 0),
    fibra100g: num(nutriments.fiber_100g, 0),
    barcode: String(barcode),
    marca,
    fonte: 'off',
    servingSize,
  };
}

export async function fetchOffProductByBarcode(
  barcodeRaw: string
): Promise<OffLookupResult> {
  const barcode = String(barcodeRaw || '').replace(/\D/g, '');
  if (barcode.length < 8) {
    return { ok: false, barcode, reason: 'invalid' };
  }

  try {
    const res = await fetch(`${OFF_PRODUCT_URL}/${encodeURIComponent(barcode)}.json`, {
      headers: { Accept: 'application/json', 'User-Agent': 'VcadFitness/2.1.5' },
    });
    if (!res.ok) {
      return { ok: false, barcode, reason: 'network' };
    }
    const data = await res.json();
    if (Number(data?.status) !== 1 || !data?.product) {
      return { ok: false, barcode, reason: 'not_found' };
    }
    return {
      ok: true,
      food: mapOffProductToFoodDraft(data.product, barcode),
    };
  } catch {
    return { ok: false, barcode, reason: 'network' };
  }
}

export async function searchOffProductsByText(
  query: string,
  pageSize = 20
): Promise<
  Array<Omit<FoodItem, 'id' | 'isCustom'> & { barcode?: string; offCode?: string }>
> {
  const q = query.trim();
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    search_terms: q,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: String(pageSize),
  });

  try {
    const res = await fetch(`${OFF_SEARCH_URL}?${params.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'VcadFitness/2.1.5' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const products: any[] = Array.isArray(data?.products) ? data.products : [];
    return products
      .map((p) => {
        const code = String(p?.code || p?._id || '').replace(/\D/g, '');
        const draft = mapOffProductToFoodDraft(p, code || '0');
        return {
          ...draft,
          barcode: code || undefined,
          offCode: code || undefined,
        };
      })
      .filter((p) => p.nome.trim().length > 0);
  } catch {
    return [];
  }
}
