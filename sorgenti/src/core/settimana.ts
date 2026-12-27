import type { Data } from './data';
import type { AppDB, Pref, PlanMeal, Prep, PrepTask, ShopItem } from './db';
import { uid } from './db';
import { addDays, diff, parse } from './dates';
import { STAPLES } from './catalog';
import { KEEP, keepClass } from './storage';
import { canSwap } from './allergie';
import { available, expiring, take } from './inventory';
import { blocks, usage } from './match';
import { eatersAt, mealId, toCook } from './planner';
import { planPrep } from './prep';
import { dislikes, tonight, type Tonight } from './proposte';
import { shopDay } from './previsione';
import { SUBS, type Meal, type Recipe } from './recipes';
import { build as buildShop, demand, restock } from './shopping';
import { del, put, tx } from './store';

const main = (m: PlanMeal) => m.meal === 'pranzo' || m.meal === 'cena';
/** Cosa si impara dai mesi passati. Un pasto non registrato non insegna nulla: può essere solo una dimenticanza. */
export function learn(d: Pick<Data, 'plan' | 'diary' | 'prefs' | 'recipes'> & Partial<Data>, today: string): { bonus: Map<string, number>; slow: Set<string>; no: Map<string, number> } {
  const bonus = new Map<string, number>(); const add = (id: string, n: number) => bonus.set(id, Math.max(-3, Math.min(1.5, (bonus.get(id) ?? 0) + n))); const slot = new Map<string, { n: number; no: number }>();
  for (const m of d.plan) { if (m.date >= today || diff(m.date, today) > 120 || m.trip) continue; const ate = new Set(d.diary.filter((x) => x.date === m.date && x.meal === m.meal).flatMap((x) => x.items.map((i) => i.recipe))); for (const id of m.dishes) { if (m.cooked || ate.has(id)) add(id, 0.4); else if (ate.size) add(id, -0.7); } if (main(m)) { const k = `${parse(m.date).getDay()}|${m.meal}`, s = slot.get(k) ?? { n: 0, no: 0 }; if (m.cooked || ate.size || m.skip || m.out) { s.n++; if (m.skip || m.out) s.no++; } slot.set(k, s); } }
  for (const [id, p] of d.prefs) { if (p.swap) add(id, -0.5 * p.swap); if (p.no?.length) add(id, -1.2 * p.no.length); } return { bonus, slow: new Set([...slot].filter(([, s]) => s.n >= 4 && s.no / s.n >= 0.6).map(([k]) => k)), no: dislikes(d as Data) };
}
/** Un piatto del menu cambiato a mano: la prossima volta si propone meno. */
export const swapped = async (db: AppDB, d: Data, id: string | undefined) => { if (!id) return; const p = d.prefs.get(id); await put<Pref>(db, 'prefs', { id, ...p, swap: (p?.swap ?? 0) + 1 }); };

export interface Proposal { meals: PlanMeal[]; drop: string[]; shop: ShopItem[]; prep: { date: string; tasks: PrepTask[]; total: number } | null; /** pasti già decisi, lasciati come sono */ kept: PlanMeal[] }
/** Tutto ciò che discende da un menu: cosa comprare e cosa preparare. Non scrive nulla. */
export function around(d: Data, meals: PlanMeal[], drop: string[], start: string, today: string): Proposal {
  const end = addDays(start, 6); const plan = [...d.plan.filter((m) => !drop.includes(m.id) && !meals.some((x) => x.id === m.id)), ...meals]; const kept = plan.filter((m) => m.date >= start && m.date <= end && !meals.includes(m));
  const { rows } = buildShop(demand(plan.filter((m) => m.date >= today && m.date <= end), d.recipes, d.people, d.stock, d.cat, today), restock([...d.rules.values()], d.stock, d.moves, today), d.shop, d.cat);
  const wd = parse(today).getDay(); const day = [shopDay(d.receipts, today)?.next ?? addDays(today, (7 - wd) % 7)].map((x) => (x > addDays(start, 3) ? today : x))[0]; const p = planPrep(plan, d.recipes, d.people, d.stock, d.cat, day); return { meals: meals.sort((a, b) => a.date.localeCompare(b.date)), drop, kept, shop: rows.filter((x) => !x.removed && !x.staple), prep: p.tasks.length ? { date: day, tasks: p.tasks, total: p.total } : null };
}
/** Un tocco: menu, lista e preparazioni insieme, oppure niente. */
export const approve = (db: AppDB, d: Data, p: Proposal, o: { prep: boolean }, today: string) => tx(db, async () => {
  await del(db, 'plan', p.drop); await put<PlanMeal>(db, 'plan', p.meals); const plan = await db.plan.toArray(); const end = p.meals.at(-1)?.date ?? today;
  const { rows, drop } = buildShop(demand(plan.filter((m) => m.date >= today && m.date <= end), d.recipes, d.people, d.stock, d.cat, today), restock([...d.rules.values()], d.stock, d.moves, today), d.shop, d.cat); await del(db, 'shop', drop); await put<ShopItem>(db, 'shop', rows);
  if (o.prep && p.prep) { const old = d.preps.find((x) => x.date === p.prep!.date); if (!old) await put<Prep>(db, 'preps', { id: uid(), date: p.prep.date, tasks: p.prep.tasks, total: p.prep.total }); else if (!old.tasks.some((t) => t.done)) await put<Prep>(db, 'preps', { ...old, tasks: p.prep.tasks, total: p.prep.total }); }
});

