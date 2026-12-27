import { changed, collect, keyFor, merge, newSalt, openWith, saltOf, sealWith, type Payload } from './backup';
import { DATA, uid, type AppDB, type Dead, type Row } from './db';
import { drive, NetError } from './net';

/** Spazio di famiglia: un solo file cifrato su Google Drive. Google vede il file, non il contenuto. */
export const FILE = 'spesa-famiglia.json'; const SCOPE = 'https://www.googleapis.com/auth/drive.file';
export interface Link { file: string; key: CryptoKey; salt: string; email?: string; rev?: string; sig?: string; /** ultimo allineamento riuscito */ at?: number }
interface Token { t: string; until: number } interface Ask { state: string; until: number; pick: boolean }
const get = async <T,>(db: AppDB, key: string) => (await db.local.get(key))?.value as T | undefined; const set = (db: AppDB, key: string, value: unknown) => db.local.put({ key, value });
export const link = (db: AppDB) => get<Link>(db, 'famiglia');
export const token = async (db: AppDB, now = Date.now()) => { const t = await get<Token>(db, 'googleToken'); return t && t.until > now + 30_000 ? t.t : undefined; };
export const client = async () => { try { return String(((await (await fetch('./famiglia.json')).json()) as { client?: string }).client ?? ''); } catch { return ''; } };
export const home = () => location.origin + location.pathname.replace(/[^/]*$/, '');

