import type { Catalog } from './catalog';
import type { Person, PlanMeal, PrepTask, Stock } from './db';
import { addDays, diff, fmt } from './dates';
import { allocate } from './inventory';
import { KEEP, keepClass, months } from './storage';
import { portionsOf } from './planner';
import type { Recipe } from './recipes';
import { qty as show } from './units';

/** Minuti di lavoro e di cottura senza presenza. Stime dell'app, da adattare alla propria cucina. */
const CUT = (g: number) => Math.max(3, Math.round(g / 100));
const COOK: Record<string, [number, number]> = { riso: [3, 16], farro: [3, 28], orzo: [3, 32], lenticchie: [3, 30], uova: [2, 9] };
const BOX = (n: number, what: string) => `${n} ${n === 1 ? 'contenitore' : 'contenitori'} ${what}`;
export interface Skip { recipe: string; meal: string; reason: string }
/**
 * Dal menu alle preparazioni: raggruppa lo stesso ingrediente usato in più pasti, scarta ciò che scadrebbe prima del pasto,
 * propone il congelatore quando la fonte lo prevede e mette in ordine le attività sfruttando i tempi di cottura.
 */
export function planPrep(meals: PlanMeal[], recipes: Map<string, Recipe>, people: Person[], stock: Stock[], cat: Catalog, day: string, whole: string[] = []): { tasks: PrepTask[]; total: number; work: number; skipped: Skip[] } {
  const raw = new Map<string, PrepTask & { g: number }>(); const skipped: Skip[] = [];
  const near = meals.filter((m) => !m.out && !m.cooked && m.date >= day && diff(day, m.date) <= 7).sort((a, b) => a.date.localeCompare(b.date)); const name = (m: PlanMeal) => `${fmt(m.date, { weekday: 'long' })} a ${m.meal}`;
  for (const m of near) for (const id of m.dishes) {
    const r = recipes.get(id); if (!r) continue; const p = portionsOf(people, m.eaters); const k = p / r.servings; const gap = diff(day, m.date); const where = `${r.name}, ${name(m)}`;
    if (whole.includes(m.id + '|' + id) && r.whole) {
      const c = KEEP[r.whole] ?? KEEP.avanzi; const inFridge = gap <= c.fridge; const freeze = !inFridge && !!r.freezes && !!c.freezer;
      if (!inFridge && !freeze) { skipped.push({ recipe: r.name, meal: m.id, reason: `si conserva ${c.fridge === 1 ? '1 giorno' : c.fridge + ' giorni'}, il pasto è troppo lontano` }); continue; }
      const act = Math.min(r.minutes, Math.round(r.minutes * 0.45) + 5);
      raw.set('intero|' + m.id + id, { id: 'intero|' + m.id + '|' + id, kind: 'intero', title: `Prepara ${r.name}`, recipe: id, qty: p, unit: 'porz', active: act, passive: r.minutes - act, order: 0, start: 0, box: BOX(Math.max(1, Math.ceil(p / 2)), 'con coperchio, meglio se bassi'), keep: r.whole, until: freeze ? months(day, c.freezer!) : addDays(day, c.fridge), ...(freeze ? { freeze } : {}), meals: [where], uses: r.ingredients.filter((i) => i.food !== 'acqua').map((i) => ({ food: i.food, qty: i.qty * k })), g: 0 }); continue;
    }
    const base = r.ingredients.filter((i) => i.ahead === 'base');
    if (base.length && !stock.some((s) => s.kind === 'base' && s.recipe === id && s.qty >= p - 0.01)) {
      const c = KEEP.zuppa; const freeze = gap > c.fridge; const long = r.id === 'pasta-ragu'; const key = 'base|' + id; const e = raw.get(key);
      if (e) { e.qty += p; e.meals.push(where); e.uses = e.uses.map((u) => ({ food: u.food, qty: u.qty + (base.find((b) => b.food === u.food)?.qty ?? 0) * k })); if (freeze) { e.freeze = true; e.until = months(day, c.freezer!); } }
      else raw.set(key, { id: key, kind: 'base', title: `Prepara il sugo per ${r.name}`, recipe: id, qty: p, unit: 'porz', active: long ? 20 : 6, passive: long ? 70 : 15, order: 0, start: 0, box: BOX(1, 'da sugo'), keep: 'zuppa', until: freeze ? months(day, c.freezer!) : addDays(day, c.fridge), ...(freeze ? { freeze } : {}), meals: [where], uses: base.map((b) => ({ food: b.food, qty: b.qty * k })), g: 0 });
    }
    for (const i of r.ingredients) {
      if (i.ahead !== 'taglio' && i.ahead !== 'cotto') continue; const f = cat.get(i.food)!; const ck = keepClass(f, i.ahead)!; const c = KEEP[ck]; const need = i.qty * k; const freeze = gap > c.fridge && i.ahead === 'cotto' && !!c.freezer;
      if (gap > c.fridge && !freeze) { skipped.push({ recipe: r.name, meal: m.id, reason: `${f.name}: meglio prepararli entro ${c.fridge === 1 ? '1 giorno' : c.fridge + ' giorni'} dal pasto` }); continue; }
      const key = `${i.ahead}|${i.food}|${freeze}`; const e = raw.get(key);
      if (e) { e.qty += need; e.uses[0].qty += need; if (!e.meals.includes(where)) e.meals.push(where); }
      else raw.set(key, { id: key, kind: i.ahead, title: i.ahead === 'taglio' ? (ck === 'taglio' ? `Lava e taglia ${f.name.toLowerCase()}` : `Taglia ${f.name.toLowerCase()}`) : `Cuoci ${f.name.toLowerCase()}`, food: i.food, qty: need, unit: f.unit, active: 0, passive: 0, order: 0, start: 0, box: '', keep: ck, until: freeze ? months(day, c.freezer!) : addDays(day, c.fridge), ...(freeze ? { freeze } : {}), meals: [where], uses: [{ food: i.food, qty: need }], g: f.g });
    }
  }
  const tasks: PrepTask[] = [...raw.values()].map(({ g, ...t }) => {
    if (t.kind === 'taglio') return { ...t, active: CUT(t.qty * g), box: BOX(t.meals.length, 'con carta assorbente') };
    if (t.kind === 'cotto') { const [a, p] = COOK[t.food!] ?? [3, 25]; return { ...t, active: a, passive: p, box: BOX(Math.max(1, t.meals.length), 'con coperchio, meglio se bassi') }; }
    return t;
  });
  if (tasks.some((t) => t.kind !== 'taglio')) tasks.push({ id: 'porziona', kind: 'porziona', title: 'Raffredda, dividi nei contenitori e scrivi la data', qty: 0, unit: 'porz', active: 8, passive: 0, order: 99, start: 0, box: '', keep: 'avanzi', until: addDays(day, 3), meals: [], uses: [] });
  return { ...schedule(tasks), skipped };
}
/**
 * Una sola persona ai fornelli: un lavoro attivo alla volta, cotture in parallelo su tre postazioni.
 * Prima le verdure, poi carne e pesce crudi (così il tagliere delle verdure resta pulito); le cotture lunghe partono presto.
 */
