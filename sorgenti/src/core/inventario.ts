import type { Habits } from './abitudini';
import type { Catalog, Food } from './catalog';
import { uid, type AppDB, type Move, type Receipt, type Stock } from './db';
import { diff } from './dates';
import { add as load, build, take } from './inventory';
import { estimate } from './storage';
import { put, tx } from './store';

/** Confezione tipica quando non si sa quanto ce n'è. È una stima, e nell'app compare sempre come tale. */
const PACK: Record<string, number> = { cereali: 500, pane: 300, legumi: 400, verdura: 500, frutta: 500, carne: 400, pesce: 300, salumi: 100, uova: 6, latticini: 250, formaggi: 200, condimenti: 300, spezie: 20, dolci: 250, 'frutta secca': 150, bevande: 1000, conserve: 400, altro: 300 };
const OWN: Record<string, number> = { uova: 6, latte: 1000, olio: 750, farina: 1000, zucchero: 1000, sale: 1000, riso: 1000, passata: 700, aglio: 4, limoni: 3, tonno: 160, yogurt: 250, pane: 500, patate: 1500, aceto: 500, miele: 400, caffe: 250 };
export const nominal = (f: Food) => OWN[f.id] ?? (f.unit === 'pz' ? 3 : PACK[f.cat] ?? 300);
/** Giorni in cui, dopo l'acquisto, è ragionevole averne ancora. Per carne e pesce vale il limite in frigorifero. */
const HOLD: Record<string, number> = { cereali: 60, pane: 4, legumi: 60, verdura: 9, frutta: 9, salumi: 14, uova: 21, latticini: 14, formaggi: 25, condimenti: 120, spezie: 180, dolci: 40, 'frutta secca': 90, bevande: 40, conserve: 90, altro: 30 };
export function hold(f: Food): number { if (f.place === 'freezer') return 60; if (f.cat === 'carne' || f.cat === 'pesce') { const e = estimate(f, 'crudo', 'frigo', '2026-01-01'); return e ? diff('2026-01-01', e.date) : 2; } return f.days && (f.cat === 'verdura' || f.cat === 'frutta') ? f.days : HOLD[f.cat] ?? 30; }
export interface Guess { food: string; bought: string; qty: number }
/** Cosa dovrebbe esserci ancora in casa, da scontrini e ritmo d'acquisto. Va confermato con un'occhiata. */
export function probable(receipts: Receipt[], usual: Habits, cat: Catalog, today: string, moves: Move[] = []): Guess[] {
  const last = new Map<string, Guess>(); for (const r of receipts) for (const l of r.lines) { const f = l.food && !l.skip ? cat.get(l.food) : undefined; if (!f || r.date > today) continue; const o = last.get(f.id); if (!o || r.date > o.bought) last.set(f.id, { food: f.id, bought: r.date, qty: l.qty }); else if (r.date === o.bought) o.qty += l.qty; }
  // Già tolto o segnato finito dopo quell'acquisto: non si ripropone.
  const out = new Map<string, string>(); for (const m of moves) if (m.food && m.kind !== 'carico' && (m.kind !== 'correzione' || m.qty <= 0) && m.date > (out.get(m.food) ?? '')) out.set(m.food, m.date);
  return [...last.values()].filter((g) => { if ((out.get(g.food) ?? '') >= g.bought) return false; const f = cat.get(g.food)!; const every = usual.get(g.food)?.every; return diff(g.bought, today) <= Math.min(hold(f), every ? every * 1.4 : 1e9); }).sort((a, b) => (usual.get(b.food)?.score ?? 0) - (usual.get(a.food)?.score ?? 0));
}
/** Riga di dispensa senza peso noto. La scadenza si stima solo da una data d'acquisto vera, e mai già passata. */
export function rough(f: Food, today: string, bought?: string, qty?: number): Stock { const s = build({ food: f, name: f.name, qty: qty || nominal(f), unit: f.unit, place: f.place, bought: bought ?? today }, today); if (!bought) delete s.bought; if (!bought || (s.expires && s.expires < today)) { delete s.expires; delete s.est; delete s.soft; } return { ...s, ...(qty ? {} : { rough: true }) }; }
/** Allinea la dispensa a ciò che è stato spuntato: aggiunge ciò che manca, toglie ciò che è finito. */
export const align = (db: AppDB, stock: Stock[], cat: Catalog, on: Set<string>, shown: Set<string>, from: Map<string, Guess>, today: string) => tx(db, async () => {
  const have = new Set(stock.filter((s) => s.food && s.kind === 'crudo').map((s) => s.food!)); const add = [...on].filter((f) => !have.has(f) && cat.has(f)).map((f) => { const g = from.get(f); return rough(cat.get(f)!, today, g?.bought, g?.qty); });
  // Stesso alimento spuntato lo stesso giorno su due telefoni: è la stessa confezione.
  for (const s of add) { let n = 0; while (await db.stock.get(`inv|${s.food}|${today}|${n}`)) n++; s.id = `inv|${s.food}|${today}|${n}`; }
  if (add.length) await load(db, add, 'Inventario rapido');
  // I proposti e deselezionati si ricordano, così non tornano al prossimo inventario.
  const no = [...from.values()].filter((g) => !on.has(g.food) && !have.has(g.food) && cat.has(g.food)).map((g) => ({ id: uid(), date: today, food: g.food, name: cat.get(g.food)!.name, qty: 0, unit: cat.get(g.food)!.unit, kind: 'correzione', reason: 'Finito' })); if (no.length) await put(db, 'moves', no as never);
  const gone = stock.filter((s) => s.food && s.kind === 'crudo' && shown.has(s.food) && !on.has(s.food)); if (gone.length) await take(db, gone.map((s) => ({ id: s.id, qty: s.qty })), 'correzione', 'Inventario rapido'); return { added: add.length, gone: gone.length };
});
/** Alimenti comuni da spuntare per chi non ha ancora scontrini. */
export const COMMON: Record<'frigo' | 'dispensa' | 'freezer', string[]> = {
  frigo: ['uova', 'latte', 'burro', 'yogurt', 'parmigiano', 'mozzarella', 'formaggio-spalmabile', 'ricotta', 'prosciutto-cotto', 'prosciutto-crudo', 'petto-pollo', 'macinato', 'insalata', 'zucchine', 'carote', 'pomodorini', 'peperoni', 'melanzane', 'finocchi', 'broccoli', 'spinaci', 'funghi', 'limoni', 'mele', 'arance'],
  dispensa: ['pasta', 'riso', 'passata', 'pelati', 'tonno', 'ceci', 'fagioli', 'lenticchie', 'farina', 'pane', 'pangrattato', 'patate', 'cipolla', 'aglio', 'olio', 'aceto', 'sale', 'zucchero', 'brodo', 'olive', 'capperi', 'biscotti', 'fette-biscottate', 'marmellata', 'miele', 'couscous', 'farro', 'polenta', 'banane'],
  freezer: ['piselli', 'spinaci-surgelati', 'minestrone-surgelato', 'bastoncini-pesce', 'merluzzo', 'gamberi', 'patate-fritte', 'pizza-surgelata', 'gelato', 'salmone'],
};
export const soonest = (g: Guess, today: string) => (diff(g.bought, today) === 0 ? 'oggi' : diff(g.bought, today) === 1 ? 'ieri' : `${diff(g.bought, today)} giorni fa`);
