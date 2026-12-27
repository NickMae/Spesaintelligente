import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cook, cooked, generateWeek, replaceMeals } from '../src/core/actions';
import { canSwap, hinted, labels, UNKNOWN } from '../src/core/allergie';
import { ALLERGENS, BUILTIN, catalog } from '../src/core/catalog';
import { AppDB, uid, type Person, type PlanMeal, type Stock } from '../src/core/db';
import { load } from '../src/core/data';
import { addDays, iso, monday, week } from '../src/core/dates';
import { parseRecipe } from '../src/core/importa';
import { blocks, match } from '../src/core/match';
import { accepted, issues, mealId } from '../src/core/planner';
import { BOOK, expand, proposable, type Recipe } from '../src/core/recipes';
import { collect, merge, open, plain, restore as restoreAll, type Payload } from '../src/core/backup';
import { add, edit, remove, restore, take } from '../src/core/inventory';
import { balances, inTrash, stale } from '../src/core/movimenti';
import { del, put } from '../src/core/store';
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

// Come scriveva la versione 1.5: riga modificata o cancellata, movimento senza confezione.
const v2 = {
  add: async (db: AppDB, s: Stock) => { await put(db, 'stock', s); await put(db, 'moves', { id: uid(), date: today, food: s.food, name: s.name, qty: s.qty, unit: s.unit, kind: 'carico' } as never); },
  take: async (db: AppDB, id: string, q: number, kind = 'consumo') => { const s = (await db.stock.get(id))!; const n = Math.min(q, s.qty); if (s.qty - n <= 0) await del(db, 'stock', id); else await put(db, 'stock', { ...s, qty: s.qty - n }); await put(db, 'moves', { id: uid(), date: today, food: s.food, name: s.name, qty: kind === 'correzione' ? -n : n, unit: s.unit, kind } as never); await wait(); },
  file: async (db: AppDB): Promise<Payload> => ({ ...(await collect(db)), schema: 2 }),
};
/** Il telefono aggiornato: stesso archivio, convertito come fa l'aggiornamento di Dexie. */
const update = async (db: AppDB) => { const n = new AppDB('n' + uid()); await restoreAll(n, await open(plain(await v2.file(db), 't'), '')); return n; };
const wait = () => new Promise((r) => setTimeout(r, 3)); const swap = async (...l: AppDB[]) => { for (let k = 0; k < 2; k++) for (const a of l) for (const b of l) if (a !== b) await merge(a, await collect(b)); };
const q = async (db: AppDB, id: string) => (await db.stock.get(id))?.qty ?? 0; const fresh = async (...foods: [string, number][]) => { const a = new AppDB('a' + uid()); const rows = foods.map(([f, n]) => lot(f, n)); await add(a, rows); return { a, rows }; }; const copy = async (a: AppDB) => { const b = new AppDB('b' + uid()); await merge(b, await collect(a)); return b; };

