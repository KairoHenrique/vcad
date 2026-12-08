/** Índices JS Date.getDay(): 0 Dom … 6 Sáb */
export const PLAN_WEEKDAY_OPTIONS: { day: number; short: string; label: string }[] =
  [
    { day: 0, short: 'D', label: 'Dom' },
    { day: 1, short: 'S', label: 'Seg' },
    { day: 2, short: 'T', label: 'Ter' },
    { day: 3, short: 'Q', label: 'Qua' },
    { day: 4, short: 'Q', label: 'Qui' },
    { day: 5, short: 'S', label: 'Sex' },
    { day: 6, short: 'S', label: 'Sáb' },
  ];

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

/** Serializa índices marcados no formato salvo na ficha (ex: "Seg / Qui"). */
export function formatPlanWeekdays(days: number[]): string {
  const labels = PLAN_WEEKDAY_OPTIONS.filter((o) => days.includes(o.day)).map(
    (o) => o.label
  );
  return labels.join(' / ');
}

export function togglePlanWeekday(current: number[], day: number): number[] {
  const set = new Set(current);
  if (set.has(day)) set.delete(day);
  else set.add(day);
  return Array.from(set).sort((a, b) => a - b);
}

export function collectExpectedWeekdays(
  plans: { diasSemana: string }[]
): number[] {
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
