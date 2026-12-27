import type { Catalog, Food } from './catalog';
import { PV, read } from './net';
import type { ApiOffer, Reply } from './offers';
import type { Word } from './photo';
import { guess, norm, pack, tokens, word } from './text';
import { convert } from './units';

/** Prodotto riconosciuto online dalle parole più grandi della confezione: marca, nome, formato e prezzo. Nessun codice a barre. */
export interface Found { name: string; brand?: string; food?: Food; qty?: number; cents: number; store: string; url: string }
const SKIP = new Set(['ingredienti', 'peso', 'netto', 'offerta', 'nuovo', 'nuova', 'gusto', 'italia', 'italiano', 'italiana', 'prodotto', 'consumarsi', 'entro', 'preferibilmente', 'conservare', 'frigorifero', 'senza', 'con', 'per', 'del', 'della', 'the', 'and', 'qualita', 'fresco', 'fresca', '100']);
/** Le parole grandi sono marca e nome. Numeri, indirizzi e scritte piccole non escono mai. */
export function labelWords(w: Word[]): string[] {
  const l = w.filter((x) => (x.conf ?? 0) >= 65 && /^[a-zà-ù'’.!]{3,}$/i.test(x.t)).map((x) => ({ t: norm(x.t).replace(/[^a-z]/g, ''), h: x.h, x: x.x, y: x.y })).filter((x) => x.t.length >= 3 && !SKIP.has(x.t)); const top = Math.max(0, ...l.map((x) => x.h));
  const out: string[] = []; for (const x of l.filter((y) => y.h >= top * 0.35).sort((a, b) => b.h - a.h).slice(0, 6)) if (!out.includes(x.t)) out.push(x.t); return out.slice(0, 4);
}
export function pick(words: string[], offers: ApiOffer[], cat: Catalog, seen?: string): Found | null {
  let best: Found | null = null, top = 0;
  for (const o of offers) {
    const T = tokens(`${o.brand ?? ''} ${o.name}`); const hit = words.filter((w) => T.some((t) => word(w, t) >= 0.85)).length; if (hit < Math.min(2, words.length)) continue; const g = guess(o.name, cat); const food = g && g.score >= 0.85 ? g.food : undefined;
    // Una sola parola in comune basta soltanto se conferma ciò che si vede nella foto.
    if (hit < 2 && food?.id !== seen) continue; const s = hit * 2 + (food?.id === seen ? 2 : 0) + hit / Math.max(1, T.length) + (o.quantity || o.size ? 0.3 : 0); if (s <= top) continue; top = s; const f = food ?? (seen ? cat.get(seen) : undefined);
    const qty = f ? (o.quantity && o.quantity_unit ? convert(o.quantity, o.quantity_unit, f) : null) ?? pack(`${o.name} ${o.size ?? ''}`, f)?.qty : undefined; best = { name: o.name, ...(o.brand ? { brand: o.brand } : {}), ...(food ? { food } : {}), ...(qty ? { qty: Math.round(qty) } : {}), cents: Math.round(o.price_eur * 100), store: o.store, url: o.url };
  }
  return best;
}
export async function searchLabel(words: string[], cat: Catalog, seen?: string): Promise<Found | null> {
  if (!words.length || (words.length < 2 && !seen)) return null; const name = seen ? cat.get(seen)?.name.toLowerCase().split(' ')[0] : undefined; const tries = [words.slice(0, 3), words.slice(0, 2), ...(name && !words.includes(name) ? [[words[0], name]] : [])]; const done = new Set<string>();
  for (const t of tries) { const q = t.join(' '); if (done.has(q) || q.length < 5) continue; done.add(q); const r = await read<Reply>(PV + 'offers?' + new URLSearchParams({ query: q, limit: '10' })); const b = pick(words, r.offers ?? [], cat, seen); if (b) return b; await new Promise((ok) => setTimeout(ok, 550)); }
  return null;
}
