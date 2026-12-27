import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateWeek, replaceMeals } from '../src/core/actions';
import { canSwap, hinted, labels, UNKNOWN } from '../src/core/allergie';
import { ALLERGENS, BUILTIN, catalog } from '../src/core/catalog';
import { AppDB, uid, type Person, type PlanMeal, type Stock } from '../src/core/db';
import { load } from '../src/core/data';
import { addDays, iso, monday, week } from '../src/core/dates';
import { parseRecipe } from '../src/core/importa';
import { blocks, match } from '../src/core/match';
import { accepted, issues, mealId } from '../src/core/planner';
import { BOOK, expand, proposable, type Recipe } from '../src/core/recipes';
import { put } from '../src/core/store';
const cat = catalog(); const today = iso();
const person = (x: Partial<Person> = {}): Person => ({ id: 'p1', upd: 1, name: 'Anna', age: 35, diet: 'onnivora', allergies: [], likes: [], dislikes: [], portion: 1, reminders: [], hue: 0, ...x });
const lot = (food: string, qty: number): Stock => ({ id: uid(), upd: 1, food, name: food, qty, full: qty, unit: cat.get(food)!.unit, place: 'dispensa', kind: 'crudo' });
const WIKI = expand(JSON.parse(readFileSync('public/ricette.json', 'utf8')), () => false); const PROP = [...BOOK, ...WIKI.filter(proposable)];

