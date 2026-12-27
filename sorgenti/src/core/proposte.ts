import { STAPLES } from './catalog';
import type { Data } from './data';
import type { Pref, Stock } from './db';
import { diff, parse } from './dates';
import { expired, expiring } from './inventory';
import { blocks, match, pantryUse, taste, type Match, type Use } from './match';
import { portionsOf } from './planner';
import { forgotten, left, purchases, type Buys } from './previsione';
import { proposable, type Recipe } from './recipes';

export interface Ctx { d: Data; today: string }
export interface Idea { r: Recipe; m: Match; saves: Stock[]; use: Use }
/** Ricette adatte a tutti, confrontate con ciò che c'è in casa. */
export function ideas({ d, today }: Ctx, stock: Stock[] = d.stock, only?: (r: Recipe) => boolean): Idea[] {
  const portions = portionsOf(d.people, d.people.map((p) => p.id)); const soon = expiring(stock, today, 4).filter((s) => s.food); const near = new Set(soon.map((s) => s.food!));
  return [...d.recipes.values()].filter((r) => (!only || only(r)) && !d.prefs.get(r.id)?.hidden && !d.people.some((p) => blocks(r, p, d.cat).length)).map((r) => { const m = match(r, portions, stock, d.cat, today, d.people); const saves = soon.filter((s) => r.ingredients.some((i) => i.food === s.food)); return { r, m, saves, use: pantryUse(m, d.cat, near, d.usual) }; });
}
/** Non dieci frittate di fila: ogni piatto dello stesso genere scende un po'. */
const vary = (l: Idea[]) => { const n = new Map<string, number>(); return l.map((x) => { const k = x.r.name.toLowerCase().split(' ')[0].replace(/[aeio]$/, ''); const c = n.get(k) ?? 0; n.set(k, c + 1); return { x, s: x.use.score - c * 14 - (x.r.src?.wiki === 'art' ? 14 : 0) }; }).sort((a, b) => b.s - a.s).map((o) => o.x); };
const MAIN = (r: Recipe) => ['primo', 'secondo', 'piatto unico'].includes(r.type) && proposable(r) && r.ingredients.length > 0;
/** Proposte dalla dispensa: usano qualcosa che c'è, le più complete e le più urgenti per prime. */
export const fromPantry = (l: Idea[]) => vary(l.filter((x) => MAIN(x.r) && (x.use.foods.length > 0 || x.use.usual.length > 0)).sort((a, b) => b.use.score - a.use.score || Number(!!a.r.src) - Number(!!b.r.src) || a.r.name.localeCompare(b.r.name)));

