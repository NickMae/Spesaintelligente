import type { Catalog } from './catalog';
import type { Price, Store } from './db';
import { diff } from './dates';
import type { Recipe } from './recipes';

/** Centesimi per una unità dell'alimento (g, ml o pezzo). */
export const unitCents = (p: Price) => p.cents / p.qty;
/** Prezzo leggibile: al kg, al litro o al pezzo. */
export const perBig = (p: Pick<Price, 'cents' | 'qty' | 'unit'>) => ({ cents: Math.round((p.cents / p.qty) * (p.unit === 'pz' ? 1 : 1000)), unit: p.unit === 'g' ? 'kg' : p.unit === 'ml' ? 'l' : 'pezzo' });
export const active = (p: Price, day: string) => !!p.promo && (!p.from || p.from <= day) && (!p.to || p.to >= day);
export const OLD = 120;
export interface Quote { price: Price; cents: number; promo: boolean; age: number; old: boolean }
/** Miglior prezzo noto in un negozio: offerta valida oggi, altrimenti ultimo prezzo pieno registrato. Mai un prezzo inventato. Lo scontrino è il prezzo più preciso per quel punto vendita. */
export function quote(prices: Price[], food: string, store: string, day: string): Quote | null {
  const l = prices.filter((p) => p.food === food && p.store === store && p.qty > 0 && p.cents > 0);
  const offers = l.filter((p) => active(p, day)).sort((a, b) => unitCents(a) - unitCents(b));
  // Un prezzo scontato che riporta anche il prezzo pieno vale come prezzo pieno quando l'offerta è finita.
  const plain = l.filter((p) => (!p.promo || p.normal) && p.date <= day).map((p) => (p.promo ? { ...p, cents: p.normal!, promo: false } : p)).sort((a, b) => b.date.localeCompare(a.date) || b.upd - a.upd);
  const o = offers[0], n = plain[0]; const p = o && (!n || unitCents(o) <= unitCents(n)) ? o : n; if (!p) return null;
  const age = Math.max(0, diff(p.date, day)); return { price: p, cents: unitCents(p), promo: p === o, age, old: p !== o && age > OLD };
}
/** Prezzo di riferimento per stimare costi: il più recente registrato ovunque. */
export function lastPrice(prices: Price[], food: string, day: string): number | null { const l = prices.filter((p) => p.food === food && p.cents > 0 && p.qty > 0 && p.date <= day && (!p.promo || p.source === 'scontrino')).sort((a, b) => b.date.localeCompare(a.date) || b.upd - a.upd); return l[0] ? unitCents(l[0]) : null; }
/** Prezzo tipico di un alimento nei volantini italiani: mediana della settimana, da Prezzi in Vista. Non è il prezzo di un negozio. */
export interface Typical { cents: number; date: string; url: string; low?: { store: string; cents: number } }
export type Typicals = Map<string, Typical>;
/** Per stimare una spesa: prima i tuoi scontrini recenti, poi il prezzo tipico online, poi la mediana delle offerte in corso. */
export function refPrice(prices: Price[], typical: Typicals | undefined, food: string, day: string): number | null {
  const mine = lastPrice(prices.filter((p) => p.food === food && diff(p.date, day) <= OLD), food, day); if (mine !== null) return mine;
  const t = typical?.get(food); if (t) return t.cents; const o = prices.filter((p) => p.food === food && p.qty > 0 && active(p, day)).map(unitCents).sort((a, b) => a - b); return o.length ? o[Math.floor(o.length / 2)] : lastPrice(prices, food, day);
}
export function recipeCost(r: Recipe, portions: number, prices: Price[], cat: Catalog, day: string, typical?: Typicals) {
  let cents = 0; const missing: string[] = []; let known = 0;
  for (const i of r.ingredients) { if (i.food === 'acqua' || i.food === 'sale' || !i.qty) continue; const u = refPrice(prices, typical, i.food, day); if (u === null) { if (!i.optional) missing.push(cat.get(i.food)?.name ?? i.food); } else { cents += u * i.qty * (portions / r.servings); known++; } }
  missing.push(...(r.extra ?? [])); return { cents: Math.round(cents), missing, known };
}
export interface Need { food: string; name: string; qty: number }
export interface Basket { stores: string[]; goods: number; trip: number; total: number; missing: string[]; /** centesimi stimati col prezzo tipico, dove il negozio non ha un prezzo */ est: number; guessed: string[]; items: { food: string; name: string; store: string; cents: number; promo: boolean; old: boolean }[] }
export interface Plan { single: Basket[]; best: Basket | null; bestSingle: Basket | null; unknown: string[]; saving: number; wins: Record<string, number>; compared: number }
/**
 * Dove conviene comprare. Si confrontano solo i prodotti con almeno un prezzo noto; quelli senza prezzo vengono elencati a parte.
 * Il viaggio costa km (andata e ritorno) per il costo al km, più un valore fisso per ogni tappa scelto dall'utente.
 */
