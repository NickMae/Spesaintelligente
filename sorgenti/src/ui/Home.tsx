import { useEffect, useMemo, useState } from 'react';
import { fmt } from '../core/dates';
import type { PlanMeal } from '../core/db';
import { take } from '../core/inventory';
import { rough } from '../core/inventario';
import { add, edit } from '../core/inventory';
import { backtest, purchases } from '../core/previsione';
import { question, realPortions, tonight, type Idea, type Question } from '../core/proposte';
import type { Meal, Recipe } from '../core/recipes';
import { refuse, tips } from '../core/suggerimenti';
import { put } from '../core/store';
import { Change, Guests, mealOf, type Mode } from './Cambi';
import { Stuck } from './Famiglia';
import { LogSheet } from './LogSheet';
import { Pic, Ring, Sec, tone, Top, type View } from './kit';

export const RecipeCard = ({ v, r, pct, note }: { v: View; r: Recipe; pct?: number; note?: string }) => <button className="rc" onClick={() => v.recipe(r.id)}><span className={'pic ' + tone(r.id)}><Pic r={r} d={v.d} />{pct !== undefined && <Ring pct={pct} />}</span><span className="tx"><b>{r.name}</b><small>{note ?? (r.minutes ? `${r.minutes} min` : r.type)}</small></span></button>;
export { fromPantry, ideas, type Idea } from '../core/proposte';
export const useNote = (v: View, x: Idea) => { const of = (l: string[]) => l.slice(0, 2).map((f) => v.d.cat.get(f)?.name.toLowerCase()).join(' e '); if (!x.use.foods.length) return `Comprate spesso ${of(x.use.usual)}`; const n = of(x.use.foods); return x.m.ready ? `Hai tutto: ${n}` : `Usa ${n}, ${x.use.miss === 1 ? 'manca 1 cosa' : `mancano ${x.use.miss}`}`; };
/** Una domanda sola, ignorabile, che compare solo se la risposta cambia le proposte di stasera. */
function Ask({ v, q, skip }: { v: View; q: Question; skip: () => void }) {
  const { d, today } = v; const f = d.cat.get(q.food)!; const n = f.name.toLowerCase();
  const yes = () => v.run(() => (q.kind === 'finito' ? Promise.all(q.lots.map((s) => edit(v.db, { ...s, checked: today }))) : add(v.db, [{ ...rough(f, today, q.bought), checked: today }], 'Confermato')), 'Grazie, ne tengo conto'); const no = () => v.run(() => (q.kind === 'finito' ? take(v.db, q.lots.map((s) => ({ id: s.id, qty: s.qty })), 'correzione', 'Finito') : put(v.db, 'moves', { id: `no|${q.food}|${q.bought}`, date: today, food: q.food, name: f.name, qty: 0, unit: f.unit, kind: 'correzione', reason: 'Finito' } as never)), 'Grazie, ne tengo conto');
  return <section className="card" data-domanda={q.food}><h3>{f.icon} Avete ancora {n}?</h3><small>{q.kind === 'finito' ? 'Di solito dopo questi giorni è già finito.' : 'L\'avete comprato da poco, ma in dispensa non risulta.'} Cambia le proposte di stasera.</small><div className="act"><button className="second" onClick={yes}>Sì</button><button className="second" onClick={no}>No, finito</button><button className="plain" onClick={skip}>Salta</button></div></section>;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function Home(v: View) {
  const { d, today, go } = v; const [log, setLog] = useState<Meal | null>(null); const [mode, setMode] = useState<Mode | 'ospiti' | null>(null); const [skip, setSkip] = useState<Record<string, number> | null>(null); const [q, setQ] = useState<Question | null>(null); const now = new Date(); const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const buys = useMemo(() => purchases(d.receipts, d.moves, d.cat, today), [d, today]); const test = useMemo(() => backtest(buys), [buys]); const list = useMemo(() => tonight(v), [d, today]); const din = mealOf(v, today, 'cena'); const start = !d.stock.length && !d.receipts.length;
  useEffect(() => { void v.db.local.get('domande').then((x) => setSkip((x?.value as Record<string, number>) ?? {})); }, []);
  // La domanda si calcola con calma, dopo che la schermata è comparsa.
  useEffect(() => { if (!skip || din.cooked || din.skip || din.out) { setQ(null); return; } const t = setTimeout(() => setQ(question(v, new Set(Object.keys(skip).filter((k) => skip[k] > Date.now())), buys)), 250); return () => clearTimeout(t); }, [d, today, skip]);
  const T = useMemo(() => tips(v, { buys, test, link: v.fam.link, hour: now.getHours(), time, n: q ? 2 : 3 }), [d, today, q, v.fam.link?.at]); const no = (id: string, what: string) => v.run(() => refuse(v.db, v, id), what); const [a, ...rest] = list; const real = useMemo(() => realPortions(d, today), [d, today]); const less = a && !a.leftover ? real.get(a.r.type) : undefined;
  return <>
    <Top v={v} title="Buon appetito" eyebrow={fmt(today)} /><Stuck v={v} />
    {din.cooked ? <section className="hero"><h2>La cena è fatta</h2><small>{d.recipes.get(din.dishes[0] ?? din.leftover ?? '')?.name ?? 'Buon appetito'}</small><button className="second" onClick={() => go('menu')}>Guarda i prossimi giorni</button></section>
      : din.out || din.skip ? <section className="hero"><h2>{din.out ? 'Stasera siete fuori' : 'Stasera non si cucina'}</h2><small>Il resto della settimana è già sistemato.</small><button className="second" onClick={() => v.run(() => put<PlanMeal>(v.db, 'plan', { ...din, out: false, skip: undefined, trip: undefined, locked: false }), 'Va bene, si cucina')}>Ho cambiato idea</button></section>
      : a ? <><Sec title="Cosa cucino stasera?" /><section className="hero" data-proposta={a.r.id}><span className="pic" aria-hidden="true"><Pic r={a.r} d={d} /></span><h2>{a.r.name}</h2><small>{cap(a.why.join(', '))}{less ? `. Di solito ne avanzate: ne basta circa ${Math.round(less.k * 100)}%` : ''}</small><div className="act solo"><button onClick={() => v.recipe(a.r.id, { date: today, meal: 'cena' })}>Apri la ricetta</button><button className="plain" aria-label={`Non mi interessa ${a.r.name}`} onClick={() => no(a.r.id, 'Va bene, per un po\' non la propongo')}>Non mi interessa</button></div></section>
        {rest.length > 0 && <section className="card list">{rest.map((t) => <div className="sep idea" key={t.r.id} data-proposta={t.r.id}><button className="li" onClick={() => v.recipe(t.r.id, { date: today, meal: 'cena' })}><span className="em"><Pic r={t.r} d={d} /></span><span className="g"><strong>{t.r.name}</strong><small>{cap(t.why.join(', '))}</small></span></button><button className="plain" aria-label={`Non mi interessa ${t.r.name}`} onClick={() => no(t.r.id, 'Va bene, per un po\' non la propongo')}>Non mi interessa</button></div>)}</section>}
        <div className="chips x"><button className="chip" onClick={() => setMode('no')}>Stasera non cucino</button><button className="chip" onClick={() => setMode('veloce')}>Ho 15 minuti</button><button className="chip" onClick={() => setMode('manca')}>Manca un ingrediente</button><button className="chip" onClick={() => setMode('ospiti')}>Siamo di più</button><button className="chip" onClick={() => go('ricette')}>Tutte le ricette</button></div></>
      : start ? <section className="hero" style={{ minHeight: 0 }}><h2 style={{ paddingRight: 0 }}>Da dove partiamo?</h2><small>Con gli scontrini capisco da solo cosa avete e cosa comprate di solito.</small><button onClick={() => go('dispensa', 'scontrini')}>Carica scontrini (consigliata)</button><button className="second" onClick={() => go('dispensa', 'dieci')}>Scegli 10 cibi che hai</button><button className="second" onClick={() => go('ricette')}>Inizia senza dispensa</button></section>
      : <section className="card"><h2>Cosa cucino stasera?</h2><p>Con quello che risulta in casa non trovo tre piatti adatti. Dimmi cosa avete: bastano pochi tocchi.</p><button onClick={() => go('dispensa', 'inventario')}>Inventario rapido</button><button className="second" onClick={() => go('ricette')}>Tutte le ricette</button></section>}
    {q && <Ask v={v} q={q} skip={() => { const s = { ...skip, [q.food]: Date.now() + 5 * 86400_000 }; setSkip(s); setQ(null); void v.db.local.put({ key: 'domande', value: s }); }} />}
    {!start && T.map((t) => <section className="card" key={t.id} data-consiglio={t.id}><div className="li" style={{ padding: 0 }}><span className="em" aria-hidden="true">{t.icon}</span><span className="g"><strong>{t.title}</strong><small>{t.text}</small></span></div><div className="act"><button className="second" onClick={() => (t.meal ? setLog(t.meal) : go(...t.go))}>{t.label}</button><button className="plain" aria-label={`Non mi interessa: ${t.title}`} onClick={() => no('sugg|' + t.id, 'Va bene, per un po\' non te lo dico')}>Non mi interessa</button></div></section>)}
    {log && <LogSheet v={v} date={today} meal={log} close={() => setLog(null)} />}{mode === 'ospiti' && <Guests v={v} m={din} close={() => setMode(null)} />}{mode && mode !== 'ospiti' && <Change v={v} m={din} mode={mode} close={() => setMode(null)} />}
  </>;
}
