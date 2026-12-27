import type { Catalog } from './catalog';
import type { Learned, Receipt, ReceiptLine } from './db';
import { iso } from './dates';
import { guess, norm, pack } from './text';

export const CHAINS = ['Esselunga', 'Eurospin', 'Lidl', 'Aldi', 'Conad', 'Coop', 'Carrefour', 'MD', 'Famila', 'Pam', 'Penny', 'Despar', 'Eurospar', 'Interspar', 'Bennet', 'Iper', 'Tigros', 'Il Gigante', 'Sigma', 'Crai', 'Tigre', 'Todis', "In's", 'Unes', 'Basko', 'Alì', 'Dok', 'Decò', 'Sole 365', 'Tosano', 'Mercatò', 'NaturaSì', 'Iperal', 'Rossetto', 'Prix'];
export interface Parsed { store: string; date: string; dateRead: boolean; total: number; totalRead: boolean; discount: number; lines: ReceiptLine[]; sum: number }
/** "1,99", "1.99", "1 ,99", "-0,50", "0,50-". Solo importi con due decimali. */
const MONEY = /(-\s?)?(\d{1,4})\s?[.,]\s?(\d{2})(\s?-)?(?!\d)/g;
export function money(s: string): { cents: number; at: number }[] { return [...s.matchAll(MONEY)].map((m) => ({ cents: (Number(m[2]) * 100 + Number(m[3])) * (m[1] || m[4] ? -1 : 1), at: m.index! })); }
const SKIP = /^(sub\s?tot|di cui|iva|contant|pagament|bancomat|carta|resto|importo|punti|tessera|cassa|operat|documento|commercial|p\.?\s?iva|partita|via |viale |piazza |corso |tel|euro|descrizione|prezzo|n\.? ?pezzi|numero|articoli|buon[io] past|ticket|grazie|arrivederci|rt |server|trans|aid|pos |aut|visa|mastercard|totale (?:sconti|punti|iva|articoli)|non riscosso|sconto (?:totale)|vendita|prestazione|scontrino)/;
/** L'OCR scambia spesso la G finale per un 6: "2406" è 240 g, "3X1256G" è 3x125 g. Si corregge solo se il numero diventa un formato plausibile. */
export const fixGrams = (s: string) => s.replace(/(\d{2,4}[05])6\s?(?:g|gr)?(?=\s|$)/gi, '$1G');
export function parseReceipt(text: string, cat: Catalog, learned?: Map<string, Learned>, today = iso()): Parsed {
  const L = text.split('\n').map((l) => l.replace(/[|_~«»“”]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean); const flat = norm(L.slice(0, 14).join(' ')); const whole = norm(text);
  const find = (t: string) => CHAINS.find((c) => new RegExp(`(^| )${norm(c)}( |$)`).test(t)) ?? CHAINS.filter((c) => c.length > 4).find((c) => t.includes(norm(c))); const store = find(flat) ?? find(whole) ?? '';
  let date = '', total = 0, totalRead = false;
  for (const m of text.matchAll(/\b(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(20\d{2}|\d{2})\b/g)) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mo = Number(m[2]), d = Number(m[1]); if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) { const s = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (s <= today && s >= '2015-01-01') { date = s; break; } } }
  const lines: ReceiptLine[] = []; let pending: { n: number; each: number; kg?: number } | null = null; let done = false, discount = 0;
  for (const raw of L) {
    const n = norm(raw); const M = money(raw); const last = M.at(-1);
    if (/^t[o0]tale/.test(n) && !/^t[o0]tale (sconti|punti|iva|articoli)/.test(n)) { if (last && !totalRead) { total = Math.abs(last.cents); totalRead = true; } done = true; continue; }
    if (done) continue;
    // Peso o pezzi su riga propria: vale per il prodotto prima o dopo.
    const kg = raw.match(/(\d{1,2})\s?[.,]\s?(\d{3})\s*(?:kg)?\s*[x×*]\s*(?:€|eur)?\s*(\d{1,3}[.,]\d{2})/i); const pcs = raw.match(/^\s*(\d{1,2})\s*(?:pz)?\s*[x×*]\s*(?:€|eur)?\s*(\d{1,3}[.,]\d{2})/i);
    if (kg || pcs) {
      const v = kg ? { n: 1, each: 0, kg: Number(kg[1]) + Number(kg[2]) / 1000 } : { n: Number(pcs![1]), each: Math.round(Number(pcs![2].replace(',', '.')) * 100) }; const name = raw.slice(0, (kg ?? pcs)!.index).trim(); const prev = lines.at(-1); const value = kg ? Math.round(v.kg! * Number(kg[3].replace(',', '.')) * 100) : v.n * v.each;
      if (name.length < 4 && prev && Math.abs(prev.cents - value) <= 1) { setQty(prev, v, cat); continue; }
      if (name.length < 4) { pending = v; continue; }
    }
    if (!last || SKIP.test(n)) continue;
    const name = raw.slice(0, M[0].at).replace(/\b(\d{1,2}([.,]\d{1,2})?\s?%|vi\*?|[*€]|eur)\s*$/i, '').replace(/\s+\d{1,2}([.,]\d{1,2})?\s?%\s*$/, '').replace(/[*€]+$/, '').trim(); const letters = name.replace(/[^a-zA-ZÀ-ú]/g, '').length;
    if (/scont|promo|offerta|abbuono|buono sc|riduz/.test(n) || last.cents < 0) { const c = Math.abs(last.cents); discount += c; const p = lines.at(-1); if (p && c <= p.cents - p.discount) p.discount += c; continue; }
    if (letters < 3 || last.cents === 0) continue;
    const g = guess(name, cat, learned); const pk = pack(fixGrams(name), g?.food); const f = g?.food;
    const l: ReceiptLine = { text: name, name: f?.name ?? name, ...(f ? { food: f.id } : {}), qty: pk?.qty ?? (f?.unit === 'pz' ? 1 : 0), unit: f?.unit ?? pk?.unit ?? 'g', cents: last.cents, discount: 0, ...(f ? {} : { skip: true }) }; const lr = f && learned ? [...learned.values()].find((x) => x.food === f.id && x.qty) : undefined; if (!l.qty && lr?.qty) l.qty = lr.qty;
    if (pending) { setQty(l, pending, cat); pending = null; } lines.push(l);
  }
  const sum = lines.reduce((a, l) => a + l.cents - l.discount, 0); return { store, date: date || today, dateRead: !!date, total: totalRead ? total : sum, totalRead, discount, lines, sum };
}
function setQty(l: ReceiptLine, v: { n: number; kg?: number }, cat: Catalog) { const f = cat.get(l.food ?? ''); if (v.kg) { l.qty = f?.unit === 'pz' ? Math.max(1, Math.round((v.kg * 1000) / f.g)) : Math.round(v.kg * 1000); if (!f) l.unit = 'g'; } else l.qty = (l.qty || (f?.unit === 'pz' ? 1 : 0)) * v.n; }
/** Impronta stabile rispetto a piccoli errori di lettura dei nomi: negozio, data, totale e importi. */
export const fingerprint = (p: Pick<Receipt, 'store' | 'date' | 'total'> & { lines: Pick<ReceiptLine, 'cents'>[] }) => [norm(p.store), p.date, p.total, p.lines.map((l) => l.cents).sort((a, b) => a - b).join('-')].join('|');
export const duplicate = (p: Parameters<typeof fingerprint>[0], old: Receipt[]): Receipt | undefined => old.find((r) => r.hash === fingerprint(p)) ?? old.find((r) => r.date === p.date && r.total === p.total && p.total > 0);
