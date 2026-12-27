import raw from '../data/foods.txt?raw';
import table from '../data/nutrients.json';

export type Unit = 'g' | 'ml' | 'pz';
export type Place = 'frigo' | 'dispensa' | 'freezer' | 'altro';
export const PLACES: Record<Place, string> = { frigo: 'Frigorifero', dispensa: 'Dispensa', freezer: 'Congelatore', altro: 'Altri spazi' };
/** Ordine dei valori: lo stesso di scripts/nutrienti.py. */
export const NUTR = [
  { k: 'kcal', name: 'Calorie', u: 'kcal' }, { k: 'prot', name: 'Proteine', u: 'g' }, { k: 'carb', name: 'Carboidrati', u: 'g' }, { k: 'fat', name: 'Grassi', u: 'g' }, { k: 'fibre', name: 'Fibre', u: 'g' }, { k: 'sugar', name: 'Zuccheri', u: 'g' }, { k: 'sat', name: 'Grassi saturi', u: 'g' }, { k: 'salt', name: 'Sale', u: 'g' },
  { k: 'ca', name: 'Calcio', u: 'mg' }, { k: 'fe', name: 'Ferro', u: 'mg' }, { k: 'pot', name: 'Potassio', u: 'mg' }, { k: 'vc', name: 'Vitamina C', u: 'mg' }, { k: 'vd', name: 'Vitamina D', u: 'µg' }, { k: 'b12', name: 'Vitamina B12', u: 'µg' }, { k: 'fol', name: 'Folati', u: 'µg' },
] as const;
export type Vec = (number | null)[];
export interface Food {
  id: string; name: string; cat: string; unit: Unit;
  /** Grammi per unità (g, ml o pezzo). */
  g: number;
  place: Place; allergens: string[]; icon: string; alias: string[]; keep?: string; days?: number;
  /** Valori per 100 g, null se il dato non esiste. */
  nutr: Vec | null; approx: boolean; source: string; custom?: boolean; /** creato a mano: allergeni letti sull'etichetta */ checked?: boolean;
}
export const ALLERGENS = ['glutine', 'latte', 'uova', 'pesce', 'crostacei', 'molluschi', 'soia', 'arachidi', 'frutta a guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini'];
export const CATS = ['verdura', 'frutta', 'carne', 'pesce', 'salumi', 'uova', 'latticini', 'formaggi', 'legumi', 'cereali', 'pane', 'conserve', 'condimenti', 'spezie', 'dolci', 'frutta secca', 'bevande', 'altro'];
const T = table as unknown as Record<string, (number | null)[]>;
export const BUILTIN: Food[] = raw.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
  const [id, name, cat, unit, g, place, all, icon, sr, alias, keep] = l.split('|');
  const t = T[id];
  return { id, name, cat, unit: unit as Unit, g: Number(g), place: place as Place, allergens: all ? all.split(',') : [], icon, alias: alias ? alias.split(';') : [], ...(keep && !/^\d+$/.test(keep) ? { keep } : {}), ...(/^\d+$/.test(keep ?? '') ? { days: Number(keep) } : {}), nutr: t ? t.slice(1) : null, approx: sr.startsWith('~'), source: t ? `USDA FDC ${t[0]}` : '' };
});
export type Catalog = Map<string, Food>;
export const catalog = (custom: Food[] = []): Catalog => new Map([...BUILTIN, ...custom].map((f) => [f.id, f]));
/** Ingredienti di base che si danno per presenti quando non sono registrati in dispensa. */
export const STAPLES = new Set(['sale', 'pepe', 'acqua', 'olio', 'aceto', 'origano', 'noce-moscata', 'cannella', 'paprika', 'curry']);
export const isMinor = (f?: Food) => !!f && (f.cat === 'spezie' || f.cat === 'condimenti' || ['aglio', 'capperi', 'acciughe', 'limoni', 'zucchero', 'miele', 'lievito-dolci', 'burro', 'pangrattato', 'farina', 'cipolla', 'sedano', 'vino-bianco'].includes(f.id));
