import { useEffect, useState } from 'react';
import { textOf } from '../core/massa';
import { uid } from '../core/db';
import { fromClip, PAGE_CODE, SITES, siteSearch } from '../core/importa';
import { clean, ocr, toCanvas } from '../core/photo';
import type { Recipe } from '../core/recipes';
import { Editor } from './Recipes';
import { Field, Sheet, type View } from './kit';

/** Cerca prima sui siti italiani, con ciò che c'è in casa. */
export function ItalianSites({ v, words, onImport }: { v: View; words: string[]; onImport: () => void }) {
  const [on, setOn] = useState<string[] | null>(null); const w = on ?? words.slice(0, 3);
  return <section className="card"><h3>Sui siti italiani{w.length ? ' con quello che hai' : ''}</h3>{words.length > 0 && <div className="chips">{words.slice(0, 8).map((x) => <button key={x} className="chip" aria-pressed={w.includes(x)} onClick={() => setOn(w.includes(x) ? w.filter((y) => y !== x) : [...w, x])}>{x}</button>)}</div>}
    <a className="btn" href={siteSearch(w.join(' '))} target="_blank" rel="noreferrer">Cerca{w.length ? ` ricette con ${w.join(', ')}` : ' una ricetta'}</a><div className="chips">{SITES.map((s) => <a key={s.host} className="chip" href={siteSearch(w.join(' '), s.host)} target="_blank" rel="noreferrer">{s.name}</a>)}</div><button className="second" onClick={onImport}>Prendi la ricetta trovata</button><small>Si apre Google con gli ingredienti scelti: escono solo questi nomi, quando tocchi.</small></section>;
}
/** Si prepara una volta sola: da lì la pagina aperta passa all'app senza copiare a mano. */
function Setup({ v, open }: { v: View; open: boolean }) {
  const [ok, setOk] = useState(false); const copy = async () => { try { await navigator.clipboard.writeText(PAGE_CODE); setOk(true); } catch { v.say('Non riesco a copiare. Tieni premuto il codice qui sotto e copialo.', true); setOk(true); } };
  return <details className="card" open={open}><summary>Prepara il comando “Prendi ricetta”, una volta sola</summary><ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 10 }}>
    <li>Impostazioni dell'iPhone, App, Comandi Rapidi, Avanzate: attiva <b>Consenti esecuzione di script</b>.</li>
    <li>Copia il codice.<br /><button className="second" onClick={copy}>{ok ? 'Codice copiato' : 'Copia il codice'}</button></li>
    <li>Apri Comandi Rapidi e crea un comando nuovo.<a className="btn second" href="shortcuts://create-shortcut">Apri Comandi Rapidi</a></li>
    <li>Cerca <b>Esegui JavaScript sulla pagina web</b> e aggiungila. Cancella il testo di esempio e incolla il codice.</li>
    <li>Accanto a “Esegui JavaScript su” tocca <b>Pagina web</b>, se è spento, e scegli <b>Input comando rapido</b>. Senza questo il comando non parte.</li>
    <li>Cerca <b>Copia negli appunti</b> e aggiungila sotto: deve copiare il risultato di JavaScript.</li>
    <li>Chiamalo “Prendi ricetta”. Nei dettagli attiva <b>Mostra in Condivisione</b>, poi Fine.</li></ol>
    <small>Il codice gira solo nella pagina che apri tu e non invia nulla. Per un altro telefono puoi condividere il comando da Comandi Rapidi.</small><details><summary>Vedi il codice</summary><textarea readOnly rows={6} value={PAGE_CODE} aria-label="Codice del comando" /></details></details>;
}
export function ImportRecipe({ v, close, done }: { v: View; close: () => void; done?: (r: Recipe) => void }) {
  const { d } = v; const [t, setT] = useState(''); const [busy, setBusy] = useState(''); const [r, setR] = useState<Recipe | null>(null);
  const [why, setWhy] = useState(''); const [box, setBox] = useState(''); const [works, setWorks] = useState<boolean | null>(null); useEffect(() => { void v.db.local.get('comando').then((x) => setWorks(!!x)); }, []);
  const go = (text: string) => {
    const x = fromClip(text, d.cat, 'mia-' + uid()); setWhy('');
    if (x === 'vuoto') setWhy('Non c\'è niente di copiato: il comando “Prendi ricetta” non è partito, o non è ancora stato creato.'); else if (x === 'codice') setWhy('Negli appunti c\'è ancora il codice del comando. Incollalo in Comandi Rapidi, poi apri la ricetta, Condividi, “Prendi ricetta”.'); else if (x === 'indirizzo') setWhy('È stato copiato solo l\'indirizzo della pagina. Nel comando, l\'azione “Copia negli appunti” deve stare sotto “Esegui JavaScript” e copiare il suo risultato.'); else if (!x) setWhy(`Non trovo ingredienti in ciò che è stato copiato. Apri la pagina della ricetta, non l'elenco dei risultati. Il testo comincia così: “${text.trim().slice(0, 90)}…”`); else { if (/^\s*\{"spesa":1/.test(text)) void v.db.local.put({ key: 'comando', value: true }); setR(x.recipe); }
  };
  const take = async () => { let x: string; try { x = await navigator.clipboard.readText(); } catch (e) { console.warn(e); setWhy('L\'iPhone non mi ha dato il testo copiato. Tieni premuto nella casella qui sotto e tocca “Incolla”.'); return; } go(x); };
  const shots = async (files: File[]) => { if (!files.length) return; setBusy('Apro le immagini'); try { const im = []; const pdf = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf'); let x = ''; for (const f of pdf) x += (await textOf(f, setBusy)) + '\n'; for (const f of files) if (!pdf.includes(f)) im.push(clean(await toCanvas(f, 2600, 1100))); if (im.length) x += (await ocr(im, '6', setBusy)).map((o) => o.text).join('\n'); setT(x); go(x); } catch (e) { console.error(e); v.say('Non riesco a leggere questo file.', true); } setBusy(''); };
  if (r) return <Editor v={v} base={r} close={close} done={done} />;
  return <Sheet title="Prendi la ricetta dal web" close={close}><section className="card"><ol style={{ margin: 0, paddingLeft: 22, display: 'grid', gap: 10 }}><li>Apri la ricetta.</li><li>Tocca Condividi, poi <b>Prendi ricetta</b>.</li><li>Torna qui e tocca il pulsante. Se compare “Incolla”, toccalo.</li></ol><button onClick={take}>Prendi la ricetta</button>{why && <p className="ko" role="alert">{why}</p>}<Field label="Oppure tieni premuto qui e tocca Incolla"><textarea rows={2} value={box} onChange={(e) => { const x = e.target.value; setBox(x); if (x.length > 60 || /^https?:/.test(x)) { setBox(''); go(x); } }} /></Field></section>{works !== null && <Setup v={v} open={!works} />}
    <details className="card"><summary>Senza comando: pagina intera, screenshot o testo</summary><p>In Safari fai uno screenshot, tocca l'anteprima, scegli “Pagina intera” e salvalo in File come PDF. Poi caricalo qui.</p>{busy ? <p className="busy" role="status">{busy}</p> : <label className="file">Carica PDF o screenshot<input type="file" accept="image/*,.pdf,application/pdf" multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; shots(f); }} /></label>}<Field label="Testo della ricetta"><textarea rows={7} value={t} onChange={(e) => setT(e.target.value)} placeholder={'Spaghetti alla carbonara\nIngredienti per 4 persone\nSpaghetti 320 g\n…\nPreparazione\n…'} /></Field><button className="second" disabled={!t.trim() || !!busy} onClick={() => go(t)}>Leggi la ricetta</button></details></Sheet>;
}
