import type { Word } from './flyer';
import type { Catalog, Food } from './catalog';
import { scan } from './text';

/** Tutto avviene sul dispositivo: le immagini restano in memoria e si scartano alla fine. Motori e modelli sono file dell'app. */
const at = (p: string) => new URL(p, document.baseURI).href;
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
export async function ocr(images: (Blob | HTMLCanvasElement)[], mode: '6' | '11' | '4', p: Progress): Promise<{ text: string; words: Word[] }[]> {
  p('Preparo il lettore di testo'); const { createWorker } = await import('tesseract.js'); const base = at('./ocr/');
  const w = await createWorker('ita', 1, { workerPath: base + 'worker.min.js', corePath: base + 'core.wasm.js', langPath: base.replace(/\/$/, ''), workerBlobURL: false, gzip: false, cacheMethod: 'none', errorHandler: () => undefined });
  try {
    await w.setParameters({ tessedit_pageseg_mode: mode as never, preserve_interword_spaces: '1' }); const out = [];
    for (const [i, im] of images.entries()) { p(images.length > 1 ? `Leggo l'immagine ${i + 1} di ${images.length}` : 'Leggo il testo'); const r = (await w.recognize(im, {}, { text: true, blocks: true })).data; const words: Word[] = (r.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((q) => q.lines.flatMap((l) => l.words.map((x) => ({ t: x.text, x: x.bbox.x0, y: x.bbox.y0, w: x.bbox.x1 - x.bbox.x0, h: x.bbox.y1 - x.bbox.y0, conf: x.confidence }))))); out.push({ text: r.text, words }); }
    return out;
  } finally { await w.terminate(); }
}
export interface Seen { food: Food; count: number; score: number; by: 'etichetta' | 'forma' }
/** Classi del modello COCO che corrispondono ad alimenti del catalogo. Le altre non si traducono in alimenti. */
const COCO: Record<string, string> = { banana: 'banane', apple: 'mele', orange: 'arance', broccoli: 'broccoli', carrot: 'carote' };
const LABELS: Record<number, string> = { 44: 'bottle', 52: 'banana', 53: 'apple', 55: 'orange', 56: 'broccoli', 57: 'carrot' };
/** Riconosce le forme: SSD MobileNet v2 allenato su COCO, eseguito con TensorFlow.js. Solo frutta e verdura sfuse comuni e bottiglie. */
export async function shapes(c: HTMLCanvasElement, p: Progress): Promise<{ label: string; score: number; box: number[] }[]> {
  p('Preparo il riconoscimento delle forme'); const tf = await import('@tensorflow/tfjs-core'); const { loadGraphModel } = await import('@tensorflow/tfjs-converter'); await import('@tensorflow/tfjs-backend-cpu'); await import('@tensorflow/tfjs-backend-webgl');
  if (!(await tf.setBackend('webgl').catch(() => false))) await tf.setBackend('cpu'); await tf.ready();
  const model = await loadGraphModel(at('./vision/model.json')); const out: { label: string; score: number; box: number[] }[] = [];
  try {
    // La foto intera più quattro riquadri sovrapposti: gli oggetti piccoli in fondo al ripiano si vedono meglio.
    const T = [[0, 0, 1, 1], [0, 0, 0.6, 0.6], [0.4, 0, 0.6, 0.6], [0, 0.4, 0.6, 0.6], [0.4, 0.4, 0.6, 0.6]];
    for (const [n, [x, y, w, h]] of T.entries()) {
      p(`Guardo la foto, parte ${n + 1} di ${T.length}`); const k = document.createElement('canvas'); k.width = Math.round(c.width * w); k.height = Math.round(c.height * h); k.getContext('2d')!.drawImage(c, c.width * x, c.height * y, c.width * w, c.height * h, 0, 0, k.width, k.height);
      const t = tf.tidy(() => tf.expandDims(tf.cast(tf.browser.fromPixels(k), 'int32'))); const r = (await model.executeAsync(t)) as import('@tensorflow/tfjs-core').Tensor[]; const scores = await r[0].data(), boxes = await r[1].data(); const [, N, C] = r[0].shape as number[]; const B = r[1].shape.length === 4 ? 4 : r[1].shape[2]!;
      for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const s = scores[i * C + j]; const label = LABELS[j + 1]; if (!label || s < 0.45) continue; const o = i * B; out.push({ label, score: s, box: [x + boxes[o + 1] * w, y + boxes[o] * h, x + boxes[o + 3] * w, y + boxes[o + 2] * h] }); }
      tf.dispose([t, ...r]);
    }
  } finally { model.dispose(); }
  return nms(out);
}
const iou = (a: number[], b: number[]) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (w <= 0 || h <= 0) return 0; const i = w * h, A = (a[2] - a[0]) * (a[3] - a[1]), B = (b[2] - b[0]) * (b[3] - b[1]); return Math.max(i / (A + B - i), (i / Math.min(A, B)) * 0.7); };
export const nms = <T extends { label: string; score: number; box: number[] }>(l: T[]): T[] => { const out: T[] = []; for (const x of [...l].sort((a, b) => b.score - a.score)) if (!out.some((o) => o.label === x.label && iou(o.box, x.box) > 0.45)) out.push(x); return out; };
/** Foto di frigorifero o dispensa: etichette lette con l'OCR e forme riconosciute. Il risultato va sempre confermato. */
export async function lookInside(f: Blob, cat: Catalog, vision: boolean, p: Progress): Promise<{ seen: Seen[]; bottles: number; text: string }> {
  const c = await toCanvas(f, 2200, 1400); const seen = new Map<string, Seen>(); let bottles = 0;
  if (vision) for (const s of await shapes(await toCanvas(f, 1100), p)) { const id = COCO[s.label]; if (!id) { bottles++; continue; } const o = seen.get(id); if (o) { o.count++; o.score = Math.max(o.score, s.score); } else seen.set(id, { food: cat.get(id)!, count: 1, score: s.score, by: 'forma' }); }
  // Foto intera più quattro riquadri: ogni zona ha luce e colori diversi. In grigio, perché sul colore il lettore perde le scritte chiare.
  gray(c); const half = [[0, 0, 1], [0, 0, 0.58], [0.42, 0, 0.58], [0, 0.42, 0.58], [0.42, 0.42, 0.58]].map(([x, y, z]) => { const k = document.createElement('canvas'); k.width = Math.round(c.width * z); k.height = Math.round(c.height * z); k.getContext('2d')!.drawImage(c, c.width * x, c.height * y, k.width, k.height, 0, 0, k.width, k.height); return k; });
  const text = (await ocr(half, '11', p)).map((r) => r.words.filter((w) => (w.conf ?? 0) > 45).map((w) => w.t).join('\n') + '\n' + r.text).join('\n');
  for (const g of scan(text, cat)) if (!seen.has(g.food.id)) seen.set(g.food.id, { food: g.food, count: 1, score: g.score * 0.9, by: 'etichetta' });
  return { seen: [...seen.values()].sort((a, b) => b.score - a.score), bottles, text };
}
/** PDF: si usa il testo contenuto nel file; se manca, la pagina viene disegnata e letta con l'OCR. */
export async function pdfWords(f: Blob, page: number, p: Progress): Promise<{ words: Word[]; pages: number; ocr: boolean }> {
  p('Apro il PDF'); const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs'); const w = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'); pdf.GlobalWorkerOptions.workerSrc = w.default;
  const task = pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, useWasm: false, disableFontFace: true } as never); const doc = await task.promise;
  try {
    const pg = await doc.getPage(Math.min(page, doc.numPages)); const v = pg.getViewport({ scale: 1 }); const items = (await pg.getTextContent()).items as { str: string; transform: number[]; width: number; height: number }[];
    const words = items.filter((i) => i.str?.trim()).map((i) => ({ t: i.str, x: i.transform[4], y: v.height - i.transform[5] - (i.height || 10), w: i.width, h: i.height || 10 })); if (words.length > 15) return { words, pages: doc.numPages, ocr: false };
    const s = pg.getViewport({ scale: Math.min(3, 2000 / v.width) }); const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; await pg.render({ canvas: c, canvasContext: c.getContext('2d')!, viewport: s } as never).promise; return { words: (await ocr([gray(c)], '11', p))[0].words.filter((x) => (x.conf ?? 0) > 40), pages: doc.numPages, ocr: true };
  } finally { await task.destroy(); }
}
/** Riduce una foto da tenere nella ricetta: resta nel database locale e nel backup. */
export async function thumb(f: Blob): Promise<string> { return (await toCanvas(f, 900)).toDataURL('image/jpeg', 0.78); }
