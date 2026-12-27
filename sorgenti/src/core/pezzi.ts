import table from '../data/pezzi.json';
import type { Catalog } from './catalog';
import type { Pref } from './db';
import type { Ingredient } from './recipes';

/**
 * "1 cipolla", "2 fette": la ricetta conta i pezzi, la spesa ha bisogno dei grammi. In ordine: il peso che hai scritto tu l'ultima volta,
 * la tabella USDA dei pezzi, e per carne e pesce la porzione ufficiale italiana per ogni persona. Sempre segnato come stima; se non c'è una fonte resta "quanto basta".
 */
export const PORTION = { pesce: 150, carne: 100, name: 'LARN 2024, porzioni per adulti', url: 'https://www.ats-brescia.it/documents/3432658/78612060/Porzioni+standard+degli+alimenti+per+la+popolazione+adulta.pdf/2ce817e7-0713-bbe6-56c7-767285a575dd' } as const;
export type Est = 'pezzi' | 'porzione' | 'tuo' | 'mano';
const T = table as Record<string, Partial<Record<'piccolo' | 'medio' | 'grande' | 'fetta' | 'foglia', number>>>;
const WORDS: Record<string, number> = { mezzo: 0.5, mezza: 0.5, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, otto: 8, dieci: 10 }; const FR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
/** Misure che non sono pezzi interi: qui non si indovina. */
const VAGUE = /q\.?\s?b\b|quanto basta|bustin|pizzic|ramett|noce|noci di|ciuff|bicchier|cucchia|confezion|scatol|vasett|panett|cubett|mancia|barattol|\bbust[ae]\b|mazz|rotol|dadolat|tritat|fil[oi]\b|succo|scorz|buccia|\d\s*(?:g|gr|grammi|kg|hg|ml|cl|dl|l|lt|litr[oi])\b/i;
/** Quanti pezzi dice la riga, se lo dice. */
export function count(line: string): number | null {
  const l = line.toLowerCase().replace(/\([^)]*\d[^)]*\)/g, ' '); if (VAGUE.test(l)) return null; const f = l.match(/(\d+)\s*\/\s*(\d+)/); if (f && Number(f[2])) return Number(f[1]) / Number(f[2]);
  const m = l.match(/(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+))?\s*([½¼¾])?/); if (m) { const a = Number(m[1].replace(',', '.')); return (m[2] ? (a + Number(m[2])) / 2 : a) + (m[3] ? FR[m[3]] : 0); } const g = l.match(/[½¼¾]/); if (g) return FR[g[0]];
  const w = l.match(/(?:^|\s)(mezz[oa]|un[oa]?|due|tre|quattro|cinque|sei|otto|dieci)\s/); return w ? WORDS[w[1]] : null;
}
export function estimate(i: Ingredient, cat: Catalog, servings: number, prefs?: Map<string, Pref>): { qty: number; est: Est } | null {
  const f = cat.get(i.food); const line = i.text ?? ''; if (!f || !line) return null; const n = count(line); if (!n || n > 60) return null; const part = /\bfett[ae]\b/i.test(line) ? 'fetta' : /\bfogli[ae]\b/i.test(line) ? 'foglia' : null; const r = (x: number) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
  if (f.unit === 'pz') return part ? null : /spicch/i.test(line) && f.id !== 'aglio' ? null : { qty: n, est: 'mano' };
  const own = part ? undefined : prefs?.get('pezzo|' + f.id)?.g; if (own && f.unit === 'g') return { qty: r(n * own), est: 'tuo' }; if (f.unit !== 'g') return null;
  const t = T[f.id]; if (t) { const g = part ? t[part] : /piccol/i.test(line) ? t.piccolo ?? t.medio : /grand|gross/i.test(line) ? t.grande ?? t.medio : t.medio ?? t.grande ?? t.piccolo; return g ? { qty: r(n * g), est: 'pezzi' } : null; }
  return f.cat === 'pesce' || f.cat === 'carne' ? { qty: servings * PORTION[f.cat], est: 'porzione' } : null;
}
/** Completa solo le quantità che mancano. Ciò che ha scritto una persona non si tocca, anche se è zero. */
export const fill = (l: Ingredient[], cat: Catalog, servings: number, prefs?: Map<string, Pref>): Ingredient[] => l.map((i) => { if ((i.qty && i.est !== 'porzione') || i.est === 'mano') return i; const e = estimate(i, cat, servings, prefs); return e ? { ...i, qty: e.qty, est: e.est } : i; });
export const why = (i: Ingredient, servings: number): string => (i.est === 'pezzi' ? 'Stima, peso medio di un pezzo secondo USDA' : i.est === 'tuo' ? 'Stima, con il peso che hai scritto tu l\'ultima volta' : i.est === 'porzione' ? `Stima, porzione ufficiale di parte da mangiare per ${servings} ${servings === 1 ? 'persona' : 'persone'} (LARN). Il pesce intero pesa di più` : '');
/** Peso di un pezzo ricavato da una correzione, da ricordare per la prossima volta. */
export function lesson(i: Ingredient, cat: Catalog): { id: string; g: number } | null { const f = cat.get(i.food); const n = i.text ? count(i.text) : null; return i.est === 'mano' && f?.unit === 'g' && i.qty > 0 && n && !/\bfett[ae]\b|\bfogli[ae]\b/i.test(i.text!) ? { id: 'pezzo|' + f.id, g: Math.round((i.qty / n) * 10) / 10 } : null; }
