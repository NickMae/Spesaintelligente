import type { Catalog } from './catalog';
import type { Visual } from './db';
import type { Progress } from './photo';

/** Riconoscimento visivo sul telefono: SigLIP 2 base (Google, Apache 2.0) in ONNX. La foto diventa 768 numeri da confrontare con i nomi degli alimenti. */
const at = (p: string) => new URL('./vision/' + p, document.baseURI).href;
export interface Hit { food: string; p: number; mine?: boolean }
interface Names { ids: [string, string][]; dim: number; scale: number; bias: number; f16: string }
type Session = import('onnxruntime-web').InferenceSession; let ready: Promise<{ run: (x: Float32Array) => Promise<Float32Array>; names: { id: string; v: Float32Array }[]; scale: number; bias: number }> | undefined;
export const half = (u: Uint16Array) => { const o = new Float32Array(u.length); for (let i = 0; i < u.length; i++) { const h = u[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; o[i] = e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15); } return o; };
const bytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
export const unit = (v: Float32Array) => { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n); }; const dot = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export function names(j: Names) { const f = half(new Uint16Array(bytes(j.f16).buffer)); return j.ids.map(([id], i) => ({ id, v: f.subarray(i * j.dim, (i + 1) * j.dim) })); }
export function prepare(p: Progress) {
  return (ready ??= (async () => {
    const ort = await import('onnxruntime-web/wasm'); ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = at(''); const parts: Uint8Array[] = [];
    for (let i = 0; i < 4; i++) { p(`Scarico il riconoscimento, ${i * 25}%`); const r = await fetch(at('siglip.0' + i)); if (!r.ok) throw new Error('modello'); parts.push(new Uint8Array(await r.arrayBuffer())); }
    p('Avvio il riconoscimento'); const all = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of parts) { all.set(x, o); o += x.length; } parts.length = 0;
    const s: Session = await ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }); const j = (await (await fetch(at('vettori.json'))).json()) as Names; const input = s.inputNames[0];
    return { names: names(j), scale: j.scale, bias: j.bias, run: async (x: Float32Array) => { const r = await s.run({ [input]: new ort.Tensor('float32', x, [1, 3, 224, 224]) }, ['pooler_output']); return unit(Float32Array.from(r.pooler_output.data as Float32Array)); } };
  })().catch((e) => { ready = undefined; throw e; }));
}
const small = document.createElement('canvas');
function pixels(c: HTMLCanvasElement, [x0, y0, x1, y1]: number[]) { small.width = small.height = 224; const x = small.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(c, x0 * c.width, y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height, 0, 0, 224, 224); const d = x.getImageData(0, 0, 224, 224).data; const o = new Float32Array(3 * 224 * 224); for (let i = 0; i < 224 * 224; i++) for (let k = 0; k < 3; k++) o[k * 50176 + i] = d[i * 4 + k] / 127.5 - 1; return o; }
/** Ordina gli alimenti per somiglianza. Le correzioni dell'utente vengono prima dei nomi generici. */
export function rank(v: Float32Array, M: { names: { id: string; v: Float32Array }[]; scale: number; bias: number }, mine: { food: string; v: Float32Array }[]): { hits: Hit[]; nothing: number } {
  const best = new Map<string, number>(); let none = -1; for (const n of M.names) { const s = dot(v, n.v); if (n.id === '-') none = Math.max(none, s); else if (s > (best.get(n.id) ?? -1)) best.set(n.id, s); } const p = (s: number) => 1 / (1 + Math.exp(-(s * M.scale + M.bias)));
  const hits: Hit[] = [...best].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([food, s]) => ({ food, p: p(s) })); const near = mine.map((m) => ({ food: m.food, s: dot(v, m.v) })).sort((a, b) => b.s - a.s)[0];
  if (near && near.s >= 0.9) return { hits: [{ food: near.food, p: Math.max(0.9, near.s), mine: true }, ...hits.filter((h) => h.food !== near.food)].slice(0, 6), nothing: 0 }; return { hits, nothing: p(none) };
}
export const pack8 = (v: Float32Array) => btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(v, (x) => Math.max(-127, Math.min(127, Math.round(x * 512)))).buffer))); export const unpack8 = (s: string) => unit(Float32Array.from(new Int8Array(bytes(s).buffer), (x) => x / 512));
export async function identify(c: HTMLCanvasElement, box: number[], mine: Visual[], p: Progress) { const M = await prepare(p); const v = await M.run(pixels(c, box)); return { ...rank(v, M, mine.map((m) => ({ food: m.food, v: unpack8(m.v) }))), v }; }
export interface Found { box: number[]; hits: Hit[]; v: Float32Array; count: number }
const over = (a: number[], b: number[]) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return w <= 0 || h <= 0 ? 0 : (w * h) / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])); };
const area = (b: number[]) => (b[2] - b[0]) * (b[3] - b[1]);
/** Zone da guardare: gli oggetti trovati dal rilevatore, più la foto intera e una griglia per ciò che gli sfugge. */
export function zones(objects: number[][], w: number, h: number): number[][] {
  const out: number[][] = [[0, 0, 1, 1]]; const pad = (b: number[]) => { const x = (b[2] - b[0]) * 0.06, y = (b[3] - b[1]) * 0.06; return [Math.max(0, b[0] - x), Math.max(0, b[1] - y), Math.min(1, b[2] + x), Math.min(1, b[3] + y)]; };
  for (const b of objects.map(pad).filter((x) => area(x) > 0.004 && area(x) < 0.8)) if (out.length < 22 && !out.some((o) => over(o, b) > 0.75 && area(o) / area(b) < 1.7 && area(o) / area(b) > 0.6)) out.push(b);
  const nx = w >= h ? 3 : 2, ny = w >= h ? 2 : 3; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) out.push([x / nx, y / ny, (x + 1) / nx, (y + 1) / ny]); return out;
}
export async function shelf(c: HTMLCanvasElement, objects: number[][], mine: Visual[], cat: Catalog, p: Progress): Promise<Found[]> {
  const Z = zones(objects, c.width, c.height); const out: Found[] = []; await prepare(p);
  for (const [n, box] of Z.entries()) { p(`Riconosco gli alimenti, ${n + 1} di ${Z.length}`); const r = await identify(c, box, mine, p); const h = r.hits.filter((x) => cat.has(x.food)); if (!h.length || h[0].p < (n === 0 ? 0.3 : 0.25) || r.nothing > h[0].p) continue; out.push({ box, hits: h.slice(0, 5), v: r.v, count: 1 }); await new Promise((q) => setTimeout(q)); }
  return group(out);
}
/** Stesso alimento in zone diverse: una riga sola, con il conteggio delle zone che non si sovrappongono. */
export function group(l: Found[]): Found[] { const m = new Map<string, Found & { boxes: number[][] }>(); for (const f of [...l].sort((a, b) => b.hits[0].p - a.hits[0].p)) { const k = f.hits[0].food; const o = m.get(k); if (!o) m.set(k, { ...f, boxes: [f.box] }); else if (!o.boxes.some((b) => over(b, f.box) > 0.35)) { o.boxes.push(f.box); o.count++; } } return [...m.values()].map(({ boxes: _b, ...f }) => f); }
