import Dexie, { type EntityTable } from 'dexie';
import type { Food, Place, Unit } from './catalog';
import type { AnyUnit } from './units';
import type { Kind } from './storage';
import type { Meal, Recipe } from './recipes';
import { upgrade } from './movimenti';

/** Ogni riga ha un id globale e la data di modifica: due telefoni si possono unire senza conflitti. */
export interface Row { id: string; upd: number }
export type Diet = 'onnivora' | 'vegetariana' | 'vegana' | 'senza carne' | 'senza maiale';
export interface Reminder { meal: Meal; time: string; on: boolean }
export interface Person extends Row { name: string; age?: number; sex?: 'f' | 'm'; height?: number; weight?: number; activity?: number; diet: Diet; allergies: string[]; likes: string[]; dislikes: string[]; /** 1 = porzione piena */ portion: number; goals?: { kcal?: number; prot?: number }; notes?: string; reminders: Reminder[]; hue: number }
export interface Stock extends Row { /** quantità non misurata: confezione tipica */ rough?: boolean; food?: string; name: string; brand?: string; qty: number; full: number; unit: AnyUnit; place: Place; bought?: string; expires?: string; /** scadenza stimata, non letta sulla confezione */ est?: boolean; /** durata di sola qualità: passata la data si controlla, non si butta */ soft?: boolean; opened?: string; prepared?: string; frozen?: string; kind: Kind; recipe?: string; /** ingredienti della base pronta, per riusarla in altri piatti */ base?: string; note?: string; /** eliminato: quando e quanto ce n'era */ trash?: { at: number; qty: number }; /** da dove è entrato: spesa segnata in lista o scontrino */ src?: 'lista' | 'scontrino'; store?: string; receipt?: string; /** confermato: non è un doppione */ single?: boolean; /** ultima volta che qualcuno ha confermato che c'è */ checked?: string }
export type MoveKind = 'carico' | 'consumo' | 'buttato' | 'correzione';
export interface Move extends Row { date: string; food?: string; name: string; qty: number; unit: AnyUnit; kind: MoveKind; reason?: string; cents?: number; /** vedi movimenti.ts */ lot?: string; d?: number; once?: string; op?: string; seen?: string[] }
export interface PlanMeal extends Row { date: string; meal: Meal; dishes: string[]; text?: string; out?: boolean; locked?: boolean; eaters: string[]; cooked?: boolean; /** usa avanzi già pronti */ leftover?: string; why?: string[]; /** avvisi letti e accettati da chi ha scelto il piatto */ seen?: string; /** stasera non si cucina */ skip?: boolean; /** porzioni da cucinare quando se ne fanno di più apposta */ cook?: number; /** pasto da cui arrivano gli avanzi previsti */ from?: string; guests?: { n: number; allergies: string[] }; /** via da casa */ trip?: boolean }
export interface SavedMenu extends Row { name: string; days: { offset: number; meal: Meal; dishes: string[]; text?: string; out?: boolean }[] }
export interface DiaryItem { recipe?: string; food?: string; name: string; qty: number; unit: AnyUnit; nutr: (number | null)[] | null; est?: boolean }
export interface Diary extends Row { date: string; meal: Meal; person: string; items: DiaryItem[]; out?: boolean; planned?: string[] }
export interface ShopItem extends Row { food?: string; name: string; unit: AnyUnit; need: number; have: number; buy: number; manual?: boolean; edited?: boolean; removed?: boolean; done?: boolean; why?: string; staple?: boolean; /** primo giorno in cui serve */ first?: string }
export interface Store extends Row { name: string; km: number; on: boolean }
export type PriceSource = 'scontrino' | 'manuale' | 'volantino' | 'api';
export interface Price extends Row { food?: string; name: string; store: string; date: string; cents: number; qty: number; unit: Unit; source: PriceSource; promo?: boolean; from?: string; to?: string; normal?: number; limit?: string; receipt?: string; /** pagina dell'offerta, per citare la fonte */ url?: string; label?: string }
export interface ReceiptLine { text: string; name: string; food?: string; qty: number; unit: Unit; cents: number; discount: number; skip?: boolean }
export interface Receipt extends Row { hash: string; store: string; date: string; total: number; discount: number; lines: ReceiptLine[] }
export interface PrepTask { id: string; kind: 'taglio' | 'cotto' | 'base' | 'intero' | 'porziona'; title: string; food?: string; recipe?: string; qty: number; unit: AnyUnit; active: number; passive: number; order: number; start: number; box: string; keep: string; until: string; freeze?: boolean; meals: string[]; uses: { food: string; qty: number }[]; done?: boolean; stock?: string }
export interface Prep extends Row { date: string; tasks: PrepTask[]; total: number }
export interface Pref extends Row { /** solo per id "pezzo|alimento": grammi di un pezzo scritti dall'utente */ g?: number; stars?: Record<string, number>; fav?: boolean; hidden?: boolean; /** giorni in cui è stato detto "Non mi interessa" */ no?: string[]; /** volte in cui è stato sostituito nel menu */ swap?: number }
/** Regole per alimento: scorta minima, acquisto periodico, preferito. */
export interface FoodRule extends Row { min?: number; every?: number; everyQty?: number; fav?: boolean }
export interface Learned extends Row { food: string; qty?: number }
export interface Photo extends Row { data: string }
/** Impronta visiva di un prodotto confermato dall'utente: 768 numeri, non la foto. */
export interface Visual extends Row { food: string; v: string }
export interface Setting extends Row { value: unknown }
export interface Dead { id: string; table: string; upd: number }

