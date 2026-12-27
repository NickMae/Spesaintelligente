import { addDays } from './dates';
import type { Food } from './catalog';

/**
 * Tempi di conservazione in casa. Quando le fonti danno un intervallo si usa il limite più prudente.
 * Frigorifero a 4 °C o meno, congelatore a -18 °C o meno. I mesi in congelatore riguardano la qualità, non la sicurezza.
 */
export interface Keep { name: string; fridge: number; freezer?: number; source: string; cool?: string; reheat?: string }
export const SOURCES = {
  min: { name: 'Ministero della Salute, decalogo per il frigorifero', url: 'https://www.regione.vda.it/allegato.aspx?pk=39580' },
  iss: { name: 'Istituto Superiore di Sanità, avanzi delle feste (via Unione Sarda)', url: 'https://www.unionesarda.it/salute/natale-avanzi-dei-cibi-in-frigorifero-la-raccomandazione-delliss-non-piu-di-3-giorni-ht0u0r35' },
  fsg: { name: 'FoodSafety.gov (USDA, FDA), Cold Food Storage Chart', url: 'https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts' },
  fsa: { name: 'Food Standards Agency, riso cotto', url: 'https://www.food.gov.uk/safety-hygiene/home-food-fact-checker' },
  ume: { name: 'University of Maine Extension, frutta e verdura tagliate o cotte', url: 'https://extension.umaine.edu/food-health/?p=17702' },
  vt: { name: 'Virginia Cooperative Extension FST-234, durata di frutta e verdura', url: 'https://accomack.ext.vt.edu/content/dam/pubs_ext_vt_edu/FST/FST-234/FST-234-PDF.pdf' },
  nsw: { name: 'NSW Food Authority, avanzi e pasta cotta', url: 'https://www.foodauthority.nsw.gov.au/node/23948' },
} as const;
const COOL = "Dividi in contenitori bassi, raffredda in fretta e metti in frigorifero entro 2 ore dalla cottura.";
const HOT = 'Riscalda fino a 74 °C al centro, fumante, una volta sola.';
export const KEEP: Record<string, Keep> = {
  pollame: { name: 'Pollo e tacchino crudi', fridge: 2, freezer: 9, source: 'min' },
  macinata: { name: 'Carne macinata e salsiccia crude', fridge: 1, freezer: 3, source: 'min' },
  carne: { name: 'Carne fresca a fette o pezzi', fridge: 3, freezer: 4, source: 'min' },
  pesce: { name: 'Pesce e frutti di mare freschi', fridge: 1, freezer: 2, source: 'fsg' },
  salumi: { name: 'Affettati aperti o al banco', fridge: 3, freezer: 1, source: 'min' },
  uovasode: { name: 'Uova sode', fridge: 7, source: 'fsg', cool: COOL },
  avanzi: { name: 'Piatti cotti e avanzi', fridge: 3, freezer: 2, source: 'iss', cool: COOL, reheat: HOT },
  zuppa: { name: 'Zuppe, sughi e legumi cotti', fridge: 3, freezer: 2, source: 'fsg', cool: COOL, reheat: HOT },
  riso: { name: 'Riso cotto', fridge: 1, freezer: 1, source: 'fsa', cool: 'Raffredda il più in fretta possibile, idealmente entro 1 ora: allarga su un vassoio in piccole quantità.', reheat: 'Riscalda finché è fumante ovunque, una volta sola. Oltre 24 ore in frigorifero va buttato.' },
  pasta: { name: 'Pasta cotta', fridge: 2, source: 'nsw', cool: COOL, reheat: HOT },
  verdura: { name: 'Verdure cotte', fridge: 3, freezer: 2, source: 'ume', cool: COOL, reheat: HOT },
  taglio: { name: 'Verdure lavate e tagliate', fridge: 3, source: 'ume', cool: 'Asciuga bene e metti in contenitori chiusi in frigorifero entro 2 ore dal taglio.' },
};
export const THAW = 'Scongela in frigorifero, mai sul piano della cucina. Una volta scongelato consuma entro 24 ore e non ricongelare senza cuocere.';
export const GENERAL = 'Tempi generali per frigorifero a 4 °C e congelatore a -18 °C. Se la confezione riporta una data o un tempo dopo l\'apertura, vale la confezione. Per bambini piccoli, anziani e donne in gravidanza sii più prudente.';

export type Kind = 'crudo' | 'taglio' | 'cotto' | 'base' | 'avanzo';
/** Classe di conservazione di un alimento crudo o di un preparato. */
export function keepClass(food: Food | undefined, kind: Kind, dish?: string): string | undefined {
  if (kind === 'avanzo') return dish && KEEP[dish] ? dish : 'avanzi';
  if (kind === 'base') return 'zuppa';
  if (kind === 'taglio') return food && ['pollame', 'macinata', 'carne', 'pesce'].includes(food.keep ?? '') ? food.keep : 'taglio';
  if (kind === 'cotto') return food?.id === 'riso' ? 'riso' : food?.id === 'uova' ? 'uovasode' : food?.cat === 'verdura' ? 'verdura' : food?.cat === 'cereali' && food.id.startsWith('past') ? 'pasta' : food?.cat === 'legumi' ? 'zuppa' : 'avanzi';
  return food?.keep;
}
/** Classe di un piatto finito: conta l'ingrediente più delicato. Il riso cotto è il caso più severo. */
export const dishClass = (r?: { whole?: string; ingredients: { food: string }[] }) => (!r ? 'avanzi' : r.ingredients.some((i) => i.food === 'riso') ? 'riso' : r.whole ?? (r.ingredients.some((i) => i.food.startsWith('pasta') && i.food !== 'pasta-sfoglia' || i.food === 'pastina' || i.food === 'gnocchi') ? 'pasta' : 'avanzi'));
export const months = (d: string, m: number) => addDays(d, m * 30);
/** Scadenza stimata da fonti generali: serve solo quando sulla confezione non c'è una data. */
export function estimate(food: Food | undefined, kind: Kind, place: string, from: string, dish?: string): { date: string; quality: boolean; keep?: Keep; note: string } | null {
  const k = KEEP[keepClass(food, kind, dish) ?? ''];
  if (place === 'freezer') return k?.freezer ? { date: months(from, k.freezer), quality: true, keep: k, note: `${k.freezer} mesi in congelatore per la qualità` } : null;
  if (k) return { date: addDays(from, k.fridge), quality: false, keep: k, note: `${k.fridge === 1 ? '1 giorno' : `${k.fridge} giorni`} in frigorifero` };
  if (kind === 'crudo' && food?.days) return { date: addDays(from, food.days), quality: true, note: `circa ${food.days} ${food.days === 1 ? 'giorno' : 'giorni'}, controlla l'aspetto` };
  return null;
}