export function optimize(needs: Need[], prices: Price[], stores: Store[], day: string, o: { perKm: number; perStop: number; max: number; typical?: Typicals }): Plan {
  const on = stores.filter((s) => s.on); const Q = new Map<string, Map<string, Quote>>();
  for (const n of needs) { const m = new Map<string, Quote>(); for (const s of on) { const q = quote(prices, n.food, s.id, day); if (q) m.set(s.id, q); } Q.set(n.food, m); }
  const known = needs.filter((n) => Q.get(n.food)!.size), unknown = needs.filter((n) => !Q.get(n.food)!.size).map((n) => n.name);
  const basket = (ids: string[]): Basket => {
    const items: Basket['items'] = [], missing: string[] = [], guessed: string[] = []; let goods = 0, est = 0;
    for (const n of known) { let b: [string, Quote] | null = null; for (const id of ids) { const q = Q.get(n.food)!.get(id); if (q && (!b || q.cents < b[1].cents)) b = [id, q]; } if (!b) { const t = o.typical?.get(n.food); if (t) { const c = Math.round(t.cents * n.qty); est += c; goods += c; guessed.push(n.name); } else missing.push(n.name); continue; } const c = Math.round(b[1].cents * n.qty); goods += c; items.push({ food: n.food, name: n.name, store: b[0], cents: c, promo: b[1].promo, old: b[1].old }); }
    const used = ids.length > 1 ? ids.filter((id) => items.some((i) => i.store === id)) : ids; const trip = Math.round(used.reduce((a, id) => a + on.find((s) => s.id === id)!.km * 2 * o.perKm + o.perStop, 0));
    return { stores: used, goods, trip, total: goods + trip, missing, est, guessed, items };
  };
  const single = on.map((s) => basket([s.id])).filter((b) => b.items.length).sort((a, b) => a.missing.length - b.missing.length || a.total - b.total);
  // Chi ha pochi prezzi veri vincerebbe solo grazie alle stime: serve almeno il 60% dei prezzi del negozio più coperto.
  const enough = Math.max(0, ...single.map((b) => b.items.length)) * 0.6;
  const sets: string[][] = []; const go = (i: number, cur: string[]) => { if (cur.length) sets.push(cur); if (cur.length < o.max) for (let j = i; j < on.length; j++) go(j + 1, [...cur, on[j].id]); }; go(0, []);
  let best: Basket | null = null; if (known.length) for (const s of sets) { const b = basket(s); if (b.missing.length || b.items.length < enough) continue; if (!best || b.total < best.total || (b.total === best.total && b.stores.length < best.stores.length)) best = b; }
  const bestSingle = single.filter((b) => !b.missing.length && b.items.length >= enough).sort((a, b) => a.total - b.total)[0] ?? null;
  const wins: Record<string, number> = {}; for (const n of known) { const e = [...Q.get(n.food)!].sort((a, b) => a[1].cents - b[1].cents)[0]; wins[e[0]] = (wins[e[0]] ?? 0) + 1; }
  return { single, best, bestSingle, unknown, saving: best && bestSingle ? bestSingle.total - best.total : 0, wins, compared: known.length };
}
