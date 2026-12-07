/** Nome curto na UI (aba, bolha, header). */
export const COACH_SHORT_NAME = 'Seu Coach';

/** Título de conversa padrão. */
export const COACH_DEFAULT_CHAT_TITLE = 'Conversa com seu coach';

export function firstNameFromProfile(nome?: string | null): string {
  const trimmed = String(nome || '').trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/)[0] || '';
}

/** Saudação vazia personalizada. */
export function coachEmptyGreeting(profileNome?: string | null): string {
  const first = firstNameFromProfile(profileNome);
  if (first) return `Oi, ${first} — eu sou seu coach`;
  return 'Oi — eu sou seu coach';
}
