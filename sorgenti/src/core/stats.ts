import type { Data } from './data';
import type { AnyUnit } from './units';
import { perBig } from './prices';
export interface Month { m: string; cents: number }
/** Nei giorni con uno scontrino conta solo lo scontrino, così gli acquisti confermati dalla lista non si sommano due volte. */
export function spending(d: Data): { months: Month[]; byStore: { store: string; cents: number; n: number }[] } {
  const m = new Map<string, number>(), s = new Map<string, { cents: number; n: number }>(); const days = new Set(d.receipts.map((r) => r.date));
  for (const r of d.receipts) { m.set(r.date.slice(0, 7), (m.get(r.date.slice(0, 7)) ?? 0) + r.total); const o = s.get(r.store) ?? { cents: 0, n: 0 }; s.set(r.store, { cents: o.cents + r.total, n: o.n + 1 }); }
  for (const x of d.moves) if (x.kind === 'carico' && x.cents && !days.has(x.date)) m.set(x.date.slice(0, 7), (m.get(x.date.slice(0, 7)) ?? 0) + x.cents);
  return { months: [...m].map(([k, cents]) => ({ m: k, cents })).sort((a, b) => a.m.localeCompare(b.m)), byStore: [...s].map(([store, o]) => ({ store, ...o })).sort((a, b) => b.cents - a.cents) };
}
export const history = (d: Data, food: string) => d.prices.filter((p) => p.food === food && p.source !== 'volantino' && p.qty > 0).sort((a, b) => a.date.localeCompare(b.date)).map((p) => ({ d: p.date, v: perBig(p).cents, store: p.store, unit: perBig(p).unit }));
export function frequent(d: Data) { const m = new Map<string, { name: string; n: number }>(); for (const x of d.moves) if (x.kind === 'carico' && x.food && x.reason !== 'Avanzi') { const o = m.get(x.food) ?? { name: x.name, n: 0 }; o.n++; m.set(x.food, o); } return [...m].map(([food, o]) => ({ food, ...o })).sort((a, b) => b.n - a.n); }
export function wasted(d: Data, from: string) { const l = d.moves.filter((x) => x.kind === 'buttato' && x.date >= from); const m = new Map<string, { name: string; n: number; qty: number; unit: AnyUnit; cents: number; unknown: boolean }>(); for (const x of l) { const k = (x.food ?? x.name) + x.unit; const o = m.get(k) ?? { name: x.name, n: 0, qty: 0, unit: x.unit, cents: 0, unknown: false }; o.n++; o.qty += x.qty; if (x.cents) o.cents += x.cents; else o.unknown = true; m.set(k, o); } return { list: [...m.values()].sort((a, b) => b.cents - a.cents || b.n - a.n), cents: l.reduce((a, x) => a + (x.cents ?? 0), 0), expired: l.filter((x) => x.reason === 'Scaduto').length, count: l.length }; }
/** Quanto si è seguito il menu: pasti registrati in cui almeno un piatto previsto è stato mangiato. */
export function adherence(d: Data, from: string, to: string) { let kept = 0, changed = 0, none = 0; for (const m of d.plan) { if (m.date < from || m.date > to || m.out || !(m.dishes.length || m.leftover)) continue; const e = d.diary.filter((x) => x.date === m.date && x.meal === m.meal); if (!e.length) none++; else if (e.some((x) => x.items.some((i) => i.recipe && (m.dishes.includes(i.recipe) || m.leftover === i.recipe)))) kept++; else changed++; } return { kept, changed, none }; }
export function advice(d: Data, today: string): string[] {
  const out: string[] = []; const w = wasted(d, today.slice(0, 7) + '-01'); const top = w.list.find((x) => x.n >= 2); if (top) out.push(`Questo mese hai buttato ${top.name.toLowerCase()} ${top.n} volte: comprane meno o congelane una parte subito.`);
  for (const f of frequent(d).slice(0, 25)) { const by = new Map<string, number>(); for (const h of history(d, f.food)) by.set(h.store, h.v); if (by.size >= 2) { const s = [...by].sort((a, b) => a[1] - b[1]); const lo = s[0], hi = s.at(-1)!; if (hi[1] > lo[1] * 1.15) out.push(`${f.name}: agli ultimi prezzi pagati ${name(d, lo[0])} costa il ${Math.round((1 - lo[1] / hi[1]) * 100)}% in meno di ${name(d, hi[0])}.`); } if (out.length >= 4) break; }
  return out;
}
export const name = (d: Data, id: string) => d.stores.find((s) => s.id === id)?.name ?? 'negozio eliminato';
