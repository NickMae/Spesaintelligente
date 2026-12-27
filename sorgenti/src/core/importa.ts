import type { Catalog } from './catalog';
import type { Ingredient, Recipe } from './recipes';
import { guess, norm } from './text';
import { convert, num } from './units';

/** Siti italiani da consultare. L'app non copia le loro pagine: le apre, e importa solo ciò che incolli o fotografi tu. */
export const SITES = [{ name: 'GialloZafferano', host: 'giallozafferano.it' }, { name: 'Fatto in casa da Benedetta', host: 'fattoincasadabenedetta.it' }, { name: 'Cucchiaio d\'Argento', host: 'cucchiaio.it' }, { name: 'La Cucina Italiana', host: 'lacucinaitaliana.it' }, { name: 'Cookist', host: 'cookist.it' }];
export const siteSearch = (words: string, host?: string) => 'https://www.google.com/search?' + new URLSearchParams({ hl: 'it', q: `ricetta ${words}${host ? ` site:${host}` : ` (${SITES.map((s) => 'site:' + s.host).join(' OR ')})`}` });
export const priceSearch = (name: string, city?: string) => 'https://www.google.com/search?' + new URLSearchParams({ hl: 'it', q: `prezzo ${name} supermercato${city ? ' ' + city : ''}` });

