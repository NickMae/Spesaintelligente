import type { Catalog } from './catalog';
import type { Learned, Receipt } from './db';
import { clean, ocr, pdfText, toCanvas, type Progress } from './photo';
import { duplicate, parseReceipt, type Parsed } from './receipt';
import { memo } from './text';

/** Importazione di molti scontrini insieme: PDF dell'area personale, foto, o uno ZIP che li contiene. Ogni foto è uno scontrino. */
export interface Item { id: number; file: string; p: Parsed; state: 'ok' | 'controlla' | 'doppio'; why: string }
export async function expand(files: File[]): Promise<File[]> {
  const out: File[] = []; for (const f of files) { if (!/\.zip$/i.test(f.name) && !/zip/.test(f.type)) { out.push(f); continue; } const { unzipSync } = await import('fflate'); const z = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (x) => /\.(pdf|jpe?g|png|webp|heic|txt)$/i.test(x.name) && !/__MACOSX|\/\./.test(x.name) && x.originalSize < 40e6 }); for (const [n, b] of Object.entries(z)) out.push(new File([b as BlobPart], n.split('/').pop()!, { type: /pdf$/i.test(n) ? 'application/pdf' : /txt$/i.test(n) ? 'text/plain' : 'image/' + n.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg') })); }
  return out;
}
export async function textOf(f: File, p: Progress): Promise<string> { if (/pdf/.test(f.type) || /\.pdf$/i.test(f.name)) return pdfText(f, p); if (/^text\//.test(f.type)) return f.text(); return (await ocr([clean(await toCanvas(f, 2600, 1100))], '6', p))[0].text; }
/** Un file può contenere più scontrini di fila. */
export function split(t: string): string[] { const L = t.split('\n'); const at = L.flatMap((l, i) => (/documento\s+(commerciale|di\s+consegna)/i.test(l) ? [i] : [])); if (at.length < 2) return [t]; const cut = at.map((i, n) => { if (!n) return 0; let j = i; while (j > at[n - 1] + 1 && i - j < 7 && !/^\s*[-=]{6,}\s*$|transazione|cassa/i.test(L[j - 1])) j--; return j; }); return cut.map((c, n) => L.slice(c, cut[n + 1]).join('\n')); }
export function judge(p: Parsed, old: Receipt[], batch: Item[]): Pick<Item, 'state' | 'why'> {
  if (!p.lines.length) return { state: 'controlla', why: 'nessun prodotto letto' }; if (!p.store) return { state: 'controlla', why: 'negozio non letto' }; if (!p.dateRead) return { state: 'controlla', why: 'data non letta' };
  if (duplicate(p, old) || batch.some((b) => b.state !== 'doppio' && b.p.date === p.date && b.p.total === p.total && b.p.store === p.store)) return { state: 'doppio', why: 'già importato' }; if (Math.abs(p.sum - p.total) > 1) return { state: 'controlla', why: 'le righe non tornano con il totale' }; return { state: 'ok', why: '' };
}
export async function readAll(files: File[], cat: Catalog, learned: Map<string, Learned>, old: Receipt[], today: string, step: (s: string) => void): Promise<{ items: Item[]; failed: string[] }> {
  const l = await expand(files); const items: Item[] = [], failed: string[] = []; let id = 0;
  for (const [n, f] of l.entries()) { step(`Leggo ${n + 1} di ${l.length}`); try { const parts = split(await textOf(f, () => undefined)); const first = parseReceipt(parts[0], cat, learned, today); for (const [k, t] of parts.entries()) { const p = k ? parseReceipt(t, cat, learned, today) : first; if (!p.store) p.store = first.store; items.push({ id: id++, file: f.name, p, ...judge(p, old, items) }); } } catch (e) { console.warn('scontrino', e); failed.push(f.name); } await new Promise((r) => setTimeout(r)); }
  return { items, failed };
}
/** Nomi non riconosciuti in tutto il gruppo, dal più frequente: si abbinano una volta sola. */
export function unknown(items: Item[]): { key: string; text: string; n: number }[] { const m = new Map<string, { key: string; text: string; n: number }>(); for (const i of items) if (i.state !== 'doppio') for (const x of i.p.lines) if (!x.food) { const k = memo(x.text); if (!k) continue; const o = m.get(k); if (o) o.n++; else m.set(k, { key: k, text: x.text, n: 1 }); } return [...m.values()].sort((a, b) => b.n - a.n); }
