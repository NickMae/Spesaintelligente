import type { Catalog, Food, Unit, Vec } from './catalog';
import { ALLERGENS } from './catalog';
import { OFF, read } from './net';
import { guess, pack } from './text';
/** Legge i codici EAN nella foto, sul telefono. */
export async function codes(img: Blob): Promise<string[]> {
  const z = await import('zxing-wasm/reader'); z.prepareZXingModule({ overrides: { locateFile: (p: string) => new URL(p.endsWith('.wasm') ? './zxing_reader.wasm' : p, document.baseURI).href } });
  const r = await z.readBarcodes(img, { formats: ['EAN13', 'EAN8', 'UPCA'], tryHarder: true, maxNumberOfSymbols: 12 }); return [...new Set(r.filter((x) => x.isValid && check(x.text)).map((x) => x.text))];
}
export function check(c: string) { if (!/^\d{8}$|^\d{12,13}$/.test(c)) return false; const d = [...c.padStart(13, '0')].map(Number); return (10 - (d.slice(0, 12).reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0) % 10)) % 10 === d[12]; }
interface OffReply { status: number; product?: { product_name?: string; product_name_it?: string; brands?: string; quantity?: string; product_quantity?: number | string; product_quantity_unit?: string; categories_tags?: string[]; allergens_tags?: string[]; nutriments?: Record<string, number | string> } }
export interface Product { code: string; name: string; brand?: string; qty?: number; unit: Unit; food?: Food; own: Food | null }
const A: Record<string, string> = { gluten: 'glutine', milk: 'latte', eggs: 'uova', fish: 'pesce', crustaceans: 'crostacei', molluscs: 'molluschi', soybeans: 'soia', peanuts: 'arachidi', nuts: 'frutta a guscio', celery: 'sedano', mustard: 'senape', 'sesame-seeds': 'sesamo', 'sulphur-dioxide-and-sulphites': 'solfiti', lupin: 'lupini' };
const C: [RegExp, string][] = [[/spaghetti|pastas/, 'pasta'], [/yogurts/, 'yogurt'], [/uht-milks|semi-skimmed-milks|milks$/, 'latte'], [/mozzarella/, 'mozzarella'], [/biscuits/, 'biscotti'], [/chocolates/, 'cioccolato'], [/tomato-(purees|sauces)|passata/, 'passata'], [/olive-oils/, 'olio'], [/canned-tunas/, 'tonno'], [/breakfast-cereals/, 'cornflakes'], [/fruit-juices/, 'succo-frutta'], [/waters/, 'acqua'], [/beers/, 'birra'], [/jams/, 'marmellata'], [/rices/, 'riso'], [/chickpeas/, 'ceci'], [/breads/, 'pane'], [/hazelnut-spreads/, 'crema-nocciole'], [/hams/, 'prosciutto-cotto'], [/ice-creams/, 'gelato'], [/sodas/, 'bibita']];
export function parse(code: string, r: OffReply, cat: Catalog): Product | null {
  const p = r.product; const name = (p?.product_name_it || p?.product_name || '').trim(); if (!p || !name) return null; const tags = p.categories_tags ?? []; const byTag = [...tags].reverse().map((t) => C.find(([x]) => x.test(t))?.[1]).find(Boolean); const g = guess(name, cat); const food = (g && g.score >= 0.85 ? g.food : undefined) ?? (byTag ? cat.get(byTag) : undefined);
  const liquid = /^(ml|cl|l)$/i.test(p.product_quantity_unit ?? '') || /\d\s*(ml|cl|l)\b/i.test(p.quantity ?? ''); const unit: Unit = food?.unit ?? (liquid ? 'ml' : 'g'); const q = pack(p.quantity ?? '', { unit, g: food?.g ?? 1 })?.qty ?? (Number(p.product_quantity) > 0 && unit !== 'pz' ? Number(p.product_quantity) : undefined);
  const n = p.nutriments ?? {}; const v = (k: string, m = 1) => { const x = Number(n[k + '_100g']); return Number.isFinite(x) && n[k + '_100g'] !== '' && n[k + '_100g'] !== undefined ? Math.round(x * m * 100) / 100 : null; }; const kcal = v('energy-kcal'); const brand = p.brands?.split(',')[0].trim();
  // L'etichetta del prodotto vale più della voce generica: diventa un alimento a sé, con i suoi allergeni.
  const nutr: Vec = [kcal, v('proteins'), v('carbohydrates'), v('fat'), v('fiber'), v('sugars'), v('saturated-fat'), v('salt'), v('calcium', 1000), v('iron', 1000), v('potassium', 1000), v('vitamin-c', 1000), v('vitamin-d', 1e6), v('vitamin-b12', 1e6), v('vitamin-b9', 1e6)]; const allergens = [...new Set((p.allergens_tags ?? []).map((t) => A[t.replace(/^en:/, '')]).filter((x) => ALLERGENS.includes(x)))];
  const own: Food | null = kcal === null ? null : { id: 'ean-' + code, name: brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} ${brand}` : name, cat: food?.cat ?? 'altro', unit, g: food?.g ?? 1, place: food?.place ?? 'dispensa', allergens, icon: food?.icon ?? '📦', alias: [], nutr, approx: false, source: `Open Food Facts ${code}`, custom: true };
  return { code, name, ...(brand ? { brand } : {}), ...(q ? { qty: q } : {}), unit, ...(food ? { food } : {}), own };
}
export async function lookup(code: string, cat: Catalog): Promise<Product | null> { return parse(code, await read<OffReply>(`${OFF}${code}.json?fields=product_name,product_name_it,brands,quantity,product_quantity,product_quantity_unit,categories_tags,allergens_tags,nutriments`), cat); }
