import { useState } from 'react';
import { uid } from '../core/db';
import { parseRecipe, SITES, siteSearch } from '../core/importa';
import { clean, ocr, toCanvas } from '../core/photo';
import type { Recipe } from '../core/recipes';
import { Editor } from './Recipes';
import { Field, Sheet, type View } from './kit';

/** Cerca prima sui siti italiani, con ciò che c'è in casa. */
export function ItalianSites({ v, words, onImport }: { v: View; words: string[]; onImport: () => void }) {
  const [on, setOn] = useState<string[] | null>(null); const w = on ?? words.slice(0, 3);
  return <section className="card"><h3>Sui siti italiani{w.length ? ' con quello che hai' : ''}</h3>{words.length > 0 && <div className="chips">{words.slice(0, 8).map((x) => <button key={x} className="chip" aria-pressed={w.includes(x)} onClick={() => setOn(w.includes(x) ? w.filter((y) => y !== x) : [...w, x])}>{x}</button>)}</div>}
    <a className="btn" href={siteSearch(w.join(' '))} target="_blank" rel="noreferrer">Cerca{w.length ? ` ricette con ${w.join(', ')}` : ' una ricetta'}</a><div className="chips">{SITES.map((s) => <a key={s.host} className="chip" href={siteSearch(w.join(' '), s.host)} target="_blank" rel="noreferrer">{s.name}</a>)}</div><button className="second" onClick={onImport}>Importa la ricetta trovata</button><small>Si apre Google con gli ingredienti scelti: escono solo questi nomi, quando tocchi.</small></section>;
}
export function ImportRecipe({ v, close, done }: { v: View; close: () => void; done?: (r: Recipe) => void }) {
  const { d } = v; const [t, setT] = useState(''); const [url, setUrl] = useState(''); const [busy, setBusy] = useState(''); const [r, setR] = useState<Recipe | null>(null);
  const go = (text: string) => { const x = parseRecipe(text, d.cat, 'mia-' + uid()); if (!x) { v.say('Non trovo ingredienti in questo testo. Copia dalla lista ingredienti fino alla fine del procedimento.', true); return; } setR({ ...x.recipe, ...(/^https?:\/\//.test(url.trim()) ? { url: url.trim() } : {}) }); };
  const shots = async (files: File[]) => { if (!files.length) return; setBusy('Apro le immagini'); try { const im = []; for (const f of files) im.push(clean(await toCanvas(f, 2600, 1100))); const x = (await ocr(im, '6', setBusy)).map((o) => o.text).join('\n'); setT(x); go(x); } catch (e) { console.error(e); v.say('Non riesco a leggere queste immagini.', true); } setBusy(''); };
  if (r) return <Editor v={v} base={r} close={close} done={done} />;
  return <Sheet title="Importa una ricetta" close={close}><section className="card"><p>Apri la ricetta, copia ingredienti e procedimento, poi incolla qui. Resta solo su questo telefono, per uso vostro.</p><Field label="Testo della ricetta"><textarea rows={9} value={t} onChange={(e) => setT(e.target.value)} placeholder={'Spaghetti alla carbonara\nIngredienti per 4 persone\nSpaghetti 320 g\n…\nPreparazione\n…'} /></Field><Field label="Indirizzo della pagina, facoltativo"><input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field></section>
    <button disabled={!t.trim() || !!busy} onClick={() => go(t)}>Leggi la ricetta</button>{busy ? <p className="busy" role="status">{busy}</p> : <label className="file">Oppure usa gli screenshot<input type="file" accept="image/*" multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; shots(f); }} /></label>}</Sheet>;
}
