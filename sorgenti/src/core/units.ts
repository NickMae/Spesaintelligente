import type { Food, Unit } from './catalog';
export type AnyUnit = Unit | 'porz';
const n = (v: number, d: number) => v.toLocaleString('it-IT', { maximumFractionDigits: d });
/** 1500 g diventa "1,5 kg"; i pezzi restano pezzi. */
export function qty(v: number, u: AnyUnit): string {
  if (u === 'g') return v >= 1000 ? `${n(v / 1000, 2)} kg` : `${n(v, v < 10 ? 1 : 0)} g`;
  if (u === 'ml') return v >= 1000 ? `${n(v / 1000, 2)} l` : `${n(v, 0)} ml`;
  if (u === 'porz') return v === 1 ? '1 porzione' : `${n(v, 1)} porzioni`;
  return v === 1 ? '1 pezzo' : `${n(v, 1)} pezzi`;
}
export const euro = (c: number) => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
export const num = (s: string | number | undefined | null) => { if (typeof s === 'number') return s; const v = Number(String(s ?? '').trim().replace(/\s/g, '').replace(',', '.')); return Number.isFinite(v) ? v : NaN; };
/** Converte una quantità letta su una confezione nell'unità dell'alimento. null se le unità non si possono confrontare. */
export function convert(v: number, from: string, food: Pick<Food, 'unit' | 'g'>): number | null {
  const f = from.toLowerCase();
  const m: Record<string, [Unit, number]> = { g: ['g', 1], gr: ['g', 1], kg: ['g', 1000], hg: ['g', 100], ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], lt: ['ml', 1000], pz: ['pz', 1], x: ['pz', 1] };
  const e = m[f]; if (!e) return null;
  const [u, k] = e; const q = v * k;
  if (u === food.unit) return q;
  if (u === 'g') return q / food.g;
  if (food.unit === 'g') return u === 'ml' ? q : null; // densità non nota: 1 ml vale 1 g
  return null;
}
export const grams = (v: number, f: Food) => v * f.g;
export const round = (v: number, u: AnyUnit) => (u === 'pz' || u === 'porz' ? Math.round(v * 10) / 10 : Math.round(v * 10) / 10);
