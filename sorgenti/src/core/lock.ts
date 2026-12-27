import type { AppDB } from './db';
/** Il PIN protegge l'apertura dell'app su questo dispositivo. Non cifra il database: la cifratura vera è quella del backup e del telefono. */
interface Pin { salt: number[]; hash: number[]; wrong: number; until: number }
const derive = async (pin: string, salt: Uint8Array) => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 300_000 }, k, 256))]; };
const get = async (db: AppDB) => (await db.local.get('pin'))?.value as Pin | undefined;
export const hasPin = async (db: AppDB) => !!(await get(db));
export async function setPin(db: AppDB, pin: string | null) { if (!pin) { await db.local.delete('pin'); return; } if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN'); const salt = crypto.getRandomValues(new Uint8Array(16)); await db.local.put({ key: 'pin', value: { salt: [...salt], hash: await derive(pin, salt), wrong: 0, until: 0 } satisfies Pin }); }
/** Dopo cinque errori l'attesa raddoppia ogni volta. */
export async function tryPin(db: AppDB, pin: string, now = Date.now()): Promise<{ ok: boolean; wait: number }> { const p = await get(db); if (!p) return { ok: true, wait: 0 }; if (p.until > now) return { ok: false, wait: p.until - now }; const h = await derive(pin, new Uint8Array(p.salt)); const ok = h.every((x, i) => x === p.hash[i]); const wrong = ok ? 0 : p.wrong + 1; const until = wrong >= 5 ? now + 30_000 * 2 ** (wrong - 5) : 0; await db.local.put({ key: 'pin', value: { ...p, wrong, until } }); return { ok, wait: Math.max(0, until - now) }; }
