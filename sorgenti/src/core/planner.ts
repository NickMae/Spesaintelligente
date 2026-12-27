import type { Catalog } from './catalog';
import type { Diary, Person, PlanMeal, Pref, Price, Stock } from './db';
import type { Habits } from './abitudini';
import { addDays, diff, fmt, parse } from './dates';
import { dishClass, KEEP } from './storage';
import { expiring } from './inventory';
import { blocks, match, pantryUse, proteinOf, starch, taste, usage } from './match';
import { perPortion } from './nutrition';
import { recipeCost, type Typicals } from './prices';
import { proposable, type Meal, type Recipe } from './recipes';

export interface PlanOptions { start: string; days: number; meals: Meal[]; timeWeek: number; timeWeekend: number; budget?: number; seed: number; today: string; /** ora attuale: i pasti di oggi già passati non si propongono */ hour?: number; sides: boolean; leftovers: boolean; /** cucina doppio quando il piatto si conserva, e riusa gli avanzi */ batch?: boolean; /** tutto ciò che scade prima di questa data va usato: si parte */ clear?: string; /** prossima spesa abituale: il fresco va nei giorni subito dopo */ shop?: string }
export interface PlanInput { recipes: Recipe[]; people: Person[]; stock: Stock[]; prefs: Map<string, Pref>; diary: Diary[]; past: PlanMeal[]; prices: Price[]; typical?: Typicals; usual?: Habits; cat: Catalog; fixed: PlanMeal[]; /** cosa si è imparato: preferenza per ricetta e pasti in cui di solito non si cucina */ learn?: { bonus: Map<string, number>; slow: Set<string>; no: Map<string, number> }; /** confezioni iniziate e ferme */ forgot?: Set<string> }
/** Obiettivi di varietà su 14 pasti principali: minimo e massimo per fonte proteica. */
export const VARIETY: Record<string, [number, number]> = { legumi: [3, 5], pesce: [2, 4], 'carne bianca': [1, 3], 'carne rossa': [0, 2], uova: [1, 2], formaggi: [1, 3], salumi: [0, 1], 'verdura e cereali': [1, 5] };
const rng = (seed: number) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
export const mealId = (d: string, m: Meal) => `${d}|${m}`;
export const portionsOf = (people: Person[], eaters: string[]) => Math.round(people.filter((p) => eaters.includes(p.id)).reduce((a, p) => a + p.portion, 0) * 100) / 100 || 1;
/** Chi mangia a quel pasto, ospiti compresi: per gli ospiti contano le allergie indicate. */
export const eatersAt = (people: Person[], m: Pick<PlanMeal, 'eaters' | 'guests'>): Person[] => { const l = people.filter((p) => m.eaters.includes(p.id)); return m.guests?.allergies.length ? [...l, { id: 'ospiti', upd: 0, name: 'Ospiti', diet: 'onnivora', allergies: m.guests.allergies, likes: [], dislikes: [], portion: 0, reminders: [], hue: 0 }] : l; };
/** Porzioni mangiate a quel pasto. Per un ospite si conta una porzione piena. */
export const servings = (people: Person[], m: Pick<PlanMeal, 'eaters' | 'guests'>) => Math.round((portionsOf(people, m.eaters) + (m.guests?.n ?? 0)) * 100) / 100;
/** Porzioni da cucinare: di più quando gli avanzi servono a un altro pasto. */
export const toCook = (people: Person[], m: Pick<PlanMeal, 'eaters' | 'guests' | 'cook'>) => Math.max(m.cook ?? 0, servings(people, m));
const ORDER: Meal[] = ['colazione', 'pranzo', 'spuntino', 'cena'];
/**
 * Genera i pasti liberi in ordine di tempo. Per ogni pasto dà un punteggio a tutte le ricette ammesse e simula il consumo della dispensa,
 * così gli alimenti in scadenza finiscono nei primi giorni e lo stesso ingrediente non viene contato due volte.
 */