/** Cambi di programma: solo i pasti da toccare, con la spiegazione. Non scrivono nulla finché non si conferma. */
export interface Shift { set: PlanMeal[]; text: string[] }
const strip = (m: PlanMeal): PlanMeal => { const { leftover: _l, from: _f, cook: _c, seen: _s, why: _w, ...r } = m; return { ...r, dishes: [], text: '' }; };
/** Ultimo giorno utile per cucinare un piatto con ciò che c'è in casa: la prima scadenza fra gli ingredienti che userebbe. */
export function deadline(d: Data, r: Recipe, m: PlanMeal): string | null { const u = usage(r, toCook(d.people, m), d.stock, d.cat, m.date, eatersAt(d.people, m)); const l = u.take.map((t) => d.stock.find((s) => s.id === t.id)).filter((s) => s?.expires && s.place !== 'freezer' && !s.soft).map((s) => s!.expires!).sort(); return l[0] ?? null; }
/**
 * Sposta il piatto di un pasto al primo posto adatto. I pasti bloccati, cucinati o fuori casa non si toccano.
 * Se gli ingredienti scadono presto prende il posto di un piatto che può aspettare, e quello scivola al primo posto libero.
 */
export function postpone(d: Data, m: PlanMeal): Shift {
  const id = m.dishes[0]; const r = id ? d.recipes.get(id) : undefined; if (!r) return { set: [], text: [] }; const horizon = addDays(m.date, 7); const by = deadline(d, r, m); const who = eatersAt(d.people, m);
  const open = d.plan.filter((x) => main(x) && x.date > m.date && x.date <= horizon && !x.locked && !x.cooked && !x.out && !x.skip && !x.trip && !x.guests).sort((a, b) => a.date.localeCompare(b.date) || (a.meal === 'pranzo' ? -1 : 1)); const empty = open.filter((x) => !x.dishes.length && !x.leftover && !x.text); const okBy = (x: { date: string }) => !by || x.date <= by;
  const body = (x: PlanMeal, src: PlanMeal, why: string): PlanMeal => ({ ...strip(x), dishes: src.dishes, why: [why] }); const day = (x: string) => new Date(parse(x)).toLocaleDateString('it-IT', { weekday: 'long' });
  // Prima un posto vuoto: anche un giorno senza niente in programma.
  const free = [...Array(7)].map((_, k) => addDays(m.date, k + 1)).flatMap((date) => (['pranzo', 'cena'] as Meal[]).filter((x) => d.set.meals.includes(x)).map((meal) => ({ date, meal }))).filter((s) => !d.plan.some((x) => x.id === mealId(s.date, s.meal))).map((s): PlanMeal => ({ id: mealId(s.date, s.meal), upd: 0, ...s, dishes: [], eaters: who.filter((p) => p.id !== 'ospiti').map((p) => p.id) })); const slot = [...empty, ...free].sort((a, b) => a.date.localeCompare(b.date)).find(okBy);
  if (slot) return { set: [body(slot, m, `Spostato da ${day(m.date)}`)], text: [`${r.name} passa a ${day(slot.date)} ${slot.meal === 'pranzo' ? 'a pranzo' : 'a cena'}${by && diff(m.date, by) <= 3 ? ', prima che scadano gli ingredienti' : ''}.`] };
  if (!by) return { set: [], text: [`${r.name} esce dal menu: gli ingredienti si conservano.`] };
  const later = open.filter((x) => okBy(x) && x.dishes[0] && !x.from).map((x) => { const q = d.recipes.get(x.dishes[0]); return { x, q, by: q ? deadline(d, q, x) : null }; }).filter((o) => o.q && (!o.by || o.by > by))[0]; if (!later) return { set: [], text: [`Per ${r.name} non trovo un altro giorno in tempo: usa o congela gli ingredienti entro ${day(by)}.`] };
  const set = [body(later.x, m, `Spostato da ${day(m.date)}`)]; const text = [`${r.name} passa a ${day(later.x.date)}, prima che scadano gli ingredienti.`]; const next = [...empty, ...free].sort((a, b) => a.date.localeCompare(b.date)).find((x) => x.date > later.x.date && (!later.by || x.date <= later.by)); if (next) { set.push(body(next, later.x, `Spostato da ${day(later.x.date)}`)); text.push(`${later.q!.name} scivola a ${day(next.date)}.`); } else text.push(`${later.q!.name} esce dal menu: può aspettare.`); return { set, text };
}
/** Stasera non si cucina. */
export function notCooking(d: Data, m: PlanMeal): Shift { if (m.leftover) return { set: [{ ...strip(m), skip: true, locked: true }], text: ['Gli avanzi restano in dispensa.'] }; const p = postpone(d, m); return { set: [{ ...strip(m), skip: true, locked: true }, ...p.set], text: p.text.length ? p.text : ['Il resto della settimana non cambia.'] }; }
/** Un altro piatto al posto di quello previsto. */
export function instead(d: Data, m: PlanMeal, t: Pick<Tonight, 'r' | 'leftover'>): Shift { const p = postpone(d, m); const { skip: _s, ...b } = strip(m); return { set: [{ ...b, dishes: t.leftover ? [] : [t.r.id], ...(t.leftover ? { leftover: t.r.id } : {}), locked: true, why: ['Cambio di programma'] }, ...p.set.filter((x) => !x.dishes.includes(t.r.id))], text: p.text }; }
export const quick = (d: Data, today: string, max = 15, skip = new Set<string>()): Tonight[] => tonight({ d, today }, { max, skip });
export interface Lack { food: string; name: string; /** sostituti che avete e vanno bene a tutti */ subs: { food: string; name: string; note: string }[]; others: Tonight[] }
/** Manca un ingrediente: prima un sostituto che c'è in casa, poi un piatto che non lo usa. */
export function lack(d: Data, m: PlanMeal, food: string, today: string): Lack { const r = d.recipes.get(m.dishes[0])!; const who = eatersAt(d.people, m), q = toCook(d.people, m); const i = r.ingredients.find((x) => x.food === food); const stock = d.stock.filter((s) => s.food !== food); return { food, name: d.cat.get(food)?.name ?? food, subs: (SUBS[food] ?? []).filter(([x, k]) => canSwap(x, who, d.cat) && available(stock, x, today) >= Math.max(0.001, ((i?.qty ?? 0) * q) / r.servings * k * 0.95)).map(([x, , note]) => ({ food: x, name: d.cat.get(x)!.name, note })), others: tonight({ d, today }, { stock, skip: new Set([r.id]), n: 4 }).filter((t) => !t.planned && !t.r.ingredients.some((x) => x.food === food && !x.optional)).slice(0, 3) }; }
export const apply = (db: AppDB, s: Shift, o: { gone?: string[]; d?: Data; buy?: { food: string } } = {}) => tx(db, async () => { if (s.set.length) await put<PlanMeal>(db, 'plan', s.set.map((m) => ({ ...m, skip: m.skip || undefined }))); if (o.gone?.length && o.d) await take(db, o.d.stock.filter((x) => x.food && x.kind === 'crudo' && o.gone!.includes(x.food)).map((x) => ({ id: x.id, qty: x.qty })), 'correzione', 'Finito'); });

