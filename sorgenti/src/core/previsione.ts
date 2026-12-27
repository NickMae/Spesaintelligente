import { STAPLES, type Catalog } from './catalog';
import type { Move, Receipt, Stock } from './db';
import { addDays, diff, parse } from './dates';

/** Acquisti di ogni alimento: scontrini, più ciò che è stato segnato a mano e non compare in uno scontrino vicino. Quantità 0 = non letta. */
export interface Buy { date: string; qty: number }
export type Buys = Map<string, Buy[]>;
export function purchases(receipts: Receipt[], moves: Move[], cat: Catalog, today: string): Buys {
  const m = new Map<string, Map<string, { q: number; ok: boolean }>>(); const put = (f: string, date: string, q: number) => { if (date > today || !cat.has(f)) return; let x = m.get(f); if (!x) m.set(f, (x = new Map())); const o = x.get(date); x.set(date, { q: (o?.q ?? 0) + q, ok: (o?.ok ?? true) && q > 0 }); };
  for (const r of receipts) for (const l of r.lines) if (l.food && !l.skip) put(l.food, r.date, l.qty); const seen = new Map([...m].map(([f, x]) => [f, [...x.keys()]]));
  for (const v of moves) if (v.kind === 'carico' && v.food && (v.reason === 'Acquisto' || v.reason === 'Aggiunto a mano') && !(seen.get(v.food) ?? []).some((d) => Math.abs(diff(d, v.date)) <= 3)) put(v.food, v.date, v.qty);
  return new Map([...m].map(([f, x]) => [f, [...x].map(([date, o]) => ({ date, qty: o.ok ? o.q : 0 })).sort((a, b) => a.date.localeCompare(b.date))]));
}
const gaps = (l: Buy[]) => l.slice(1).map((b, i) => diff(l[i].date, b.date)); const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Riferimento da battere: la media dei giorni tra un acquisto e il successivo. */
export const average = (l: Buy[]) => mean(gaps(l));
/** Prova di miglioramento: gli intervalli recenti pesano di più e, se le quantità sono note, una scorta doppia dura di più. */
export function weighted(l: Buy[]): number {
  const g = gaps(l); const w = g.map((_, i) => Math.pow(0.7, g.length - 1 - i)); const base = g.reduce((a, x, i) => a + x * w[i], 0) / w.reduce((a, b) => a + b, 0); const q = l.slice(0, -1).map((b) => b.qty), last = l.at(-1)!.qty; if (!last || q.some((x) => !x)) return base; return base * Math.min(2, Math.max(0.5, last / mean(q)));
}
export interface Test { n: number; foods: number; /** errore medio in giorni */ mine: number; plain: number; use: 'pesata' | 'media'; /** pochi casi: il confronto non dice ancora niente */ few: boolean }
export const ENOUGH = 12;
/** Verifica sugli acquisti passati: per ognuno si prevede il successivo usando solo ciò che si sapeva allora. Il metodo nuovo si usa solo se sbaglia meno della media. */
export function backtest(b: Buys): Test {
  let n = 0, foods = 0, mine = 0, plain = 0; for (const l of b.values()) { if (l.length < 4) continue; foods++; for (let k = 3; k < l.length; k++) { const past = l.slice(0, k), real = diff(l[k - 1].date, l[k].date); n++; mine += Math.abs(weighted(past) - real); plain += Math.abs(average(past) - real); } }
  mine = n ? mine / n : 0; plain = n ? plain / n : 0; return { n, foods, mine, plain, use: n >= ENOUGH && mine < plain ? 'pesata' : 'media', few: n < ENOUGH };
}
export type Sure = 'alta' | 'media' | 'bassa';
export interface End { food: string; last: string; /** giorni tra due acquisti secondo il metodo scelto */ every: number; date: string; sure: Sure; /** acquisti osservati */ times: number }
/** Quando finirà, di solito, un prodotto abituale. null = "non lo so ancora": servono almeno tre acquisti in giorni diversi. */
export function ends(food: string, b: Buys, use: Test['use']): End | null {
  const l = b.get(food); if (!l || l.length < 3 || STAPLES.has(food)) return null; const g = gaps(l), m = mean(g), cv = m ? Math.sqrt(mean(g.map((x) => (x - m) ** 2))) / m : 9; const every = Math.max(1, Math.round(use === 'pesata' ? weighted(l) : m)); const last = l.at(-1)!.date;
  return { food, last, every, date: addDays(last, every), times: l.length, sure: g.length >= 5 && cv <= 0.3 ? 'alta' : g.length >= 3 && cv <= 0.6 ? 'media' : 'bassa' };
}
/** Probabilità che ce ne sia ancora, contando quante volte in passato l'acquisto è durato almeno così. null se mancano dati. */
export function left(food: string, b: Buys, today: string): number | null { const l = b.get(food); if (!l || l.length < 3) return null; const g = gaps(l), e = diff(l.at(-1)!.date, today); return (g.filter((x) => x > e).length + 0.5) / (g.length + 1); }
/** Giorno abituale della spesa, dagli ultimi tre mesi. */
export function shopDay(receipts: Receipt[], today: string): { dow: number; share: number; n: number; next: string } | null {
  const days = [...new Set(receipts.filter((r) => r.date <= today && diff(r.date, today) <= 90).map((r) => r.date))]; if (days.length < 4) return null; const c = Array(7).fill(0); for (const d of days) c[parse(d).getDay()]++; const dow = c.indexOf(Math.max(...c)), share = c[dow] / days.length; if (share < 0.4) return null; const k = (dow - parse(today).getDay() + 7) % 7; const done = k === 0 && days.includes(today); return { dow, share, n: days.length, next: addDays(today, done ? 7 : k) };
}
/** Consumo medio al giorno, solo se tutte le quantità lette sono note. */
export function rate(food: string, b: Buys): number | null { const l = (b.get(food) ?? []).slice(-8); if (l.length < 3 || l.slice(0, -1).some((x) => !x.qty)) return null; const days = diff(l[0].date, l.at(-1)!.date); return days ? l.slice(0, -1).reduce((a, x) => a + x.qty, 0) / days : null; }
/** Confezioni aperte o iniziate e ferme da almeno due settimane. */
export function forgotten(stock: Stock[], moves: Move[], today: string): Stock[] {
  const last = new Map<string, string>(); for (const m of moves) if (m.lot && m.kind === 'consumo' && m.date > (last.get(m.lot) ?? '')) last.set(m.lot, m.date);
  return stock.filter((s) => s.food && s.kind === 'crudo' && s.place !== 'freezer' && !STAPLES.has(s.food) && (s.opened || (!s.rough && last.has(s.id) && s.qty < s.full * 0.95)) && diff([s.opened ?? '', last.get(s.id) ?? ''].sort().at(-1)!, today) >= 14).sort((a, b) => (last.get(a.id) ?? a.opened ?? '').localeCompare(last.get(b.id) ?? b.opened ?? ''));
}
