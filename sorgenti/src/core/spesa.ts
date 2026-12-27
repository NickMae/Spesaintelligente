import type { AppDB, Receipt, ReceiptLine, ShopItem, Stock } from './db';
import { diff } from './dates';
import { ledgerOf, moveOf } from './inventory';
import { loadId } from './movimenti';
import { put, tx } from './store';
import { norm } from './text';

/**
 * La stessa spesa può entrare due volte: "Metti in dispensa" dalla lista e poi lo scontrino, o al contrario, anche su due telefoni.
 * Certo: stesso alimento, stesso negozio o negozio non indicato, stesso giorno; un giorno di scarto se la maggior parte dei prodotti coincide.
 * Dubbio: fino a tre giorni, o negozio diverso. Nei dubbi decide l'utente.
 */
export interface Pair { lot: Stock; sure: boolean }
const near = (a: Stock, date: string) => (a.bought ? Math.abs(diff(a.bought, date)) : 99);
export function pairs(foods: Set<string>, date: string, store: string | undefined, lots: Stock[]): Pair[] {
  const list = lots.filter((s) => s.src === 'lista' && !s.receipt && !s.single && !s.trash && s.food && near(s, date) <= 3); const share = new Map<string, number>();
  for (const day of new Set(list.map((s) => s.bought!))) { const l = list.filter((s) => s.bought === day); share.set(day, l.filter((s) => foods.has(s.food!)).length / l.length); }
  return list.filter((s) => foods.has(s.food!)).map((lot) => { const g = near(lot, date), same = !lot.store || !store || lot.store === store; return { lot, sure: same && (g === 0 || (g === 1 && share.get(lot.bought!)! >= 0.5)) }; });
}
/** Al contrario: prodotti della lista già entrati con uno scontrino. */
export const arrived = (list: ShopItem[], lots: Stock[], today: string): { item: ShopItem; lot: Stock; sure: boolean }[] => list.flatMap((item) => { const lot = lots.filter((s) => s.src === 'scontrino' && !s.single && !s.trash && s.food && s.food === item.food && near(s, today) <= 3).sort((a, b) => near(a, today) - near(b, today))[0]; return lot ? [{ item, lot, sure: near(lot, today) <= 1 }] : []; });
export const receiptId = (store: string, date: string, total: number) => `r|${norm(store)}|${date}|${total}`;
/** La riga entrata dalla lista diventa quella dello scontrino: quantità letta, data e negozio veri. Ciò che è già stato usato resta usato. */
export async function adopt(db: AppDB, lot: Stock, r: Pick<Receipt, 'id' | 'date' | 'store'>, lines: ReceiptLine[]) {
  const s = await db.stock.get(lot.id); if (!s) return; const { moves } = await ledgerOf(db, s); const load = moves.find((m) => m.id === loadId(s.id)); const total = lines.every((l) => l.qty > 0) ? lines.reduce((a, l) => a + l.qty, 0) : null; const had = load?.d ?? s.full;
  const { rough: _r, ...rest } = s; await put<Stock>(db, 'stock', { ...(total ? rest : s), receipt: r.id, bought: r.date, store: r.store, ...(total ? { full: total } : {}) }); if (load?.cents) { const { cents: _c, ...m } = load; await put(db, 'moves', m); }
  if (total && Math.abs(total - had) > 1e-6) await put(db, 'moves', moveOf(s, total - had, 'correzione', 'Quantità dallo scontrino', { id: `sco|${s.id}` })); await ledgerOf(db, s, true);
}
/** Coppie già in dispensa, di solito perché lista e scontrino sono arrivati da due telefoni. */
export function doubles(lots: Stock[]): { list: Stock; rec: Stock; sure: boolean }[] {
  const used = new Set<string>(); return lots.filter((s) => s.src === 'lista' && !s.receipt && !s.single && !s.trash && s.food).flatMap((list) => { const rec = lots.filter((s) => s.src === 'scontrino' && s.food === list.food && !s.trash && !used.has(s.id) && s.bought && near(list, s.bought) <= 3).sort((a, b) => near(list, a.bought!) - near(list, b.bought!) || a.id.localeCompare(b.id))[0]; if (!rec) return []; used.add(rec.id); return [{ list, rec, sure: near(list, rec.bought!) <= 1 && (!list.store || list.store === rec.store) }]; });
}
/** Tiene la riga dello scontrino e vi sposta ciò che era già stato usato dell'altra. Gli id sono fissi: se lo fanno due telefoni conta una volta. */
export const fuse = (db: AppDB, list: Stock, rec: Stock) => tx(db, async () => {
  const a = await db.stock.get(list.id), b = await db.stock.get(rec.id); if (!a || !b || a.receipt) return; const la = await ledgerOf(db, a); await ledgerOf(db, b); const loaded = la.moves.find((m) => m.id === loadId(a.id))?.d ?? a.full; const used = Math.max(0, loaded - la.sum);
  await put<Stock>(db, 'stock', { ...a, receipt: b.receipt ?? b.id }); await put(db, 'moves', [moveOf(a, -la.sum, 'correzione', 'Doppione dello scontrino', { id: `dop|${a.id}` }), ...(used > 0 ? [moveOf(b, -used, 'correzione', 'Già usato', { id: `dop2|${a.id}` })] : [])]); await ledgerOf(db, a, true); await ledgerOf(db, b, true);
});
export const reconcile = async (db: AppDB) => { const l = doubles(await db.stock.toArray()).filter((x) => x.sure); for (const x of l) await fuse(db, x.list, x.rec); return l.length; };
