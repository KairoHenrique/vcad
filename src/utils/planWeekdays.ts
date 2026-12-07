/**
 * Converte o texto livre de dias da ficha (ex: "Seg / Qui") em índices 0–6 (Dom–Sáb).
 */
export function parsePlanWeekdays(raw: string): number[] {
  if (!raw) return [];
  const tokens = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  const found = new Set<number>();
  for (const token of tokens) {
    const day = matchWeekday(token);
    if (day !== null) found.add(day);
  }
  return Array.from(found).sort((a, b) => a - b);
}

export function collectExpectedWeekdays(plans: { diasSemana: string }[]): number[] {
  const found = new Set<number>();
  for (const plan of plans) {
    for (const day of parsePlanWeekdays(plan.diasSemana)) {
      found.add(day);
    }
  }
  return Array.from(found).sort((a, b) => a - b);
}

function matchWeekday(token: string): number | null {
  if (token.startsWith('dom')) return 0;
  if (token.startsWith('seg')) return 1;
  if (token.startsWith('ter')) return 2;
  if (token.startsWith('qua')) return 3;
  if (token.startsWith('qui')) return 4;
  if (token.startsWith('sex')) return 5;
  if (token.startsWith('sab')) return 6;
  return null;
}
