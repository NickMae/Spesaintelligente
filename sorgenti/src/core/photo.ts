
import type { Catalog, Food } from './catalog';
import { scan } from './text';

/** Tutto avviene sul dispositivo: le immagini restano in memoria e si scartano alla fine. Motori e modelli sono file dell'app. */
const at = (p: string) => new URL(p, document.baseURI).href;
export interface Word { t: string; x: number; y: number; w: number; h: number; conf?: number }
export type Progress = (text: string) => void;
export async function toCanvas(f: Blob, max: number, min = 0): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(f);
  try { const img = new Image(); img.src = url; await img.decode(); const big = Math.max(img.naturalWidth, img.naturalHeight); const k = big > max ? max / big : min && img.naturalWidth < min ? Math.min(3, min / img.naturalWidth) : 1; const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return c; } finally { URL.revokeObjectURL(url); }
}
/** Grigio e contrasto locale: ombre e pieghe dello scontrino pesano meno. */
export function clean(c: HTMLCanvasElement): HTMLCanvasElement {
  const x = c.getContext('2d', { willReadFrequently: true })!; const { width: w, height: h } = c; const d = x.getImageData(0, 0, w, h); const g = new Uint8ClampedArray(w * h); for (let i = 0; i < g.length; i++) g[i] = d.data[i * 4] * 0.3 + d.data[i * 4 + 1] * 0.59 + d.data[i * 4 + 2] * 0.11;
  const S = Math.max(16, Math.round(w / 24)); const gw = Math.ceil(w / S), gh = Math.ceil(h / S); const hi = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const H = new Uint32Array(256); let n = 0; for (let y = gy * S; y < Math.min(h, (gy + 1) * S); y += 2) for (let q = gx * S; q < Math.min(w, (gx + 1) * S); q += 2) { H[g[y * w + q]]++; n++; } let a = 0, v = 255; while (v > 0 && a < n * 0.15) a += H[v--]; hi[gy * gw + gx] = Math.max(60, v); }
  for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const fx = Math.min(gw - 1, Math.max(0, q / S - 0.5)), fy = Math.min(gh - 1, Math.max(0, y / S - 0.5)); const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), ax = fx - x0, ay = fy - y0; const b = (hi[y0 * gw + x0] * (1 - ax) + hi[y0 * gw + x1] * ax) * (1 - ay) + (hi[y1 * gw + x0] * (1 - ax) + hi[y1 * gw + x1] * ax) * ay; const v = Math.max(0, Math.min(255, ((g[y * w + q] / b - 0.45) / 0.5) * 255)); const i = (y * w + q) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0); return c;
}
export function gray(c: HTMLCanvasElement) { const x = c.getContext('2d', { willReadFrequently: true })!; const d = x.getImageData(0, 0, c.width, c.height); const a = d.data; for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11; x.putImageData(d, 0, 0); return c; }
type Reader = import('tesseract.js').Worker; let kept: Promise<Reader> | undefined;
/** Tiene acceso il lettore fra una foto e l'altra; keepReader(false) lo spegne e libera la memoria. */
export const keepReader = (on: boolean) => { if (on) kept ??= reader(); else { void kept?.then((w) => w.terminate()).catch(() => 0); kept = undefined; } };
async function reader(): Promise<Reader> { const { createWorker } = await import('tesseract.js'); const base = at('./ocr/'); return createWorker('ita', 1, { workerPath: base + 'worker.min.js', corePath: base + 'core.wasm.js', langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: false, cacheMethod: 'none', errorHandler: () => undefined }); }
export async function ocr(images: (Blob | HTMLCanvasElement)[], mode: '6' | '11' | '4', p: Progress): Promise<{ text: string; words: Word[] }[]> {
  p('Preparo il lettore di testo'); const mine = kept; const w = await (mine ?? reader());
  try {
    await w.setParameters({ tessedit_pageseg_mode: mode as never, preserve_interword_spaces: '1' }); const out = [];
    for (const [i, im] of images.entries()) { p(images.length > 1 ? `Leggo l'immagine ${i + 1} di ${images.length}` : 'Leggo il testo'); const r = (await w.recognize(im, {}, { text: true, blocks: true })).data; const words: Word[] = (r.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((q) => q.lines.flatMap((l) => l.words.map((x) => ({ t: x.text, x: x.bbox.x0, y: x.bbox.y0, w: x.bbox.x1 - x.bbox.x0, h: x.bbox.y1 - x.bbox.y0, conf: x.confidence }))))); out.push({ text: r.text, words }); }
    return out;
  } finally { if (!mine) await w.terminate(); }
}
/** Nomi letti sulle confezioni. */
export async function labels(img: HTMLCanvasElement, cat: Catalog, p: Progress, quick = false): Promise<{ food: Food; score: number }[]> {
  const cut = (x: number, y: number, z: number, w: number) => { const k = document.createElement('canvas'); k.width = w; k.height = Math.round((w * img.height) / img.width); k.getContext('2d')!.drawImage(img, img.width * x, img.height * y, img.width * z, img.height * z, 0, 0, k.width, k.height); return gray(k); };
  // Intera, in piccolo per le scritte grandi; con una foto sola anche quattro riquadri ingranditi.
  const part = [cut(0, 0, 1, img.width), cut(0, 0, 1, 800), ...(quick ? [] : [[0, 0], [0.42, 0], [0, 0.42], [0.42, 0.42]].map(([x, y]) => cut(x, y, 0.58, 1300)))]; const r = await ocr(part, '11', p); part.forEach(drop);
  return scan(r.map((o) => o.words.filter((w) => (w.conf ?? 0) > 60).map((w) => w.t).join('\n') + '\n' + o.text).join('\n'), cat);
}
/** Libera subito la memoria: su iPhone quella delle immagini è poca. */
export const drop = (c: HTMLCanvasElement) => { c.width = c.height = 0; };
/** Testo di un PDF, riga per riga come si vede. Se è una scansione, le pagine si leggono con l'OCR. */
export async function pdfText(f: Blob, p: Progress): Promise<string> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs'); const w = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'); pdf.GlobalWorkerOptions.workerSrc = w.default;
  const task = pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, useWasm: false, disableFontFace: true } as never); const doc = await task.promise; const out: string[] = [];
  try {
    for (let n = 1; n <= Math.min(doc.numPages, 60); n++) {
      const pg = await doc.getPage(n); const it = ((await pg.getTextContent()).items as { str: string; transform: number[]; width: number; height: number }[]).filter((i) => i.str?.trim()); if (it.length > 5) { out.push(rows(it.map((i) => ({ t: i.str, x: i.transform[4], y: -i.transform[5], w: i.width, h: i.height || 8 })))); continue; }
      const v = pg.getViewport({ scale: 1 }); const s = pg.getViewport({ scale: Math.min(4, 1100 / v.width) }); const c = document.createElement('canvas'); c.width = s.width; c.height = Math.min(s.height, 9000); await pg.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: s } as never).promise; out.push((await ocr([gray(c)], '6', p))[0].text);
    }
  } finally { await task.destroy(); } return out.join('\n');
}
/** Parole con la stessa altezza sulla stessa riga; gli spazi larghi restano, separano nome e prezzo. */
export function rows(w: Word[]): string { const l: Word[][] = []; for (const x of [...w].sort((a, b) => a.y - b.y || a.x - b.x)) { const r = l.at(-1); if (r && Math.abs(r[0].y - x.y) < Math.max(2.5, x.h * 0.4)) r.push(x); else l.push([x]); } return l.map((r) => r.sort((a, b) => a.x - b.x).map((x) => x.t.trimEnd()).join('  ')).join('\n'); }
/** Riduce una foto da tenere nella ricetta: resta nel database locale e nel backup. */
export async function thumb(f: Blob): Promise<string> { return (await toCanvas(f, 900)).toDataURL('image/jpeg', 0.78); }
