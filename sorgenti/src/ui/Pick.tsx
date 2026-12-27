import { useEffect, useMemo, useRef, useState } from 'react';
import { uid, type PlanMeal } from '../core/db';
import { SITES, siteSearch } from '../core/importa';
import { blocks, match } from '../core/match';
import { accepted, eatersAt, servings } from '../core/planner';
import { proposable, type Recipe } from '../core/recipes';
import { swapped } from '../core/settimana';
import { put } from '../core/store';
import { variants } from '../core/varianti';
import { norm } from '../core/text';
import { ImportRecipe } from './Import';
import { Chips, Pic, Ring, Sheet, type View } from './kit';
import { Editor } from './Recipes';

const KIND = { primo: 'Primi', secondo: 'Secondi', 'piatto unico': 'Piatti unici', contorno: 'Contorni', antipasto: 'Antipasti', dolce: 'Dolci' };
export const blank = (name: string): Recipe => ({ id: 'mia-' + uid(), name, type: 'piatto unico', minutes: 0, level: 1, meals: ['pranzo', 'cena'], icon: '🍽️', tools: [], servings: 4, ingredients: [], steps: [], custom: true });
export const texts = (m?: PlanMeal) => (m?.text ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
/** Sceglie un piatto per un pasto: dal ricettario per nome o ingrediente, dai siti italiani, oppure scritto a mano. */
export function PickDish({ v, cur, mode, close: end, back }: { v: View; cur: PlanMeal; mode: 'cambia' | 'aggiungi'; close: () => void; back?: boolean }) {
  const away = useRef(false); const close = () => { void v.db.local.delete('attesa'); end(); };
  // Si apre un sito: l'app ricorda il pasto, perché l'iPhone può chiuderla mentre si legge la ricetta.
  const leave = () => { away.current = true; void v.db.local.put({ key: 'attesa', value: { date: cur.date, meal: cur.meal, mode, at: Date.now() } }); };
  useEffect(() => { const f = () => { if (!document.hidden && away.current) { away.current = false; setImp(true); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const { d, today } = v; const [q, setQ] = useState(''); const [kind, setKind] = useState<string[]>([]); const [n, setN] = useState(30); const [imp, setImp] = useState(!!back); const [ask, setAsk] = useState<string | null>(null); const [edit, setEdit] = useState<Recipe | null>(null); const eat = eatersAt(d.people, cur); const day = cur.date < today ? today : cur.date; const portions = servings(d.people, cur); const main = cur.meal === 'pranzo' || cur.meal === 'cena';
  const text = useMemo(() => new Map([...d.recipes.values()].map((r) => [r.id, norm([r.name, ...r.ingredients.map((i) => d.cat.get(i.food)?.name ?? ''), ...(r.extra ?? [])].join(' '))])), [d.recipes, d.cat]); const terms = norm(q).split(' ').filter((x) => x.length > 1);
  const found = useMemo(() => [...d.recipes.values()].filter((r) => !d.prefs.get(r.id)?.hidden && !cur.dishes.includes(r.id) && (!kind.length || kind.includes(r.type)) && (terms.length ? terms.every((w) => text.get(r.id)!.includes(w)) : r.custom || (proposable(r) && (mode === 'aggiungi' || kind.length ? !['pane', 'salsa', 'bevanda'].includes(r.type) : r.meals.includes(cur.meal)))))
    .map((r) => { const m = match(r, portions, d.stock, d.cat, day, eat); const b = eat.flatMap((p) => blocks(r, p, d.cat).map((x) => `${p.name}: ${x}`)); return { r, m, b, s: m.pct + (terms.length && terms.every((w) => norm(r.name).includes(w)) ? 45 : 0) + (r.custom ? 30 : r.src?.wiki === 'en' ? -40 : r.src ? 0 : 15) + (mode === 'aggiungi' && main && r.type === 'contorno' ? 35 : 0) - (b.length ? 500 : 0) }; }).sort((a, b) => b.s - a.s || a.r.name.localeCompare(b.r.name)), [d, q, kind, mode, cur]);
  const base = () => { const { leftover: _l, why: _w, ...rest } = cur; return { ...rest, out: false, cooked: false, locked: true }; };
  const place = (r: Recipe, drop?: string) => { const old = mode === 'cambia' ? cur.dishes.slice(1) : cur.dishes; const t = texts(cur).filter((x) => x !== drop).join('\n'); const next: PlanMeal = { ...base(), dishes: mode === 'cambia' ? [r.id, ...old] : [...old, r.id], ...(mode === 'cambia' && !drop ? { text: '' } : { text: t }) }; const recipes = new Map(d.recipes).set(r.id, r); const { cook: _c, from: _f, skip: _s, ...clean } = next; return v.run(async () => { if (mode === 'cambia' && cur.dishes[0] !== r.id) await swapped(v.db, d, cur.dishes[0]); await put<PlanMeal>(v.db, 'plan', { ...(mode === 'cambia' ? clean : next), seen: eat.some((p) => blocks(r, p, d.cat).length) ? accepted(next, recipes, d.people, d.cat) : cur.seen }); }, 'Aggiunto al menu'); };
  const pick = async (r: Recipe, b: string[]) => { const V = b.length ? variants(r, eat, d.cat) : []; const safe = V.length > 0 && V.every((x) => x.ok); if (b.length && !confirm(safe ? `Va bene per tutti con una variante:\n${V.map((x) => `${x.person.name}: ${x.steps.map((s) => s.text).join('; ')}`).join('\n')}\n\nMetterlo nel menu?` : `${b.join('\n')}\n\nMetterlo nel menu lo stesso?`)) return; if (await place(r)) close(); };
  /** Ricetta appena salvata: se non va bene a qualcuno lo si dice prima di metterla nel pasto. */
  const saved = (r: Recipe, drop?: string) => { const b = eat.flatMap((p) => blocks(r, p, d.cat).map((x) => `${p.name}: ${x}`)); if (b.length && !confirm(`Ricetta salvata.\n${b.join('\n')}\n\nMetterla nel menu lo stesso?`)) return; void place(r, drop).then((ok) => { if (ok) close(); }); };
  const byHand = async () => { const t = q.trim(); if (await v.run(() => put<PlanMeal>(v.db, 'plan', { ...base(), dishes: mode === 'cambia' ? cur.dishes.slice(1) : cur.dishes, text: [...(mode === 'cambia' ? [] : texts(cur)), t].join('\n') }), 'Aggiunto al menu')) setAsk(t); };
  if (edit) return <Editor v={v} base={edit} close={close} done={(r) => saved(r, ask ?? undefined)} />; if (imp) return <ImportRecipe v={v} close={() => setImp(false)} done={(r) => saved(r)} />;
  if (ask !== null) return <Sheet title="Registrare la ricetta?" close={close}><section className="card"><p>“{ask}” è nel menu. Se la registri la ritrovi la prossima volta, e l'app può calcolare spesa e allergeni.</p><button onClick={() => setEdit(blank(ask))}>Sì, la registro</button><button className="second" onClick={close}>No, solo per questo pasto</button></section></Sheet>;
  const w = q.trim();
  return <Sheet title={mode === 'cambia' ? 'Scegli il piatto' : 'Aggiungi un piatto'} close={close}>
    <input className="search" type="search" aria-label="Cerca una ricetta" placeholder="Piatto o ingrediente, es. zucchine" value={q} onChange={(e) => { setQ(e.target.value); setN(30); }} /><Chips value={kind} options={KIND} onChange={(l) => { setKind(l.slice(-1)); setN(30); }} />
    <div className="act"><button className="second" onClick={() => setEdit(blank(w))}>Scrivi una ricetta</button><button className="second" onClick={() => setImp(true)}>Prendi dal web</button></div>
    {w.length > 1 && <section className="card"><h3>Cerca “{w}” sui siti italiani</h3><a className="btn" href={siteSearch(w)} target="_blank" rel="noreferrer" onClick={leave}>Cerca online</a><div className="chips">{SITES.map((s) => <a key={s.host} className="chip" href={siteSearch(w, s.host)} target="_blank" rel="noreferrer" onClick={leave}>{s.name}</a>)}</div><small>Apri la ricetta, Condividi, “Prendi ricetta”. Quando torni qui basta un tocco e il piatto entra in questo pasto.</small></section>}
    <section className="card list">{found.length ? <h3 style={{ padding: '8px 0 2px' }}>{terms.length ? `Nel ricettario, ${found.length}` : `${found.length} ricette`}</h3> : <p className="mute">Nessuna nel ricettario.</p>}{found.slice(0, n).map(({ r, m: k, b }) => <button className="li" key={r.id} data-ricetta={r.id} onClick={() => pick(r, b)}><span className="em"><Pic r={r} d={d} /></span><span className="g"><strong>{r.name}</strong><small className={b.length ? 'ko' : ''}>{(b.length && variants(r, eat, d.cat).every((x) => x.ok) ? `con variante per ${[...new Set(variants(r, eat, d.cat).map((x) => x.person.name))].join(' e ')}` : b[0]) ?? `${r.custom ? 'tua, ' : ''}${r.minutes ? `${r.minutes} min` : r.type}${!r.ingredients.length ? '' : k.ready ? ', hai tutto' : k.missing.length === 1 ? ', manca 1 cosa' : `, mancano ${k.missing.length}`}`}</small></span><Ring pct={k.pct} /></button>)}{found.length > n && <button className="second" onClick={() => setN(n + 40)}>Mostra altre</button>}</section>
    <section className="card"><h3>Solo il nome, senza ingredienti</h3>{w.length > 1 ? <button className="second" onClick={byHand}>Metti “{w}” nel menu</button> : <p>Scrivi il nome del piatto nella ricerca qui sopra.</p>}</section></Sheet>;
}