const U = 'kg|gr|grammi|g|ml|cl|dl|litri|litro|lt|l|cucchiaini|cucchiaino|cucchiai|cucchiaio|bicchieri|bicchiere|spicchi|spicchio|pizzichi|pizzico|rametti|rametto|foglie|fette|mazzetti|mazzetto|ciuffi|ciuffo|bustine|bustina|pezzi|q\\.?\\s?b\\.?';
const N = '(?:\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾]?|[½¼¾])'; const ONLY = new RegExp(`^(?:circa\\s+)?(?:${N}(?:\\s*[-–]\\s*${N})?\\s*(?:${U})?|q\\.?\\s?b\\.?)(?:\\s*\\([^)]*\\))?$`, 'i');
const HEAD = /^(preparazione|procedimento|istruzioni|esecuzione|metodo|svolgimento|come (si )?(prepar|fa|cucin)|passaggi)/i; const END = /^(conservazione|consigli|curiosit|commenti|leggi anche|valori nutrizionali|calorie|note\b|ti potrebbe|altre ricette|ricette correlate|condividi|scopri|hai provato|domande)/i;
/** Righe della pagina che non sono ingredienti. Tutto il resto che non si riconosce si mostra: sparire in silenzio è pericoloso per chi ha allergie. */
const NOISE = /^(ingredienti|per (?:la|il|lo|l'|le|gli|i|guarnire|decorare|servire)\b.{0,30}:?$|modifica|aggiungi|calcola|stampa|salva|unità|dose|dosi|difficolt|preparazione|cottura|costo|energia|carboidrat|zuccheri|protein|grassi|fibre|colesterolo|sodio|pubblicit|video|foto|vai a|leggi|scopri|presentazione|\d+$)/i;
const FR: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const val = (s: string) => { const f = s.match(/(\d+)\s*\/\s*(\d+)/); if (f) return Number(f[1]) / Number(f[2]); let t = 0; const m = s.match(/\d+(?:[.,]\d+)?/); if (m) t += num(m[0]); for (const k in FR) if (s.includes(k)) t += FR[k]; return t; };
/** Quantità nell'unità dell'alimento. 0 quando il testo non dà un peso: "quanto basta", mai un numero inventato. */
export function amount(line: string, f: Parameters<typeof convert>[2]): number {
  const m = line.match(new RegExp(`(${N})(?:\\s*[-–]\\s*(${N}))?\\s*(${U})?(?![a-zà-ù])`, 'i')); if (!m) return 0; const v = m[2] ? (val(m[1]) + val(m[2])) / 2 : val(m[1]); const u = (m[3] ?? '').toLowerCase().replace(/\s/g, ''); if (!v || /^q/.test(u)) return 0;
  const k: Record<string, [number, string]> = { grammi: [1, 'g'], litri: [1, 'l'], litro: [1, 'l'], cucchiaio: [15, 'ml'], cucchiai: [15, 'ml'], cucchiaino: [5, 'ml'], cucchiaini: [5, 'ml'], bicchiere: [200, 'ml'], bicchieri: [200, 'ml'] }; if (k[u]) { const q = k[u][1] === 'ml' && f.unit === 'pz' ? null : convert(v * k[u][0], k[u][1], f); return q ? Math.round(q * 100) / 100 : 0; }
  if (/^(kg|gr|g|ml|cl|dl|lt|l)$/.test(u)) { const q = convert(v, u, f); return q ? Math.round(q * 100) / 100 : 0; } return f.unit === 'pz' && (!u || u === 'pezzi') ? v : 0;
}
export interface Draft { recipe: Recipe; unknown: string[] }
/** Ricava una ricetta dal testo di una pagina incollato, o letto da uno screenshot. Va sempre ricontrollata. */
export function parseRecipe(text: string, cat: Catalog, id: string): Draft | null {
  const raw = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/^[\s•·▪●○*\-–]+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean); const url = text.match(/https?:\/\/[^\s)]+/)?.[0]; const L: string[] = [];
  for (const l of raw) { if (/^https?:/.test(l)) continue; const p = L.at(-1); if (p && ONLY.test(l) && !ONLY.test(p) && !HEAD.test(p) && !/^ingredienti/i.test(p) && !/\d/.test(p) && p.length < 60) L[L.length - 1] = `${p} ${l}`; else L.push(l); }
  const head = (l: string) => HEAD.test(l) && !/:\s*\d|\d+\s*min/i.test(l); const at = L.findIndex((l) => /^ingredienti\b/i.test(l)); const s0 = L.findIndex((l, i) => i > at && head(l)); const zone = at >= 0 ? L.slice(at + 1, s0 > 0 ? s0 : undefined) : L.slice(0, s0 > 0 ? s0 : undefined);
  const ing: Ingredient[] = [], unknown: string[] = [], rest: string[] = [];
  for (const l of zone) {
    if (END.test(l)) break; const has = new RegExp(`(^|\\s)${N}|q\\.?\\s?b\\.?`, 'i').test(l); if (l.length > 90 || /[.!?]$/.test(l) && !/q\.?\s?b\.$/i.test(l) && l.length > 45) { rest.push(l); continue; } if (/^(per |dosi|persone|porzioni|difficolt|costo|cottura|kcal)/i.test(l) && !/\d\s*(g|kg|ml)\b/i.test(l)) continue;
    const name = l.replace(/\([^)]*\)/g, ' ').replace(new RegExp(`${N}\\s*(?:${U})?(?![a-zà-ù])`, 'gi'), ' ').replace(/q\.?\s?b\.?/gi, ' ').replace(/^\s*(di|d')\s+/i, '').trim(); if (norm(name).length < 3) continue; const g = guess(name, cat);
    if (g && g.score >= 0.8 && (has || at >= 0)) { if (!ing.some((i) => i.food === g.food.id && i.text === l)) ing.push({ food: g.food.id, qty: amount(l, g.food), text: l, ...(/facoltativ|per guarnire|per decorare/i.test(l) ? { optional: true } : {}) }); } else if (at >= 0 && (has || (l.length <= 60 && !NOISE.test(l)))) unknown.push(l);
  }
  const steps: string[] = []; if (s0 > 0) for (const l of L.slice(s0 + 1)) { if (END.test(l) && l.length < 60) break; if (l.length > 24 && !(HEAD.test(l) && !/[.!]$/.test(l))) steps.push(l.replace(/\s\d{1,2}(?=[\s.,;:]|$)(?!\s*(?:g|kg|ml|l|min|ore|ora|°|cm|gradi|cucchiai|uova|persone|%))/g, (m, o: number, a: string) => (/[a-zà-ù)]$/i.test(a.slice(0, o)) && /^\s?[.,;:]|^$/.test(a.slice(o + m.length)) ? '' : m)).trim()); if (steps.length >= 40) break; }
  if (!ing.length || (!steps.length && ing.length < 2)) return null;
  const T = L.join('\n'); const pers = T.match(/(?:per|dosi per:?|porzioni:?|persone:?)\s*(\d{1,2})(?:\s*[-–]\s*\d+)?\s*(?:person|porzion)?/i) ?? T.match(/(\d{1,2})\s*(?:person|porzion)/i); const mins = [...T.matchAll(/(preparazione|cottura|tempo totale|pronto in)\s*:?\s*(?:(\d+)\s*(?:h|ore?|ora))?\s*(?:e\s*)?(?:(\d+)\s*min)?/gi)].map((m) => [m[1].toLowerCase(), Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)] as const).filter((m) => m[1]); const total = mins.find((m) => /total|pronto/.test(m[0]))?.[1] ?? mins.slice(0, 2).reduce((a, m) => a + m[1], 0);
  const title = (at > 0 ? L.slice(0, at) : L).find((l) => l.length >= 4 && l.length <= 80 && !/\d+\s*(min|kcal)|^(home|menu|cerca|accedi|ricette|salva|stampa|vota|presentazione|difficolt|costo|dosi)/i.test(l)) ?? ''; const F = (c: string) => ing.filter((i) => cat.get(i.food)?.cat === c).reduce((a, i) => a + i.qty * (cat.get(i.food)?.g ?? 1), 0);
  const type = /torta|biscott|crostata|tiramis|budino|crema dolce|muffin|dolc/i.test(title) ? 'dolce' : F('cereali') > 150 || /pasta|risotto|spaghetti|zuppa|minestra|gnocchi|lasagn/i.test(title) ? 'primo' : F('carne') + F('pesce') + F('uova') > 150 ? 'secondo' : 'contorno';
  return { unknown, recipe: { id, name: title, type, minutes: total, level: 1, meals: type === 'dolce' ? ['spuntino'] : ['pranzo', 'cena'], icon: type === 'primo' ? '🍝' : type === 'dolce' ? '🍰' : type === 'secondo' ? '🍳' : '🥗', tools: [], servings: pers ? Math.min(24, Math.max(1, Number(pers[1]))) : 4, ingredients: ing, steps, custom: true, checked: true, ...(unknown.length ? { extra: unknown } : {}), ...(url ? { url } : {}) } };
}
