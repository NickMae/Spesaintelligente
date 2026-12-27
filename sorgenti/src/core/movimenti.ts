import type { Dead, Move, Stock } from './db';

/**
 * La quantità di una confezione è la somma dei suoi movimenti, non l'ultimo numero scritto: così due telefoni che usano lo stesso cibo,
 * anche senza rete, contano entrambi. `stock.qty` è solo una copia già sommata, ricalcolata dopo ogni unione.
 * - `lot` confezione, `d` variazione con segno; i movimenti con lo stesso id contano una volta sola
 * - `once` + `op`: la stessa azione registrata da due telefoni (stesso piatto, stesso pasto) vale una volta: vince la prima
 * - i movimenti fino alla 1.5 non hanno `d`: restano nello storico e contano solo se il saldo iniziale non li conosceva (`seen`)
 */
export const EPS = 1e-6; export const openingId = (lot: string) => 'ap|' + lot; export const loadId = (lot: string) => 'c|' + lot;
const old = (m: Move) => m.d === undefined; /** Variazione di un movimento vecchio. I carichi sono già nella riga. */
const delta = (m: Move) => (m.kind === 'carico' ? 0 : m.kind === 'correzione' ? m.qty : -m.qty);
/** Toglie le azioni doppie: per ogni `once` resta un solo gruppo, il primo registrato. */
export function valid(moves: Move[]): Move[] {
  const win = new Map<string, Move>(); for (const m of moves) if (m.once) { const w = win.get(m.once); if (!w || m.upd < w.upd || (m.upd === w.upd && (m.op ?? '') < (w.op ?? ''))) win.set(m.once, m); }
  return win.size ? moves.filter((m) => !m.once || win.get(m.once)!.op === m.op) : moves;
}
/** Saldo di ogni confezione, anche negativo: serve per non perdere un consumo in eccesso. */
export function balances(moves: Move[]): Map<string, number> {
  const seen = new Map<string, Set<string>>(); const sum = new Map<string, number>(); const l = valid(moves); for (const m of l) if (m.lot && m.seen) seen.set(m.lot, new Set(m.seen));
  for (const m of l) if (m.lot) { if (!old(m)) sum.set(m.lot, (sum.get(m.lot) ?? 0) + m.d!); else if (seen.has(m.lot) && !seen.get(m.lot)!.has(m.id)) sum.set(m.lot, (sum.get(m.lot) ?? 0) + delta(m)); }
  // Una confezione che ha solo movimenti vecchi, senza saldo iniziale, non è ancora contabile.
  return sum;
}
export const opening = (s: Stock, seen: string[] = []): Move => ({ id: openingId(s.id), upd: s.upd, date: new Date(s.upd || 0).toISOString().slice(0, 10), ...(s.food ? { food: s.food } : {}), name: s.name, qty: s.qty, unit: s.unit, kind: 'correzione', reason: 'Saldo iniziale', lot: s.id, d: s.qty, seen });
/**
 * Dalla versione 2 alla 3. Ogni confezione riceve un saldo iniziale con la data della sua ultima modifica; ai movimenti già registrati si aggiunge
 * la confezione a cui si riferivano. Lo stesso calcolo vale per l'archivio del telefono, per un backup vecchio e per il file di famiglia vecchio.
 */
export function upgrade(stock: Stock[], moves: Move[], dead: Dead[]): Move[] {
  const out: Move[] = []; const same = (m: Move, s: Stock) => (m.food ? s.food === m.food : !s.food && s.name === m.name); const legacy = moves.filter((m) => old(m) && !m.lot && m.kind !== 'carico'); const gone = dead.filter((x) => x.table === 'stock');
  for (const m of legacy) { const c = stock.filter((s) => same(m, s)).sort((a, b) => a.id.localeCompare(b.id)); const near = [...c.map((s) => ({ id: s.id, gap: Math.abs(s.upd - m.upd) })), ...gone.map((x) => ({ id: x.id.slice('stock|'.length), gap: Math.abs(x.upd - m.upd) }))].filter((x) => x.gap <= 150).sort((x, y) => x.gap - y.gap || x.id.localeCompare(y.id))[0]; const lot = near?.id ?? c[0]?.id; if (lot) out.push({ ...m, lot }); }
  const has = new Set(moves.filter((m) => m.lot && !old(m)).map((m) => m.lot)); for (const s of stock) if (!has.has(s.id)) out.push(opening(s, moves.filter((m) => old(m) && m.kind !== 'carico' && same(m, s)).map((m) => m.id).sort())); return out;
}
/** Due copie dello stesso movimento, di solito identiche. A parità di data si combinano nello stesso modo su ogni telefono. */
export function join(a: Move, b: Move): Move {
  if (a.upd !== b.upd) return a.upd > b.upd ? a : b; const lot = [a.lot, b.lot].filter((x): x is string => !!x).sort()[0]; const base = JSON.stringify([a.d, a.qty, a.op]) <= JSON.stringify([b.d, b.qty, b.op]) ? a : b;
  return { ...base, ...(lot ? { lot } : {}), ...(a.seen || b.seen ? { seen: [...new Set([...(a.seen ?? []), ...(b.seen ?? [])])].sort() } : {}) };
}
export const sameMove = (a: Move, b: Move) => a.upd === b.upd && a.lot === b.lot && a.d === b.d && a.qty === b.qty && a.op === b.op && (a.seen?.length ?? 0) === (b.seen?.length ?? 0);
export const TRASH_DAYS = 30; const DAY = 86400_000;
export const inTrash = (s: Stock, now = Date.now()) => s.qty <= EPS && !!s.trash && now - s.trash.at < TRASH_DAYS * DAY;
/** Righe a zero da poter cancellare davvero: né nel cestino né usate da poco. */
export const stale = (stock: Stock[], moves: Move[], now = Date.now()) => { const last = new Map<string, number>(); for (const m of moves) if (m.lot && m.upd > (last.get(m.lot) ?? 0)) last.set(m.lot, m.upd); return stock.filter((s) => s.qty <= EPS && now - Math.max(s.upd, last.get(s.id) ?? 0, s.trash?.at ?? 0) > (TRASH_DAYS + 10) * DAY).map((s) => s.id); };
