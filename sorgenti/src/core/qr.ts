import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import type { ShopItem } from './db';
import type { AnyUnit } from './units';
/** Lista della spesa in un QR: da telefono a telefono, senza rete. Il limite pratico è circa 1.800 caratteri. */
const PRE = 'SPESA1:'; const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); const un = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export type Mini = { food?: string; name: string; buy: number; unit: AnyUnit };
export const encode = (l: Pick<ShopItem, 'food' | 'name' | 'buy' | 'unit'>[]) => PRE + b64(deflateSync(strToU8(JSON.stringify(l.map((x) => [x.food ?? '', x.food ? '' : x.name, x.buy, x.unit]))), { level: 9 }));
export function decode(s: string, name: (id: string) => string | undefined): Mini[] | null {
  if (!s.startsWith(PRE)) return null;
  try { const a = JSON.parse(strFromU8(inflateSync(un(s.slice(PRE.length))))); if (!Array.isArray(a) || a.length > 300) return null; const out: Mini[] = []; for (const r of a) { if (!Array.isArray(r) || typeof r[0] !== 'string' || typeof r[1] !== 'string' || typeof r[2] !== 'number' || !['g', 'ml', 'pz', 'porz'].includes(r[3])) return null; const n = r[0] ? name(r[0]) : r[1]; if (n) out.push({ ...(r[0] ? { food: r[0] } : {}), name: n.slice(0, 80), buy: r[2], unit: r[3] }); } return out; } catch { return null; }
}
export async function svg(text: string): Promise<string | null> { const q = (await import('qrcode-generator')).default(0, 'L'); try { q.addData(text); q.make(); } catch { return null; } const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; return JSON.stringify({ size: n + 8, d }); }
export async function read(c: HTMLCanvasElement): Promise<string | null> { const jsQR = (await import('jsqr')).default; const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height); return jsQR(d.data, d.width, d.height)?.data ?? null; }
