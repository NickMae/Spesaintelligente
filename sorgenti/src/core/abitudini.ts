import { STAPLES, type Catalog } from './catalog';
import type { Receipt } from './db';
import { diff } from './dates';

/** Quanto spesso un alimento entra in casa, dagli scontrini. 1 = il più comprato. Gli acquisti recenti contano di più. */
export interface Habit { score: number; times: number; last: string; every?: number }
export type Habits = Map<string, Habit>;
export function habits(receipts: Receipt[], cat: Catalog, today: string): Habits {
  const seen = new Map<string, string[]>(); for (const r of receipts) for (const f of new Set(r.lines.filter((l) => l.food && !l.skip && cat.has(l.food)).map((l) => l.food!))) seen.set(f, [...(seen.get(f) ?? []), r.date]);
  const w = (d: string) => Math.pow(0.5, Math.max(0, diff(d, today)) / 180); const raw = [...seen].map(([f, D]) => { const s = [...new Set(D)].sort(); return { f, v: s.reduce((a, d) => a + w(d), 0), s }; }); const max = Math.max(0, ...raw.map((x) => x.v)); const few = receipts.length < 3 ? 0.6 : 1;
  return new Map(raw.map(({ f, v, s }) => [f, { score: (v / max) * few, times: s.length, last: s.at(-1)!, ...(s.length >= 3 ? { every: Math.max(1, Math.round(diff(s[0], s.at(-1)!) / (s.length - 1))) } : {}) }]));
}
/** Alimenti di solito in casa che ora mancano: quando è passato il loro intervallo abituale, conviene ricomprarli. */
export function due(h: Habits, have: Set<string>, today: string): { food: string; h: Habit }[] { return [...h].filter(([f, x]) => !have.has(f) && !STAPLES.has(f) && x.times >= 2 && diff(x.last, today) >= (x.every ?? 21) * 0.8 && diff(x.last, today) < 120).sort((a, b) => b[1].score - a[1].score).map(([food, x]) => ({ food, h: x })); }
