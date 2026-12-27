import type { Data } from './data';
import { rough } from './inventario';
import { uid, type AppDB, type Diary, type DiaryItem, type PlanMeal, type Prep, type PrepTask, type Price, type Receipt, type ShopItem, type Stock } from './db';
import { iso, monday, week } from './dates';
import { add, allocate, build, take } from './inventory';
import { baseKey, usage } from './match';
import { recipeItem } from './nutrition';
import { mealId, eatersAt, generate, type PlanOptions } from './planner';
import { forgotten, shopDay } from './previsione';
import { learn } from './settimana';
import { refPrice } from './prices';
import { fingerprint, type Parsed } from './receipt';
import type { Meal, Recipe } from './recipes';
import { build as buildShop, demand, restock } from './shopping';
import { dishClass } from './storage';
import { adopt, pairs, receiptId } from './spesa';
import { del, put, tx } from './store';
import { memo } from './text';

/** Ogni operazione che tocca più archivi avviene in una sola transazione. */
export const diaryId = (date: string, meal: Meal, person: string) => `${date}|${meal}|${person}`;
export const saveDiary = (db: AppDB, date: string, meal: Meal, person: string, items: DiaryItem[], extra: Partial<Diary> = {}) => put<Diary>(db, 'diary', { id: diaryId(date, meal, person), date, meal, person, items, ...extra });
/** Chiave di un'azione: se due telefoni la registrano senza saperlo è la stessa; rifarla sapendolo ne crea un'altra. */
const turn = async (db: AppDB, base: string) => `${base}|${new Set((await db.moves.toArray()).filter((m) => m.once?.startsWith(base + '|')).map((m) => m.once)).size}`;
/** Il piatto risulta già cucinato per quel pasto? */
export const cooked = (d: Data, date: string, meal: Meal, id: string) => d.moves.some((m) => m.once?.startsWith(`cuoco|${date}|${meal}|${id}|`));
/** Cucinato: scala la dispensa, registra chi ha mangiato quanto e mette via gli avanzi con la loro scadenza. */
export const cook = (db: AppDB, d: Data, r: Recipe, o: { date: string; meal: Meal; eat: { person: string; portions: number }[]; cooked: number; plan?: PlanMeal; place?: 'frigo' | 'freezer'; guests?: number }) => tx(db, async () => {
  const u = usage(r, o.cooked, await db.stock.toArray(), d.cat, o.date, [...d.people.filter((p) => o.eat.some((e) => e.person === p.id && e.portions > 0)), ...(o.plan ? eatersAt([], { eaters: [], guests: o.plan.guests }) : [])]); const key = await turn(db, `cuoco|${o.date}|${o.meal}|${r.id}`); await take(db, u.take, 'consumo', r.name, undefined, key);
  for (const e of o.eat) if (e.portions > 0) { const id = diaryId(o.date, o.meal, e.person); const old = await db.diary.get(id); const rest = (old?.items ?? []).filter((x) => x.recipe !== r.id); await saveDiary(db, o.date, o.meal, e.person, [...rest, recipeItem(r, e.portions, d.cat)], o.plan ? { planned: o.plan.dishes } : {}); }
  const left = Math.round((o.cooked - (o.guests ?? 0) - o.eat.reduce((a, e) => a + e.portions, 0)) * 100) / 100;
  if (left >= 0.25) await add(db, [{ ...build({ name: r.name, qty: left, unit: 'porz', place: o.place ?? 'frigo', kind: 'avanzo', recipe: r.id, dish: dishClass(r), prepared: o.date }), id: `avanzo|${key}` }], 'Avanzi');
  if (o.plan) { const m = await db.plan.get(o.plan.id); if (m) { const done = new Set([...(m.dishes.filter((x) => x === r.id)), r.id]); const rest = m.dishes.filter((x) => !done.has(x)); const eaten = await Promise.all(rest.map(async (x) => (await db.diary.where('date').equals(o.date).toArray()).some((e) => e.meal === o.meal && e.items.some((i) => i.recipe === x)))); await put<PlanMeal>(db, 'plan', { ...m, cooked: eaten.every(Boolean), locked: true }); } }
  return { left, short: u.short };
});
/** Consumo di un avanzo già pronto. */
export const eatLeftover = (db: AppDB, d: Data, s: Stock, date: string, meal: Meal, eat: { person: string; portions: number }[], plan?: PlanMeal) => tx(db, async () => {
  const r = d.recipes.get(s.recipe ?? ''); await take(db, [{ id: s.id, qty: eat.reduce((a, e) => a + e.portions, 0) }], 'consumo', 'Avanzi', undefined, await turn(db, `avanzi|${date}|${meal}|${s.id}`));
  if (r) for (const e of eat) if (e.portions > 0) { const old = await db.diary.get(diaryId(date, meal, e.person)); await saveDiary(db, date, meal, e.person, [...(old?.items ?? []), recipeItem(r, e.portions, d.cat)]); }
  if (plan) await put<PlanMeal>(db, 'plan', { ...plan, cooked: true });
});
/** Prepara il menu senza scrivere nulla: `drop` sono i pasti che verrebbero sostituiti. */
export function planWeek(d: Data, o: PlanOptions, days: string[], only?: Set<string>): { out: PlanMeal[]; drop: string[] } {
  const late = (date: string, meal: Meal) => o.hour !== undefined && date === o.today && o.hour >= { colazione: 10, pranzo: 15, spuntino: 18, cena: 22 }[meal]; const cur = d.plan.filter((m) => days.includes(m.date)); const fixed = cur.filter((m) => late(m.date, m.meal) || (only ? !only.has(m.id) : m.locked || m.cooked || m.out || m.trip || m.skip || m.date < o.today)); if (days.includes(o.today)) for (const meal of o.meals) if (late(o.today, meal) && !cur.some((m) => m.date === o.today && m.meal === meal)) fixed.push({ id: mealId(o.today, meal), upd: 0, date: o.today, meal, dishes: [], eaters: [], skip: true });
  const out = generate({ recipes: [...d.recipes.values()], people: d.people, stock: d.stock, prefs: d.prefs, diary: d.diary, past: d.plan, prices: d.prices, typical: d.typical, usual: d.usual, cat: d.cat, fixed, learn: learn(d, o.today), forgot: new Set(forgotten(d.stock, d.moves, o.today).map((s) => s.food!)) }, { ...o, shop: o.shop ?? shopDay(d.receipts, o.today)?.next });
  return { out: only ? out.filter((m) => only.has(m.id)) : out, drop: cur.filter((m) => !fixed.includes(m)).map((m) => m.id) };
}
export const writeWeek = (db: AppDB, w: { out: PlanMeal[]; drop: string[] }) => tx(db, async () => { await del(db, 'plan', w.drop); await put<PlanMeal>(db, 'plan', w.out); });
export async function generateWeek(db: AppDB, d: Data, o: PlanOptions, days: string[], only?: Set<string>) { const w = planWeek(d, o, days, only); await writeWeek(db, w); return w.out; }
/** Sostituisce solo i pasti indicati, anche se bloccati. Gli altri restano come sono. */
export async function replaceMeals(db: AppDB, d: Data, ids: string[], seed: number, today = iso()) {
  const starts = [...new Set(ids.map((i) => monday(i.slice(0, 10))))]; for (const start of starts) { const days = week(start); const cur = d.plan.filter((m) => days.includes(m.date)); await generateWeek(db, d, { start, days: 7, meals: [...new Set([...d.set.meals, ...cur.map((m) => m.meal)])], timeWeek: d.set.timeWeek, timeWeekend: d.set.timeWeekend, ...(d.set.budget ? { budget: d.set.budget } : {}), seed, today, sides: d.set.sides, leftovers: d.set.leftovers, batch: false }, days, new Set(ids)); }
}
/** Ricalcola la lista dal menu, dalle scorte minime e dagli acquisti periodici. */
export async function syncShop(db: AppDB, d: Data, from: string, to: string) {
  const dem = demand(d.plan.filter((m) => m.date >= from && m.date <= to), d.recipes, d.people, d.stock, d.cat, iso()); const { rows, drop } = buildShop(dem, restock([...d.rules.values()], d.stock, d.moves, iso()), d.shop, d.cat);
  await tx(db, async () => { await del(db, 'shop', drop); await put<ShopItem>(db, 'shop', rows); }); return rows.length;
}
export interface Bought { item: ShopItem; qty: number; place: Stock['place']; expires?: string; cents?: number }
export const buy = (db: AppDB, d: Data, list: Bought[], store?: string, /** già entrati con lo scontrino: escono solo dalla lista */ same: Set<string> = new Set(), /** simili a uno scontrino, ma confermati diversi */ other: Set<string> = new Set()) => tx(db, async () => {
  const today = iso();
  for (const b of list) {
    if (same.has(b.item.id)) continue;
    const f = d.cat.get(b.item.food ?? ''); const s = build({ food: f, name: f?.name ?? b.item.name, qty: b.qty, unit: b.item.unit, place: b.place, bought: today, ...(b.expires ? { expires: b.expires } : {}) }); await add(db, [{ ...s, src: 'lista', ...(store ? { store } : {}), ...(other.has(b.item.id) ? { single: true } : {}) }], 'Acquisto', { cents: () => b.cents });
    if (b.cents && f && store) await put<Price>(db, 'prices', { id: uid(), food: f.id, name: f.name, store, date: today, cents: b.cents, qty: b.qty, unit: f.unit, source: 'manuale' });
  }
  await del(db, 'shop', list.map((b) => b.item.id));
});
/** Scontrino confermato: prezzi pagati, storico, dispensa e abbinamenti ricordati per la prossima volta. */
export const saveReceipt = (db: AppDB, d: Data, p: Parsed, storeId: string, storeName: string, toStock: boolean, /** risposta ai dubbi: sono gli stessi già segnati dalla lista? */ doubt = false) => tx(db, async () => {
  const hash = fingerprint({ ...p, store: storeName }); const id = receiptId(storeName, p.date, p.total); if ((await db.receipts.get(id)) || (await db.receipts.where('hash').equals(hash).count())) throw new Error('GIA_IMPORTATO'); const rec: Receipt = { id, upd: 0, hash, store: storeId, date: p.date, total: p.total, discount: p.discount, lines: p.lines };
  // Id ricavati dallo scontrino: caricato da due telefoni resta uno solo, con le stesse righe.
  await put<Receipt>(db, 'receipts', rec); const nth = new Map<string, number>(); const good = p.lines.filter((l) => !l.skip && l.food); const pair = toStock ? pairs(new Set(good.map((l) => l.food!)), p.date, storeId, await db.stock.toArray()) : []; const taken = new Set<string>();
  for (const x of pair) { if (!x.sure && !doubt) { await put<Stock>(db, 'stock', { ...x.lot, single: true }); continue; } if (taken.has(x.lot.food!)) continue; taken.add(x.lot.food!); await adopt(db, x.lot, rec, good.filter((l) => l.food === x.lot.food)); }
  for (const l of good) {
    const f = d.cat.get(l.food!)!; const paid = l.cents - l.discount; const k = nth.get(f.id) ?? 0; nth.set(f.id, k + 1); const key = `${id}|${f.id}|${k}`;
    if (l.qty > 0 && paid > 0) await put<Price>(db, 'prices', { id: 'p|' + key, food: f.id, name: f.name, store: storeId, date: p.date, cents: paid, qty: l.qty, unit: f.unit, source: 'scontrino', receipt: id, ...(l.discount ? { promo: true, from: p.date, to: p.date, normal: l.cents } : {}) });
    const m = memo(l.text); if (m) await put(db, 'learned', { id: m, food: f.id, ...(l.qty > 0 ? { qty: l.qty } : {}) } as never); if (!toStock) continue;
    const item = await db.shop.get('m|' + f.id); if (item) await del(db, 'shop', item.id); if (taken.has(f.id)) continue;
    const old = d.stock.filter((s) => s.food === f.id && s.rough && s.src !== 'scontrino'); if (old.length) await take(db, old.map((s) => ({ id: s.id, qty: s.qty })), 'correzione', 'Sostituito dallo scontrino');
    await add(db, [{ ...rough(f, iso(), p.date, l.qty), id: 's|' + key, src: 'scontrino', store: storeId, receipt: id }], 'Scontrino');
  }
});
export const removeReceipt = (db: AppDB, id: string) => tx(db, async () => { await del(db, 'prices', (await db.prices.filter((p) => p.receipt === id).primaryKeys()) as string[]); await del(db, 'receipts', id); });
/** Attività di meal prep svolta: scala le materie prime e registra il preparato con la sua scadenza. */
export const prepDone = (db: AppDB, d: Data, prep: Prep, t: PrepTask, place: 'frigo' | 'freezer') => tx(db, async () => {
  const today = iso(); let stockId: string | undefined;
  if (t.kind !== 'porziona') {
    let rows = await db.stock.toArray(); const list: { id: string; qty: number }[] = []; let got = 0;
    for (const u of t.uses) { const a = allocate(rows.filter((s) => s.kind === 'crudo'), u.food, u.qty, today); for (const x of a.take) { const e = list.find((y) => y.id === x.id); if (e) e.qty += x.qty; else list.push(x); rows = rows.map((r) => (r.id === x.id ? { ...r, qty: r.qty - x.qty } : r)); } got = u.qty - a.left; }
    const raw = t.kind === 'taglio' || t.kind === 'cotto'; await take(db, list, raw ? 'correzione' : 'consumo', raw ? 'Meal prep' : t.title, undefined, `prep|${prep.id}|${t.id}`); const f = d.cat.get(t.food ?? ''); const r = d.recipes.get(t.recipe ?? '');
    const s = build({ food: f, name: f?.name ?? (t.kind === 'base' ? `Sugo per ${r?.name ?? ''}` : r?.name ?? t.title), qty: raw ? Math.max(got, t.qty) : t.qty, unit: t.unit, place, kind: raw ? (t.kind as 'taglio') : t.kind === 'base' ? 'base' : 'avanzo', ...(t.recipe ? { recipe: t.recipe } : {}), dish: t.keep, prepared: today }); s.id = `prep|${prep.id}|${t.id}`; if (t.kind === 'base' && r) s.base = baseKey(r); await add(db, [s], 'Meal prep', { kind: 'correzione' }); stockId = s.id;
  }
  const cur = (await db.preps.get(prep.id)) ?? prep; await put<Prep>(db, 'preps', { ...cur, tasks: cur.tasks.map((x) => (x.id === t.id ? { ...x, done: true, ...(stockId ? { stock: stockId } : {}) } : x)) });
});
export const waste = (db: AppDB, d: Data, s: Stock, q: number, reason: string) => take(db, [{ id: s.id, qty: q }], 'buttato', reason, (x, n) => { const u = x.food ? refPrice(d.prices, d.typical, x.food, iso()) : null; return u === null ? undefined : Math.round(u * n); });