describe('1.4 allergie', () => {
  it('nessuna ricetta ammessa contiene l\'allergene, nemmeno nei sostituti', () => {
    // Dispensa con tutto tranne l'ingrediente: è la situazione in cui l'app propone un sostituto.
    const home = BUILTIN.map((f) => lot(f.id, 1e6)); let subs = 0;
    for (const a of ALLERGENS) { const p = person({ allergies: [a] }); for (const r of PROP) { if (blocks(r, p, cat).length) continue; for (const i of r.ingredients) for (const f of [i.food, ...(i.also ?? [])]) expect(cat.get(f)?.allergens ?? [], `${r.name} ${f}`).not.toContain(a); if (r.src) continue; for (const i of r.ingredients) { const m = match(r, 2, home.filter((s) => s.food !== i.food), cat, today, [p]); for (const l of m.lines) if (l.sub) { subs++; expect(cat.get(l.sub.food)!.allergens, `${r.name}: ${l.sub.food}`).not.toContain(a); } } } }
    expect(subs).toBeGreaterThan(100);
  }, 60000);
  it('riso e glutine: niente orzo o farro; gli altri sì', () => { const r = BOOK.find((x) => x.id === 'risotto-zucca') ?? BOOK.find((x) => /Risotto/.test(x.name))!; const h = [lot('orzo', 1000), lot('farro', 1000)]; const l = (p: Person) => match(r, 2, h, cat, today, [p]).lines.find((x) => x.ing.food === 'riso')!; expect(l(person()).sub?.food).toBe('orzo'); expect(l(person({ allergies: ['glutine'] })).sub).toBeUndefined(); expect(canSwap('salsiccia', [person({ diet: 'vegetariana' })], cat)).toBe(false); });
  it('un ingrediente sconosciuto, anche senza quantità, non sparisce', () => { const x = parseRecipe('Torta\nIngredienti\nFarina 200 g\nUova 2\nGranella croccante\nZefirina bianca\nPer la crema\nPreparazione\nMescola bene tutti gli ingredienti e cuoci in forno.', cat, 'mia-1')!; expect(x.unknown).toEqual(['Granella croccante', 'Zefirina bianca']); const b = blocks(x.recipe, person({ allergies: ['latte'] }), cat); expect(b[0]).toContain(UNKNOWN); expect(blocks(x.recipe, person(), cat)).toEqual([]); });
  it('alimento fuori catalogo o creato senza allergeni dichiarati: non verificabile', () => { const p = person({ allergies: ['latte'] }); const r = (food: string): Recipe => ({ ...BOOK[0], id: 'x', ingredients: [{ food, qty: 1 }], steps: [] }); expect(blocks(r('boh'), p, cat).join()).toContain(UNKNOWN); const mio = (o: object) => catalog([{ ...cat.get('riso')!, id: 'mio-1', name: 'Salsa di zia', custom: true, ...o }]); expect(blocks(r('mio-1'), p, mio({})).join()).toContain(UNKNOWN); expect(blocks(r('mio-1'), p, mio({ checked: true }))).toEqual([]); expect(blocks(r('mio-1'), p, mio({ allergens: ['latte'] }))).toEqual(['contiene latte']); });
  it('le importate prima del controllo vanno ricontrollate; le etichette si segnalano', () => { const p = person({ allergies: ['latte'] }); const old: Recipe = { ...BOOK[0], id: 'mia-9', custom: true, ingredients: [{ food: 'riso', qty: 1, text: 'riso 1 g' }], steps: [] }; expect(blocks(old, p, cat).join()).toContain('importata prima'); expect(blocks({ ...old, checked: true }, p, cat)).toEqual([]); expect(labels({ ...BOOK[0], ingredients: [{ food: 'wurstel', qty: 1 }] }, [p], cat)).toEqual(['würstel']); expect(labels({ ...BOOK[0], ingredients: [{ food: 'wurstel', qty: 1 }] }, [person()], cat)).toEqual([]); });
  it('l\'allergene nominato solo nel procedimento conta', () => { const r = { ...BOOK[0], id: 'k', name: 'Verdure', ingredients: [{ food: 'zucchine', qty: 1 }], steps: ['Taglia a bastoncini e servi con il burro fuso.'] }; expect(hinted(r, cat).map((x) => x.a)).toEqual(['latte']); expect(blocks(r, person({ allergies: ['latte'] }), cat).join()).toContain('burro'); expect(blocks(r, person({ allergies: ['pesce'] }), cat)).toEqual([]); });
  it('allergia aggiunta a menu già fatto: si segnala e si cambia solo quel pasto, anche bloccato', async () => {
    const db = new AppDB('m' + uid()); await put(db, 'people', person() as never); let d = await load(db); const s = addDays(monday(today), 7); const o = { start: s, days: 7, meals: ['cena'] as never, timeWeek: 45, timeWeekend: 90, seed: 5, today, sides: false, leftovers: false }; await generateWeek(db, d, o, week(s)); const milk = BOOK.find((r) => r.meals.includes('cena') && r.ingredients.some((i) => cat.get(i.food)!.allergens.includes('latte')))!; await put<PlanMeal>(db, 'plan', { id: mealId(s, 'cena'), date: s, meal: 'cena', dishes: [milk.id], eaters: ['p1'], locked: true });
    d = await load(db); expect(issues(d.plan, d.recipes, d.people, d.cat, today)).toEqual([]); await put(db, 'people', person({ allergies: ['latte'] }) as never); d = await load(db); const bad = issues(d.plan, d.recipes, d.people, d.cat, today); expect(bad.some((x) => x.m.id === mealId(s, 'cena'))).toBe(true); const ids = bad.map((x) => x.m.id), keep = d.plan.filter((m) => !ids.includes(m.id));
    const m = d.plan.find((x) => x.id === mealId(s, 'cena'))!; expect(issues([{ ...m, seen: accepted(m, d.recipes, d.people, d.cat) }], d.recipes, d.people, d.cat, today)).toEqual([]);
    await replaceMeals(db, d, ids, 3, today); d = await load(db); expect(issues(d.plan, d.recipes, d.people, d.cat, today)).toEqual([]); expect(d.plan).toHaveLength(7); for (const k of keep) expect(d.plan.find((x) => x.id === k.id)!.dishes).toEqual(k.dishes);
  });
});
