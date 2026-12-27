import type { Catalog, Food, Place } from './catalog';
import { uid, type AppDB, type Move, type MoveKind, type Stock } from './db';
import { addDays, diff, iso } from './dates';
import { balances, EPS, loadId, opening, stale } from './movimenti';
import { estimate, type Kind } from './storage';
import { del, put, tx } from './store';

export const expired = (s: Stock, day: string) => !!s.expires && !s.soft && s.expires < day && s.place !== 'freezer';
/** Ordine di utilizzo: prima i preparati, poi ciò che scade prima, poi le confezioni aperte. */
export const byUse = (a: Stock, b: Stock) => Number(b.kind !== 'crudo') - Number(a.kind !== 'crudo') || (a.expires ?? '9999').localeCompare(b.expires ?? '9999') || Number(!!b.opened) - Number(!!a.opened) || (a.bought ?? '').localeCompare(b.bought ?? '') || a.id.localeCompare(b.id);
/** Prende una quantità dalle scorte utilizzabili in una certa data. Non modifica nulla. */
export function allocate(rows: Stock[], food: string, qty: number, day: string): { take: { id: string; qty: number }[]; left: number } {
  let left = qty; const take: { id: string; qty: number }[] = [];
  for (const s of rows.filter((r) => r.food === food && r.qty > 0 && r.kind !== 'avanzo' && r.kind !== 'base' && !expired(r, day)).sort(byUse)) {
    if (left <= 1e-6) break;
    const q = Math.min(left, s.qty); take.push({ id: s.id, qty: q }); left -= q;
  }
  return { take, left: Math.max(0, left) };
}
/** Applica un prelievo a una copia delle scorte: serve per simulare la settimana. */
export const apply = (rows: Stock[], take: { id: string; qty: number }[]) => { const m = new Map(take.map((t) => [t.id, t.qty])); return rows.map((r) => (m.has(r.id) ? { ...r, qty: Math.max(0, r.qty - m.get(r.id)!) } : r)).filter((r) => r.qty > 1e-6); };
const memo = new WeakMap<Stock[], Map<string, Map<string, number>>>();
/** Quantità utilizzabile in una data. I totali si calcolano una volta per elenco: con migliaia di ricette fa la differenza. */
export function available(rows: Stock[], food: string, day: string): number {
  let d = memo.get(rows); if (!d) memo.set(rows, (d = new Map())); let m = d.get(day);
  if (!m) { m = new Map(); for (const r of rows) if (r.food && r.kind !== 'avanzo' && r.kind !== 'base' && !expired(r, day)) m.set(r.food, (m.get(r.food) ?? 0) + r.qty); d.set(day, m); }
  return m.get(food) ?? 0;
}
export type Alert = 'scaduto' | 'controlla' | 'oggi' | 'presto' | null;
export function alertOf(s: Stock, today = iso()): Alert { if (!s.expires || s.place === 'freezer') return null; const n = diff(today, s.expires); return n < 0 ? (s.soft ? 'controlla' : 'scaduto') : n === 0 ? 'oggi' : n <= 3 ? 'presto' : null; }
export const expiring = (rows: Stock[], today: string, days = 4) => rows.filter((s) => s.expires && s.place !== 'freezer' && s.qty > 0 && (s.soft || diff(today, s.expires) >= 0) && diff(today, s.expires) <= days).sort((a, b) => a.expires!.localeCompare(b.expires!));

