import { NetError, why } from './net';
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import { DATA, SCHEMA, type AppDB, type Dead, type Move, type Row, type Stock, type TableName } from './db';
import { settle } from './inventory';
import { join, sameMove, upgrade } from './movimenti';

/** Stesso schema di AnalisiMov: PBKDF2-SHA256, AES-256-GCM, testata autenticata, rilettura dopo la creazione. */
const FORMAT = 'spesa-intelligente-backup'; const ITER = 600_000;
export interface Payload { schema: number; createdAt: string; device: string; tables: Partial<Record<TableName, unknown[]>> }
interface Head { format: string; v: number; createdAt: string; app: string; kdf: { name: string; hash: string; iterations: number; salt: string }; cipher: { name: string; iv: string } }
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const aad = (h: Head) => strToU8(JSON.stringify([h.format, h.v, h.createdAt, h.app, h.kdf, h.cipher])) as BufferSource;
async function key(password: string, salt: Uint8Array, iterations: number, ...use: KeyUsage[]) { const base = await crypto.subtle.importKey('raw', strToU8(password.normalize('NFC')) as BufferSource, 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, base, { name: 'AES-GCM', length: 256 }, false, use); }
export async function collect(db: AppDB): Promise<Payload> { return db.transaction('r', db.tables, async () => { const tables: Payload['tables'] = {}; for (const t of DATA) tables[t] = await db.table(t).toArray(); return { schema: SCHEMA, createdAt: new Date().toISOString(), device: '', tables }; }); }
export const count = (p: Payload) => DATA.reduce((a, t) => a + (t === 'dead' ? 0 : p.tables[t]?.length ?? 0), 0);
async function lock(p: Payload, k: CryptoKey, salt: string, app: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)); const head: Head = { format: FORMAT, v: 1, createdAt: p.createdAt, app, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: ITER, salt }, cipher: { name: 'AES-GCM', iv: b64(iv) } };
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: aad(head) }, k, gzipSync(strToU8(JSON.stringify(p))) as BufferSource); return JSON.stringify({ ...head, data: b64(new Uint8Array(data)) });
}
export async function seal(p: Payload, password: string, app: string): Promise<string> { if (password.length < 12) throw new Error('PASSWORD_CORTA'); const salt = crypto.getRandomValues(new Uint8Array(16)); return lock(p, await key(password, salt, ITER, 'encrypt'), b64(salt), app); }
/** Spazio di famiglia: stessa cifratura, ma la chiave si calcola una volta e resta sul telefono, non esportabile. La password non si salva. */
export const newSalt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export async function keyFor(password: string, salt: string) { if (password.length < 12) throw new Error('PASSWORD_CORTA'); return key(password, unb64(salt), ITER, 'encrypt', 'decrypt'); }
export const sealWith = lock;
export const saltOf = (text: string) => { try { const e = JSON.parse(text); if (e.format === FORMAT && e.kdf.iterations === ITER) return String(e.kdf.salt); } catch { /* sotto */ } throw new Error('NON_E_UN_BACKUP'); };
export const openWith = (text: string, k: CryptoKey) => open(text, '', k);
/** Apre e convalida un file senza toccare il database. Accetta anche l'esportazione leggibile. */
export async function open(text: string, password: string, ready?: CryptoKey): Promise<Payload> {
  let e: Head & { data?: string; plain?: Payload }; try { e = JSON.parse(text); if (e.format !== FORMAT) throw 0; } catch { throw new Error('NON_E_UN_BACKUP'); }
  if (e.v !== 1) throw new Error('BACKUP_PIU_RECENTE'); let p: Payload;
  if (e.plain && !ready) p = e.plain;
  else { if (!(e.kdf?.iterations >= 100_000 && e.kdf.iterations <= 5_000_000)) throw new Error('NON_E_UN_BACKUP'); try { p = JSON.parse(strFromU8(gunzipSync(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.cipher.iv) as BufferSource, additionalData: aad(e) }, ready ?? await key(password, unb64(e.kdf.salt), e.kdf.iterations, 'decrypt'), unb64(e.data!) as BufferSource))))); } catch { throw new Error('PASSWORD_O_FILE'); } }
  if (!p || typeof p.schema !== 'number' || !p.tables) throw new Error('BACKUP_INCOERENTE'); if (p.schema > SCHEMA) throw new Error('BACKUP_PIU_RECENTE');
  for (const [k, v] of Object.entries(p.tables)) if (!(DATA as readonly string[]).includes(k) || !Array.isArray(v) || v.some((r) => !r || typeof r !== 'object' || typeof (r as Row).id !== 'string' || typeof (r as Row).upd !== 'number')) throw new Error('BACKUP_INCOERENTE');
  return modern(p);
}
/** Un file della versione 2 si legge come se fosse già della 3. */
function modern(p: Payload): Payload { if (p.schema >= 3) return p; const T = p.tables; const moves = (T.moves ?? []) as Move[]; const up = upgrade((T.stock ?? []) as Stock[], moves, (T.dead ?? []) as Dead[]); const id = new Set(up.map((m) => m.id)); return { ...p, schema: SCHEMA, tables: { ...T, moves: [...moves.filter((m) => !id.has(m.id)), ...up] } }; }
export const isPlain = (text: string) => { try { const e = JSON.parse(text); return e.format === FORMAT && !!e.plain; } catch { return false; } };
export const plain = (p: Payload, app: string) => JSON.stringify({ format: FORMAT, v: 1, createdAt: p.createdAt, app, plain: p }, null, 1);
const canon = (p: Payload) => JSON.stringify(DATA.map((t) => p.tables[t] ?? []));
export async function createBackup(db: AppDB, password: string, app: string) { const p = await collect(db); const text = await seal(p, password, app); if (canon(await open(text, password)) !== canon(p)) throw new Error('BACKUP_INCOERENTE'); return { text, rows: count(p), createdAt: p.createdAt }; }
export const changed = (r: { added: number; updated: number; removed: number }) => r.added + r.updated + r.removed > 0;
/** Sostituisce tutto in una sola transazione: se qualcosa non va, i dati attuali restano. */
export const restore = (db: AppDB, p: Payload) => db.transaction('rw', db.tables, async () => { for (const t of DATA) { const rows = p.tables[t] ?? []; await db.table(t).clear(); await db.table(t).bulkAdd(rows as never[]); if ((await db.table(t).count()) !== rows.length) throw new Error('RIPRISTINO_INCOMPLETO'); } });
/** Unisce i dati di un altro telefono: per ogni riga vince la modifica più recente, cancellazioni comprese. */
export const merge = (db: AppDB, p: Payload) => db.transaction('rw', db.tables, async () => {
  let added = 0, updated = 0, removed = 0; const mine = new Map((await db.dead.toArray()).map((d) => [d.id, d])); const theirs = new Map(((p.tables.dead ?? []) as Dead[]).map((d) => [d.id, d]));
  for (const t of DATA) {
    if (t === 'dead') continue; const cur = new Map(((await db.table(t).toArray()) as Row[]).map((r) => [r.id, r])); const write: Row[] = [];
    for (const r of (p.tables[t] ?? []) as Row[]) { const o = cur.get(r.id), d = mine.get(`${t}|${r.id}`); if (d && d.upd >= r.upd) continue; if (!o) { added++; write.push(r); } else if (t === 'moves') { const j = join(o as Move, r as Move); if (!sameMove(j, o as Move)) { updated++; write.push(j); } } else if (r.upd > o.upd) { updated++; write.push(r); } }
    await db.table(t).bulkPut(write as never[]); await db.dead.bulkDelete(write.map((r) => `${t}|${r.id}`));
    const kill = [...theirs.values()].filter((d) => d.table === t).map((d) => ({ d, id: d.id.slice(t.length + 1) })).filter(({ d, id }) => { const o = write.find((r) => r.id === id) ?? cur.get(id); return o && d.upd >= o.upd; }); removed += kill.length; await db.table(t).bulkDelete(kill.map((k) => k.id));
  }
  await db.dead.bulkPut([...theirs.values()].filter((d) => (mine.get(d.id)?.upd ?? 0) < d.upd)); updated += await settle(db); return { added, updated, removed };
});
export const wipe = (db: AppDB) => db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });
const MSG: Record<string, string> = { PASSWORD_CORTA: 'Usa almeno 12 caratteri.', NON_E_UN_BACKUP: 'Questo file non è un backup di Spesa Intelligente.', BACKUP_PIU_RECENTE: 'Il file viene da una versione più nuova: aggiorna prima l\'app.', PASSWORD_O_FILE: 'Password sbagliata o file danneggiato.', BACKUP_INCOERENTE: 'Il contenuto del file non è coerente. Non è stato modificato nulla.', FAMIGLIA_CAMBIATA: 'Lo spazio di famiglia è stato rifatto: chiedi il nuovo codice, scollegati ed entra di nuovo.', FAMIGLIA_CODICE: 'Il codice non è completo: copialo di nuovo per intero.', FAMIGLIA_INDIRIZZO: 'L\'indirizzo deve iniziare con https://script.google.com e finire con /exec.', FAMIGLIA_ESISTE: 'In questo Drive c\'è già uno spazio di famiglia.', FAMIGLIA_VUOTA: 'Nel Drive non trovo il file di famiglia. Apri l\'app sul primo telefono: lo ricrea da solo.', RIPRISTINO_INCOMPLETO: 'Ripristino annullato: i dati di prima sono rimasti.' };
export const message = (e: unknown) => e instanceof NetError ? why(e) : MSG[(e as Error)?.message] ?? `Operazione non riuscita. ${(e as Error)?.message ?? ''}`.trim();
