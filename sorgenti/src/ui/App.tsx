import { useCallback, useEffect, useRef, useState } from 'react';
import { ALLERGENS } from '../core/catalog';
import { AppDB, uid, type Person } from '../core/db';
import { load, type Data } from '../core/data';
import { iso } from '../core/dates';
import { tidy } from '../core/inventory';
import { hasPin, tryPin } from '../core/lock';
import type { Meal } from '../core/recipes';
import { mend } from '../core/settimana';
import { put } from '../core/store';
import { message } from '../core/backup';
import { Chips, Ico, Sheet, type P, type Route, type View } from './kit';
import { Home } from './Home';
import { Menu } from './Menu';
import { Recipes } from './Recipes';
import { RecipeSheet } from './RecipeSheet';
import { Pantry } from './Pantry';
import { Shop } from './Shop';
import { PrepView } from './PrepView';
import { Nutrition } from './Nutrition';
import { Family, newPerson } from './Family';
import { Stats } from './Stats';
import { Settings } from './Settings';
import { FamilySpace, useFamily } from './Famiglia';

const db = new AppDB();
const TABS: [Route, string, keyof typeof P][] = [['home', 'Home', 'home'], ['menu', 'Menu', 'menu'], ['ricette', 'Ricette', 'ricette'], ['dispensa', 'Dispensa', 'dispensa'], ['spesa', 'Spesa', 'spesa']];
const MORE: [Route, string, string, string][] = [['prep', '🥡', 'Meal prep', 'Prepara prima le basi della settimana'], ['nutrizione', '📊', 'Nutrizione', 'Cosa ha mangiato ciascuno'], ['famiglia', '👨‍👩‍👧', 'Famiglia', 'Profili, gusti, allergie, promemoria'], ['analisi', '💶', 'Spesa e sprechi', 'Costi, prezzi, cibo buttato'], ['impostazioni', '⚙️', 'Impostazioni', 'Backup, scambio dati, PIN, privacy']];
export const standalone = () => (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

export function App() {
  const [d, setD] = useState<Data | null>(null); const [err, setErr] = useState(''); const [route, setRoute] = useState<Route>('home'); const [param, setParam] = useState<string>(); const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null); const [more, setMore] = useState(false);
  const [rec, setRec] = useState<{ id: string; date?: string; meal?: Meal } | null>(null); const [locked, setLocked] = useState<boolean | null>(null); const [wait, setWait] = useState<ServiceWorker | null>(null); const [today, setToday] = useState(iso()); const timer = useRef(0); const hiddenAt = useRef(0);
  const refresh = useCallback(async () => setD(await load(db)), []);
  /** Si stava cercando una ricetta sul web per un pasto: si torna lì. */
  const resume = useCallback(async () => { const w = (await db.local.get('attesa'))?.value as { date: string; meal: string; mode: string; at: number } | undefined; if (w && Date.now() - w.at < 45 * 60_000) { setRoute('menu'); setParam(`attesa:${w.date}|${w.meal}|${w.mode}`); } else { if (w) await db.local.delete('attesa'); setParam((p) => (p?.startsWith('attesa:') ? undefined : p)); } }, []);
  useEffect(() => { hasPin(db).then(async (l) => { setLocked(l); await tidy(db); await refresh(); if (!l) await resume(); }).catch((e) => setErr(message(e))); navigator.storage?.persist?.().catch(() => undefined); }, [refresh, resume]);
  // Al rientro si aggiorna il giorno e, con il PIN attivo, dopo due minuti si blocca di nuovo.
  useEffect(() => { const f = async () => { if (document.hidden) { hiddenAt.current = Date.now(); return; } setToday(iso()); if (hiddenAt.current && Date.now() - hiddenAt.current > 120_000 && (await hasPin(db))) setLocked(true); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return; let re = false; const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !re) { re = true; location.reload(); } });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((g) => { const look = () => { if (had && g.waiting?.state === 'installed') setWait(g.waiting); }; look(); g.addEventListener('updatefound', () => g.installing?.addEventListener('statechange', look)); g.update().catch(() => undefined); }).catch(() => undefined);
  }, []);
  const say = useCallback((t: string, bad?: boolean) => { setToast({ t, bad }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(null), bad ? 6000 : 3000); }, []);
  const run = useCallback(async (f: () => Promise<unknown>, ok?: string) => { try { await f(); await mend(db, iso()); await refresh(); if (ok) say(ok); return true; } catch (e) { console.error(e); say(message(e), true); return false; } }, [refresh, say]);
  const go = useCallback((r: Route, p?: string) => { setRoute(r); setParam(p); setMore(false); scrollTo(0, 0); }, []);
  const fam = useFamily(db, d, refresh);
  if (err) return <main><h1>Archivio non disponibile</h1><p>Il database non si apre. Non cancellare l'app: chiudila e riaprila.</p><small>{err}</small></main>;
  if (locked === null || !d) return <main><p className="busy" role="status">Apro la dispensa</p></main>;
  if (locked) return <Pin open={() => { void resume().finally(() => setLocked(false)); }} />;
  const v: View = { fam, db, d, today, refresh, go, param, say, run, menu: () => setMore(true), recipe: (id, c) => setRec({ id, date: c?.date, meal: c?.meal as Meal }) };
  if (!d.people.length) return <Welcome v={v} toast={toast} />;
  return <>
    <main key={route}>
      {wait && <section className="card sun"><h2>Nuova versione pronta</h2><p>I dati restano dove sono. Se non fai un backup da un po', fallo prima.</p><button onClick={() => wait.postMessage('ATTIVA')}>Aggiorna ora</button></section>}
      {route === 'home' && <Home {...v} />}{route === 'menu' && <Menu {...v} />}{route === 'ricette' && <Recipes {...v} />}{route === 'dispensa' && <Pantry {...v} />}{route === 'spesa' && <Shop {...v} />}{route === 'prep' && <PrepView {...v} />}{route === 'nutrizione' && <Nutrition {...v} />}{route === 'famiglia' && <Family {...v} />}{route === 'analisi' && <Stats {...v} />}{route === 'impostazioni' && <Settings {...v} />}
    </main>
    <nav className="tab" aria-label="Principale">{TABS.map(([r, n, i]) => <button key={r} aria-current={route === r ? 'page' : undefined} onClick={() => go(r)}><Ico n={i} />{n}</button>)}</nav>
    {more && <Sheet title="Tutte le sezioni" close={() => setMore(false)}><section className="card list">{MORE.map(([r, i, n, s]) => <button key={r} className="li" onClick={() => go(r)}><span className="em">{i}</span><span className="g"><strong>{n}</strong><small>{s}</small></span></button>)}</section></Sheet>}
    {rec && <RecipeSheet key={rec.id} v={v} {...rec} close={() => setRec(null)} />}
    {toast && <div className={toast.bad ? 'toast bad' : 'toast'} role={toast.bad ? 'alert' : 'status'}>{toast.t}</div>}
  </>;
}
function Pin({ open }: { open: () => void }) {
  const [p, setP] = useState(''); const [m, setM] = useState('');
  const go = async (e: React.FormEvent) => { e.preventDefault(); const r = await tryPin(db, p); if (r.ok) open(); else { setP(''); setM(r.wait ? `Troppi tentativi. Riprova tra ${Math.ceil(r.wait / 1000)} secondi.` : 'PIN sbagliato, riprova.'); } };
  return <form className="pin" onSubmit={go}><span className="em big">🔒</span><h1>Inserisci il PIN</h1><input aria-label="PIN" type="password" inputMode="numeric" autoComplete="off" value={p} maxLength={8} autoFocus onChange={(e) => setP(e.target.value.replace(/\D/g, ''))} />{m && <p role="alert" className="ko">{m}</p>}<button disabled={p.length < 4}>Apri</button></form>;
}
function Welcome({ v, toast }: { v: View; toast: { t: string; bad?: boolean } | null }) {
  const [names, setNames] = useState(['', '']); const [al, setAl] = useState<string[][]>([[], []]); const list = names.map((n, i) => ({ name: n.trim(), allergies: al[i] ?? [] })).filter((x) => x.name); const [imp, setImp] = useState(false); const [fam, setFam] = useState(false);
  if (fam) return <main><FamilySpace v={v} /><button className="plain" onClick={() => { setFam(false); }}>Indietro</button>{toast && <div className={toast.bad ? 'toast bad' : 'toast'} role="status">{toast.t}</div>}</main>;
  if (imp) return <main><Settings {...v} only="ripristina" /><button className="plain" onClick={() => setImp(false)}>Indietro</button>{toast && <div className={toast.bad ? 'toast bad' : 'toast'} role="status">{toast.t}</div>}</main>;
  return <main>
    <div className="hero"><span className="pic" aria-hidden="true">🍅</span><h2>La cucina di casa, organizzata</h2><p>Menu, ricette, dispensa e spesa. I dati restano su questo telefono, o nel vostro spazio di famiglia.</p></div>
    <section className="card"><h2>Chi mangia a casa?</h2>{names.map((n, i) => <Fieldish key={i} n={n} i={i} set={(x) => setNames(names.map((y, j) => (j === i ? x : y)))} al={al[i] ?? []} setAl={(l) => setAl(names.map((_, j) => (j === i ? l : al[j] ?? [])))} />)}<button className="second" onClick={() => setNames([...names, ''])}>Aggiungi una persona</button></section>
    <button disabled={!list.length} onClick={() => v.run(() => put<Person>(v.db, 'people', list.map((n, i) => ({ ...newPerson(n.name, i), allergies: n.allergies, id: uid() }))))}>Inizia</button>
    <p className="small">Gusti, età e altri cibi da evitare si aggiungono dopo, in Famiglia.</p><button className="second" onClick={() => setFam(true)}>Entra nello spazio di famiglia</button><button className="plain" onClick={() => setImp(true)}>Ho già un backup o un file di un altro telefono</button>
    {!standalone() && <section className="card sun"><h3>Prima installala sulla schermata Home</h3><p>In Chrome tocca l'icona Condividi nella barra dell'indirizzo, in Safari tocca Condividi. Scegli “Aggiungi alla schermata Home” e aprila dalla nuova icona, con la rete attiva la prima volta. In una scheda i dati possono essere cancellati dal browser e non passano all'icona.</p></section>}
  </main>;
}
const Fieldish = ({ n, i, set, al, setAl }: { n: string; i: number; set: (x: string) => void; al: string[]; setAl: (l: string[]) => void }) => <div><label className="field">Persona {i + 1}<input value={n} autoComplete="off" maxLength={40} onChange={(e) => set(e.target.value)} placeholder="Nome" /></label>{n.trim() && <details><summary>{al.length ? `Allergie: ${al.join(', ')}` : 'Allergie o intolleranze'}</summary><Chips value={al} options={Object.fromEntries(ALLERGENS.map((a) => [a, a]))} onChange={setAl} /></details>}</div>;
