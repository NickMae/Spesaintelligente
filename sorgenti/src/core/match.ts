import { isMinor, STAPLES, type Catalog } from './catalog';
import type { Person, Pref, Stock } from './db';
import { allocate, apply, available } from './inventory';
import type { Habits } from './abitudini';
import { SUBS, type Ingredient, type Recipe } from './recipes';

export interface Line { ing: Ingredient; name: string; unit: string; need: number; have: number; state: 'ok' | 'parziale' | 'manca' | 'sostituibile' | 'base' | 'pronto'; sub?: { food: string; name: string; qty: number; note: string }; minor: boolean }
export interface Match { pct: number; lines: Line[]; missing: Line[]; ready: boolean }
export const scale = (r: Recipe, portions: number) => portions / r.servings;
/**
 * Compatibilità con la dispensa. Pesi: ingrediente principale 1, secondario 0,4, facoltativo 0,12, ingrediente di base 0,1.
 * Un sostituto sensato vale 0,9. Sale, olio e spezie si danno per presenti se non sono registrati.
 */
export function match(r: Recipe, portions: number, stock: Stock[], cat: Catalog, day: string): Match {
  const k = scale(r, portions); let sum = 0, tot = 0;
  const base = stock.some((s) => s.kind === 'base' && s.recipe === r.id && s.qty >= portions - 0.01 && (!s.expires || s.expires >= day || s.place === 'freezer'));
  const lines = r.ingredients.map((ing): Line => {
    const f = cat.get(ing.food); const minor = isMinor(f); const need = ing.qty * k; const have = available(stock, ing.food, day);
    const w = STAPLES.has(ing.food) ? 0.1 : ing.optional ? 0.12 : minor ? 0.4 : 1; const l: Line = { ing, name: f?.name ?? ing.food, unit: f?.unit ?? 'g', need, have, state: 'manca', minor };
    let v = 0;
    if (base && ing.ahead === 'base') { l.state = 'pronto'; v = 1; }
    else if (ing.qty === 0 ? have > 0 : have >= need * 0.95) { l.state = 'ok'; v = 1; }
    else if (STAPLES.has(ing.food) && have === 0) { l.state = 'base'; v = 1; }
    else {
      for (const [id, ratio, note] of SUBS[ing.food] ?? []) { const q = need * ratio; if (available(stock, id, day) >= Math.max(q * 0.95, 0.001)) { l.sub = { food: id, name: cat.get(id)?.name ?? id, qty: q, note }; break; } }
      if (l.sub) { l.state = 'sostituibile'; v = 0.9; } else if (have > 0 && need > 0) { l.state = 'parziale'; v = (have / need) * 0.8; }
    }
    sum += v * w; tot += w; return l;
  });
  for (const x of r.extra ?? []) { lines.push({ ing: { food: '', qty: 0, text: x }, name: x, unit: 'g', need: 0, have: 0, state: 'manca', minor: false }); tot += 0.6; }
  const missing = lines.filter((l) => !l.ing.optional && (l.state === 'manca' || l.state === 'parziale'));
  // 100% solo se c'è davvero tutto; mai 100% con un ingrediente indispensabile mancante.
  let pct = tot ? Math.round((sum / tot) * 100) : 0; if (pct === 100 && lines.some((l) => l.state === 'manca' || l.state === 'parziale' || l.state === 'sostituibile')) pct = 99;
  return { pct, lines, missing, ready: !missing.length };
}
/** Cosa togliere dalla dispensa cucinando: usa i preparati, i sostituti scelti e lascia stare ciò che manca. */
export function usage(r: Recipe, portions: number, stock: Stock[], cat: Catalog, day: string, swap = true) {
  const m = match(r, portions, stock, cat, day); let rows = stock; const take: { id: string; qty: number }[] = []; const short: Line[] = [];
  const put = (t: { id: string; qty: number }[]) => { for (const x of t) { const e = take.find((y) => y.id === x.id); if (e) e.qty += x.qty; else take.push({ ...x }); } rows = apply(rows, t); };
  if (m.lines.some((l) => l.state === 'pronto')) { const b = rows.find((s) => s.kind === 'base' && s.recipe === r.id && s.qty >= portions - 0.01); if (b) put([{ id: b.id, qty: Math.min(b.qty, portions) }]); }
  for (const l of m.lines) {
    if (l.state === 'pronto' || !l.need) continue;
    const useSub = swap && l.state === 'sostituibile' && l.sub; const a = allocate(rows, useSub ? l.sub!.food : l.ing.food, useSub ? l.sub!.qty : l.need, day);
    put(a.take); if (a.left > l.need * 0.05 && l.state !== 'base') short.push({ ...l, have: l.need - a.left });
  }
  return { take, rows, short, match: m };
}
/** Quanto una ricetta parte da ciò che c'è in casa. Contano gli alimenti veri, non sale, olio e spezie. */
const PLAIN = new Set(['farina', 'burro', 'zucchero', 'latte', 'pane', 'pangrattato']); // ci sono sempre: non dicono cosa vi piace
export interface Use { foods: string[]; miss: number; score: number; /** ingredienti che comprate spesso */ usual: string[] }
export function pantryUse(m: Match, cat: Catalog, soon: Set<string>, usual?: Habits): Use {
  const real = m.lines.filter((l) => l.ing.food && !STAPLES.has(l.ing.food) && cat.get(l.ing.food)?.cat !== 'spezie' && l.ing.food !== 'acqua');
  const have = [...new Set(real.filter((l) => l.state === 'ok' || l.state === 'pronto' || (l.state === 'parziale' && l.have >= l.need * 0.5)).map((l) => l.ing.food))]; const major = have.filter((f) => !isMinor(cat.get(f)));
  const miss = m.missing.filter((l) => !l.ing.food || !STAPLES.has(l.ing.food)).length; const share = real.length ? have.length / real.length : 0;
  // Le abitudini d'acquisto spostano l'ordine e pesano meno di ciò che c'è già in casa.
  const main = real.filter((l) => !PLAIN.has(l.ing.food));
  const like = [...new Set(main.map((l) => l.ing.food))].filter((f) => (usual?.get(f)?.score ?? 0) >= 0.25); const habit = main.length && usual?.size ? (main.reduce((a, l) => a + (usual.get(l.ing.food)?.score ?? 0), 0) / main.length) * 30 : 0;
  return { usual: like.sort((a, b) => usual!.get(b)!.score - usual!.get(a)!.score), foods: [...have].sort((a, b) => Number(soon.has(b)) - Number(soon.has(a)) || Number(major.includes(b)) - Number(major.includes(a))), miss, score: habit + (have.length ? share * 60 + Math.min(4, major.length) * 9 + have.filter((f) => soon.has(f)).length * 14 - miss * 9 : -100 - miss * 3) };
}
const MEAT = ['carne', 'salumi']; /** Carne che dal reparto non si vede. */
const HIDDEN = new Set(['brodo-carne', 'strutto', 'gelatina']); const PORK = new Set(['lonza', 'salsiccia', 'costine', 'macinato-maiale', 'strutto', 'gelatina']);
/** Motivi per cui una ricetta non va proposta a una persona. Anche un ingrediente facoltativo conta. */
export function blocks(r: Recipe, p: Person, cat: Catalog): string[] {
  const out = new Set<string>();
  if (r.extra?.length && (p.allergies.length || p.diet !== 'onnivora')) out.add('ingredienti da verificare');
  for (const id of new Set(r.ingredients.flatMap((i) => [i.food, ...(i.also ?? [])]))) {
    const f = cat.get(id); if (!f) continue;
    for (const a of f.allergens) if (p.allergies.includes(a)) out.add(`contiene ${a}`);
    if (p.allergies.includes(f.id)) out.add(`contiene ${f.name.toLowerCase()}`);
    const fish = f.allergens.some((a) => ['pesce', 'crostacei', 'molluschi'].includes(a));
    if ((p.diet === 'vegetariana' || p.diet === 'vegana') && (MEAT.includes(f.cat) || HIDDEN.has(f.id) || fish)) out.add(`dieta ${p.diet}`);
    if (p.diet === 'vegana' && (['uova', 'latticini', 'formaggi'].includes(f.cat) && f.id !== 'bevanda-soia' || f.allergens.includes('latte') || f.id === 'miele')) out.add('dieta vegana');
    if ((f.id === 'liquore' || (['vino-bianco', 'vino-rosso', 'birra', 'spumante'].includes(f.id) && ['dolce', 'bevanda', 'salsa'].includes(r.type))) && p.age !== undefined && p.age < 18) out.add('contiene alcol');
    if (p.diet === 'senza carne' && (MEAT.includes(f.cat) || HIDDEN.has(f.id))) out.add('dieta senza carne');
    if (p.diet === 'senza maiale' && (f.cat === 'salumi' || PORK.has(f.id))) out.add('dieta senza maiale');
  }
  if (p.age !== undefined && p.age < 1 && r.ingredients.some((i) => i.food === 'miele' || i.also?.includes('miele'))) out.add('miele sotto l\'anno');
  if (r.rawEgg && p.age !== undefined && (p.age < 5 || p.age > 75)) out.add('uovo poco cotto');
  if (r.raw && p.age !== undefined && (p.age < 5 || p.age > 75)) out.add('pesce o carne crudi');
  return [...out];
}
export function taste(r: Recipe, p: Person, pref?: Pref): number {
  let v = 0; const foods = new Set(r.ingredients.filter((i) => !i.optional).map((i) => i.food));
  for (const d of p.dislikes) if (foods.has(d)) v -= 3;
  for (const l of p.likes) if (foods.has(l)) v += 0.7;
  const s = pref?.stars?.[p.id]; if (s) v += (s - 3) * 1.2;
  return v;
}
export const proteinOf = (r: Recipe, cat: Catalog): string => {
  const w: Record<string, number> = {};
  for (const i of r.ingredients) { const f = cat.get(i.food); if (!f || i.optional) continue; const g = i.qty * f.g; const c = f.allergens.some((a) => ['pesce', 'crostacei', 'molluschi'].includes(a)) && f.cat !== 'condimenti' ? 'pesce' : f.keep === 'pollame' ? 'carne bianca' : f.cat === 'carne' ? 'carne rossa' : ['legumi', 'uova', 'salumi', 'formaggi'].includes(f.cat) ? f.cat : ''; if (c && f.id !== 'parmigiano' && f.id !== 'pecorino' && f.id !== 'acciughe') w[c] = (w[c] ?? 0) + (f.id === 'lenticchie' ? g * 2 : g); }
  const top = Object.entries(w).sort((a, b) => b[1] - a[1])[0]; return top && top[1] >= 100 ? top[0] : 'verdura e cereali';
};
export const starch = (r: Recipe) => r.ingredients.find((i) => ['pasta', 'pasta-integrale', 'pastina', 'riso', 'gnocchi', 'farro', 'orzo', 'couscous', 'polenta', 'base-pizza', 'pasta-sfoglia', 'piadina'].includes(i.food) && !i.optional)?.food ?? '';
