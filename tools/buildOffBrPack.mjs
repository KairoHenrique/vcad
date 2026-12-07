/**
 * Baixa o CSV gigante do Open Food Facts, filtra produtos BR (EAN 789/790
 * ou countries com Brazil) e gera um pacote compacto para o Vcad.
 *
 * Formato de saída (JSON.gz):
 * {
 *   v: 1,
 *   generatedAt: ISO,
 *   count: N,
 *   items: [
 *     [barcode, nome, marca, porcaoG, kcal100, prot100, carbo100, gord100, fibra100]
 *   ]
 * }
 *
 * Uso:
 *   node tools/buildOffBrPack.mjs
 *   node tools/buildOffBrPack.mjs --max 50000
 */
import https from 'https';
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { pipeline } from 'stream/promises';
import readline from 'readline';
import { createWriteStream, createReadStream } from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'updates');
const OUT_JSON = path.join(OUT_DIR, 'off-br-pack.json');
const OUT_GZ = path.join(OUT_DIR, 'off-br-pack.json.gz');
const TMP_CSV_GZ = path.join(OUT_DIR, '.off-products.csv.gz');

const SOURCE_URL =
  'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';

const maxArg = process.argv.find((a) => a.startsWith('--max='));
const MAX_ITEMS = maxArg ? Number(maxArg.split('=')[1]) : 0;

function fetchToFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(
      url,
      {
        headers: {
          'User-Agent': 'VcadFitness/2.1.7 (offline-pack-builder)',
          'Accept-Encoding': 'identity',
        },
      },
      (res) => {
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location &&
          redirects < 6
        ) {
          res.resume();
          resolve(fetchToFile(res.headers.location, dest, redirects + 1));
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} ao baixar OFF dump`));
          return;
        }
        const total = Number(res.headers['content-length'] || 0);
        let got = 0;
        let lastPct = -1;
        const out = createWriteStream(dest);
        res.on('data', (chunk) => {
          got += chunk.length;
          if (total > 0) {
            const pct = Math.floor((got / total) * 100);
            if (pct !== lastPct && pct % 5 === 0) {
              lastPct = pct;
              process.stdout.write(
                `\rBaixando dump OFF… ${pct}% (${(got / 1e6).toFixed(0)} MB)`
              );
            }
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          process.stdout.write('\n');
          resolve({ bytes: got });
        });
        out.on('error', reject);
      }
    );
    req.on('error', reject);
  });
}

function num(v) {
  if (v == null || v === '') return 0;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function isBrazilRow(code, countriesEn, countriesTags) {
  const c = String(code || '').replace(/\D/g, '');
  if (c.startsWith('789') || c.startsWith('790')) return true;
  const en = String(countriesEn || '').toLowerCase();
  const tags = String(countriesTags || '').toLowerCase();
  return (
    en.includes('brazil') ||
    tags.includes('en:brazil') ||
    tags.includes('brasil')
  );
}

function parseServingG(serving) {
  const m = String(serving || '').match(/(\d+(?:[.,]\d+)?)\s*g/i);
  if (!m) return 100;
  const g = Number(String(m[1]).replace(',', '.'));
  return Number.isFinite(g) && g > 0 ? Math.round(g) : 100;
}

async function convertCsvGzToPack(csvGzPath) {
  const gunzip = zlib.createGunzip();
  const input = createReadStream(csvGzPath).pipe(gunzip);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });

  let header = null;
  const idx = {};
  const items = [];
  let scanned = 0;
  let kept = 0;

  for await (const line of rl) {
    if (!header) {
      header = line.split('\t');
      const need = [
        'code',
        'product_name',
        'brands',
        'serving_size',
        'energy-kcal_100g',
        'proteins_100g',
        'carbohydrates_100g',
        'fat_100g',
        'fiber_100g',
        'countries_en',
        'countries_tags',
      ];
      for (const key of need) {
        idx[key] = header.indexOf(key);
        if (idx[key] < 0 && key !== 'fiber_100g') {
          throw new Error(`Coluna ausente no CSV OFF: ${key}`);
        }
      }
      continue;
    }

    scanned++;
    if (scanned % 200000 === 0) {
      process.stdout.write(
        `\rConvertendo… lidas=${scanned} BR=${kept}`
      );
    }

    const cols = line.split('\t');
    const code = String(cols[idx.code] || '').replace(/\D/g, '');
    if (code.length < 8) continue;
    if (
      !isBrazilRow(
        code,
        cols[idx.countries_en],
        cols[idx.countries_tags]
      )
    ) {
      continue;
    }

    const kcal = num(cols[idx['energy-kcal_100g']]);
    // Sem calorias o scanner não ajuda o diário — pula embalagens vazias
    if (kcal <= 0) continue;

    const nome = String(cols[idx.product_name] || '').trim() || `Produto ${code}`;
    const marca = String(cols[idx.brands] || '').trim();
    const porcaoG = parseServingG(cols[idx.serving_size]);

    items.push([
      code,
      nome.slice(0, 120),
      marca.slice(0, 60),
      porcaoG,
      Math.round(kcal * 10) / 10,
      Math.round(num(cols[idx.proteins_100g]) * 10) / 10,
      Math.round(num(cols[idx.carbohydrates_100g]) * 10) / 10,
      Math.round(num(cols[idx.fat_100g]) * 10) / 10,
      Math.round(num(cols[idx.fiber_100g] >= 0 ? cols[idx.fiber_100g] : 0) * 10) /
        10,
    ]);
    kept++;

    if (MAX_ITEMS > 0 && kept >= MAX_ITEMS) break;
  }

  process.stdout.write(`\nItens BR com macros: ${items.length}\n`);

  const pack = {
    v: 1,
    source: 'openfoodfacts',
    region: 'BR',
    generatedAt: new Date().toISOString(),
    count: items.length,
    // Tuplas compactas (sem nomes de campo) para ocupar menos
    keys: [
      'barcode',
      'nome',
      'marca',
      'porcaoG',
      'kcal100g',
      'proteina100g',
      'carbo100g',
      'gordura100g',
      'fibra100g',
    ],
    items,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const json = JSON.stringify(pack);
  fs.writeFileSync(OUT_JSON, json);
  await pipeline(
    fs.createReadStream(OUT_JSON),
    zlib.createGzip({ level: 9 }),
    createWriteStream(OUT_GZ)
  );

  const rawMb = (Buffer.byteLength(json) / 1e6).toFixed(2);
  const gzMb = (fs.statSync(OUT_GZ).size / 1e6).toFixed(2);
  console.log(`Gerado: ${OUT_JSON} (${rawMb} MB)`);
  console.log(`Gerado: ${OUT_GZ} (${gzMb} MB gzip)`);
  return pack.count;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(TMP_CSV_GZ) || fs.statSync(TMP_CSV_GZ).size < 1e6) {
    console.log('Baixando dump oficial OFF (~1.5 GB)…');
    await fetchToFile(SOURCE_URL, TMP_CSV_GZ);
  } else {
    console.log('Usando dump já baixado em updates/.off-products.csv.gz');
  }
  await convertCsvGzToPack(TMP_CSV_GZ);
  console.log('Pronto. Publique updates/off-br-pack.json.gz no GitHub.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
