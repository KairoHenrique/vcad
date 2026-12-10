/**
 * Busca tolerante a acento e erro leve de digitação (ex: "pao" → "Pão", "arros" → "Arroz"),
 * com pontuação de relevância para priorizar correspondências exatas e prefixos.
 */

export function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () =>
    Array(cols).fill(0)
  );
  for (let i = 0; i < rows; i++) matrix[i][0] = i;
  for (let j = 0; j < cols; j++) matrix[0][j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

function wordFuzzyMatch(haystackWord: string, queryWord: string): boolean {
  if (!queryWord) return true;
  if (haystackWord.includes(queryWord)) return true;
  if (queryWord.length < 3 || haystackWord.length < 3) return false;
  const maxDist = queryWord.length <= 4 ? 1 : 2;
  if (Math.abs(haystackWord.length - queryWord.length) > maxDist) return false;
  return levenshtein(haystackWord, queryWord) <= maxDist;
}

/**
 * Retorna pontuação de relevância (>0 quando casa, 0 quando não casa):
 * 100 = igual exato | 85 = começa com | 70 = palavra começa com | 55 = contém | 30 = fuzzy
 */
export function scoreTextMatch(haystack: string, query: string): number {
  const h = normalizeForSearch(haystack);
  const q = normalizeForSearch(query);
  if (!q) return 1;
  if (!h) return 0;

  if (h === q) return 100;
  if (h.startsWith(q)) return 85;

  const hayTokens = h.split(/[^a-z0-9]+/).filter(Boolean);
  if (hayTokens.some((ht) => ht === q)) return 80;
  if (hayTokens.some((ht) => ht.startsWith(q))) return 70;
  if (h.includes(q)) return 55;
  if (h.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))) return 50;

  const queryTokens = q.split(/\s+/).filter(Boolean);
  if (queryTokens.length > 0 && queryTokens.every((qt) => hayTokens.some((ht) => ht.includes(qt)))) {
    return 45;
  }
  if (
    queryTokens.length > 0 &&
    queryTokens.every((qt) => hayTokens.some((ht) => wordFuzzyMatch(ht, qt)))
  ) {
    return 25;
  }

  return 0;
}

export function textMatchesQuery(haystack: string, query: string): boolean {
  return scoreTextMatch(haystack, query) > 0;
}
