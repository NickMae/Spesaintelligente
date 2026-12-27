import { useCallback, useEffect, useRef, useState } from 'react';
import { message } from '../core/backup';
import type { AppDB } from '../core/db';
import { askUrl, client, comeBack, create, find, invite, join, leave, link, sync, token, type Link } from '../core/famiglia';
import { NetError } from '../core/net';
import { Field, type View } from './kit';

export interface Fam { link?: Link; on: boolean; busy: boolean; err: string; now: () => Promise<void>; reload: () => Promise<void> }
/** Allinea da solo: all'apertura, al rientro, ogni minuto e pochi secondi dopo ogni modifica. */
export function useFamily(db: AppDB, stamp: unknown, refresh: () => Promise<void>, say: (t: string, bad?: boolean) => void, back: (ok: boolean) => void): Fam {
  const [s, setS] = useState<{ link?: Link; on: boolean }>({ on: false }); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const run = useRef<Promise<void> | null>(null); const again = useRef(false); const first = useRef(true);
  const reload = useCallback(async () => setS({ link: await link(db), on: !!(await token(db)) }), [db]);
  const now = useCallback((): Promise<void> => {
    if (run.current) { again.current = true; return run.current; }
    return (run.current = (async () => { try { do { again.current = false; if (!(await link(db)) || !(await token(db)) || navigator.onLine === false) break; setBusy(true); const r = await sync(db, __APP_VERSION__); if (r?.news) await refresh(); setErr(''); } while (again.current); } catch (e) { console.warn('allineamento', e); setErr(message(e)); } finally { run.current = null; setBusy(false); await reload(); } })());
  }, [db, refresh, reload]);
  useEffect(() => { (async () => { const h = location.hash, q = location.search; if (/[#&?]state=/.test(h + q)) history.replaceState(null, '', location.pathname); const r = await comeBack(db, h, q); await reload(); if (r && !r.ok) say(r.why, true); if (r && !(await link(db))) back(r.ok); await now(); })().catch(() => undefined); }, []);
  useEffect(() => { if (first.current) { first.current = false; return; } const t = setTimeout(() => void now(), 2500); return () => clearTimeout(t); }, [stamp, now]);
  useEffect(() => { const f = () => void now(); const t = setInterval(() => { if (!document.hidden) f(); }, 60_000); document.addEventListener('visibilitychange', f); addEventListener('online', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); removeEventListener('online', f); }; }, [now]);
  return { ...s, busy, err, now, reload };
}
const when = (n?: number) => (n ? new Date(n).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'mai');
/** Un tocco quando il permesso di Google è scaduto. */
export function Reconnect({ v }: { v: View }) { const f = v.fam; if (!f.link || f.on) return null; return <section className="card"><div className="top"><div><h3>Famiglia in pausa</h3><small>Aggiornata il {when(f.link.at)}</small></div><Connect v={v} small /></div></section>; }
function Connect({ v, pick, small }: { v: View; pick?: boolean; small?: boolean }) { return <button className={small ? 'second sm' : pick ? 'second' : ''} onClick={async () => { const id = await client(); if (!id) return v.say('Manca ancora il codice Google dell\'app.', true); if (navigator.onLine === false) return v.say('Serve la connessione.', true); location.assign(await askUrl(v.db, id, pick)); }}>{pick ? 'Scegli il file condiviso' : 'Collega Drive'}</button>; }

export function FamilySpace({ v }: { v: View }) {
  const { db, fam } = v; const [id, setId] = useState<string | null>(null); const [file, setFile] = useState<{ id: string; modifiedTime?: string } | null | undefined>(); const [fail, setFail] = useState(''); const [pw, setPw] = useState(''); const [busy, setBusy] = useState(false); const [mail, setMail] = useState(''); const mineToo = v.d.people.length > 0; const [how, setHow] = useState<'sostituisci' | 'unisci'>('sostituisci');
  useEffect(() => { void client().then(setId); }, []);
  const look = useCallback(async () => { setFail(''); setFile(undefined); try { setFile(await find(db)); } catch (e) { setFail(e instanceof NetError && e.code === 'perso' ? 'Non ho il permesso di aprire quel file. Scegli di nuovo quello condiviso.' : message(e)); await fam.reload(); } }, [db]);
  useEffect(() => { if (fam.on && !fam.link) void look(); }, [fam.on, !!fam.link]);
  const act = async (f: () => Promise<unknown>, ok: string) => { setBusy(true); if (await v.run(f, ok)) { setPw(''); setMail(''); } await fam.reload(); setBusy(false); void fam.now(); };
  const Pw = <Field label="Password di famiglia, almeno 12 caratteri"><input id="fam-pw" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>;
  if (fam.link) return <section className="card"><h2>Spazio di famiglia</h2><p role="status">{fam.busy ? 'Allineo con Drive' : fam.on ? `Aggiornato il ${when(fam.link.at)}.` : `In pausa dal ${when(fam.link.at)}. Le modifiche restano qui finché non ricolleghi Drive.`}</p>{fam.err && <p className="ko">{fam.err}</p>}{fam.on ? <button className="second" disabled={fam.busy} onClick={() => void fam.now()}>Allinea adesso</button> : <Connect v={v} />}
    {fam.on && <><Field label="Email Google dell'altra persona"><input type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={mail} onChange={(e) => setMail(e.target.value)} /></Field><button className="second" disabled={busy || !/^\S+@\S+\.\S+$/.test(mail)} onClick={() => act(() => invite(db, mail.trim()), 'File condiviso')}>Condividi con questa persona</button><small>Google le manda una email. La password di famiglia dagliela tu, a voce. Se usate lo stesso account Google questo passo non serve.</small></>}
    <button className="danger" onClick={() => { if (confirm('Scollegare questo telefono? I dati restano qui e il file resta su Drive.')) void act(() => leave(db), 'Scollegato'); }}>Scollega</button></section>;
  return <section className="card"><h2>Spazio di famiglia</h2><p>Stessi menu, dispensa e lista su tutti i telefoni, tramite un file cifrato sul vostro Google Drive.</p>
    {id === '' ? <p>Manca ancora il codice Google dell'app.</p> : !fam.on ? <><Connect v={v} /><small>L'app vede solo il file che crea o che scegli, non il resto del Drive.</small></> : <>{fail && <p className="ko">{fail}</p>}{file === undefined && !fail && <p className="busy" role="status">Cerco lo spazio di famiglia</p>}
      {file && <><p>Trovato, modificato il {when(file.modifiedTime ? Date.parse(file.modifiedTime) : undefined)}.</p>{Pw}{mineToo && <Field label="I dati già su questo telefono"><select value={how} onChange={(e) => setHow(e.target.value as typeof how)}><option value="sostituisci">Sostituisci con quelli di famiglia</option><option value="unisci">Aggiungi a quelli di famiglia</option></select></Field>}<button disabled={busy || pw.length < 12} onClick={() => { if (mineToo && how === 'sostituisci' && !confirm('I dati di questo telefono verranno sostituiti con quelli di famiglia. Continuare?')) return; void act(() => join(db, file.id, pw, mineToo ? how : 'sostituisci'), 'Sei nello spazio di famiglia'); }}>{busy ? 'Un momento' : 'Entra'}</button></>}
      {(file === null || fail) && <>{mineToo && !fail && <><h3>Sei la prima persona</h3>{Pw}<small>Scrivila da qualche parte: senza non si recupera il file.</small><button disabled={busy || pw.length < 12} onClick={() => act(() => create(db, pw, __APP_VERSION__), 'Spazio di famiglia creato')}>{busy ? 'Un momento' : 'Crea lo spazio di famiglia'}</button></>}<h3>L'hanno già condiviso con te</h3><Connect v={v} pick /><button className="plain" onClick={() => void look()}>Cerca di nuovo</button></>}</>}</section>;
}