export const SCHEMA = 3;
export const DATA = ['people', 'foods', 'recipes', 'prefs', 'stock', 'moves', 'plan', 'menus', 'diary', 'shop', 'stores', 'prices', 'receipts', 'preps', 'rules', 'learned', 'photos', 'visual', 'settings', 'dead'] as const;
export type TableName = (typeof DATA)[number];

export class AppDB extends Dexie {
  people!: EntityTable<Person, 'id'>; foods!: EntityTable<Food & Row, 'id'>; recipes!: EntityTable<Recipe & Row, 'id'>; prefs!: EntityTable<Pref, 'id'>;
  stock!: EntityTable<Stock, 'id'>; moves!: EntityTable<Move, 'id'>; plan!: EntityTable<PlanMeal, 'id'>; menus!: EntityTable<SavedMenu, 'id'>; diary!: EntityTable<Diary, 'id'>;
  shop!: EntityTable<ShopItem, 'id'>; stores!: EntityTable<Store, 'id'>; prices!: EntityTable<Price, 'id'>; receipts!: EntityTable<Receipt, 'id'>; preps!: EntityTable<Prep, 'id'>;
  rules!: EntityTable<FoodRule, 'id'>; learned!: EntityTable<Learned, 'id'>; photos!: EntityTable<Photo, 'id'>; settings!: EntityTable<Setting, 'id'>; visual!: EntityTable<Visual, 'id'>; dead!: EntityTable<Dead, 'id'>;
  /** Fuori dal backup: PIN e diagnostica valgono solo per questo dispositivo. */
  local!: EntityTable<{ key: string; value: unknown }, 'key'>;
  constructor(name = 'spesa-intelligente') {
    super(name);
    // Regola: una versione pubblicata non si modifica mai, se ne aggiunge un'altra.
    this.version(1).stores({ people: 'id', foods: 'id', recipes: 'id', prefs: 'id', stock: 'id, food, expires', moves: 'id, date', plan: 'id, date', menus: 'id', diary: 'id, date, person', shop: 'id', stores: 'id', prices: 'id, food, date', receipts: 'id, hash, date', preps: 'id, date', rules: 'id', learned: 'id', photos: 'id', settings: 'id', dead: 'id', local: 'key' });
    this.version(2).stores({ visual: 'id, food' });
    this.version(3).stores({ moves: 'id, date, lot' }).upgrade(async (t) => { await t.table('moves').bulkPut(upgrade(await t.table('stock').toArray(), await t.table('moves').toArray(), await t.table('dead').toArray())); });
  }
}
export const uid = () => crypto.randomUUID();