/** Gli avanzi previsti esistono solo se il primo pasto si cucina davvero. Se salta, il secondo torna un piatto da cucinare. */
export async function mend(db: AppDB, today: string): Promise<number> {
  const plan = await db.plan.toArray(); const fix = plan.filter((m) => m.from && m.leftover && !m.cooked && m.date >= today); if (!fix.length) return 0; const stock = await db.stock.toArray(); const at = new Map(plan.map((m) => [m.id, m])); const out: PlanMeal[] = [];
  for (const m of fix) { const s = at.get(m.from!); const planned = !!s && !s.cooked && !s.skip && !s.out && s.dishes.includes(m.leftover!) && s.date >= today; const ready = stock.some((x) => x.kind === 'avanzo' && x.recipe === m.leftover && x.qty > 0.4); if (planned || ready) continue; const { leftover, from: _f, ...r } = m; out.push({ ...r, dishes: [leftover!], why: ['Da cucinare: gli avanzi non ci sono'] }); }
  // E chi doveva cucinare doppio torna alla dose normale, se il secondo pasto non c'è più.
  for (const m of plan) if (m.cook && !m.cooked && m.date >= today && !plan.some((x) => x.from === m.id && x.leftover && !out.some((y) => y.id === x.id))) { const { cook: _c, ...r } = m; out.push(r); }
  if (out.length) await put<PlanMeal>(db, 'plan', out); return out.length;
}