export function schedule(list: PrepTask[]): { tasks: PrepTask[]; total: number; work: number } {
  const meat = (t: PrepTask) => (t.kind === 'taglio' && ['pollame', 'macinata', 'carne', 'pesce'].includes(t.keep) ? 1 : 0); const last = list.filter((t) => t.kind === 'porziona'); const rest = list.filter((t) => t.kind !== 'porziona');
  const long = rest.filter((t) => t.passive >= 15).sort((a, b) => b.passive - a.passive), quick = rest.filter((t) => t.passive < 15).sort((a, b) => meat(a) - meat(b) || b.active - a.active);
  let now = 0; const burners = [0, 0, 0]; let end = 0; const out: PrepTask[] = [];
  const run = (t: PrepTask) => { if (t.passive) { const b = burners.indexOf(Math.min(...burners)); now = Math.max(now, burners[b] - t.active); out.push({ ...t, start: now }); now += t.active; burners[b] = now + t.passive; end = Math.max(end, burners[b]); } else { out.push({ ...t, start: now }); now += t.active; } end = Math.max(end, now); };
  for (const t of [...long, ...quick]) run(t); for (const t of last) { now = Math.max(now, end); run(t); }
  return { tasks: out.map((t, i) => ({ ...t, order: i + 1 })), total: end, work: list.reduce((a, t) => a + t.active, 0) };
}
/** Materie prime mancanti per una attività. */
export const lacking = (t: PrepTask, stock: Stock[], cat: Catalog, day: string) => t.uses.map((u) => ({ ...u, left: allocate(stock.filter((s) => s.kind === 'crudo'), u.food, u.qty, day).left })).filter((u) => u.left > u.qty * 0.05 && !['sale', 'pepe', 'olio', 'acqua'].includes(u.food) && cat.get(u.food)?.cat !== 'spezie').map((u) => `${cat.get(u.food)?.name ?? u.food} (${show(u.left, cat.get(u.food)?.unit ?? 'g')})`);
