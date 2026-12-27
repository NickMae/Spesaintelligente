import { NUTR, type Catalog, type Vec } from './catalog';
import type { Diary, DiaryItem, Person, PlanMeal } from './db';
import type { Recipe } from './recipes';

export const zero = (): Vec => NUTR.map(() => 0);
export interface Total { v: Vec; /** nomi senza alcun valore */ missing: string[]; /** almeno un dato assente o assimilato */ est: boolean; /** per nutriente, true se manca un dato */ gaps: boolean[] }
export const empty = (): Total => ({ v: zero(), missing: [], est: false, gaps: NUTR.map(() => false) });
export function addFood(t: Total, cat: Catalog, food: string, qty: number) {
  const f = cat.get(food); if (!f || food === 'acqua') return;
  if (!f.nutr) { t.missing.push(f.name); t.est = true; t.gaps = t.gaps.map(() => true); return; }
  const g = (qty * f.g) / 100; if (f.approx) t.est = true;
  f.nutr.forEach((x, i) => { if (x === null || x === undefined) t.gaps[i] = true; else t.v[i] = (t.v[i] ?? 0) + x * g; });
}
/** Valori di una porzione, calcolati dagli ingredienti a crudo. Gli ingredienti facoltativi sono compresi. */
export function perPortion(r: Recipe, cat: Catalog): Total { const t = empty(); if (!r.ingredients.length) { t.missing.push('gli ingredienti'); t.est = true; t.gaps = t.gaps.map(() => true); } for (const i of r.ingredients) { if (i.qty) addFood(t, cat, i.food, i.qty / r.servings); else if (cat.get(i.food)?.cat !== 'spezie' && i.food !== 'acqua') { t.est = true; t.gaps = t.gaps.map(() => true); } } for (const x of r.extra ?? []) { t.missing.push(x); t.est = true; t.gaps = t.gaps.map(() => true); } return t; }
export const sum = (list: { nutr: Vec | null; est?: boolean; name?: string }[]): Total => { const t = empty(); for (const x of list) { if (!x.nutr) { t.est = true; if (x.name) t.missing.push(x.name); t.gaps = t.gaps.map(() => true); continue; } if (x.est) t.est = true; x.nutr.forEach((n, i) => { if (n === null) t.gaps[i] = true; else t.v[i] = (t.v[i] ?? 0) + n; }); } return t; };
const snap = (t: Total): Vec => t.v.map((x, i) => (t.gaps[i] && !x ? null : Math.round((x ?? 0) * 100) / 100));
export const recipeItem = (r: Recipe, portions: number, cat: Catalog): DiaryItem => { const t = perPortion(r, cat); const v = snap(t); return { recipe: r.id, name: r.name, qty: portions, unit: 'porz', nutr: v.map((x) => (x === null ? null : Math.round(x * portions * 100) / 100)), est: t.est || t.gaps.some(Boolean) }; };
export const foodItem = (id: string, qty: number, cat: Catalog): DiaryItem => { const f = cat.get(id)!; const t = empty(); addFood(t, cat, id, qty); return { food: id, name: f.name, qty, unit: f.unit, nutr: f.nutr ? snap(t) : null, est: f.approx || !f.nutr }; };
/** Assunzioni di riferimento per un adulto medio, Regolamento UE 1169/2011, allegato XIII. */
export const REF: (number | null)[] = [2000, 50, 260, 70, null, 90, 20, 6, 800, 14, 2000, 80, 5, 2.5, 200];
/** Obiettivo giornaliero. Sotto i 18 anni l'app non calcola nulla: decide chi segue il bambino. */
export function target(p: Person): { v: (number | null)[]; how: string } {
  if (p.age !== undefined && p.age < 18) return { v: REF.map((_, i) => (i === 0 ? p.goals?.kcal ?? null : i === 1 ? p.goals?.prot ?? null : null)), how: p.goals?.kcal ? 'Obiettivo scritto da te' : 'Per i minori l\'app non calcola obiettivi: chiedi al pediatra' };
  const v = [...REF]; let how = 'Assunzioni di riferimento UE per un adulto medio';
  if (p.goals?.kcal) { v[0] = p.goals.kcal; how = 'Obiettivo scritto da te'; }
  else if (p.height && p.weight && p.age && p.sex) { v[0] = Math.round((10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161)) * (p.activity ?? 1.5) / 10) * 10; how = 'Stima del fabbisogno con la formula di Mifflin-St Jeor'; }
  if (p.goals?.prot) v[1] = p.goals.prot;
  return { v, how };
}
export const plannedFor = (m: PlanMeal, p: Person, recipes: Map<string, Recipe>, cat: Catalog): DiaryItem[] => (m.out || !m.eaters.includes(p.id) ? [] : [...m.dishes, ...(m.leftover ? [m.leftover] : [])].map((d) => recipes.get(d)).filter((r): r is Recipe => !!r).map((r) => recipeItem(r, p.portion, cat)));
export const between = (d: Diary[], person: string, a: string, b: string) => d.filter((x) => x.person === person && x.date >= a && x.date <= b);
