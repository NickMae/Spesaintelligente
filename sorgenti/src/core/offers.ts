import type { Catalog, Food } from './catalog';
import type { AppDB, Price, Store } from './db';
import { iso } from './dates';
import { PV, read } from './net';
import type { Typical } from './prices';
import { del, put, tx } from './store';
import { guess, norm, pack } from './text';
import { convert } from './units';

/** Offerte dei volantini da Prezzi in Vista: API pubblica senza chiave, da citare con un link. Si inviano solo il nome del prodotto e il comune. */
export interface ApiOffer { name: string; brand?: string; price_eur: number; previous_price_eur?: number; size?: string; quantity?: number; quantity_unit?: string; unit_price_eur?: number; unit_price_per?: string; category?: string; store: string; conditions?: string; valid_from?: string; valid_until?: string; availability?: string; distance_km?: number; url: string }
export interface Reply { offers: ApiOffer[]; updated_at?: string; total?: number; error?: { message: string } }
export const SOURCE = { name: 'Prezzi in Vista', url: 'https://www.prezzinvista.it/' };
/** Il nome del catalogo non è sempre quello che si legge sui volantini. */
const TERM: Record<string, string> = { latte: 'latte parzialmente scremato', macinato: 'macinato bovino', manzo: 'fettine bovino', lonza: 'lonza', 'petto-pollo': 'petto di pollo', 'cosce-pollo': 'cosce di pollo', olio: 'olio extravergine', merluzzo: 'filetti di merluzzo', pelati: 'pomodori pelati', passata: 'passata di pomodoro', funghi: 'funghi champignon', tacchino: 'fesa di tacchino', cornflakes: 'cereali', yogurt: 'yogurt', 'formaggio-spalmabile': 'formaggio fresco spalmabile', ceci: 'ceci', fagioli: 'fagioli', piselli: 'piselli', spezzatino: 'spezzatino', biscotti: 'biscotti', insalata: 'insalata', 'base-pizza': 'impasto pizza', farina: 'farina', tonno: 'tonno' };
export const term = (f: Food) => TERM[f.id] ?? f.name.toLowerCase();
/** Prodotti che contengono il nome ma sono altro: pasta ripiena, sughi, dolci, bevande aromatizzate, non alimentari. */
const NOT = /\b(biscott|merend|caramell|gelat|yogurt da bere|detersiv|sapon|shampoo|crema viso|corpo|cane|cani|gatt|croccantin|omogeneizzat|integrator|infuso|tisana|aromatizzat|snack|barrett|torta|panettone|pandoro|budino|dessert|liquor|profum|bagnoschiuma|ammorbid|pannolin|salsa al|condimento con|con sugo|al sugo|ripien|farcit|zuppa|minestra|vellutata|croissant|cornett|sorbett|lasagn|raviol|tortell|ragu|russa|capriccios|anelli|panat|impanat|grigliat|nervett|fondut|tortin|bruschett|baguette|pure|toscanacc|sfoglia|fieno|macadamia|agrodolce|cotto al forno|risotti|pralin|panfiore|brios|essiccat|alla brace|al vapore|focacc|cracker|grissin|chips|patatin|gnocch|precott|da forno|rosmarin|struccant|nutriente|green tea|nivea|gratinat|piatto pronto|insalata di|burger di|crocchett|sofficin|pizza|panin|tramezzin|piadin|frullat|nettar)/g;
const ONLY: Record<string, RegExp> = { salmone: /rio mare|as ?do ?mar|scatol|affumicat/, gamberi: /cozze|vongole|salamoia/, insalata: /tonno|pollo|mare|riso/, banane: /yogurt|yomo|fragola/, cipolla: /insalata/ };
export function accept(o: ApiOffer, f: Food, cat: Catalog): boolean {
  const n = norm(o.name); const own = norm([f.name, ...f.alias].join(' ')); if ([...n.matchAll(NOT)].some((m) => !own.includes(m[1])) || ONLY[f.id]?.test(n) || /igiene|persona|bellezza|animal|pulizia|casa/.test(norm(o.category ?? ''))) return false;
  // Conta ciò che il prodotto è, non ciò con cui è condito: "sorbetto al limone" non è un limone.
  const head = n.split(/\s(?:con|al|allo|alla|alle|ai|agli|all)\s/)[0]; const g = guess(head, cat) ?? guess(o.name, cat); if (f.id !== 'tonno' && (!g || g.food.id !== f.id || g.score < 0.85)) return false;
  return f.id === 'tonno' ? /\btonno\b/.test(head) : guess(head, cat)?.food.id === f.id;
}
export const slug = (s: string) => 'pv-' + norm(s).replace(/ /g, '-');
/** Trasforma un'offerta in un prezzo confrontabile. null se il formato non è noto: niente prezzi al kg inventati. */
export function toPrice(o: ApiOffer, f: Food, today: string, store = slug(o.store)): Omit<Price, 'upd'> | null {
  let cents = Math.round(o.price_eur * 100), qty: number | null = null; if (!(cents > 0)) return null;
  // Uova e simili: il numero scritto nel nome vale più del peso.
  const count = f.unit === 'pz' ? `${norm(o.name)} ${norm(o.size ?? '')}`.match(/\b(\d{1,2})\s?(?:uova|pezzi|pz|piadin\w*)\b/) : null; if (count) qty = Number(count[1]);
  if (!qty && o.quantity && o.quantity_unit) qty = convert(o.quantity, o.quantity_unit, f); if (!qty && o.size) qty = pack(`${o.name} ${o.size}`, f)?.qty ?? null;
  if (!qty && o.unit_price_eur && /^(kg|l|lt|litro)$/i.test(o.unit_price_per ?? '')) { qty = convert(1, /^k/i.test(o.unit_price_per!) ? 'kg' : 'l', f); cents = Math.round(o.unit_price_eur * 100); }
  if (!qty || qty <= 0) return null;
  return { id: `${store}|${f.id}|${norm(o.name).slice(0, 40)}|${cents}`, food: f.id, name: f.name, label: o.name, store, date: o.valid_from ?? today, cents, qty: Math.round(qty * 1000) / 1000, unit: f.unit, source: 'api', promo: true, from: o.valid_from ?? today, to: o.valid_until ?? today, ...(o.previous_price_eur && qty ? { normal: Math.round(o.previous_price_eur * 100) } : {}), ...(o.conditions ? { limit: o.conditions } : {}), url: o.url };
}
export const query = (f: Food, city: string, km: number) => PV + 'offers?' + new URLSearchParams({ query: term(f), city, radius_km: String(km), limit: '25' });
const FRESH = 12 * 3600e3; const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Aggiorna le offerte degli alimenti richiesti, al massimo due al secondo: metà del limite dichiarato dalla fonte. */
export async function refreshOffers(db: AppDB, cat: Catalog, foods: string[], city: string, km: number, o: { force?: boolean; step?: (n: number, tot: number) => void } = {}): Promise<{ foods: number; found: number }> {
  const key = `offerte|${norm(city)}|${km}`; const seen = ((await db.local.get(key))?.value ?? {}) as Record<string, number>; const now = Date.now(); const list = [...new Set(foods)].filter((f) => cat.has(f) && f !== 'acqua' && (o.force || !(now - (seen[f] ?? 0) < FRESH))); let found = 0; const today = iso(); const known = new Map((await db.stores.toArray()).filter((s) => !s.id.startsWith('pv-')).map((s) => [norm(s.name), s.id])); const at = (n: string) => known.get(norm(n)) ?? slug(n);
  for (const [n, id] of list.entries()) {
    o.step?.(n, list.length); const f = cat.get(id)!; const r = await read<Reply>(query(f, city, km)); const good = (r.offers ?? []).filter((x) => accept(x, f, cat)); const rows = [...new Map(good.map((x) => toPrice(x, f, today, at(x.store))).filter((x): x is Price => !!x).map((x) => [x.id, x])).values()];
    await tx(db, async () => {
      await del(db, 'prices', (await db.prices.where('food').equals(id).filter((p) => p.source === 'api').primaryKeys()).filter((k) => !rows.some((x) => x.id === k)) as string[]); await put<Price>(db, 'prices', rows);
      for (const x of good) { const s = at(x.store); const old = await db.stores.get(s); if (!old) await put<Store>(db, 'stores', { id: s, name: x.store, km: Math.round((x.distance_km ?? km) * 10) / 10, on: (x.distance_km ?? 99) <= Math.min(km, 8) }); }
    });
    found += rows.length; seen[id] = now; await db.local.put({ key, value: seen }); if (n < list.length - 1) await wait(550);
  }
  const old = await db.prices.filter((p) => p.source === 'api' && !!p.to && p.to < today).primaryKeys(); if (old.length) await tx(db, () => del(db, 'prices', old as string[]));
  if (list.length) await db.local.put({ key: 'offerteAl', value: new Date().toISOString() }); return { foods: list.length, found };
}
/** Voci dell'osservatorio con prezzo al kg o al litro. Restano fuori quelle a confezione e quelle troppo miste (salmone affumicato e fresco insieme). */
export const TYPICAL: Record<string, string> = { pasta: 'pasta', riso: 'riso', farina: 'farina', zucchero: 'zucchero', mais: 'mais', lenticchie: 'lenticchie', ceci: 'ceci', fagioli: 'fagioli', cannellini: 'fagioli', tonno: 'tonno in scatola', olive: 'olive', passata: 'passata di pomodoro', pesto: 'pesto', 'minestrone-surgelato': 'minestrone', gnocchi: 'gnocchi', olio: 'olio di oliva', 'olio-semi': 'olio di semi', aceto: 'aceto', maionese: 'maionese', biscotti: 'biscotti', cioccolato: 'cioccolato', caffe: 'caffè', cornflakes: 'cereali', 'crema-nocciole': 'crema spalmabile', 'fette-biscottate': 'fette biscottate', miele: 'miele', marmellata: 'marmellata', latte: 'latte', panna: 'panna', yogurt: 'yogurt', burro: 'burro', mascarpone: 'mascarpone', ricotta: 'ricotta', kefir: 'kefir', parmigiano: 'parmigiano reggiano', burrata: 'burrata', mozzarella: 'mozzarella', scamorza: 'scamorza', 'formaggio-spalmabile': 'formaggio spalmabile', pancetta: 'pancetta', wurstel: 'wurstel', gamberi: 'gamberi', merluzzo: 'merluzzo', orata: 'orata', insalata: 'insalata', pomodori: 'pomodori freschi', pomodorini: 'pomodori freschi', patate: 'patate', funghi: 'funghi', spinaci: 'spinaci', mele: 'mele', arance: 'arance', limoni: 'limoni', kiwi: 'kiwi', uva: 'uva', peperoni: 'peperoni', pesche: 'pesche', broccoli: 'broccoli', fragole: 'fragole', pane: 'pane', cracker: 'crackers', piadina: 'piadina', taralli: 'taralli', gelato: 'gelato', 'bastoncini-pesce': 'bastoncini di pesce', 'patate-fritte': 'patatine fritte surgelate', patatine: 'patatine', arachidi: 'arachidi', acqua: 'acqua', 'succo-frutta': 'succo di frutta', birra: 'birra', spumante: 'spumante', 'vino-bianco': 'vino bianco', 'vino-rosso': 'vino rosso' };
export interface Trend { product?: string; prices_are?: string; typical_price_eur?: number; stores_this_week?: { store: string; lowest_price_eur: number }[]; url?: string; error?: unknown }
export function toTypical(r: Trend, f: Food, today: string): Typical | null {
  const u = /\bkg\b|chil/i.test(r.prices_are ?? '') ? 'kg' : /\b(l|lt|litro|liter|litre)\b/i.test(r.prices_are ?? '') ? 'l' : null; const q = u && convert(1, u, f); if (!q || !(r.typical_price_eur! > 0)) return null;
  const s = r.stores_this_week?.[0]; return { cents: (r.typical_price_eur! * 100) / q, date: today, url: r.url ?? SOURCE.url, ...(s ? { low: { store: s.store, cents: (s.lowest_price_eur * 100) / q } } : {}) };
}
const DAYS = 3 * 864e5;
/** Aggiorna i prezzi tipici, al massimo ogni tre giorni. Si invia solo il nome del prodotto. */
export async function refreshTypical(db: AppDB, cat: Catalog, foods: string[]): Promise<number> {
  const all = ((await db.local.get('tipici'))?.value ?? {}) as Record<string, { at: number; v: Typical | null }>; const now = Date.now(); const list = [...new Set(foods)].filter((f) => TYPICAL[f] && cat.has(f) && !(now - (all[f]?.at ?? 0) < DAYS)); const got = new Map<string, Trend>();
  for (const [n, id] of list.entries()) { const t = TYPICAL[id]; if (!got.has(t)) { if (n) await wait(550); got.set(t, await read<Trend>(PV + 'prices?' + new URLSearchParams({ product: t }))); } all[id] = { at: now, v: toTypical(got.get(t)!, cat.get(id)!, iso()) }; await db.local.put({ key: 'tipici', value: all }); }
  return list.length;
}
/** Un negozio già creato da uno scontrino o a mano è lo stesso dell'offerta: niente doppioni. */
export const sameStore = (stores: Store[], name: string) => stores.find((s) => norm(s.name) === norm(name));
