import type { Catalog, Food } from './catalog';
import type { Learned } from './db';
import { guess, norm, pack } from './text';

export interface Word { t: string; x: number; y: number; w: number; h: number; conf?: number }
export interface Offer { text: string; food?: Food; cents: number; qty: number; perUnit: boolean; score: number }
/** Riunisce le parole in righe usando la posizione. */
export function rows(words: Word[]): Word[] {
  const L: Word[][] = []; for (const w of [...words].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) { const l = L.find((r) => { const p = r.at(-1)!; return Math.abs(p.y + p.h / 2 - w.y - w.h / 2) < Math.min(p.h, w.h) * 0.6 && w.x - (p.x + p.w) < Math.max(p.h, w.h) * 1.6 && w.x > p.x - 2; }); if (l) l.push(w); else L.push([w]); }
  return L.map((r) => { const x = Math.min(...r.map((w) => w.x)), y = Math.min(...r.map((w) => w.y)); return { t: r.map((w) => w.t).join(' '), x, y, w: Math.max(...r.map((w) => w.x + w.w)) - x, h: Math.max(...r.map((w) => w.y + w.h)) - y }; });
}
const PRICE = /(?:€\s*)?(\d{1,3})\s?[.,]\s?(\d{2})(?!\d)(?:\s*€)?/; const PER = /al (kg|litro|lt|l)\b|€\s*\/\s*(kg|l)|kg\s*€/;
/** Volantini: a ogni prezzo si associa il nome di alimento più vicino. È una proposta da controllare, mai un dato salvato da solo. */
export function readOffers(words: Word[], cat: Catalog, learned?: Map<string, Learned>): Offer[] {
  const R = rows(words); const named = R.map((r) => ({ r, g: guess(r.t.replace(PRICE, ' '), cat, learned) })).filter((x) => x.g && x.g.score >= 0.8 && x.r.t.replace(/[^a-zA-Z]/g, '').length >= 4); const best = new Map<string, Offer & { d: number }>();
  for (const r of R) {
    const m = r.t.match(PRICE); if (!m) continue; const cents = Number(m[1]) * 100 + Number(m[2]); if (cents < 10 || cents > 20000) continue; const per = PER.test(norm(r.t).replace(/euro?/g, '€')) || /al\s*(kg|l)/i.test(r.t);
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2; const near = named.map((n) => ({ n, d: Math.hypot((n.r.x + n.r.w / 2 - cx) * 0.8, n.r.y + n.r.h / 2 - cy) })).sort((a, b) => a.d - b.d)[0]; if (!near || near.d > 14 * Math.max(r.h, near.n.r.h) + 60) continue;
    const f = near.n.g!.food; const around = R.filter((x) => Math.hypot(x.x + x.w / 2 - (near.n.r.x + near.n.r.w / 2), x.y + x.h / 2 - (near.n.r.y + near.n.r.h / 2)) < 7 * near.n.r.h + 30); const pk = pack(near.n.r.t, f) ?? around.map((x) => pack(x.t, f)).find(Boolean) ?? null;
    const o = { text: near.n.r.t, food: f, cents, perUnit: per, qty: per ? (f.unit === 'pz' ? 1 : 1000) : pk?.qty ?? (f.unit === 'pz' ? 1 : 0), score: near.n.g!.score, d: near.d }; const k = near.n.r.t + near.n.r.y; const old = best.get(k);
    // Tra prezzo della confezione e prezzo al kg si tiene il primo, che di solito è il più grande.
    if (!old || (old.perUnit && !per) || (old.perUnit === per && r.h > 0 && near.d < old.d)) best.set(k, o);
  }
  return [...best.values()].map(({ d: _d, ...o }) => o).sort((a, b) => b.score - a.score);
}
