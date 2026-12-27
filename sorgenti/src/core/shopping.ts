import { STAPLES, type Catalog } from './catalog';
import type { FoodRule, Move, Person, PlanMeal, ShopItem, Stock } from './db';
import { addDays, diff } from './dates';
import { allocate, apply, available } from './inventory';
import { hasBase, usage } from './match';
import { eatersAt, toCook } from './planner';
import type { Recipe } from './recipes';

export interface Demand { food: string; need: number; have: number; buy: number; why: string[]; /** serve, ma la ricetta non dice quanto */ some?: boolean; first?: string }
/** Fabbisogno del menu meno le scorte, pasto per pasto: una scorta scaduta prima del pasto non conta. */
export function demand(meals: PlanMeal[], recipes: Map<string, Recipe>, people: Person[], stock: Stock[], cat: Catalog, today: string): Demand[] {
  const m = new Map<string, Demand>(); let rows = stock;
  const d = (food: string) => { let x = m.get(food); if (!x) m.set(food, (x = { food, need: 0, have: 0, buy: 0, why: [] })); return x; };
  for (const meal of [...meals].filter((x) => !x.out && !x.cooked && x.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.meal.localeCompare(b.meal))) for (const id of meal.dishes) {
    const r = recipes.get(id); if (!r) continue; const portions = toCook(people, meal); const base = r.ingredients.some((i) => i.ahead === 'base') && !!hasBase(r, rows, portions, meal.date);
    if (base) { rows = usage(r, portions, rows, cat, meal.date, eatersAt(people, meal), false).rows; }
    for (const i of r.ingredients) {
      if (i.food === 'acqua' || (base && i.ahead === 'base')) continue;
      const need = (i.qty * portions) / r.servings; const x = d(i.food); x.need += need; x.first ??= meal.date; if (!x.why.includes(r.name)) x.why.push(r.name); if (!i.qty) { if (!i.optional && !available(rows, i.food, meal.date)) x.some = true; continue; }
      if (base) continue;
      const a = allocate(rows, i.food, need, meal.date); rows = apply(rows, a.take); x.have += need - a.left; x.buy += a.left;
    }
    if (base) for (const i of r.ingredients) { if (i.food === 'acqua' || i.ahead === 'base') continue; const x = d(i.food); const need = (i.qty * portions) / r.servings; const had = Math.min(need, available(stock, i.food, meal.date)); x.have += had; x.buy += need - had; }
  }
  return [...m.values()];
}
/** Prodotti da ricomprare: sotto la scorta minima o ad acquisto periodico. */
export function restock(rules: FoodRule[], stock: Stock[], moves: Move[], today: string): { food: string; buy: number; why: string }[] {
  const out: { food: string; buy: number; why: string }[] = [];
  for (const r of rules) {
    const have = available(stock, r.id, today);
    if (r.min && have < r.min) out.push({ food: r.id, buy: r.min - have, why: 'Sotto la scorta minima' });
    else if (r.every && r.everyQty) { const l = moves.filter((m) => m.food === r.id && m.kind === 'carico').map((m) => m.date).sort().at(-1); if (!l || diff(l, today) >= r.every) out.push({ food: r.id, buy: r.everyQty, why: `Acquisto ogni ${r.every} giorni` }); }
  }
  return out;
}
/** Unisce il calcolo alla lista esistente: righe manuali, quantità corrette a mano ed esclusioni restano come le ha lasciate l'utente. */
export function build(dem: Demand[], re: ReturnType<typeof restock>, old: ShopItem[], cat: Catalog): { rows: ShopItem[]; drop: string[] } {
  const prev = new Map(old.map((o) => [o.id, o])); const want = new Map<string, ShopItem>();
  const r = (v: number, u: string) => (u === 'pz' ? Math.ceil(v * 2 - 1e-6) / 2 : Math.ceil(v - 1e-6));
  for (const d of dem) { const f = cat.get(d.food); if (!f || (d.buy <= 1e-6 && !d.some)) continue; const staple = STAPLES.has(d.food) || d.buy <= 1e-6; want.set('m|' + d.food, { id: 'm|' + d.food, upd: 0, food: d.food, name: f.name, unit: f.unit, need: r(d.need, f.unit), have: Math.round(d.have * 10) / 10, buy: r(d.buy, f.unit), why: d.why.slice(0, 3).join(', '), ...(d.first ? { first: d.first } : {}), ...(staple ? { staple } : {}) }); }
  for (const x of re) { const f = cat.get(x.food); if (!f) continue; const k = 'm|' + x.food; const w = want.get(k); if (w) { w.buy = r(w.buy + x.buy, f.unit); w.why = `${w.why}. ${x.why}`; } else want.set(k, { id: k, upd: 0, food: x.food, name: f.name, unit: f.unit, need: r(x.buy, f.unit), have: 0, buy: r(x.buy, f.unit), why: x.why }); }
  const rows: ShopItem[] = []; for (const [k, w] of want) { const o = prev.get(k); rows.push(o ? { ...w, ...(o.edited ? { buy: o.buy, edited: true } : {}), ...(o.removed ? { removed: true } : {}), ...(o.done ? { done: true } : {}) } : w); }
  return { rows, drop: old.filter((o) => !o.manual && !want.has(o.id)).map((o) => o.id) };
}
export const open = (l: ShopItem[]) => l.filter((x) => !x.removed && !x.staple);
export const horizon = (start: string) => addDays(start, 6);