/** Pagina di accesso di Google. L'app non vede mai la password; il permesso vale solo per i file creati o scelti con questa app. */
export async function askUrl(db: AppDB, id: string, pick = false, now = Date.now()) {
  const state = uid(); await set(db, 'googleAttesa', { state, until: now + 15 * 60_000, pick } satisfies Ask); const email = (await link(db))?.email ?? (await get<string>(db, 'googleEmail'));
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: id, redirect_uri: home(), response_type: 'token', scope: SCOPE, state, ...(pick ? { prompt: 'consent', trigger_onepick: 'true' } : {}), ...(email ? { login_hint: email } : {}) });
}
export type Back = { ok: true; picked?: string } | { ok: false; why: string } | null;
/** Al ritorno da Google legge il permesso, solo se corrisponde alla richiesta fatta da questo telefono. */
export async function comeBack(db: AppDB, hash: string, search = '', now = Date.now()): Promise<Back> {
  const q = new URLSearchParams([hash.replace(/^#/, ''), search.replace(/^\?/, '')].filter(Boolean).join('&')); const t = q.get('access_token'), e = q.get('error'); if (!q.get('state') || (!t && !e)) return null;
  const a = await get<Ask>(db, 'googleAttesa'); await db.local.delete('googleAttesa'); if (!a || a.state !== q.get('state') || a.until < now) return { ok: false, why: 'La risposta di Google non corrisponde alla richiesta. Riprova da questa stessa icona.' };
  if (e || !t) return { ok: false, why: e === 'access_denied' ? 'Accesso annullato.' : 'Google non ha dato il permesso. Riprova.' };
  await set(db, 'googleToken', { t, until: now + (Number(q.get('expires_in')) || 3600) * 1000 } satisfies Token); const id = (q.get('picked_file_ids') ?? '').split(',')[0]; if (id) await set(db, 'googleScelto', id); return { ok: true, ...(id ? { picked: id } : {}) };
}
const need = async (db: AppDB) => { const t = await token(db); if (!t) throw new NetError('accesso'); return t; };
/** Se Google rifiuta il permesso, si butta: comparirà di nuovo il pulsante per collegarsi. */
async function call(db: AppDB, path: string, init?: RequestInit) { try { return await drive(path, await need(db), init); } catch (e) { if (e instanceof NetError && e.code === 'accesso') await db.local.delete('googleToken'); throw e; } }
interface Meta { id: string; headRevisionId?: string; modifiedTime?: string; trashed?: boolean; ownedByMe?: boolean }
export async function find(db: AppDB): Promise<Meta | null> {
  const picked = await get<string>(db, 'googleScelto'); if (picked) try { return await (await call(db, `drive/v3/files/${picked}?fields=id,modifiedTime,ownedByMe`)).json(); } catch (e) { if (e instanceof NetError && e.code === 'perso') await db.local.delete('googleScelto'); throw e; }
  const u = (await (await call(db, 'drive/v3/about?fields=user(emailAddress)')).json()) as { user?: { emailAddress?: string } }; if (u.user?.emailAddress) await set(db, 'googleEmail', u.user.emailAddress);
  const r = (await (await call(db, 'drive/v3/files?' + new URLSearchParams({ q: `name='${FILE}' and trashed=false`, orderBy: 'modifiedTime desc', pageSize: '5', fields: 'files(id,modifiedTime,ownedByMe)' }))).json()) as { files?: Meta[] }; return r.files?.[0] ?? null;
}
/** Tutto tranne le foto dei piatti, che restano sul telefono. */
export async function mine(db: AppDB): Promise<Payload> { const p = await collect(db); delete p.tables.photos; return p; }
const sigOf = (p: Payload) => DATA.map((t) => { const l = (p.tables[t] ?? []) as Row[]; return l.length + ':' + l.reduce((a, r) => Math.max(a, r.upd), 0); }).join();
/** C'è qualcosa qui che nel file manca o è più vecchio? */
export function ahead(a: Payload, b: Payload): boolean {
  const dead = new Map(((b.tables.dead ?? []) as Dead[]).map((d) => [d.id, d.upd]));
  return DATA.some((t) => { if (t === 'photos') return false; const o = new Map(((b.tables[t] ?? []) as Row[]).map((r) => [r.id, r.upd])); return ((a.tables[t] ?? []) as Row[]).some((r) => { const u = o.get(r.id); return u === undefined ? t === 'dead' || (dead.get(`${t}|${r.id}`) ?? 0) < r.upd : u < r.upd; }); });
}
const remember = async (db: AppDB, l: Link) => { await set(db, 'famiglia', { ...l, email: l.email ?? (await get<string>(db, 'googleEmail')) }); await db.local.delete('googleScelto'); };
export async function create(db: AppDB, password: string, app: string) {
  const salt = newSalt(); const key = await keyFor(password, salt); const p = await mine(db); const b = uid(); const text = await sealWith(p, key, salt, app);
  const body = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE, mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${b}--`;
  const m = (await (await call(db, 'upload/drive/v3/files?uploadType=multipart&fields=id,headRevisionId', { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${b}` }, body })).json()) as Meta; await remember(db, { file: m.id, key, salt, rev: m.headRevisionId, sig: sigOf(p), at: Date.now() });
}
/** Entra in uno spazio già creato. "sostituisci" prende i dati di famiglia, "unisci" tiene anche quelli di qui. */
export async function join(db: AppDB, file: string, password: string, how: 'sostituisci' | 'unisci') {
  const text = await (await call(db, `drive/v3/files/${file}?alt=media`)).text(); const salt = saltOf(text); const key = await keyFor(password, salt); const p = await openWith(text, key);
  await db.transaction('rw', db.tables, async () => { if (how === 'sostituisci') for (const t of DATA) if (t !== 'photos') await db.table(t).clear(); await merge(db, p); }); await remember(db, { file, key, salt });
}
/** Scarica le novità, le combina con le proprie e carica solo se serve. Se due telefoni scrivono insieme, al giro dopo si riallineano: nessuno perde le proprie modifiche. */
export async function sync(db: AppDB, app: string): Promise<{ news: boolean; sent: boolean } | null> {
  const l = await link(db); if (!l || !(await token(db))) return null; let news = false, sent = false;
  const m = (await (await call(db, `drive/v3/files/${l.file}?fields=id,headRevisionId,trashed`)).json()) as Meta; if (m.trashed) throw new NetError('perso'); let local = await mine(db); let rev = m.headRevisionId;
  if (!rev || rev !== l.rev || sigOf(local) !== l.sig) {
    const text = await (await call(db, `drive/v3/files/${l.file}?alt=media`)).text(); if (saltOf(text) !== l.salt) throw new Error('FAMIGLIA_CAMBIATA'); const far = await openWith(text, l.key); if ((await link(db))?.file !== l.file) return null; news = changed(await merge(db, far)); local = await mine(db);
    if (ahead(local, far)) { const r = (await (await call(db, `upload/drive/v3/files/${l.file}?uploadType=media&fields=id,headRevisionId`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: await sealWith(local, l.key, l.salt, app) })).json()) as Meta; rev = r.headRevisionId; sent = true; }
  }
  // Se nel frattempo ci si è scollegati, non si ricollega da solo.
  if ((await link(db))?.file === l.file) await set(db, 'famiglia', { ...l, rev, sig: sigOf(local), at: Date.now() }); return { news, sent };
}
export async function invite(db: AppDB, email: string) { const l = await link(db); if (!l) return; await call(db, `drive/v3/files/${l.file}/permissions?` + new URLSearchParams({ emailMessage: `Spazio di famiglia di Spesa Intelligente. Non aprire il file: apri ${home()} e scegli "Entra nello spazio di famiglia".` }), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }) }); }
/** Smette di allineare. I dati restano qui e il file resta su Drive. */
export const leave = (db: AppDB) => db.local.bulkDelete(['famiglia', 'googleToken', 'googleEmail', 'googleScelto', 'googleAttesa']);
