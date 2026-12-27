import { useEffect, useRef, useState } from 'react';
import { PLACES, type Food, type Place } from '../core/catalog';
import { uid, type Learned, type Visual } from '../core/db';
import { codes, lookup, type Product } from '../core/barcode';
import { add, available, build } from '../core/inventory';
import { labelWords, searchLabel } from '../core/etichetta';
import { why } from '../core/net';
import { gray, labels, objects, ocr, toCanvas } from '../core/photo';
import { put, tx } from '../core/store';
import { qty } from '../core/units';
import { identify, pack8, shelf } from '../core/vision';
import { refreshOffers, refreshTypical } from '../core/offers';
import { perBig } from '../core/prices';
import { priceSearch } from '../core/importa';
import { euro } from '../core/units';
import { Credit, online } from './Offers';
import { NewFood } from './Recipes';
import { Check, Field, Num, PickFood, Seg, Sheet, type View } from './kit';

interface Row { id: string; food: Food; alt: string[]; n?: number; on: boolean; exp: string; by: string; v?: Float32Array; first?: string; thumb?: string; code?: string; custom?: Food; crop?: HTMLCanvasElement; brand?: string; shop?: { name: string; cents: number; store: string; url: string } }
interface Shot { file: File; canvas: HTMLCanvasElement; url: string }
/** Inventario da fotografia. Codici a barre, forme ed etichette si leggono sul telefono; nulla entra in dispensa senza conferma. */
export function Scan({ v, place: p0, close }: { v: View; place: Place; close: () => void }) {
  const { d, today } = v; const [place, setPlace] = useState<Place>(p0); const [busy, setBusy] = useState(''); const [rows, setRows] = useState<Row[]>([]); const [shot, setShot] = useState<Shot | null>(null); const [pick, setPick] = useState<string | null>(null); const [nf, setNf] = useState<{ name: string; row?: string } | null>(null); const [done, setDone] = useState(0); const [wait_, setWait_] = useState(false); const urls = useRef<string[]>([]); useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const set = (id: string, x: Partial<Row>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...x } : r)));
  const crop = (c: HTMLCanvasElement, [x0, y0, x1, y1]: number[]) => { const k = document.createElement('canvas'); k.width = k.height = 96; k.getContext('2d')!.drawImage(c, x0 * c.width, y0 * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height, 0, 0, 96, 96); return k.toDataURL('image/jpeg', 0.7); };
  const merge = (l: Row[]) => setRows((o) => { const out = [...o]; for (const r of l) { const i = out.findIndex((x) => x.food.id === r.food.id && !x.code && !r.code); if (i < 0) out.push(r); } return out; });
  const fromProduct = (p: Product): Row | null => { const f = p.own ?? p.food; return f ? { id: uid(), food: f, alt: [], n: p.qty, on: true, exp: '', by: `codice a barre, ${p.name}${p.brand ? `, ${p.brand}` : ''}`, code: p.code, ...(p.own ? { custom: p.own } : {}) } : null; };
  const go = async (files: File[]) => {
    for (const file of files) {
      setBusy('Apro la foto'); let seen = 0; let txt: Row[] = [];
      try {
        const canvas = await toCanvas(file, 1600); const url = URL.createObjectURL(file); urls.current.push(url); setShot({ file, canvas, url });
        setBusy('Guardo la foto'); const list = await codes(file).catch(() => [] as string[]); const got: Row[] = [];
        for (const c of list) { const known = d.learned.get('ean ' + c); const f = known && d.cat.get(known.food); if (f) { got.push({ id: uid(), food: f, alt: [], n: known.qty, on: true, exp: '', by: 'codice a barre già visto', code: c }); continue; } try { const p = await lookup(c, d.cat); const r = p && fromProduct(p); if (r) got.push(r); } catch { /* il codice è solo un aiuto: si prosegue con la foto */ } }
        merge(got); seen += got.length;
        // Una foto da vicino di un codice a barre non ha bisogno d'altro.
        if (got.length && list.length === 1) { const z = canvas.width * canvas.height; if (z && files.length === 1) { setDone((n) => n + 1); setBusy(''); continue; } }
        const small = await toCanvas(file, 1100); const obj = await objects(small, setBusy).catch(() => []); const f = await shelf(canvas, obj, d.visual, d.cat, setBusy).catch((e) => { console.error(e); v.say('Riconoscimento non disponibile: leggo solo le etichette. La prima volta serve la connessione.', true); return []; });
        const vis = f.map((x): Row => ({ id: uid(), food: d.cat.get(x.hits[0].food)!, alt: x.hits.slice(1).map((h) => h.food), n: d.cat.get(x.hits[0].food)!.unit === 'pz' ? x.count : undefined, on: x.hits[0].p >= 0.55, exp: '', by: x.hits[0].mine ? 'riconosciuto da una tua correzione' : `riconosciuto dalla foto, ${Math.round(x.hits[0].p * 100)}%${x.count > 1 ? `, ne vedo almeno ${x.count}` : ''}`, v: x.v, first: x.hits[0].food, thumb: crop(canvas, x.box), crop: zoom(canvas, x.box) })); merge(vis); seen += vis.length;
        const t = await labels(file, d.cat, setBusy).catch(() => []); txt = t.map((x): Row => ({ id: uid(), food: x.food, alt: [], on: x.score > 0.9, exp: '', by: 'letto su un\'etichetta' })); merge(txt); seen += txt.length;
        await name(vis);
        // Forma non riconosciuta: ci si prova con le sole parole della confezione.
        if (!vis.length) { const o = (await ocr([zoom(canvas, [0, 0, 1, 1])], '11', setBusy).catch(() => []))[0]; const w = o ? labelWords(o.words) : []; const g = txt[0]?.food.id; const x = w.length ? await searchLabel(w, d.cat, g).catch(() => null) : null; const food = x?.food ?? txt[0]?.food; if (x && food) { setRows((l) => [{ id: uid(), food, alt: [], n: x.qty, on: true, exp: '', by: 'trovato online dalla confezione', brand: x.brand, shop: { name: x.name, cents: x.cents, store: x.store, url: x.url } }, ...l.filter((y) => y.food.id !== food.id)]); seen++; } }
        if (!seen) v.say('Non ho riconosciuto alimenti: tocca il prodotto nella foto.', true);
      } catch (e) { console.error(e); v.say('Non riesco a leggere questa foto. La prima volta serve la connessione per scaricare il riconoscimento.', true); }
      setDone((n) => n + 1);
    }
    setBusy(''); void look();
  };
  /** Ritaglio ingrandito di un prodotto, per leggerne marca e nome. */
  const zoom = (c: HTMLCanvasElement, [x0, y0, x1, y1]: number[]) => { const k = document.createElement('canvas'); const w = (x1 - x0) * c.width, h = (y1 - y0) * c.height, z = Math.min(3, 900 / Math.max(w, h)); k.width = Math.round(w * z); k.height = Math.round(h * z); k.getContext('2d')!.drawImage(c, x0 * c.width, y0 * c.height, w, h, 0, 0, k.width, k.height); return gray(k); };
  const LOOSE = ['verdura', 'frutta'];
  /** Marca, formato e prezzo dalle parole della confezione, cercate online. Il codice a barre non serve. */
  const name = async (l: Row[]) => { const t = l.filter((r) => r.crop && !LOOSE.includes(r.food.cat)).slice(0, 6); if (!t.length) return; setBusy('Leggo marca e formato'); const out = await ocr(t.map((r) => r.crop!), '11', () => undefined).catch(() => []); for (const [i, o] of out.entries()) { const w = labelWords(o.words); if (!w.length) continue; setBusy(`Cerco online ${w.slice(0, 3).join(' ')}`); let f; try { f = await searchLabel(w, d.cat, t[i].food.id); } catch (e) { v.say(why(e), true); break; } if (!f) continue; const r = t[i]; const food = f.food ?? r.food; set(r.id, { food, brand: f.brand, shop: { name: f.name, cents: f.cents, store: f.store, url: f.url }, by: 'trovato online dalla confezione', on: true, ...(f.qty && !r.n ? { n: f.qty } : {}), ...(food.id !== r.food.id ? { alt: [...new Set([r.food.id, ...r.alt])].slice(0, 5) } : {}) }); } setBusy(''); };
  /** Prezzi online di ciò che è stato riconosciuto: bastano i nomi, niente etichette o codici. */
  const ids = useRef<string[]>([]); ids.current = rows.filter((r) => r.on && !r.food.custom).map((r) => r.food.id);
  const look = async () => { await new Promise((r) => setTimeout(r, 50)); const l = ids.current.slice(0, 12); if (!l.length) return; try { setWait_(true); await refreshTypical(v.db, d.cat, l); if (d.set.city) await refreshOffers(v.db, d.cat, l, d.set.city, d.set.radius); await v.refresh(); } catch (e) { v.say(why(e), true); } setWait_(false); };
  /** Tocco sulla foto: guarda solo quel punto. */
  const tap = async (e: React.MouseEvent<HTMLImageElement>) => { if (!shot || busy) return; const b = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height; const { canvas: c } = shot; const w = 0.3, h = (w * c.width) / c.height; const box = [Math.max(0, x - w / 2), Math.max(0, y - h / 2), Math.min(1, x + w / 2), Math.min(1, y + h / 2)]; setBusy('Guardo quel punto'); try { const r = await identify(c, box, d.visual, setBusy); const l = r.hits.filter((q) => d.cat.has(q.food)); const id = uid(); const row: Row = { id, food: d.cat.get(l[0].food)!, alt: l.slice(1, 5).map((q) => q.food), on: true, exp: '', by: `toccato da te, ${Math.round(l[0].p * 100)}%`, v: r.v, first: l[0].food, thumb: crop(c, box), crop: zoom(c, box) }; setRows((o) => [row, ...o]); setPick(id); await name([row]); void look(); } catch (er) { console.error(er); v.say('Riconoscimento non disponibile: serve la connessione la prima volta.', true); } setBusy(''); };
  const lens = async () => { if (!shot) return; if (navigator.canShare?.({ files: [shot.file] })) { try { await navigator.share({ files: [shot.file] }); } catch { /* chiuso */ } } else v.say('Questo browser non permette di condividere la foto.', true); };
  const change = (r: Row, f: Food) => { set(r.id, { food: f, alt: [...new Set([r.food.id, ...r.alt])].filter((x) => x !== f.id).slice(0, 5), on: true, by: r.by.includes('corretto') ? r.by : 'corretto da te', n: f.unit === r.food.unit ? r.n : undefined, custom: undefined }); setPick(null); };
  const ok = rows.filter((r) => r.on), missing = ok.filter((r) => !r.n).length;
  const save = async () => { if (await v.run(() => tx(v.db, async () => {
    const own = ok.filter((r) => r.custom); if (own.length) await put(v.db, 'foods', own.map((r) => r.custom!) as never); await add(v.db, ok.map((r) => build({ food: r.food, name: r.food.name, qty: r.n!, unit: r.food.unit, place, ...(r.brand ? { brand: r.brand } : {}), bought: today, ...(r.exp ? { expires: r.exp } : {}) }, today)), 'Fotografia');
    const codes_ = ok.filter((r) => r.code); if (codes_.length) await put<Learned>(v.db, 'learned', codes_.map((r) => ({ id: 'ean ' + r.code, food: r.food.id, qty: r.n! })));
    // Si impara solo da ciò che l'app aveva sbagliato: restano numeri, non la foto.
    const fix = ok.filter((r) => r.v && r.first !== r.food.id && !r.food.id.startsWith('ean-')); if (fix.length) await put<Visual>(v.db, 'visual', fix.map((r) => ({ id: uid(), food: r.food.id, v: pack8(r.v!) })));
  }), `${ok.length} ${ok.length === 1 ? 'prodotto' : 'prodotti'} in ${PLACES[place].toLowerCase()}`)) close(); };
  return <Sheet title="Fotografa" close={close}><Seg label="Dove" value={place} options={{ frigo: 'Frigo', dispensa: 'Dispensa', freezer: 'Freezer', altro: 'Altro' }} onChange={setPlace} />
    {busy ? <section className="card"><p className="busy" role="status">{busy}</p><small>La prima volta scarico circa 95 MB, meglio con il Wi-Fi. La foto resta su questo telefono.</small></section> : <label className="file" style={{ background: 'var(--acc)', color: 'var(--on)' }}>{done ? 'Un\'altra foto' : 'Scatta o scegli una foto'}<input type="file" accept="image/*" multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; go(f); }} /></label>}
    {!done && !busy && <section className="card"><h3>Basta una foto</h3><p><b>Un ripiano</b>: riconosco verdura, frutta, carne, latticini e confezioni.</p><p><b>Un prodotto da vicino</b>: il più preciso.</p><p>Non serve inquadrare etichette o codici. Se sulla confezione si legge la marca, cerco online nome, formato e prezzo.</p></section>}
    {shot && <><img src={shot.url} alt="Foto scattata: tocca un prodotto per riconoscerlo" onClick={tap} style={{ width: '100%', borderRadius: 22, maxHeight: 340, objectFit: 'contain', background: 'var(--track)' }} />{!busy && <><p className="small">Manca qualcosa? Tocca il prodotto nella foto.</p><button className="second" onClick={lens}>Cerca foto e prezzo con Google Lens</button><small>Scegli Google nel menu di condivisione. Lens non permette ad altre app di leggere i risultati: la foto esce dal telefono solo da qui, quando lo decidi tu.</small></>}</>}
    {rows.length > 0 && <><h3>{rows.length} da confermare</h3>{rows.map((r) => { const have = available(d.stock, r.food.id, today); return <section className="card" key={r.id} data-riga={r.food.id}><div className="li" style={{ padding: 0 }}><Check on={r.on} label={r.food.name} set={() => set(r.id, { on: !r.on })} /><span className="em">{r.thumb ? <img src={r.thumb} alt="" /> : r.food.icon}</span><span className="g"><strong>{r.food.name}</strong><small>{r.by}{have ? `. Ne risultano già ${qty(have, r.food.unit)}` : ''}</small></span><button className="second sm" onClick={() => setPick(pick === r.id ? null : r.id)}>Cambia</button></div>
      {r.shop && <small><b>{r.shop.name}</b>, {euro(r.shop.cents)} da {r.shop.store}. <a href={r.shop.url} target="_blank" rel="noreferrer">Vedi</a></small>}{!r.food.custom && (() => { const o = online(d, r.food.id, today); return <small>{o?.best ? <b>{euro(perBig(o.best).cents)} al {perBig(o.best).unit} da {d.stores.find((s) => s.id === o.best!.store)?.name}. </b> : null}{o?.typical ? `Di solito ${euro(o.typical.cents)} al ${o.typical.unit}. ` : ''}{!o?.best && !o?.typical && (wait_ ? 'Cerco il prezzo. ' : 'Prezzo non trovato. ')}<a href={priceSearch(r.food.name.toLowerCase(), d.set.city)} target="_blank" rel="noreferrer">Cerca su Google</a></small>; })()}
      {pick === r.id && <><div className="chips">{r.alt.map((a) => d.cat.get(a)).filter((f): f is Food => !!f).map((f) => <button key={f.id} className="chip" onClick={() => change(r, f)}>{f.icon} {f.name}</button>)}</div><PickFood d={d} label="Oppure cercalo" onPick={(f) => change(r, f)} onNew={(name) => setNf({ name, row: r.id })} /></>}
      {r.on && <div className="two"><Num label={r.food.unit === 'pz' ? 'Pezzi' : r.food.unit === 'ml' ? 'Millilitri' : 'Grammi'} v={r.n} set={(n) => set(r.id, { n })} /><Field label="Scadenza"><input type="date" value={r.exp} onChange={(e) => set(r.id, { exp: e.target.value })} /></Field></div>}</section>; })}</>}
    {done > 0 && !busy && <section className="card"><PickFood d={d} label="Aggiungi un altro alimento" onPick={(f) => merge([{ id: uid(), food: f, alt: [], on: true, exp: '', by: 'aggiunto da te' }])} onNew={(name) => setNf({ name })} /></section>}
    {rows.length > 0 && !busy && <small>Prezzi da <Credit />{d.set.city ? '' : '. Scegli il comune in Spesa per vedere anche le offerte vicine'}.</small>}
    {missing > 0 && !busy && <small>Manca la quantità di {missing === 1 ? 'un prodotto' : `${missing} prodotti`}: dalla foto non si può pesare.</small>}
    {rows.length > 0 && <button disabled={!!busy || !ok.length || missing > 0} onClick={save}>Aggiungi {ok.length || ''} in {PLACES[place].toLowerCase()}</button>}
    {nf && <NewFood v={v} name={nf.name} close={() => setNf(null)} done={(f) => { const r = rows.find((x) => x.id === nf.row); if (r) change(r, f); else merge([{ id: uid(), food: f, alt: [], on: true, exp: '', by: 'aggiunto da te' }]); }} />}
  </Sheet>;
}
