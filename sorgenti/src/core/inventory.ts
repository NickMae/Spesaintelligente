import type { Catalog, Food, Place } from './catalog';
import { uid, type AppDB, type Move, type MoveKind, type Stock } from './db';
import { addDays, diff, iso } from './dates';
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
const move = (s: Stock, qty: number, kind: MoveKind, reason?: string, cents?: number): Move => ({ id: uid(), upd: 0, date: iso(), ...(s.food ? { food: s.food } : {}), name: s.name, qty, unit: s.unit, kind, ...(reason ? { reason } : {}), ...(cents ? { cents } : {}) });
export const add = (db: AppDB, rows: Stock[], reason?: string) => tx(db, async () => { await put(db, 'stock', rows); await put(db, 'moves', rows.map((s) => move(s, s.qty, 'carico', reason))); });
/** Scala una quantità; a zero la riga sparisce e resta il movimento. */
export const take = (db: AppDB, list: { id: string; qty: number }[], kind: 'consumo' | 'buttato' | 'correzione', reason?: string, cost?: (s: Stock, q: number) => number | undefined) => tx(db, async () => {
  for (const t of list) {
    const s = await db.stock.get(t.id); if (!s) continue; const q = Math.min(t.qty, s.qty); const left = s.qty - q;
    if (left <= 1e-6) await del(db, 'stock', s.id); else await put<Stock>(db, 'stock', { ...s, qty: Math.round(left * 1000) / 1000 });
    await put(db, 'moves', move(s, kind === 'correzione' ? -q : q, kind, reason, cost?.(s, q)));
  }
});
/** Elimina righe dalla dispensa: né consumo né spreco. */
export const remove = (db: AppDB, l: Stock[]) => take(db, l.map((s) => ({ id: s.id, qty: s.qty })), 'correzione', 'Eliminato');
/** Rimette una riga eliminata per sbaglio, con le stesse date e quantità. */
export const restore = (db: AppDB, l: Stock[]) => tx(db, async () => { const rows = l.map((s) => ({ ...s, id: uid() })); await put(db, 'stock', rows); await put(db, 'moves', rows.map((s) => move(s, s.qty, 'correzione', 'Rimesso'))); });
/** Correzione manuale della quantità: registra la differenza, non la conta come consumo o spreco. */
export const edit = (db: AppDB, next: Stock) => tx(db, async () => { const old = await db.stock.get(next.id); await put(db, 'stock', next); if (old && old.qty !== next.qty) await put(db, 'moves', move(next, next.qty - old.qty, 'correzione')); });
/** Quando si apre una confezione i giorni ripartono, senza mai superare la data stampata. */
export function open(s: Stock, food: Food | undefined, today = iso()): Stock { const e = food?.keep ? estimate(food, s.kind, s.place, today) : null; return { ...s, opened: today, ...(e && s.place !== 'freezer' && (!s.expires || e.date < s.expires) ? { expires: e.date, est: true, soft: false } : {}) }; }
export function freeze(s: Stock, food: Food | undefined, today = iso()): Stock { const e = estimate(food, s.kind, 'freezer', today); const { expires: _e, est: _s, soft: _q, ...rest } = s; return { ...rest, place: 'freezer', frozen: today, ...(e ? { expires: e.date, est: true } : {}) }; }
/** Scongelato: un giorno di tempo, in frigorifero. */
export function thaw(s: Stock, today = iso()): Stock { const { frozen: _f, soft: _q, ...rest } = s; return { ...rest, place: 'frigo', expires: addDays(today, 1), est: true, note: 'Scongelato: non ricongelare senza cuocere' }; }
export const label = (s: Stock, cat: Catalog) => (s.kind === 'taglio' ? `${s.name}, già tagliato` : s.kind === 'cotto' ? `${s.name}, già cotto` : s.name || cat.get(s.food ?? '')?.name || '');
