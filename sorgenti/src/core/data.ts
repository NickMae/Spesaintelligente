import { catalog, type Catalog } from './catalog';
import type { AppDB, Diary, FoodRule, Learned, Move, Person, Photo, PlanMeal, Pref, Prep, Price, Receipt, SavedMenu, ShopItem, Stock, Store, Visual } from './db';
import { habits, type Habits } from './abitudini';
import { iso } from './dates';
import { EPS, inTrash, valid } from './movimenti';
import type { Typical, Typicals } from './prices';
import { allRecipes, loadWiki, type Meal, type Recipe } from './recipes';

export interface Settings { meals: Meal[]; timeWeek: number; timeWeekend: number; budget?: number; perKm: number; perStop: number; maxStops: number; sides: boolean; leftovers: boolean; /** cucina una volta, mangia due */ batch: boolean; trip?: { from: string; to: string } | null; /** comune per le offerte */ city?: string; radius: number }
export const DEFAULTS: Settings = { meals: ['colazione', 'pranzo', 'cena'], timeWeek: 45, timeWeekend: 90, perKm: 20, perStop: 100, maxStops: 2, sides: true, leftovers: true, batch: true, radius: 10 };
export interface Data { people: Person[]; cat: Catalog; recipes: Map<string, Recipe>; prefs: Map<string, Pref>; stock: Stock[]; /** tutte le righe, anche finite: servono per riconoscere la stessa spesa */ lots: Stock[]; /** eliminati negli ultimi 30 giorni */ trash: Stock[]; moves: Move[]; plan: PlanMeal[]; menus: SavedMenu[]; diary: Diary[]; shop: ShopItem[]; stores: Store[]; prices: Price[]; receipts: Receipt[]; preps: Prep[]; rules: Map<string, FoodRule>; learned: Map<string, Learned>; photos: Map<string, Photo>; visual: Visual[]; set: Settings; /** prezzi tipici online */ typical: Typicals; /** abitudini dagli scontrini */ usual: Habits; backupAt: string | null }
const CAT = catalog();
export async function load(db: AppDB): Promise<Data> {
  await loadWiki((f) => CAT.get(f)?.cat === 'verdura' && !['insalata', 'patate-fritte', 'minestrone-surgelato', 'spinaci-surgelati'].includes(f));
  const r = await db.transaction('r', db.tables, () => Promise.all([db.people, db.foods, db.recipes, db.prefs, db.stock, db.moves, db.plan, db.menus, db.diary, db.shop, db.stores, db.prices, db.receipts, db.preps, db.rules, db.learned, db.photos, db.settings, db.visual].map((t) => (t as import('dexie').Table).toArray()).concat([db.local.get('ultimoBackup') as never, db.local.get('tipici') as never])));
  const [people, foods, recipes, prefs, stock, moves, plan, menus, diary, shop, stores, prices, receipts, preps, rules, learned, photos, settings, visual, backup, tip] = r as unknown as [Person[], never[], Recipe[], Pref[], Stock[], Move[], PlanMeal[], SavedMenu[], Diary[], ShopItem[], Store[], Price[], Receipt[], Prep[], FoodRule[], Learned[], Photo[], { id: string; value: unknown }[], Visual[], { value: string } | undefined, { value: Record<string, { v: Typical | null }> } | undefined];
  const map = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x])); const set = { ...DEFAULTS, ...Object.fromEntries(settings.map((s) => [s.id, s.value])) } as Settings;
  return { people: people.sort((a, b) => a.name.localeCompare(b.name)), cat: catalog(foods), recipes: allRecipes(recipes), prefs: map(prefs), stock: stock.filter((s) => s.qty > EPS), lots: stock, trash: stock.filter((s) => inTrash(s)).sort((a, b) => b.trash!.at - a.trash!.at), moves: valid(moves), plan: plan.sort((a, b) => a.date.localeCompare(b.date)), menus, diary, shop, stores: stores.sort((a, b) => a.name.localeCompare(b.name)), prices, receipts, preps, rules: map(rules), learned: map(learned), photos: map(photos), visual, set, usual: habits(receipts, catalog(foods), iso()), typical: new Map(Object.entries(tip?.value ?? {}).flatMap(([k, x]) => (x.v ? [[k, x.v] as const] : []))), backupAt: backup?.value ?? null };
}
