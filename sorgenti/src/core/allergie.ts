import type { Catalog, Food } from './catalog';
import type { Person } from './db';
import type { Recipe } from './recipes';
import { norm } from './text';

/** Alimenti il cui contenuto dipende dalla marca: l'ingrediente è noto, gli allergeni si leggono solo sull'etichetta. */
const LABEL = new Set(['wurstel', 'prosciutto-cotto', 'salame', 'pancetta', 'salsiccia', 'fesa-affettata', 'patatine', 'patate-fritte', 'brodo', 'brodo-carne', 'cioccolato', 'cacao', 'gelato', 'biscotti', 'cracker', 'cornflakes', 'salsa-piccante', 'caramelle', 'marshmallow', 'gallette', 'lievito-dolci', 'curry', 'minestrone-surgelato', 'latte-cocco', 'gelatina', 'colorante', 'zucchero-velo', 'pesto', 'maionese', 'ketchup', 'avena', 'muesli', 'torta']);
export const needsLabel = (f?: Food) => !!f && LABEL.has(f.id);
/** Un alimento creato a mano senza allergeni vale solo se qualcuno ha dichiarato di aver letto l'etichetta. */
export const unchecked = (f: Food) => !!f.custom && f.id.startsWith('mio-') && !f.allergens.length && !f.checked;
/** Parole di cucina che non indicano l'alimento omonimo: "tagliate a bastoncini". */
const LOOSE = new Set(['bastoncini', 'zuppa', 'torta', 'hummus']);
const memo = new WeakMap<Recipe, { cat: Catalog; h: { a: string; name: string }[] }>();
const words = new WeakMap<Catalog, { re: RegExp; a: string[]; name: string }[]>();
const dict = (cat: Catalog) => { let w = words.get(cat); if (!w) { w = [...cat.values()].filter((f) => f.allergens.length).flatMap((f) => [f.name, ...f.alias].map((n) => ({ n: norm(n), f }))).filter((x) => x.n.length > 3 && !LOOSE.has(x.n)).map(({ n, f }) => ({ re: new RegExp(`(^| )${n.replace(/[^a-z0-9 ]/g, '.')}(?= |$)${n === 'farina' ? '(?! (?:di (?:mais|polenta|riso|ceci|castagne|granoturco|mandorle)|gialla))' : ''}`), a: f.allergens, name: f.name.toLowerCase() })); words.set(cat, w); } return w; };
/** Allergeni nominati nel titolo o nel procedimento ma assenti dagli ingredienti: "servi con burro e noci". */
export function hinted(r: Recipe, cat: Catalog): { a: string; name: string }[] {
  const m = memo.get(r); if (m?.cat === cat) return m.h;
  const have = new Set(r.ingredients.flatMap((i) => [i.food, ...(i.also ?? [])]).flatMap((f) => cat.get(f)?.allergens ?? [])); const t = norm([r.name, ...r.steps].join(' ')); const out = new Map<string, string>();
  for (const w of dict(cat)) if (w.a.some((a) => !have.has(a) && !out.has(a)) && w.re.test(t)) for (const a of w.a) if (!have.has(a) && !out.has(a)) out.set(a, w.name); const h = [...out].map(([a, name]) => ({ a, name })); memo.set(r, { cat, h }); return h;
}
export const UNKNOWN = 'Allergeni non verificabili';
/** Cosa di una ricetta non si può verificare, indipendentemente da chi mangia. */
export function unverifiable(r: Recipe, cat: Catalog): string[] {
  const out = [...(r.extra ?? [])]; if (!r.ingredients.length && !out.length) out.push('ingredienti non indicati'); for (const i of r.ingredients) { const f = cat.get(i.food); if (!f) out.push(i.text ?? i.food); else if (unchecked(f)) out.push(f.name); }
  // Fino alla 1.5 l'importazione scartava in silenzio le righe non riconosciute senza quantità.
  if (r.custom && !r.src && !r.checked && r.ingredients.some((i) => i.text)) out.push('ricetta importata prima di questo controllo'); return [...new Set(out)];
}
const MEAT = ['carne', 'salumi']; /** Carne che dal reparto non si vede. */
const HIDDEN = new Set(['brodo-carne', 'strutto', 'gelatina']); const PORK = new Set(['lonza', 'salsiccia', 'costine', 'macinato-maiale', 'strutto', 'gelatina']);
/** Motivi per cui un alimento non va a una persona: allergie prima, poi alimentazione scelta. */
export function foodBlocks(f: Food, p: Person): string[] {
  const out: string[] = []; for (const a of f.allergens) if (p.allergies.includes(a)) out.push(`contiene ${a}`); if (p.allergies.includes(f.id)) out.push(`contiene ${f.name.toLowerCase()}`);
  const fish = f.allergens.some((a) => ['pesce', 'crostacei', 'molluschi'].includes(a));
  if ((p.diet === 'vegetariana' || p.diet === 'vegana') && (MEAT.includes(f.cat) || HIDDEN.has(f.id) || fish)) out.push(`dieta ${p.diet}`);
  if (p.diet === 'vegana' && ((['uova', 'latticini', 'formaggi'].includes(f.cat) && f.id !== 'bevanda-soia') || f.allergens.includes('latte') || f.id === 'miele')) out.push('dieta vegana');
  if (p.diet === 'senza carne' && (MEAT.includes(f.cat) || HIDDEN.has(f.id))) out.push('dieta senza carne'); if (p.diet === 'senza maiale' && (f.cat === 'salumi' || PORK.has(f.id))) out.push('dieta senza maiale'); return out;
}
/** Un sostituto si propone solo se va bene a tutti quelli che mangiano. */
export const canSwap = (id: string, people: Person[], cat: Catalog) => { const f = cat.get(id); return !!f && !people.some((p) => foodBlocks(f, p).length || (p.allergies.length && unchecked(f))); };
/** Ingredienti noti da controllare sull'etichetta, solo se a tavola c'è chi ha allergie. */
export const labels = (r: Recipe, people: Person[], cat: Catalog) => people.some((p) => p.allergies.length) ? [...new Set(r.ingredients.map((i) => cat.get(i.food)).filter((f): f is Food => needsLabel(f)).map((f) => f.name.toLowerCase()))] : [];