export function generate(i: PlanInput, o: PlanOptions): PlanMeal[] {
  // Nel menu automatico entrano solo ricette complete: ingredienti riconosciuti, tempo e porzione plausibili.
  i = { ...i, recipes: i.recipes.filter((r) => (r.ingredients.length > 0 && proposable(r) && (!r.src || r.grade)) || i.fixed.some((m) => m.dishes.includes(r.id)) || i.stock.some((s) => s.recipe === r.id)) };
  const rand = rng(o.seed); const out: PlanMeal[] = []; let stock = i.stock.filter((s) => s.kind !== 'avanzo'); let left = i.stock.filter((s) => s.kind === 'avanzo' && s.recipe && s.qty >= 1).map((s) => ({ ...s }));
  const fixed = new Map(i.fixed.map((m) => [m.id, m])); const byId = new Map(i.recipes.map((r) => [r.id, r])); const prot = new Map(i.recipes.map((r) => [r.id, proteinOf(r, i.cat)])); const kcal = new Map(i.recipes.map((r) => [r.id, perPortion(r, i.cat).v[0] ?? 0]));
  // Ultima volta che un piatto è stato mangiato o messo in menu.
  const last = new Map<string, string>(); const seen = (id: string, d: string) => { if (!last.has(id) || last.get(id)! < d) last.set(id, d); };
  for (const d of i.diary) for (const x of d.items) if (x.recipe) seen(x.recipe, d.date); for (const m of i.past) for (const d of m.dishes) if (m.date < o.start) seen(d, m.date);
  const count: Record<string, number> = {}; const weekStarch: { d: string; s: string }[] = []; const used = new Map<string, string[]>(); let spent = 0;
  const slots = Array.from({ length: o.days }, (_, k) => addDays(o.start, k)).flatMap((date) => ORDER.filter((m) => o.meals.includes(m) || fixed.has(mealId(date, m))).map((meal) => ({ date, meal })));
  const main = slots.filter((s) => s.meal === 'pranzo' || s.meal === 'cena').length; const f = main / 14;
  const commit = (r: Recipe, date: string, portions: number) => { stock = usage(r, portions, stock, i.cat, date, i.people).rows; used.set(r.id, [...(used.get(r.id) ?? []), date]); spent += recipeCost(r, portions, i.prices, i.cat, o.today, i.typical).cents; };
  const note = (r: Recipe, date: string) => { if (r.meals.includes('pranzo') || r.meals.includes('cena')) { const p = prot.get(r.id)!; count[p] = (count[p] ?? 0) + 1; const s = starch(r); if (s) weekStarch.push({ d: date, s }); } };
  for (const m of i.fixed) if (m.leftover && !m.cooked) { const k = left.findIndex((s) => s.recipe === m.leftover); if (k >= 0) left.splice(k, 1); }
  // I pasti bloccati contano per varietà e scorte già prima di scegliere gli altri.
  for (const m of i.fixed) if (!m.out && !m.cooked) for (const d of m.dishes) { const r = byId.get(d); if (r) { note(r, m.date); used.set(r.id, [...(used.get(r.id) ?? []), m.date]); } }
  const booked = new Map<string, { leftover: string; from: string; day: string }>(); let doubles = 0;
  for (const { date, meal } of slots) {
    const id = mealId(date, meal); const keep = fixed.get(id);
    if (keep) { if (!keep.out && !keep.cooked) for (const d of keep.dishes) { const r = byId.get(d); if (r) stock = usage(r, toCook(i.people, keep), stock, i.cat, date, eatersAt(i.people, keep)).rows; } continue; }
    if (date < o.today) continue;
    const held = booked.get(id); if (held) { const r = byId.get(held.leftover)!; used.set(r.id, [...(used.get(r.id) ?? []), date]); note(r, date); out.push({ id, upd: 0, date, meal, dishes: [], leftover: held.leftover, from: held.from, eaters: i.people.map((p) => p.id), why: [`Già cucinato ${held.day}`] }); continue; }
    const eaters = i.people.map((p) => p.id); const portions = portionsOf(i.people, eaters); const isMain = meal === 'pranzo' || meal === 'cena';
    // Avanzi già pronti che bastano per tutti: si consumano per primi, entro la loro scadenza.
    if (o.leftovers && isMain) {
      const a = left.find((s) => s.qty >= portions - 0.25 && (!s.expires || s.expires >= date) && byId.has(s.recipe!) && !i.people.some((p) => blocks(byId.get(s.recipe!)!, p, i.cat).length));
      if (a) { left = left.filter((s) => s !== a); const r = byId.get(a.recipe!)!; note(r, date); used.set(r.id, [...(used.get(r.id) ?? []), date]); out.push({ id, upd: 0, date, meal, dishes: [], leftover: r.id, eaters, why: ['Avanzi già pronti'] }); continue; }
    }
    const wd = parse(date).getDay(); const limit = meal === 'colazione' || meal === 'spuntino' ? 20 : wd === 0 || wd === 6 ? o.timeWeekend : i.learn?.slow.has(`${wd}|${meal}`) ? Math.min(20, o.timeWeek) : o.timeWeek; const slow = isMain && !!i.learn?.slow.has(`${wd}|${meal}`);
    const soon = o.clear && date < o.clear ? expiring(stock, date, Math.max(4, diff(date, o.clear))) : expiring(stock, date, 4); const near = new Set(soon.flatMap((s) => (s.food ? [s.food] : [])));
    const score = (r: Recipe) => {
      const why: string[] = []; const m = match(r, portions, stock, i.cat, date, i.people); let v = (m.pct / 100) * 3; if (m.ready) why.push('Hai già tutto');
      // La dispensa pesa più di ogni altro criterio, dopo allergie e varietà.
      if (stock.length || i.usual?.size) { const u = pantryUse(m, i.cat, near, i.usual); v += stock.length ? Math.max(-1.5, u.score / 22) : (u.score + 100) / 12; if (!u.foods.length && u.usual.length) why.push(`Con ${u.usual.slice(0, 2).map((x) => i.cat.get(x)?.name.toLowerCase()).join(' e ')} che comprate spesso`); if (!m.ready && u.foods.length) why.push(`Con ${u.foods.slice(0, 2).map((x) => i.cat.get(x)?.name.toLowerCase()).join(' e ')} che hai in casa`); }
      for (const s of soon) if (s.food && r.ingredients.some((x) => x.food === s.food)) { v += 2.4 - Math.max(0, diff(date, s.expires!)) * 0.35; why.push(`Usa ${s.name.toLowerCase()} in scadenza`); }
      for (const p of i.people) v += taste(r, p, i.prefs.get(r.id)) / Math.max(1, i.people.length) * 1.4; if (i.prefs.get(r.id)?.fav) { v += 0.8; why.push('Tra i preferiti'); }
      if (slow) why.push('Veloce: di solito qui non cucinate'); v += i.learn?.bonus.get(r.id) ?? 0; if (i.learn?.no.size) for (const x of r.ingredients) v -= (i.learn.no.get(x.food) ?? 0) * 0.6; if (i.forgot?.size) { const x = r.ingredients.find((y) => i.forgot!.has(y.food)); if (x) { v += 1.6; why.push(`Finisce ${i.cat.get(x.food)?.name.toLowerCase()} già iniziato`); } }
      // Il fresco subito dopo la spesa, ciò che si conserva nei giorni lontani.
      if (o.shop && isMain) { const since = diff(o.shop, date); const days = Math.min(9, ...r.ingredients.filter((x) => !x.optional).map((x) => { const f = i.cat.get(x.food); return f?.keep ? KEEP[f.keep]?.fridge ?? 9 : f?.days ?? 9; })); if (since >= 0 && days < since) v -= Math.min(2.5, (since - days) * 0.6); }
      const u = used.get(r.id) ?? []; if (isMain) v -= u.length * 9; else v -= u.length * 0.9 + (u.includes(addDays(date, -1)) ? 1.2 : 0);
      const l = last.get(r.id); if (l && isMain) { const g = diff(l, date); if (g < 21) v -= (21 - g) * 0.22; }
      if (isMain) {
        const p = prot.get(r.id)!; const [lo, hi] = VARIETY[p]; const c = count[p] ?? 0; if (c >= Math.ceil(hi * f)) v -= 4 + (c - hi * f); else if (c < lo * f) { v += 1.6; if (p === 'legumi' || p === 'pesce') why.push(`Varietà: ${p}`); }
        const s = starch(r); if (s) v -= weekStarch.filter((x) => x.s === s && Math.abs(diff(x.d, date)) <= 1).length * 1.5 + weekStarch.filter((x) => x.s === s).length * 0.25;
        const k = kcal.get(r.id)!; if (k && (k < 330 || k > 900)) v -= 0.8; if (meal === 'pranzo' && r.minutes > 45) v -= 0.8;
      }
      if (r.minutes <= limit * 0.6) v += 0.3; if (r.src) v -= 0.15; if (r.guess?.servings) v -= 0.2;
      if (o.budget) { const c = recipeCost(r, portions, i.prices, i.cat, o.today, i.typical); if (c.known && !c.missing.length) { const share = o.budget / slots.length * (isMain ? 1.35 : 0.5); if (c.cents > share) v -= Math.min(4, (c.cents / share - 1) * 2.5); if (spent + c.cents > o.budget) v -= 3; } }
      return { r, v: v + rand() * 1.1, why };
    };
    const ok = (r: Recipe) => !i.prefs.get(r.id)?.hidden && r.minutes <= limit && !i.people.some((p) => blocks(r, p, i.cat).length);
    const pool = i.recipes.filter((r) => r.meals.includes(meal) && (!isMain || ['primo', 'secondo', 'piatto unico'].includes(r.type)) && ok(r)).map(score).sort((a, b) => b.v - a.v);
    if (!pool.length) { out.push({ id, upd: 0, date, meal, dishes: [], eaters, text: '', why: ['Nessuna ricetta adatta con questi limiti'] }); continue; }
    const top = pool[0]; const dishes = [top.r.id]; note(top.r, date); commit(top.r, date, portions);
    // Ai secondi e ai primi leggeri si affianca un contorno che entra nel tempo a disposizione.
    if (o.sides && isMain && top.r.type === 'secondo' && !top.r.ingredients.some((x) => i.cat.get(x.food)?.cat === 'verdura' && x.qty * (i.cat.get(x.food)?.g ?? 1) >= 100 * top.r.servings)) { const side = i.recipes.filter((r) => r.type === 'contorno' && r.minutes <= Math.max(35, limit) && !r.ingredients.some((x) => !x.optional && top.r.ingredients.some((y) => y.food === x.food && i.cat.get(x.food)?.cat === 'verdura')) && ok(r)).map(score).sort((a, b) => b.v - a.v)[0]; if (side) { dishes.push(side.r.id); commit(side.r, date, portions); } }
    // Cucina una volta, mangia due: solo piatti che si conservano per intero, entro il limite della fonte, al massimo due volte a settimana.
    const keepFor = top.r.whole ? KEEP[dishClass(top.r)]?.fridge ?? 0 : 0; let cook: number | undefined;
    if (o.batch && isMain && doubles < 2 && keepFor >= 1) { const next = slots.find((s) => (s.meal === 'pranzo' || s.meal === 'cena') && diff(date, s.date) >= 1 && diff(date, s.date) <= keepFor && (keepFor === 1 || diff(date, s.date) >= 2 || s.meal !== meal) && !fixed.has(mealId(s.date, s.meal)) && !booked.has(mealId(s.date, s.meal))); if (next) { doubles++; cook = portions * 2; commit(top.r, date, portions); booked.set(mealId(next.date, next.meal), { leftover: top.r.id, from: id, day: fmt(date, { weekday: 'long' }) }); top.why.unshift(`Basta anche per ${fmt(next.date, { weekday: 'long' })}`); } }
    out.push({ id, upd: 0, date, meal, dishes, eaters, ...(cook ? { cook } : {}), why: [...new Set(top.why)].slice(0, 3) });
  }
  return out;
}
/** Pasti da oggi in poi non adatti a chi li mangia: capita quando si aggiunge un'allergia a menu già fatto, o si riusa un menu vecchio. */
export function issues(plan: PlanMeal[], recipes: Map<string, Recipe>, people: Person[], cat: Catalog, today: string): { m: PlanMeal; why: string[] }[] {
  return plan.filter((m) => m.date >= today && !m.out && !m.cooked).flatMap((m) => { const eat = eatersAt(people, m); const why = [...m.dishes, ...(m.leftover ? [m.leftover] : [])].flatMap((id) => { const r = recipes.get(id); return r ? eat.flatMap((p) => blocks(r, p, cat).map((b) => `${p.name}, ${r.name}: ${b}`)) : []; }); return why.length && m.seen !== why.join('|') ? [{ m, why }] : []; });
}
/** Testo degli avvisi di un pasto, da ricordare quando qualcuno lo sceglie comunque: se cambiano, l'avviso torna. */
export const accepted = (m: PlanMeal, recipes: Map<string, Recipe>, people: Person[], cat: Catalog) => issues([{ ...m, seen: undefined }], recipes, people, cat, m.date)[0]?.why.join('|');
export const summary = (meals: PlanMeal[], recipes: Map<string, Recipe>, cat: Catalog) => { const c: Record<string, number> = {}; for (const m of meals) if (!m.out && (m.meal === 'pranzo' || m.meal === 'cena')) { const id = m.dishes[0] ?? m.leftover; const r = id ? recipes.get(id) : undefined; if (r) { const p = proteinOf(r, cat); c[p] = (c[p] ?? 0) + 1; } } return c; };
