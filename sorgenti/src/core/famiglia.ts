import { changed, collect, keyFor, merge, newSalt, openWith, saltOf, sealWith, type Payload } from './backup';
import { DATA, type AppDB, type Dead, type Move, type Row } from './db';
import { sameMove } from './movimenti';
import { NetError, script } from './net';
import { reconcile } from './spesa';

/** Spazio di famiglia: un file cifrato nel Google Drive di uno dei due, letto e scritto dal suo script personale (src/data/famiglia-script.js). */
export interface Link { /** indirizzo e chiave, da dare all'altra persona */ code: string; url: string; key: CryptoKey; salt: string; giro: number; sig?: string; /** ultimo allineamento riuscito */ at?: number }
interface Reply { giro: number; testo?: string; conflitto?: boolean }
const save = (db: AppDB, l: Link) => db.local.put({ key: 'famiglia', value: l });
export const link = async (db: AppDB) => { const l = (await db.local.get('famiglia'))?.value as Link | undefined; return l?.code ? l : undefined; };
/** Accetta solo l'indirizzo pubblicato di uno script: finisce con /exec. */
export const cleanUrl = (s: string) => /https:\/\/script\.google\.com\/(?:a\/)?macros\/(?:[\w.-]+\/)?s\/[\w-]{20,}\/exec/.exec(s.trim())?.[0];
const B = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const makeCode = (url: string, secret: string) => 'SPESA-' + B(`${url}|${secret}`);
export function readCode(s: string) { const m = /SPESA-([\w-]{40,})/.exec(s.replace(/\s+/g, ' ')); try { const [u, k] = atob(m![1].replace(/-/g, '+').replace(/_/g, '/')).split('|'); if (cleanUrl(u) === u && k.length >= 24) return { url: u, secret: k }; } catch { /* sotto */ } throw new Error('FAMIGLIA_CODICE'); }
const secret = () => B(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));
const ask = async (url: string, body: { op: 'leggi' | 'scrivi'; giro: number; testo?: string }) => { const r = await script<Reply>(url, body); if (typeof r?.giro !== 'number') throw new NetError('script'); return r; };

/** Tutto tranne le foto dei piatti, che restano sul telefono. */
export async function mine(db: AppDB): Promise<Payload> { const p = await collect(db); delete p.tables.photos; return p; }
const sigOf = (p: Payload) => DATA.map((t) => { const l = (p.tables[t] ?? []) as Row[]; return l.length + ':' + l.reduce((a, r) => Math.max(a, r.upd), 0); }).join();
/** C'è qualcosa qui che nel file manca o è più vecchio? */
export function ahead(a: Payload, b: Payload): boolean {
  const dead = new Map(((b.tables.dead ?? []) as Dead[]).map((d) => [d.id, d.upd]));
  return DATA.some((t) => { if (t === 'photos') return false; const o = new Map(((b.tables[t] ?? []) as Row[]).map((r) => [r.id, r.upd])); return ((a.tables[t] ?? []) as Row[]).some((r) => { const u = o.get(r.id); return u === undefined ? t === 'dead' || (dead.get(`${t}|${r.id}`) ?? 0) < r.upd : u < r.upd; }) || (t === 'moves' && (() => { const f = new Map(((b.tables.moves ?? []) as Move[]).map((m) => [m.id, m])); return ((a.tables.moves ?? []) as Move[]).some((m) => { const o = f.get(m.id); return !!o && !sameMove(o, m); }); })()); });
}
/** Primo telefono. Se nel Drive c'è già uno spazio non lo tocca, a meno di volerlo rifare. */
export async function create(db: AppDB, address: string, app: string, again = false) {
  const url = cleanUrl(address); if (!url) throw new Error('FAMIGLIA_INDIRIZZO'); const r = await ask(url, { op: 'leggi', giro: -1 }); if (r.testo && !again) throw new Error('FAMIGLIA_ESISTE');
  const k = secret(), salt = newSalt(), key = await keyFor(k, salt), p = await mine(db); const w = await ask(url, { op: 'scrivi', giro: r.giro, testo: await sealWith(p, key, salt, app) }); if (w.conflitto) throw new Error('FAMIGLIA_ESISTE');
  await save(db, { code: makeCode(url, k), url, key, salt, giro: w.giro, sig: sigOf(p), at: Date.now() });
}
/** Entra con il codice. "sostituisci" prende i dati di famiglia, "unisci" tiene anche quelli di qui. */
export async function join(db: AppDB, code: string, how: 'sostituisci' | 'unisci') {
  const c = readCode(code); const r = await ask(c.url, { op: 'leggi', giro: -1 }); if (!r.testo) throw new Error('FAMIGLIA_VUOTA'); const salt = saltOf(r.testo); const key = await keyFor(c.secret, salt); let p: Payload; try { p = await openWith(r.testo, key); } catch (e) { throw (e as Error).message === 'PASSWORD_O_FILE' ? new Error('FAMIGLIA_CAMBIATA') : e; }
  await db.transaction('rw', db.tables, async () => { if (how === 'sostituisci') for (const t of DATA) if (t !== 'photos') await db.table(t).clear(); await merge(db, p); }); await save(db, { code: makeCode(c.url, c.secret), url: c.url, key, salt, giro: r.giro });
}
/** Legge le novità, le combina con le proprie e scrive solo se serve. Lo script rifiuta chi parte da una copia vecchia: si uniscono le novità e si riprova. */
export async function sync(db: AppDB, app: string): Promise<{ news: boolean; sent: boolean } | null> {
  const l = await link(db); if (!l) return null; const same = async () => (await link(db))?.code === l.code; let news = false, sent = false, local = await mine(db); let r = await ask(l.url, { op: 'leggi', giro: l.giro }); let push = sigOf(local) !== l.sig;
  for (let i = 0; ; i++) {
    if (r.testo) { if (saltOf(r.testo) !== l.salt) throw new Error('FAMIGLIA_CAMBIATA'); const far = await openWith(r.testo, l.key); if (!(await same())) return null; news = changed(await merge(db, far)) || news; if (await reconcile(db)) news = true; local = await mine(db); push = ahead(local, far); }
    // File cestinato: si ricrea da questo telefono.
    else if (r.testo === '') push = true;
    if (!push || !(await same())) break; if (i === 5) throw new NetError('script');
    r = await ask(l.url, { op: 'scrivi', giro: r.giro, testo: await sealWith(local, l.key, l.salt, app) }); if (!r.conflitto) { sent = true; break; }
  }
  // Se nel frattempo ci si è scollegati, non si ricollega da solo.
  if (await same()) await save(db, { ...l, giro: r.giro, sig: sigOf(local), at: Date.now() }); return { news, sent };
}
/** Smette di allineare. I dati restano qui e il file resta su Drive. */
export const leave = (db: AppDB) => db.local.bulkDelete(['famiglia', 'googleToken', 'googleEmail', 'googleScelto', 'googleAttesa']);
