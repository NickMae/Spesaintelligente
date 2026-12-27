import type { Catalog, Food, Unit } from './catalog';
import type { Learned } from './db';
import { convert, num } from './units';

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%,.]+/g, ' ').trim();
/** Abbreviazioni frequenti sugli scontrini. */
const ABBR: Record<string, string> = { prosc: 'prosciutto', pros: 'prosciutto', parm: 'parmigiano', regg: 'reggiano', mozz: 'mozzarella', pom: 'pomodoro', pomod: 'pomodori', insal: 'insalata', patat: 'patate', yog: 'yogurt', yogh: 'yogurt', yoghurt: 'yogurt', zucch: 'zucchine', formag: 'formaggio', sup: 'superiore', integr: 'integrale', bisc: 'biscotti', fett: 'fettine', macin: 'macinato', sals: 'salsiccia', surg: 'surgelati', spin: 'spinaci', carot: 'carote', cip: 'cipolle', ban: 'banane', aranc: 'arance', mand: 'mandorle', far: 'farina', spag: 'spaghetti', spagh: 'spaghetti', maccher: 'maccheroni', gran: 'grana', stracch: 'stracchino', lent: 'lenticchie', fag: 'fagioli', bast: 'bastoncini' };
const STOP = new Set(['di', 'da', 'al', 'alla', 'allo', 'con', 'in', 'per', 'e', 'a', 'il', 'la', 'le', 'gli', 'i', 'del', 'della', 'x', 'gr', 'g', 'kg', 'ml', 'cl', 'l', 'lt', 'pz', 'bio', 'conf', 'fresco', 'fresca', 'freschi', 'italiano', 'italiana', 'it']);
export const tokens = (s: string) => norm(s).replace(/\d+([.,]\d+)?/g, ' ').replace(/[.,%]/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t)).map((t) => ABBR[t] ?? t);
/** Chiave con cui si ricorda una correzione dell'utente. */
export const memo = (s: string) => tokens(s).join(' ');
function lev(a: string, b: string, max: number) { if (Math.abs(a.length - b.length) > max) return max + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; let m = i; for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); m = Math.min(m, c[j]); } if (m > max) return max + 1; p = c; } return p[b.length]; }
/** Somiglianza tra due parole: uguali, troncate (scontrini) o con un errore di lettura. */
export function word(a: string, b: string): number {
  if (a === b) return 1; const s = a.length < b.length ? a : b, l = s === a ? b : a;
  if (s.length >= 4 && l.startsWith(s)) return 0.7 + 0.3 * (s.length / l.length);
  if (s.length >= 5) { const d = lev(a, b, s.length >= 8 ? 2 : 1); if (d <= (s.length >= 8 ? 2 : 1)) return 1 - d * 0.14; }
  return 0;
}
export interface Guess { food: Food; score: number }
/** Cerca l'alimento più vicino a un testo libero. Sotto 0,6 non si propone nulla. */
export function guess(text: string, cat: Catalog, learned?: Map<string, Learned>): Guess | null {
  const known = learned?.get(memo(text)); if (known && cat.has(known.food)) return { food: cat.get(known.food)!, score: 1 };
  const T = tokens(text); if (!T.length) return null; let best: Guess | null = null, rank = 0;
  for (const f of cat.values()) for (const [i, a] of [f.name, ...f.alias].entries()) {
    const A = tokens(a); if (!A.length) continue; let s = 0, hit = 0;
    for (const x of A) { let m = 0; for (const t of T) m = Math.max(m, word(x, t)); if (m >= 0.7) { s += m; hit++; } }
    if (hit < A.length) continue; const score = s / A.length; const first = word(A[0], T[0]) >= 0.7 ? 0.35 : 0;
    // A parità vince il nome più specifico, poi quello che apre la riga.
    const r = score + A.length * 0.5 + first - i * 0.001; if (r > rank) { rank = r; best = { food: f, score: Math.min(1, score) }; }
  }
  return best && best.score >= 0.6 ? best : null;
}
/** Tutti gli alimenti nominati in un testo, per le etichette lette in una foto. */
export function scan(text: string, cat: Catalog): Guess[] {
  const m = new Map<string, Guess>();
  for (const line of text.split('\n')) { const T = tokens(line).filter((t) => t.length >= 4); for (let i = 0; i < T.length; i++) for (const n of [3, 2, 1]) { const part = T.slice(i, i + n); if (part.length < n) continue; const g = guess(part.join(' '), cat); if (g && g.score >= 0.85) { const o = m.get(g.food.id); if (!o || o.score < g.score) m.set(g.food.id, g); i += n - 1; break; } } }
  // "Passata di" su una riga e "pomodoro" su quella dopo: non sono anche pomodori freschi.
  if (m.has('passata') || m.has('pelati') || m.has('concentrato')) { m.delete('pomodori'); m.delete('pomodorini'); }
  return [...m.values()].sort((a, b) => b.score - a.score);
}
/** Formato scritto nel nome: "500G", "1,5 L", "3X125G", "X6". */
export function pack(text: string, food?: Pick<Food, 'unit' | 'g'>): { qty: number; unit: Unit } | null {
  const s = norm(text).replace(/(\d)\s+(?=(kg|gr|g|ml|cl|l|lt|pz)\b)/g, '$1'); const f = food ?? { unit: 'g' as Unit, g: 1 };
  const multi = s.match(/(\d{1,2})\s*x\s*(\d+(?:[.,]\d+)?)(kg|gr|g|ml|cl|lt|l)\b/); const one = s.match(/(?:^|\s)(\d+(?:[.,]\d+)?)(kg|gr|g|ml|cl|lt|l|pz)\b/); const x = s.match(/\bx\s?(\d{1,2})\b/) ?? s.match(/\b(\d{1,2})\s?(?:uova|pezzi)\b/);
  const out = (v: number, u: string) => { const q = convert(v, u, f); return q === null ? null : { qty: Math.round(q * 1000) / 1000, unit: f.unit }; };
  if (multi) return out(Number(multi[1]) * num(multi[2]), multi[3]); if (one) return out(num(one[1]), one[2]); if (x && f.unit === 'pz') return { qty: Number(x[1]), unit: 'pz' };
  return null;
}
