import type { Catalog, Unit } from './catalog';
import type { Data } from './data';
import type { Receipt, ReceiptLine } from './db';
import { diff } from './dates';
import { active, unitCents } from './prices';
import { rate, type Buys } from './previsione';
import { estimate } from './storage';
import { memo, pack } from './text';

/** Un prodotto pagato, con il prezzo per grammo, millilitro o pezzo. Solo righe con quantità letta: le altre restano sconosciute. */
export interface Paid { food: string; text: string; store: string; date: string; /** centesimi per unità, prezzo pieno */ u: number; cents: number; pack: number | null; unit: Unit }
const mid = (l: number[]) => { const s = [...l].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
const good = (l: ReceiptLine) => !!l.food && !l.skip && l.cents > 0;
export const paid = (receipts: Receipt[], cat: Catalog): Paid[] => receipts.flatMap((r) => r.lines.filter((l) => good(l) && l.qty > 0).map((l) => ({ food: l.food!, text: memo(l.text) || l.food!, store: r.store, date: r.date, u: l.cents / l.qty, cents: l.cents, pack: pack(l.text, cat.get(l.food!))?.qty ?? null, unit: l.unit }))).sort((a, b) => a.date.localeCompare(b.date));
/** Quante righe hanno un peso: dice quanto ci si può fidare del quadro. */
export const coverage = (receipts: Receipt[]) => { const l = receipts.flatMap((r) => r.lines.filter(good)); return { all: l.length, known: l.filter((x) => x.qty > 0).length }; };
export interface Change { food: string; text: string; store: string; kind: 'rincaro' | 'calo' | 'ridotta'; from: number; to: number; pct: number; date: string; unit: Unit; n: number }
/** Stesso prodotto nello stesso negozio: ultimo prezzo contro la mediana dei precedenti. Serve averlo comprato almeno tre volte. */
export function changes(receipts: Receipt[], cat: Catalog, today: string): Change[] {
  const by = new Map<string, Paid[]>(); for (const p of paid(receipts, cat)) { const k = `${p.store}|${p.food}|${p.text}`; by.set(k, [...(by.get(k) ?? []), p]); } const out: Change[] = [];
  for (const l of by.values()) { const last = l.at(-1)!; if (diff(last.date, today) > 90) continue; const old = l.slice(0, -1).filter((p) => p.date < last.date); const base = { food: last.food, text: last.text, store: last.store, date: last.date, unit: last.unit, n: old.length + 1 };
    // Confezione più piccola allo stesso prezzo: si vede solo se il formato è scritto sullo scontrino, prima e dopo.
    const big = old.filter((p) => p.pack && last.pack && p.pack > last.pack * 1.02 && last.cents >= p.cents * 0.97); if (last.pack && big.length && old.filter((p) => p.pack && p.pack < big[0].pack! * 0.98).length === 0) { out.push({ ...base, kind: 'ridotta', from: big.at(-1)!.pack!, to: last.pack, pct: Math.round((last.u / big.at(-1)!.u - 1) * 100) }); continue; }
    if (old.length < 2) continue; const m = mid(old.map((p) => p.u)); const pct = Math.round((last.u / m - 1) * 100); if (Math.abs(pct) >= 8) out.push({ ...base, kind: pct > 0 ? 'rincaro' : 'calo', from: m, to: last.u, pct }); }
  return out.sort((a, b) => Number(b.kind !== 'calo') - Number(a.kind !== 'calo') || Math.abs(b.pct) - Math.abs(a.pct));
}
export interface Deal { food: string; store: string; cents: number; usual: number; pct: number; url?: string; to?: string; /** scorta possibile prima della scadenza; assente se la durata non è nota */ stock?: number; why: string }
/** Durata certa: tabella con fonte ufficiale, oppure le date lette sulle confezioni già comprate. Mai una regola nostra. */
export function lasts(d: Pick<Data, 'cat' | 'lots'>, food: string, today: string): { days: number; why: string } | null {
  const f = d.cat.get(food); if (!f) return null; const e = estimate(f, 'crudo', 'frigo', today); if (e?.keep) { const z = estimate(f, 'crudo', 'freezer', today); return z ? { days: diff(today, z.date), why: 'congelandolo' } : { days: diff(today, e.date), why: 'in frigorifero' }; }
  const l = d.lots.filter((s) => s.food === food && s.bought && s.expires && !s.est && s.kind === 'crudo').map((s) => diff(s.bought!, s.expires!)).filter((n) => n > 0); return l.length ? { days: Math.min(...l), why: 'secondo le date delle vostre confezioni' } : null;
}
/** Offerte in corso su ciò che comprate davvero, almeno il 15% sotto il prezzo che pagate di solito. */
export function deals(d: Data, b: Buys, today: string): Deal[] {
  const on = new Set(d.stores.filter((s) => s.on).map((s) => s.id)); const P = paid(d.receipts, d.cat).filter((p) => diff(p.date, today) <= 180); const out: Deal[] = [];
  for (const [food, l] of b) { if (l.length < 3) continue; const mine = P.filter((p) => p.food === food); if (mine.length < 2) continue; const usual = mid(mine.map((p) => p.u)); const o = d.prices.filter((p) => p.food === food && p.source === 'api' && on.has(p.store) && p.qty > 0 && active(p, today)).sort((x, y) => unitCents(x) - unitCents(y))[0]; if (!o) continue; const c = unitCents(o), pct = Math.round((1 - c / usual) * 100); if (pct < 15 || pct > 70) continue;
    const r = rate(food, b), s = lasts(d, food, today), have = d.stock.filter((x) => x.food === food && !x.rough).reduce((a, x) => a + x.qty, 0); const usualQty = mid(l.map((x) => x.qty).filter((x) => x > 0)); const max = r && s ? r * s.days * 0.8 - have : 0;
    out.push({ food, store: o.store, cents: c, usual, pct, ...(o.url ? { url: o.url } : {}), ...(o.to ? { to: o.to } : {}), ...(max >= usualQty * 2 ? { stock: Math.floor(max / usualQty) * usualQty } : {}), why: !r ? 'non so ancora quanto ne consumate' : !s ? 'durata non nota: guarda la data sulla confezione' : max >= usualQty * 2 ? `lo finite in tempo ${s.why}` : 'compratene la solita quantità' }); }
  return out.sort((a, c) => Number(!!c.stock) - Number(!!a.stock) || c.pct - a.pct);
}