/** "Non mi interessa": la prima volta sparisce per due settimane, poi il doppio. */
export const muted = (p: Pref | undefined, today: string, days = 14) => { const n = p?.no?.length ?? 0; return n > 0 && diff(p!.no!.at(-1)!, today) < days * 2 ** Math.min(4, n - 1); };
/** Cosa dicono i rifiuti: un ingrediente presente in almeno due piatti rifiutati, e mai cucinato da allora, pesa contro. */
export function dislikes(d: Data): Map<string, number> { const no = new Map<string, number>(), yes = new Set(d.diary.flatMap((x) => x.items.map((i) => i.recipe))); for (const [id, p] of d.prefs) { const r = p.no?.length ? d.recipes.get(id) : undefined; if (r) for (const f of new Set(r.ingredients.filter((i) => !i.optional && !STAPLES.has(i.food)).map((i) => i.food))) no.set(f, (no.get(f) ?? 0) + 1); } for (const id of yes) { const r = id ? d.recipes.get(id) : undefined; if (r) for (const i of r.ingredients) if (no.has(i.food)) no.set(i.food, no.get(i.food)! - 0.5); } return new Map([...no].filter(([, n]) => n >= 2)); }
export interface Tonight { r: Recipe; why: string[]; pct: number; planned?: boolean; leftover?: Stock }
/** Tre proposte per stasera, ognuna con il suo motivo. Prima il piatto già in menu, poi gli avanzi, poi ciò che si può fare con quello che c'è. */
export function tonight(c: Ctx, o: { stock?: Stock[]; max?: number; n?: number; skip?: Set<string>; list?: Idea[] } = {}): Tonight[] {
  const { d, today } = c; const stock = o.stock ?? d.stock; const n = o.n ?? 3; const out: Tonight[] = []; const name = (f: string) => d.cat.get(f)?.name.toLowerCase() ?? f; const plan = d.plan.find((m) => m.date === today && m.meal === 'cena'); const wd = parse(today).getDay(); const limit = o.max ?? (wd === 0 || wd === 6 ? d.set.timeWeekend : d.set.timeWeek);
  if (!o.max && plan && !plan.out && !plan.skip && !plan.cooked) { const r = d.recipes.get(plan.dishes[0] ?? ''); if (r && !o.skip?.has(r.id) && !muted(d.prefs.get(r.id), today)) { const m = match(r, portionsOf(d.people, plan.eaters), stock, d.cat, today, d.people.filter((p) => plan.eaters.includes(p.id))); out.push({ r, pct: m.pct, planned: true, why: ['È nel menu di stasera', m.ready ? 'hai tutto in casa' : `${m.missing.length === 1 ? 'manca' : 'mancano'} ${m.missing.slice(0, 2).map((x) => x.name.toLowerCase()).join(' e ')}`] }); } }
  const need = portionsOf(d.people, d.people.map((p) => p.id)); for (const s of stock.filter((s) => s.kind === 'avanzo' && s.recipe && s.qty >= need - 0.25 && !expired(s, today)).sort((a, b) => (a.expires ?? '9').localeCompare(b.expires ?? '9'))) { const r = d.recipes.get(s.recipe!); if (out.length < n && r && !o.skip?.has(r.id) && !out.some((x) => x.r.id === r.id) && !d.people.some((p) => blocks(r, p, d.cat).length)) out.push({ r, pct: 100, leftover: s, why: ['È già pronto: basta scaldarlo', ...(s.expires ? [`da finire entro ${diff(today, s.expires) <= 0 ? 'oggi' : diff(today, s.expires) === 1 ? 'domani' : `${diff(today, s.expires)} giorni`}`] : [])] }); }
  const no = dislikes(d), ate = new Map<string, string>(); for (const x of d.diary) for (const i of x.items) if (i.recipe && x.date > (ate.get(i.recipe) ?? '')) ate.set(i.recipe, x.date); const old = new Set(forgotten(stock, d.moves, today).map((s) => s.food!));
  const all = (o.list ?? ideas(c, stock, MAIN)).filter((x) => MAIN(x.r) && (x.use.foods.length > 0 || x.use.usual.length > 0) && x.r.meals.includes('cena') && (o.max ? x.use.miss <= 1 && x.r.minutes > 0 && x.r.minutes <= limit : x.r.minutes <= limit) && !muted(d.prefs.get(x.r.id), today) && !o.skip?.has(x.r.id) && !(ate.has(x.r.id) && diff(ate.get(x.r.id)!, today) < 5));
  const L = all.map((x) => ({ ...x, use: { ...x.use, score: x.use.score + d.people.reduce((a, p) => a + taste(x.r, p, d.prefs.get(x.r.id)), 0) * 5 + (d.prefs.get(x.r.id)?.fav ? 10 : 0) - x.r.ingredients.reduce((a, i) => a + (no.get(i.food) ?? 0), 0) * 5 + (x.r.ingredients.some((i) => old.has(i.food)) ? 9 : 0) } })).sort((a, b) => b.use.score - a.use.score || a.r.name.localeCompare(b.r.name));
  for (const x of vary(L)) { if (out.length >= n) break; if (out.some((y) => y.r.id === x.r.id)) continue; const why: string[] = []; const s = [...x.saves].sort((a, b) => a.expires!.localeCompare(b.expires!))[0]; if (s) { const k = diff(today, s.expires!); why.push(`Usa ${s.name.toLowerCase()}, ${k <= 0 ? 'da usare oggi' : k === 1 ? 'da usare entro domani' : `da usare entro ${k} giorni`}`); } const f = x.r.ingredients.find((i) => old.has(i.food)); if (f && why.length < 2) why.push(`Finisce ${name(f.food)}, iniziato da tempo`);
    const sw = x.m.lines.find((l) => l.state === 'sostituibile' && l.sub); if (x.m.ready) why.push(sw ? `hai tutto, con ${sw.sub!.name.toLowerCase()} al posto di ${sw.name.toLowerCase()}` : 'hai tutto in casa'); else if (x.use.foods.length) why.push(`hai ${x.use.foods.slice(0, 2).map(name).join(' e ')}, ${x.use.miss === 1 ? 'manca' : 'mancano'} ${x.m.missing.slice(0, 2).map((l) => l.name.toLowerCase()).join(' e ')}${x.use.miss > 2 ? ` e altri ${x.use.miss - 2}` : ''}`); else why.push(`con ${x.use.usual.slice(0, 2).map(name).join(' e ')}, che comprate spesso`); if (x.r.minutes && why.length < 3) why.push(`${x.r.minutes} minuti`); if (d.prefs.get(x.r.id)?.fav && why.length < 3) why.push('è tra i preferiti'); out.push({ r: x.r, pct: x.m.pct, why }); }
  return out;
}

