/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
/** SigLIP 2 in un processo a parte: la schermata resta sempre utilizzabile, anche con molte foto. */
let session: Promise<ort.InferenceSession> | undefined; const say = (m: unknown, t: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t);
async function start(base: string) {
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base; const urls = [0, 1, 2, 3].map((i) => base + 'siglip.0' + i); const got: ArrayBuffer[] = [];
  for (const [i, u] of urls.entries()) { say({ step: `Scarico il riconoscimento, ${i * 25}%` }); const r = await fetch(u); if (!r.ok) throw new Error('modello'); got.push(await r.arrayBuffer()); }
  say({ step: 'Avvio il riconoscimento' }); const all = new Uint8Array(got.reduce((a, b) => a + b.byteLength, 0)); let o = 0; while (got.length) { const b = got.shift()!; all.set(new Uint8Array(b), o); o += b.byteLength; }
  return ort.InferenceSession.create(all, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
self.onmessage = async (e: MessageEvent<{ id: number; base: string; x?: Float32Array }>) => {
  const { id, base, x } = e.data;
  try { const s = await (session ??= start(base)); if (!x) return say({ id }); const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 224, 224]) }, ['pooler_output']); const v = Float32Array.from(r.pooler_output.data as Float32Array); say({ id, v }, [v.buffer]); } catch (err) { session = undefined; say({ id, err: String(err) }); }
};