export interface NewStock { food?: Food; name: string; qty: number; unit: Stock['unit']; place: Place; brand?: string; bought?: string; expires?: string; kind?: Kind; recipe?: string; dish?: string; prepared?: string; note?: string; opened?: string }
export function build(n: NewStock, today = iso()): Stock {
  const kind = n.kind ?? 'crudo'; const from = n.prepared ?? n.bought ?? today; const e = n.expires ? null : estimate(n.food, kind, n.place, from, n.dish);
  return { id: uid(), upd: 0, ...(n.food ? { food: n.food.id } : {}), name: n.name, ...(n.brand ? { brand: n.brand } : {}), qty: n.qty, full: n.qty, unit: n.unit, place: n.place, ...(kind === 'crudo' ? { bought: n.bought ?? today } : { prepared: n.prepared ?? today }), ...(n.expires ? { expires: n.expires } : e ? { expires: e.date, est: true, ...(e.quality && n.place !== 'freezer' ? { soft: true } : {}) } : {}), ...(n.opened ? { opened: n.opened } : {}), ...(n.place === 'freezer' ? { frozen: today } : {}), kind, ...(n.recipe ? { recipe: n.recipe } : {}), ...(n.note ? { note: n.note } : {}) };
}
export const moveOf = (s: Stock, d: number, kind: MoveKind, reason?: string, more: Partial<Move> = {}): Move => ({ id: uid(), upd: 0, date: iso(), ...(s.food ? { food: s.food } : {}), name: s.name, qty: kind === 'correzione' ? d : Math.abs(d), unit: s.unit, kind, ...(reason ? { reason } : {}), lot: s.id, d, ...more });
const R = (n: number) => Math.round(n * 1000) / 1000;
/** Movimenti di una confezione. Una riga mai contata riceve prima il suo saldo iniziale. */
export async function ledgerOf(db: AppDB, s: Stock, write = false): Promise<{ moves: Move[]; sum: number }> { let moves = await db.moves.where('lot').equals(s.id).toArray(); if (!moves.some((m) => m.d !== undefined)) { const o = opening(s, moves.map((m) => m.id).sort()); await db.moves.put(o); moves = [...moves, o]; } const sum = balances(moves).get(s.id) ?? 0; if (write) await cache(db, s.id, sum); return { moves, sum }; }
/** Aggiorna solo la copia della quantità: la data di modifica resta quella di nome, luogo e scadenza. */
const cache = (db: AppDB, id: string, qty: number) => db.stock.update(id, { qty: Math.max(0, R(qty)) });
export const add = (db: AppDB, rows: Stock[], reason?: string, o: { kind?: MoveKind; cents?: (s: Stock) => number | undefined } = {}) => tx(db, async () => { const again = (await db.stock.bulkGet(rows.map((s) => s.id))).filter((s) => !!s); await put(db, 'stock', rows); await put(db, 'moves', rows.map((s) => { const c = o.cents?.(s); return moveOf(s, s.qty, o.kind ?? 'carico', reason, { id: loadId(s.id), ...(c ? { cents: c } : {}) }); })); /* scontrino reimportato: ciò che era già stato usato resta usato */ for (const s of again) await ledgerOf(db, s, true); });
/** Scala una quantità. A zero la riga resta nascosta con il suo storico. `once` identifica un'azione che due telefoni potrebbero registrare entrambi. */
export const take = (db: AppDB, list: { id: string; qty: number }[], kind: 'consumo' | 'buttato' | 'correzione', reason?: string, cost?: (s: Stock, q: number) => number | undefined, once?: string) => tx(db, async () => {
  const op = once ? uid() : undefined; for (const t of list) { const s = await db.stock.get(t.id); if (!s || s.qty <= EPS) continue; const l = await ledgerOf(db, s); const q = Math.min(t.qty, s.qty); const c = cost?.(s, q); await put(db, 'moves', moveOf(s, -q, kind, reason, { ...(c ? { cents: c } : {}), ...(once ? { once, op } : {}) })); await cache(db, s.id, l.sum - q); }
});
/** Elimina dalla dispensa: né consumo né spreco. Resta nel cestino per 30 giorni, su tutti i telefoni. */
export const remove = (db: AppDB, l: Stock[]) => tx(db, async () => { for (const x of l) { const s = await db.stock.get(x.id); if (!s || s.qty <= EPS) continue; await take(db, [{ id: s.id, qty: s.qty }], 'correzione', 'Eliminato'); await put<Stock>(db, 'stock', { ...s, qty: 0, trash: { at: Date.now(), qty: s.qty } }); } });
/** Rimette dal cestino. Se lo fanno due telefoni conta una volta: l'id dipende da quante volte era stato eliminato. */
export const restore = (db: AppDB, l: Stock[]) => tx(db, async () => { for (const x of l) { const s = await db.stock.get(x.id); if (!s?.trash) continue; const { moves, sum } = await ledgerOf(db, s); const n = moves.filter((m) => m.reason === 'Eliminato').length; const { trash, ...rest } = s; await put<Stock>(db, 'stock', rest); await put(db, 'moves', moveOf(s, trash.qty, 'correzione', 'Rimesso', { id: `rim|${s.id}|${n}` })); await cache(db, s.id, sum + trash.qty); } });
/** Correzione manuale della quantità: registra la differenza, non la conta come consumo o spreco. */
export const edit = (db: AppDB, next: Stock) => tx(db, async () => { const old = await db.stock.get(next.id); if (!old) { await add(db, [next], undefined, { kind: 'correzione' }); return; } const l = await ledgerOf(db, old); await put(db, 'stock', next); if (Math.abs(old.qty - next.qty) > EPS) await put(db, 'moves', moveOf(next, R(next.qty - l.sum), 'correzione', 'Corretto a mano')); });
/** Dopo un'unione: ricalcola le quantità dai movimenti. */
export async function settle(db: AppDB): Promise<number> { const b = balances(await db.moves.toArray()); let n = 0; for (const s of await db.stock.toArray()) { const q = b.get(s.id); if (q !== undefined && Math.abs(Math.max(0, R(q)) - s.qty) > EPS) { await cache(db, s.id, q); n++; } } return n; }
/** All'avvio toglie le righe finite da oltre 40 giorni. Lo storico resta. */
export const tidy = async (db: AppDB) => { const l = stale(await db.stock.toArray(), await db.moves.toArray()); if (l.length) await del(db, 'stock', l); };
/** Quando si apre una confezione i giorni ripartono, senza mai superare la data stampata. */
export function open(s: Stock, food: Food | undefined, today = iso()): Stock { const e = food?.keep ? estimate(food, s.kind, s.place, today) : null; return { ...s, opened: today, ...(e && s.place !== 'freezer' && (!s.expires || e.date < s.expires) ? { expires: e.date, est: true, soft: false } : {}) }; }
export function freeze(s: Stock, food: Food | undefined, today = iso()): Stock { const e = estimate(food, s.kind, 'freezer', today); const { expires: _e, est: _s, soft: _q, ...rest } = s; return { ...rest, place: 'freezer', frozen: today, ...(e ? { expires: e.date, est: true } : {}) }; }
/** Scongelato: un giorno di tempo, in frigorifero. */
export function thaw(s: Stock, today = iso()): Stock { const { frozen: _f, soft: _q, ...rest } = s; return { ...rest, place: 'frigo', expires: addDays(today, 1), est: true, note: 'Scongelato: non ricongelare senza cuocere' }; }
export const label = (s: Stock, cat: Catalog) => (s.kind === 'taglio' ? `${s.name}, già tagliato` : s.kind === 'cotto' ? `${s.name}, già cotto` : s.name || cat.get(s.food ?? '')?.name || '');