export interface Trip { from: string; to: string }
export interface Away extends Proposal { /** cibi che scadono mentre siete via e che il menu non riesce a finire */ risk: { id: string; name: string; expires: string; freeze: boolean }[]; trip: Trip }
/** Congelare si propone solo se una fonte dà un tempo per quel cibo. */
export const canFreeze = (d: Data, id: string) => { const s = d.stock.find((x) => x.id === id); return !!s && s.place !== 'freezer' && !s.frozen && !s.note?.startsWith('Scongelato') && !!KEEP[keepClass(d.cat.get(s.food ?? ''), s.kind) ?? '']?.freezer; };
/** Dopo i pasti previsti fino alla partenza, cosa resta e scade prima del ritorno. */
export function atRisk(d: Data, plan: PlanMeal[], t: Trip, today: string): Away['risk'] { let rows = d.stock; for (const m of plan.filter((x) => x.date >= today && x.date < t.from && !x.out && !x.cooked).sort((a, b) => a.date.localeCompare(b.date))) for (const id of m.dishes) { const r = d.recipes.get(id); if (r) rows = usage(r, toCook(d.people, m), rows, d.cat, m.date, eatersAt(d.people, m)).rows; } return expiring(rows, today, Math.max(0, diff(today, t.to))).filter((s) => s.qty > 0 && s.expires! < t.to).map((s) => ({ id: s.id, name: s.name, expires: s.expires!, freeze: canFreeze(d, s.id) })); }
export const guestsOf = (m: PlanMeal | undefined, total: number, allergies: string[]): PlanMeal['guests'] => { const n = Math.max(0, total - (m?.eaters.length ?? 0)); return n ? { n, allergies } : undefined; };
/** Quanto cambia la lista con gli ospiti: prodotti in più rispetto a prima. */
export function extra(d: Data, m: PlanMeal, today: string): { name: string; more: number; unit: string }[] { const run = (p: PlanMeal[]) => new Map(demand(p, d.recipes, d.people, d.stock, d.cat, today).map((x) => [x.food, x.buy])); const a = run([d.plan.find((x) => x.id === m.id) ?? m]), b = run([m]); return [...b].filter(([f]) => !STAPLES.has(f)).map(([f, q]) => ({ name: d.cat.get(f)?.name ?? f, more: q - (a.get(f) ?? 0), unit: d.cat.get(f)?.unit ?? 'g' })).filter((x) => x.more > 0.01); }
export const fitsAll = (r: Recipe, m: PlanMeal, d: Data) => !eatersAt(d.people, m).some((p) => blocks(r, p, d.cat).length);