export interface Question { food: string; /** in dispensa risulta, ma di solito a quest'ora è finito; oppure il contrario */ kind: 'finito' | 'presente'; lots: Stock[]; bought?: string }
/**
 * Una sola domanda, e solo se la risposta cambia le proposte di stasera. Si chiede di ciò che è incerto:
 * prodotti in dispensa che di solito a quest'ora sono finiti, e prodotti comprati da poco che in dispensa non risultano.
 */
export function question(c: Ctx, skip: Set<string>, b: Buys = purchases(c.d.receipts, c.d.moves, c.d.cat, c.today)): Question | null {
  const { d, today } = c; const have = new Map<string, Stock[]>(); for (const s of d.stock) if (s.food && s.kind === 'crudo') have.set(s.food, [...(have.get(s.food) ?? []), s]); const out = new Map<string, string>(); for (const m of d.moves) if (m.food && m.kind !== 'carico' && (m.kind !== 'correzione' || m.qty <= 0) && m.date > (out.get(m.food) ?? '')) out.set(m.food, m.date);
  const cand: (Question & { p: number })[] = []; for (const [food, l] of b) { if (skip.has(food) || STAPLES.has(food) || d.cat.get(food)?.cat === 'spezie') continue; const p = left(food, b, today); if (p === null) continue; const lots = have.get(food) ?? [], bought = l.at(-1)!.date; const fresh = lots.some((s) => s.checked && diff(s.checked, today) < 7); if (lots.length && !fresh && p <= 0.4 && lots.every((s) => (s.bought ?? '') <= bought)) cand.push({ food, kind: 'finito', lots, bought, p }); else if (!lots.length && p >= 0.4 && (out.get(food) ?? '') < bought && !d.lots.some((s) => s.food === food && s.receipt && s.bought === bought)) cand.push({ food, kind: 'presente', lots, bought, p }); }
  const ids = (l: Tonight[]) => l.map((x) => x.r.id).sort().join(); const now = ids(tonight(c)); const s = (food: string): Stock => ({ id: '?', upd: 0, food, name: d.cat.get(food)!.name, qty: 1e4, full: 1e4, unit: d.cat.get(food)!.unit, place: 'dispensa', kind: 'crudo', rough: true });
  for (const q of cand.sort((x, y) => Math.abs(x.p - 0.5) - Math.abs(y.p - 0.5)).slice(0, 8)) { const stock = q.kind === 'finito' ? d.stock.filter((x) => x.food !== q.food || x.kind !== 'crudo') : [...d.stock, s(q.food)]; if (ids(tonight(c, { stock })) !== now) { const { p: _p, ...r } = q; return r; } }
  return null;
}
/** Porzioni vere: quanto si mangia davvero rispetto a quanto si cucina, per tipo di piatto. Servono almeno cinque volte. Gli avanzi voluti non contano. */
export function realPortions(d: Data, today: string): Map<string, { n: number; k: number }> {
  const eaten = new Map<string, number>(); for (const x of d.diary) if (diff(x.date, today) <= 120) for (const i of x.items) if (i.recipe && i.unit === 'porz') { const k = `${x.date}|${x.meal}|${i.recipe}`; eaten.set(k, (eaten.get(k) ?? 0) + i.qty); } const T = new Map<string, { n: number; e: number; c: number }>(); const done = new Set<string>();
  for (const m of d.moves) { if (!m.once?.startsWith('cuoco|')) continue; const [, date, meal, id, turn] = m.once.split('|'); const key = `${date}|${meal}|${id}`; if (done.has(key) || turn !== '0') continue; done.add(key); if (d.plan.find((p) => p.id === `${date}|${meal}`)?.cook) continue; const r = d.recipes.get(id), e = eaten.get(key); if (!r || !e) continue; const l = d.lots.find((s) => s.id === `avanzo|${m.once}`)?.full ?? 0; const t = T.get(r.type) ?? { n: 0, e: 0, c: 0 }; t.n++; t.e += e; t.c += e + l; T.set(r.type, t); }
  return new Map([...T].filter(([, t]) => t.n >= 5 && t.e / t.c <= 0.87).map(([k, t]) => [k, { n: t.n, k: t.e / t.c }]));
}
