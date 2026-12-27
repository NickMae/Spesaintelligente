import { catalog, type Catalog } from './catalog';
import type { AppDB, Diary, FoodRule, Learned, Move, Person, Photo, PlanMeal, Pref, Prep, Price, Receipt, SavedMenu, ShopItem, Stock, Store } from './db';
import { allRecipes, type Meal, type Recipe } from './recipes';

export interface Settings { meals: Meal[]; timeWeek: number; timeWeekend: number; budget?: number; perKm: number; perStop: number; maxStops: number; sides: boolean; leftovers: boolean }
export const DEFAULTS: Settings = { meals: ['colazione', 'pranzo', 'cena'], timeWeek: 45, timeWeekend: 90, perKm: 20, perStop: 100, maxStops: 2, sides: true, leftovers: true };
export interface Data { people: Person[]; cat: Catalog; recipes: Map<string, Recipe>; prefs: Map<string, Pref>; stock: Stock[]; moves: Move[]; plan: PlanMeal[]; menus: SavedMenu[]; diary: Diary[]; shop: ShopItem[]; stores: Store[]; prices: Price[]; receipts: Receipt[]; preps: Prep[]; rules: Map<string, FoodRule>; learned: Map<string, Learned>; photos: Map<string, Photo>; set: Settings; backupAt: string | null }
export async function load(db: AppDB): Promise<Data> {
  const r = await db.transaction('r', db.tables, () => Promise.all([db.people, db.foods, db.recipes, db.prefs, db.stock, db.moves, db.plan, db.menus, db.diary, db.shop, db.stores, db.prices, db.receipts, db.preps, db.rules, db.learned, db.photos, db.settings].map((t) => (t as import('dexie').Table).toArray()).concat([db.local.get('ultimoBackup') as never])));
  const [people, foods, recipes, prefs, stock, moves, plan, menus, diary, shop, stores, prices, receipts, preps, rules, learned, photos, settings, backup] = r as unknown as [Person[], never[], Recipe[], Pref[], Stock[], Move[], PlanMeal[], SavedMenu[], Diary[], ShopItem[], Store[], Price[], Receipt[], Prep[], FoodRule[], Learned[], Photo[], { id: string; value: unknown }[], { value: string } | undefined];
  const map = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x])); const set = { ...DEFAULTS, ...Object.fromEntries(settings.map((s) => [s.id, s.value])) } as Settings;
  return { people: people.sort((a, b) => a.name.localeCompare(b.name)), cat: catalog(foods), recipes: allRecipes(recipes), prefs: map(prefs), stock, moves, plan: plan.sort((a, b) => a.date.localeCompare(b.date)), menus, diary, shop, stores: stores.sort((a, b) => a.name.localeCompare(b.name)), prices, receipts, preps, rules: map(rules), learned: map(learned), photos: map(photos), set, backupAt: backup?.value ?? null };
}
