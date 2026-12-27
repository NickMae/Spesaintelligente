import { canSwap, foodBlocks, hinted, UNKNOWN, unverifiable } from './allergie';
import { isMinor, type Catalog } from './catalog';
import type { Person } from './db';
import { SUBS, type Recipe } from './recipes';

/** Regole per bambini e persone fragili: solo indicazioni prese da queste pagine, riscritte in breve. */
export const CARE = {
  taglio: { name: 'Regione Puglia, linee per la ristorazione scolastica, tabella sul soffocamento', url: 'https://triggiano-api.municipiumapp.it/s3/7460/allegati/2023/menu-invernale-aggiornato/linee-di-indirizzo-per-la-prevenzione-del-soffocamento-da-cibo-in-eta-pediatrica.pdf' },
  miele: { name: 'Istituto Superiore di Sanità, botulismo infantile e miele', url: 'https://www.iss.it/en/sicurezza-microbiologica-degli-alimenti/-/asset_publisher/3dUYTNU4YVv2/content/-il-botulismo-infantile-e-il-miele' },
  crudo: { name: 'CDC, persone più a rischio: sotto i 5 anni, dai 65 in su, gravidanza', url: 'https://www.cdc.gov/food-safety/risk-factors/' },
  uova: { name: 'FoodSafety.gov, uova pastorizzate per le ricette con uovo crudo', url: 'https://www.foodsafety.gov/risk' },
} as const;
export interface Step { text: string; src?: keyof typeof CARE }
export interface Variant { person: Person; /** la stessa cena va bene, con questi accorgimenti */ ok: boolean; steps: Step[]; why: string[] }
/** Come preparare ciò che può andare di traverso. Vale sotto i 5 anni. */
const CUT: [string[], string][] = [
  [['uva', 'ciliegie', 'olive', 'pomodorini', 'mozzarella'], 'in pezzetti di circa 5 mm, senza semi né noccioli'], [['wurstel', 'salsiccia', 'carote'], 'prima per il lungo e poi a pezzetti, mai a rondelle; via pelle e budello'], [['noci', 'mandorle', 'nocciole', 'pistacchi', 'pinoli', 'arachidi', 'anacardi', 'sesamo', 'semi-girasole', 'semi-zucca', 'semi-chia', 'semi-lino'], 'da evitare interi fino a 4-5 anni: solo tritati fini o in farina'], [['orzo', 'mais', 'farro', 'mais-pannocchia', 'muesli'], 'tritati finemente'], [['uvetta', 'prugne-secche', 'albicocche-secche'], 'ammorbidita in acqua e tagliata fine'],
  [['mele', 'sedano', 'ananas', 'finocchi'], 'cotti finché sono morbidi oppure grattugiati fini, senza filamenti'], [['insalata', 'spinaci', 'spinaci-surgelati', 'bietole', 'rucola', 'radicchio', 'cavolo-nero', 'verza', 'cicoria'], 'cotte e tritate, oppure sminuzzate fini se crude'], [['ceci', 'fagioli', 'cannellini', 'piselli', 'lenticchie', 'fave', 'fagioli-neri'], 'cotti finché si schiacciano con la forchetta'], [['scamorza', 'provola'], 'tagliata molto fine'], [['patatine'], 'da evitare fino a 4-5 anni'],
];
const list = (l: string[]) => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l.at(-1)}`;
/** Un piatto solo per tutti: cosa cambia nella porzione di ciascuno. Se non c'è un modo sicuro lo dice, senza inventare. */
export function variants(r: Recipe, people: Person[], cat: Catalog): Variant[] {
  return people.flatMap((p): Variant[] => {
    const steps: Step[] = [], why: string[] = []; let ok = true; const low = (id: string) => cat.get(id)?.name.toLowerCase() ?? id; const young = p.age !== undefined && p.age < 5, frail = young || (p.age !== undefined && p.age >= 65); let allergy = false;
    if (p.allergies.length) { const u = unverifiable(r, cat); if (u.length) { ok = false; why.push(`${UNKNOWN}: ${u.slice(0, 2).join(', ')}`); } for (const h of hinted(r, cat)) if (p.allergies.includes(h.a)) { ok = false; why.push(`${UNKNOWN}: il procedimento nomina ${h.name}`); } }
    for (const i of r.ingredients) for (const id of [i.food, ...(i.also ?? [])]) {
      const f = cat.get(id); if (!f) continue; const b = foodBlocks(f, p); const alcohol = p.age !== undefined && p.age < 18 && (id === 'liquore' || (['vino-bianco', 'vino-rosso', 'birra', 'spumante'].includes(id) && ['dolce', 'bevanda', 'salsa'].includes(r.type)));
      if (!b.length && !alcohol) { if (p.dislikes.includes(id) && id === i.food) steps.push({ text: i.optional || isMinor(f) ? `lascia fuori ${low(id)}` : `metti ${low(id)} a parte` }); continue; }
      why.push(...b); if (b.some((x) => x.startsWith('contiene'))) allergy = true; const sub = id === i.food ? (SUBS[id] ?? []).find(([x]) => canSwap(x, [p], cat)) : undefined;
      if (i.optional) steps.push({ text: `senza ${low(id)}` }); else if (sub) steps.push({ text: `${low(sub[0])} al posto di ${low(id)}${sub[2] ? `, ${sub[2]}` : ''}` }); else if (isMinor(f) || alcohol) steps.push({ text: `senza ${low(id)}` }); else { ok = false; why.push(`${low(id)} è un ingrediente principale`); }
    }
    if (allergy && ok) steps.push({ text: 'prepara la sua porzione per prima, con pentole e utensili puliti: anche le tracce contano' });
    if (p.age !== undefined && p.age < 1) { ok = false; why.push('sotto l\'anno l\'app non ha indicazioni sufficienti: chiedi al pediatra'); if (r.ingredients.some((i) => i.food === 'miele' || i.also?.includes('miele'))) steps.push({ text: 'niente miele prima dei 12 mesi', src: 'miele' }); }
    if (frail && r.rawEgg) { if (r.type === 'dolce') steps.push({ text: 'usa uova pastorizzate, per tutti', src: 'uova' }); else steps.push({ text: 'cuoci la sua porzione finché l\'uovo è ben sodo', src: 'crudo' }); }
    if (frail && r.raw) steps.push({ text: 'cuoci completamente la sua porzione di pesce o carne', src: 'crudo' });
    if (young) for (const [ids, how] of CUT) { const l = [...new Set(r.ingredients.filter((i) => ids.includes(i.food)).map((i) => low(i.food)))]; if (l.length) steps.push({ text: `${list(l)}: ${how}`, src: 'taglio' }); }
    const S = [...new Map(steps.map((s) => [s.text, s])).values()]; return S.length || !ok ? [{ person: p, ok, steps: S, why: [...new Set(why)] }] : [];
  });
}
