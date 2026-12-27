import raw from '../data/recipes.txt?raw';
export type Meal = 'colazione' | 'pranzo' | 'cena' | 'spuntino';
export const MEALS: Meal[] = ['colazione', 'pranzo', 'cena', 'spuntino'];
export const MEAL_NAME: Record<Meal, string> = { colazione: 'Colazione', pranzo: 'Pranzo', cena: 'Cena', spuntino: 'Spuntino' };
export const TYPES = ['primo', 'secondo', 'piatto unico', 'contorno', 'antipasto', 'dolce', 'pane', 'salsa', 'bevanda', 'colazione', 'spuntino'];
export interface Ingredient { food: string; /** 0 = quanto basta: la fonte non dà una quantità */ qty: number; optional?: boolean; ahead?: 'taglio' | 'cotto' | 'base'; /** riga originale */ text?: string; /** da dove viene la quantità, se non è nella ricetta */ est?: 'pezzi' | 'porzione' | 'tuo' | 'mano'; /** altri alimenti nominati nella riga, per allergie e diete */ also?: string[] }
export interface Recipe {
  id: string; name: string; type: string; minutes: number; level: 1 | 2 | 3; meals: Meal[]; icon: string; tools: string[]; servings: number;
  ingredients: Ingredient[]; steps: string[];
  /** Classe di conservazione se tutto il piatto si può preparare prima. */
  whole?: string; freezes?: boolean; rawEgg?: boolean; /** pesce o carne crudi */ raw?: boolean; custom?: boolean; upd?: number;
  /** Ingredienti che il catalogo non conosce. */
  extra?: string[]; src?: { wiki: 'it' | 'en' | 'art'; page: string; rev: number }; guess?: { time?: boolean; servings?: boolean }; /** abbastanza completa per il menu automatico */ grade?: boolean; /** italiana con tutti gli ingredienti riconosciuti: si può proporre in base alla dispensa */ fit?: boolean; /** indirizzo da cui l'hai importata */ url?: string; /** importata con il controllo di tutte le righe */ checked?: boolean; orig?: string;
}
const M: Record<string, Meal> = { C: 'colazione', P: 'pranzo', D: 'cena', S: 'spuntino' };
function parseAll(text: string): Recipe[] {
  const out: Recipe[] = [];
  for (const l of text.split('\n')) {
    if (!l.trim() || l.startsWith('#')) continue;
    if (l[0] === '=') {
      const [id, name, type, min, level, meals, icon, tools, flags] = l.slice(1).split('|').map((x) => x.trim());
      const fl = (flags ?? '').split(',').map((x) => x.trim());
      const whole = fl.find((f) => f.startsWith('intero='))?.slice(7);
      out.push({ id, name, type, minutes: Number(min), level: Number(level) as 1, meals: [...meals].map((c) => M[c]), icon, tools: tools.split(',').map((t) => t.trim()).filter((t) => t && t !== 'nessuna'), servings: 4, ingredients: [], steps: [], ...(whole ? { whole } : {}), ...(fl.includes('gelo') ? { freezes: true } : {}), ...(fl.includes('uovocrudo') ? { rawEgg: true } : {}) });
    } else if (l[0] === '-') {
      out.at(-1)!.ingredients = l.slice(1).split(';').map((x) => {
        const [food, q, ...rest] = x.trim().split(/\s+/); const a = rest.find((r) => r[0] === '^')?.slice(1);
        return { food, qty: Number(q), ...(rest.includes('?') ? { optional: true } : {}), ...(a ? { ahead: a as 'taglio' } : {}) };
      });
    } else out.at(-1)!.steps.push(l.replace(/^\d+\s+/, ''));
  }
  return out;
}
export const BOOK: Recipe[] = parseAll(raw);
/** Le ricette personali con lo stesso id sostituiscono quelle dell'app. */
export const allRecipes = (custom: Recipe[]) => { const m = new Map([...BOOK, ...WIKI].map((r) => [r.id, r])); for (const c of custom) m.set(c.id, c); return m; };
interface Raw { id: string; n: string; o?: string; y: string; m: number; tg: number; l: 1 | 2 | 3; s: number; sg: number; g: number; i: { x: string; f?: string; q?: number; o?: number; a?: string[] }[]; p: string[]; u: string; r: number; w: 'it' | 'en' | 'art'; b?: number; e: string; c?: number }
export let WIKI: Recipe[] = [];
const MAIN = new Set(['primo', 'secondo', 'piatto unico', 'contorno']); const CUTS = /tritat|affettat|tagliat|a cubett|a dadin|a fett|a rondell|a pezz/i;
export const expand = (l: Raw[], cut: (food: string) => boolean): Recipe[] => l.map((r) => ({
  id: r.id, name: r.n, type: r.y, minutes: r.m, level: r.l, icon: r.e, tools: [], servings: r.s, steps: r.p, meals: MAIN.has(r.y) ? ['pranzo', 'cena'] : r.y === 'dolce' || r.y === 'antipasto' ? ['spuntino'] : /pancake|waffle|muffin|brioche|cornett|crepe|crêpe/i.test(r.n) ? ['colazione'] : [],
  ingredients: r.i.filter((x) => x.f).map((x) => ({ food: x.f!, qty: x.q ?? 0, text: x.x, ...(x.o ? { optional: true } : {}), ...(x.a ? { also: x.a } : {}), ...(x.q && MAIN.has(r.y) && CUTS.test(x.x) && cut(x.f!) ? { ahead: 'taglio' as const } : {}) })),
  ...(r.i.some((x) => !x.f) ? { extra: r.i.filter((x) => !x.f).map((x) => x.x) } : {}), src: { wiki: r.w, page: r.u, rev: r.r }, ...(r.tg || r.sg ? { guess: { ...(r.tg ? { time: true } : {}), ...(r.sg ? { servings: true } : {}) } } : {}), ...(r.g ? { grade: true } : {}), ...(r.b ? { fit: true } : {}), ...(r.o ? { orig: r.o } : {}), ...(r.c === 1 ? { rawEgg: true } : r.c === 2 ? { raw: true } : {}),
}));
let once: Promise<void> | undefined;
/** Ricettario Wikibooks: un file dell'app, disponibile anche offline. Se manca, restano le ricette di base. */
export const loadWiki = (cut: (food: string) => boolean) => (once ??= fetch('./ricette.json').then((r) => { if (!r.ok) throw new Error('ricette'); return r.json(); }).then((j) => { WIKI = expand(j, cut); }).catch(() => { once = undefined; }));
export const link = (s: NonNullable<Recipe['src']>) => s.wiki === 'art' ? 'https://www.gutenberg.org/ebooks/59047' : `https://${s.wiki}.wikibooks.org/w/index.php?title=${encodeURIComponent(s.page.replace(/ /g, '_'))}&oldid=${s.rev}`;
/** Le proposte sono italiane: quelle dell'app, le tue, Wikibooks italiano e Artusi. Le tradotte si trovano solo con la ricerca. */
export const proposable = (r: Recipe) => !r.src || (r.src.wiki !== 'en' && !!(r.grade || r.fit));
export const LEVEL = ['', 'Facile', 'Media', 'Impegnativa'];
/** Sostituzioni con senso in cucina: il rapporto è riferito alla quantità originale. */
export const SUBS: Record<string, [string, number, string][]> = {
  mozzarella: [['scamorza', 0.8, 'più asciutta e saporita'], ['provola', 0.8, 'più decisa'], ['fontina', 0.7, 'fonde bene']],
  scamorza: [['provola', 1, 'stessa consistenza'], ['mozzarella', 1.2, 'sgocciolala bene']],
  provola: [['scamorza', 1, 'stessa consistenza'], ['fontina', 1, 'più dolce']],
  fontina: [['provola', 1, 'fonde bene'], ['scamorza', 1, 'più delicata'], ['gorgonzola', 0.6, 'più intenso']],
  gorgonzola: [['fontina', 1.2, 'più delicata']],
  parmigiano: [['pecorino', 0.8, 'più salato: riduci il sale']],
  pecorino: [['parmigiano', 1.1, 'più dolce']],
  ricotta: [['formaggio-spalmabile', 0.8, 'più cremoso'], ['feta', 0.7, 'più salata, da sbriciolare']],
  feta: [['ricotta', 1.2, 'aggiungi un pizzico di sale'], ['mozzarella', 1, 'più dolce']],
  'formaggio-spalmabile': [['ricotta', 1.2, 'lavorala prima con un cucchiaio']],
  panna: [['formaggio-spalmabile', 0.6, 'sciolto con poca acqua di cottura'], ['ricotta', 0.8, 'frullata con acqua di cottura']],
  burro: [['olio', 0.8, 'sapore diverso, va bene in padella']],
  latte: [['latte-intero', 1, ''], ['bevanda-soia', 1, 'meglio senza zucchero']], 'latte-intero': [['latte', 1, '']],
  yogurt: [['yogurt-greco', 0.9, 'più denso: allungalo con poca acqua']], 'yogurt-greco': [['yogurt', 1.1, 'più liquido']],
  pancetta: [['prosciutto-cotto', 1, 'più delicato, aggiungi un filo d\'olio'], ['salsiccia', 1, 'sgranata']],
  'prosciutto-cotto': [['prosciutto-crudo', 0.8, 'più salato'], ['tacchino', 1, 'da cuocere prima']],
  passata: [['pelati', 1.05, 'schiacciali o frullali'], ['pomodorini', 1.5, 'cuoci qualche minuto in più'], ['pomodori', 1.5, 'cuoci più a lungo']],
  pelati: [['passata', 0.95, ''], ['pomodori', 1.3, 'cuoci più a lungo']],
  pomodorini: [['pomodori', 1, 'a cubetti'], ['pelati', 0.8, 'solo se il piatto è cotto']], pomodori: [['pomodorini', 1, '']],
  pasta: [['pasta-integrale', 1, 'controlla il tempo di cottura']], 'pasta-integrale': [['pasta', 1, '']], pastina: [['pasta', 1, 'corta o spezzata'], ['riso', 0.9, 'per una minestra']],
  riso: [['orzo', 1, 'cuoce più a lungo'], ['farro', 1, 'cuoce più a lungo']], farro: [['orzo', 1, ''], ['riso', 1, 'cuoce prima'], ['couscous', 1, 'solo da idratare']], couscous: [['farro', 1, 'da lessare']],
  pane: [['pane-integrale', 1, ''], ['pancarre', 1, 'tostalo'], ['piadina', 1 / 120, 'scaldata']], 'pane-integrale': [['pane', 1, '']], piadina: [['pane', 100, 'farcito e scaldato']],
  'base-pizza': [['farina', 0.6, 'con acqua, lievito e sale: serve tempo per la lievitazione']],
  'petto-pollo': [['tacchino', 1, 'stessa cottura'], ['lonza', 1, 'a fettine'], ['tofu', 0.9, 'per una versione vegetale']], tacchino: [['petto-pollo', 1, 'stessa cottura']],
  macinato: [['salsiccia', 0.9, 'più saporita, riduci il sale'], ['lenticchie', 0.45, 'secche, da lessare']], manzo: [['petto-pollo', 1, 'più delicato'], ['lonza', 1, '']], lonza: [['petto-pollo', 1, ''], ['tacchino', 1, '']],
  merluzzo: [['orata', 1, 'cottura più breve'], ['salmone', 1, 'più grasso']], salmone: [['orata', 1, 'più delicata'], ['merluzzo', 1, 'aggiungi un filo d\'olio']], orata: [['merluzzo', 1, ''], ['salmone', 1, '']], gamberi: [['calamari', 1, 'ad anelli']],
  ceci: [['cannellini', 1, ''], ['fagioli', 1, ''], ['lenticchie', 0.45, 'secche, da lessare prima']], fagioli: [['cannellini', 1, ''], ['ceci', 1, '']], cannellini: [['fagioli', 1, ''], ['ceci', 1, '']], lenticchie: [['ceci', 2.2, 'già lessati: accorcia la cottura'], ['fagioli', 2.2, 'già lessati: accorcia la cottura']],
  spinaci: [['spinaci-surgelati', 0.9, ''], ['bietole', 1, 'togli le coste più dure']], 'spinaci-surgelati': [['spinaci', 1.1, ''], ['bietole', 1.1, '']],
  zucchine: [['melanzane', 1, 'assorbono più olio'], ['peperoni', 0.9, 'più dolci'], ['carote', 0.9, 'cuociono più a lungo']], melanzane: [['zucchine', 1, 'cuociono prima']], peperoni: [['zucchine', 1.1, ''], ['carote', 1, 'cuociono più a lungo']],
  broccoli: [['cavolfiore', 1, '']], cavolfiore: [['broccoli', 1, '']], verza: [['cavolo-nero', 0.9, ''], ['bietole', 1, 'cuociono prima']], insalata: [['radicchio', 0.9, 'più amaro'], ['rucola', 0.6, 'più piccante']], zucca: [['carote', 0.9, 'dolcezza simile']], funghi: [['zucchine', 1, 'sapore più delicato']], fagiolini: [['piselli', 0.8, ''], ['zucchine', 1, '']], piselli: [['fagiolini', 1, 'a pezzetti']],
  cipolla: [['porri', 1.1, 'più dolci']], porri: [['cipolla', 0.9, 'più decisa']], limoni: [['aceto', 20, 'poche gocce']], basilico: [['prezzemolo', 1, '']], prezzemolo: [['basilico', 1, '']], rosmarino: [['salvia', 1, '']], salvia: [['rosmarino', 1, '']],
  noci: [['mandorle', 1, '']], mandorle: [['noci', 1, '']], miele: [['marmellata', 1, ''], ['zucchero', 0.8, '']], banane: [['mele', 0.7, ''], ['pere', 0.8, '']], mele: [['pere', 1, '']], kiwi: [['mandarini', 1, ''], ['mele', 0.5, '']], avena: [['cornflakes', 0.8, 'più croccanti']], 'vino-bianco': [['brodo', 1, 'con qualche goccia di limone']], 'salsa-soia': [['sale', 0.15, 'sapore diverso']], pangrattato: [['pane', 1.1, 'secco e grattugiato']],
};
