/** Date locali in formato AAAA-MM-GG: nessun fuso orario, nessuna ora legale. */
const p = (n: number) => String(n).padStart(2, '0');
export const iso = (d = new Date()) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
export const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const diff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
export const monday = (s: string) => addDays(s, -((parse(s).getDay() + 6) % 7));
export const week = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const fmt = (s: string, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => parse(s).toLocaleDateString('it-IT', o);
export const short = (s: string) => fmt(s, { day: 'numeric', month: 'short' });
export const dow = (s: string) => fmt(s, { weekday: 'short' });
/** "oggi", "domani", "tra 3 giorni", "da 2 giorni". */
export function rel(s: string, today = iso()) {
  const n = diff(today, s);
  if (n === 0) return 'oggi'; if (n === 1) return 'domani'; if (n === -1) return 'ieri';
  return n > 0 ? (n < 15 ? `tra ${n} giorni` : `il ${short(s)}`) : `da ${-n} giorni`;
}