describe('1.1 movimenti', () => {
  it('due telefoni senza rete usano lo stesso cibo: contano entrambi, una volta sola', async () => { const { a, rows: [s] } = await fresh(['pasta', 1000]); const b = await copy(a); await take(a, [{ id: s.id, qty: 200 }], 'consumo'); await take(b, [{ id: s.id, qty: 300 }], 'consumo'); await swap(a, b); await swap(a, b); expect([await q(a, s.id), await q(b, s.id)]).toEqual([500, 500]); expect((await load(a)).moves.filter((m) => m.kind === 'consumo')).toHaveLength(2); });
  it('finito da uno e usato dall\'altro: non riappare, e non va sotto zero', async () => { const { a, rows: [s] } = await fresh(['pasta', 1000]); const b = await copy(a); await take(a, [{ id: s.id, qty: 1000 }], 'consumo'); await wait(); await take(b, [{ id: s.id, qty: 100 }], 'consumo'); await put(b, 'stock', { ...(await b.stock.get(s.id))!, brand: 'Rossi' }); await swap(a, b); expect([await q(a, s.id), await q(b, s.id)]).toEqual([0, 0]); expect((await load(b)).stock).toEqual([]); await edit(a, { ...(await a.stock.get(s.id))!, qty: 250 }); await swap(a, b); expect(await q(b, s.id)).toBe(250); });
  it('usare un cibo non cancella nome o scadenza cambiati dall\'altro', async () => { const { a, rows: [s] } = await fresh(['pasta', 1000]); const b = await copy(a); await edit(a, { ...(await a.stock.get(s.id))!, name: 'Penne', expires: '2027-05-01' }); await wait(); await take(b, [{ id: s.id, qty: 100 }], 'consumo'); await swap(a, b); expect(await b.stock.get(s.id)).toMatchObject({ name: 'Penne', expires: '2027-05-01', qty: 900 }); });
  it('lo stesso piatto registrato da due telefoni scala una volta; rifarlo sapendolo scala ancora', async () => {
    const { a, rows } = await fresh(['pasta', 1000], ['passata', 1400], ['aglio', 9], ['olio', 900], ['basilico', 90]); await put(a, 'people', person() as never); const b = await copy(a); const r = BOOK.find((x) => x.id === 'pasta-pomodoro')!; const o = { date: today, meal: 'cena' as const, eat: [{ person: 'p1', portions: 1 }], cooked: 2 }; const go = async (db: AppDB) => cook(db, await load(db), r, o); const need = r.ingredients.find((i) => i.food === 'pasta')!.qty / r.servings * 2;
    await go(a); await wait(); await go(b); await swap(a, b); expect(await q(a, rows[0].id)).toBe(1000 - need); expect(await q(b, rows[0].id)).toBe(1000 - need); let d = await load(b); expect(cooked(d, today, 'cena', r.id)).toBe(true); expect(d.stock.filter((s) => s.kind === 'avanzo').map((s) => s.qty)).toEqual([1]); await go(b); await swap(a, b); expect(await q(a, rows[0].id)).toBe(1000 - need * 2); d = await load(a); expect(d.stock.filter((s) => s.kind === 'avanzo')).toHaveLength(2);
  });
  it('tre telefoni, operazioni a caso: stesso risultato, uguale alla somma dei movimenti', async () => {
    let x = 7; const R = (n: number) => (x = (x * 48271) % 2147483647) % n; const { a, rows } = await fresh(['pasta', 5000], ['riso', 3000], ['farina', 900]); const L = [a, await copy(a), await copy(a)];
    for (let i = 0; i < 120; i++) { const db = L[R(3)], s = await db.stock.get(rows[R(3)].id); if (!s) continue; const k = R(10); if (k < 5) await take(db, [{ id: s.id, qty: 1 + R(200) }], R(2) ? 'consumo' : 'buttato'); else if (k === 5) await edit(db, { ...s, qty: R(3000) }); else if (k === 6) await remove(db, [s]); else if (k === 7) await restore(db, [s]); else if (k === 8) await merge(L[R(3)], await collect(db)); else await edit(db, { ...s, note: 'n' + i }); if (R(8) === 0) await wait(); }
    await swap(...L); const st = await Promise.all(L.map(async (db) => (await db.stock.toArray()).map((s) => [s.id, s.qty, s.note, !!s.trash]).sort())); expect(st[1]).toEqual(st[0]); expect(st[2]).toEqual(st[0]); const b = balances(await a.moves.toArray()); for (const [id, n] of st[0]) expect(n).toBe(Math.max(0, Math.round(b.get(id as string)! * 1000) / 1000)); for (const db of L) expect(await merge(db, await collect(L[0]))).toEqual({ added: 0, updated: 0, removed: 0 });
  }, 60000);
});
describe('1.1 migrazione dalla 1.5', () => {
  it('niente si perde: righe, quantità, storico, e i consumi non ancora inviati', async () => {
    const a = new AppDB('a' + uid()); const P = lot('pasta', 1000), P2 = lot('pasta', 400), L = lot('latte', 1000), F = lot('farina', 800); for (const s of [P, P2, L, F]) { await v2.add(a, s); await wait(); } await v2.take(a, P.id, 100); const b = new AppDB('b' + uid()); await restoreAll(b, await collect(a)); const base = await v2.file(a); await wait();
    // Offline, ancora con la 1.5: consumi diversi sugli stessi cibi, e uno finito.
    await v2.take(a, P.id, 200); await v2.take(b, P.id, 300); await v2.take(b, L.id, 1000); await v2.take(a, F.id, 50);
    // A si aggiorna e legge il file vecchio; B arriva dopo, dal suo archivio.
    const A = await update(a); expect(await q(A, P.id)).toBe(700); expect((await load(A)).moves.filter((m) => m.reason !== 'Saldo iniziale')).toHaveLength(7); await merge(A, await open(plain(base, 't'), '')); expect(await q(A, P.id)).toBe(700); await wait(); await take(A, [{ id: P.id, qty: 50 }], 'consumo'); await take(A, [{ id: P2.id, qty: 10 }], 'consumo');
    const B = await update(b); await wait(); await take(B, [{ id: P.id, qty: 5 }], 'consumo'); await swap(A, B); for (const db of [A, B]) expect([await q(db, P.id), await q(db, P2.id), await q(db, L.id), await q(db, F.id)]).toEqual([1000 - 100 - 200 - 300 - 50 - 5, 390, 0, 750]);
    for (const db of [A, B]) expect(await merge(db, await collect(db === A ? B : A))).toEqual({ added: 0, updated: 0, removed: 0 });
  });
  it('l\'aggiornamento dell\'archivio sul telefono conserva tutto', async () => { const { Dexie } = await import('dexie'); const n = 'vecchio' + uid(); const o = new Dexie(n); o.version(1).stores({ people: 'id', foods: 'id', recipes: 'id', prefs: 'id', stock: 'id, food, expires', moves: 'id, date', plan: 'id, date', menus: 'id', diary: 'id, date, person', shop: 'id', stores: 'id', prices: 'id, food, date', receipts: 'id, hash, date', preps: 'id, date', rules: 'id', learned: 'id', photos: 'id', settings: 'id', dead: 'id', local: 'key' }); o.version(2).stores({ visual: 'id, food' }); const s = lot('riso', 700); await o.table('stock').put(s); await o.table('moves').put({ id: 'm', upd: 1, date: today, food: 'riso', name: 'riso', qty: 700, unit: 'g', kind: 'carico' }); await o.table('photos').put({ id: 'f', upd: 1, data: 'x' }); await o.table('local').put({ key: 'famiglia', value: { code: 'SPESA-x' } }); o.close(); const db = new AppDB(n); expect(await q(db, s.id)).toBe(700); expect(await db.photos.count()).toBe(1); expect((await db.local.get('famiglia'))!.value).toEqual({ code: 'SPESA-x' }); expect((await db.moves.toArray()).map((m) => m.id).sort()).toEqual(['ap|' + s.id, 'm']); await take(db, [{ id: s.id, qty: 100 }], 'consumo'); expect(await q(db, s.id)).toBe(600); });
});
describe('1.3 cestino', () => {
  it('trenta giorni, su tutti i telefoni, e si rimette una volta sola', async () => { const { a, rows: [s] } = await fresh(['pasta', 1000]); const b = await copy(a); await remove(a, [s]); await take(b, [{ id: s.id, qty: 200 }], 'consumo'); await swap(a, b); let d = await load(b); expect(d.stock).toEqual([]); expect(d.trash.map((x) => x.id)).toEqual([s.id]); await restore(a, d.trash); await restore(b, d.trash); await swap(a, b); expect([await q(a, s.id), await q(b, s.id)]).toEqual([800, 800]); d = await load(a); expect(d.trash).toEqual([]); await remove(a, d.stock); const r = (await a.stock.get(s.id))!; const D = 86400e3; expect(inTrash(r, r.trash!.at + 29 * D)).toBe(true); expect(inTrash(r, r.trash!.at + 31 * D)).toBe(false); expect(stale([r], [], r.trash!.at + 35 * D)).toEqual([]); expect(stale([r], [], r.trash!.at + 41 * D)).toEqual([s.id]); await restore(a, [r]); expect(await q(a, s.id)).toBe(800); });
});
