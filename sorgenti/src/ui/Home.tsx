import { useEffect, useMemo, useState } from 'react';
import { safety, saved } from '../core/protezione';
import { addDays, fmt, rel } from '../core/dates';
import { alertOf, expiring, label } from '../core/inventory';
import { blocks, match, pantryUse } from '../core/match';
import { portionsOf } from '../core/planner';
import { sum, target } from '../core/nutrition';
import { MEAL_NAME, proposable, type Meal, type Recipe } from '../core/recipes';
import { open as openItems } from '../core/shopping';
import { euro, qty } from '../core/units';
import { bestPlan } from './Offers';
import { Stuck } from './Famiglia';
import { LogSheet } from './LogSheet';
import { Meter, Pic, Ring, Sec, tone, Top, type View } from './kit';

export const RecipeCard = ({ v, r, pct, note }: { v: View; r: Recipe; pct?: number; note?: string }) => <button className="rc" onClick={() => v.recipe(r.id)}><span className={'pic ' + tone(r.id)}><Pic r={r} d={v.d} />{pct !== undefined && <Ring pct={pct} />}</span><span className="tx"><b>{r.name}</b><small>{note ?? (r.minutes ? `${r.minutes} min` : r.type)}</small></span></button>;
/** Ricette ordinate per ciò che c'è in casa, escluse quelle non adatte a qualcuno. */
export function ideas(v: View) {
  const { d, today } = v; const portions = portionsOf(d.people, d.people.map((p) => p.id)); const soon = expiring(d.stock, today, 4).filter((s) => s.food); const near = new Set(soon.map((s) => s.food!));
  // Le ricette senza ingredienti riconosciuti a sufficienza restano solo nella ricerca.
  return [...d.recipes.values()].filter((r) => !d.prefs.get(r.id)?.hidden && !d.people.some((p) => blocks(r, p, d.cat).length)).map((r) => { const m = match(r, portions, d.stock, d.cat, today, d.people); const saves = soon.filter((s) => r.ingredients.some((i) => i.food === s.food)); return { r, m, saves, use: pantryUse(m, d.cat, near, d.usual) }; });
}
export type Idea = ReturnType<typeof ideas>[0];
/** Non dieci frittate di fila: ogni piatto dello stesso genere scende un po'. */
const vary = (l: Idea[]) => { const n = new Map<string, number>(); return l.map((x) => { const k = x.r.name.toLowerCase().split(' ')[0].replace(/[aeio]$/, ''); const c = n.get(k) ?? 0; n.set(k, c + 1); return { x, s: x.use.score - c * 14 - (x.r.src?.wiki === 'art' ? 14 : 0) }; }).sort((a, b) => b.s - a.s).map((o) => o.x); };
/** Proposte dalla dispensa: usano qualcosa che c'è, le più complete e le più urgenti per prime. */
export const fromPantry = (l: Idea[]) => vary(l.filter((x) => ['primo', 'secondo', 'piatto unico'].includes(x.r.type) && proposable(x.r) && (x.use.foods.length > 0 || x.use.usual.length > 0)).sort((a, b) => b.use.score - a.use.score || Number(!!a.r.src) - Number(!!b.r.src) || a.r.name.localeCompare(b.r.name)));
export const useNote = (v: View, x: Idea) => { const of = (l: string[]) => l.slice(0, 2).map((f) => v.d.cat.get(f)?.name.toLowerCase()).join(' e '); if (!x.use.foods.length) return `Comprate spesso ${of(x.use.usual)}`; const n = of(x.use.foods); return x.m.ready ? `Hai tutto: ${n}` : `Usa ${n}, ${x.use.miss === 1 ? 'manca 1 cosa' : `mancano ${x.use.miss}`}`; };
const ORDER: Meal[] = ['colazione', 'pranzo', 'spuntino', 'cena'];
/** Promemoria: compare solo se non c'è una copia recente. "Più tardi" lo rimanda di una settimana, su questo telefono. */
function BackupDue({ v }: { v: View }) {
  const s = safety(v.d, v.fam.link, v.today); const [until, setUntil] = useState<number | null>(null); useEffect(() => { void v.db.local.get('backupDopo').then((x) => setUntil((x?.value as number) ?? 0)); }, []); if (!s.due || until === null || until > Date.now()) return null;
  return <section className="card sun"><h3>{saved(s)}</h3><p>Se perdi il telefono perdi i dati. Bastano una password e un file da salvare.</p><div className="act"><button className="second" onClick={() => v.go('impostazioni', 'backup')}>Fai il backup</button><button className="second" onClick={() => { const t = Date.now() + 7 * 86400_000; setUntil(t); void v.db.local.put({ key: 'backupDopo', value: t }); }}>Più tardi</button></div></section>;
}
export function Home(v: View) {
  const { d, today, go } = v; const [log, setLog] = useState<{ date: string; meal: Meal } | null>(null); const hour = new Date().getHours();
  const now = ORDER.filter((_, i) => hour < [10, 15, 18, 24][i]); const upcoming = d.plan.filter((m) => !m.cooked && !m.out && (m.dishes.length || m.leftover) && (m.date > today || (m.date === today && now.includes(m.meal)))).sort((a, b) => a.date.localeCompare(b.date) || ORDER.indexOf(a.meal) - ORDER.indexOf(b.meal));
  const next = upcoming[0]; const nr = next && d.recipes.get(next.dishes[0] ?? next.leftover ?? ''); const list = useMemo(() => ideas(v), [d, today]); const cook = fromPantry(list).slice(0, 10);
  const soon = d.stock.filter((s) => alertOf(s, today)).sort((a, b) => a.expires!.localeCompare(b.expires!)); const shop = openItems(d.shop).filter((x) => !x.done); const best = useMemo(() => bestPlan(d, today), [d, today]);
  const prep = d.preps.filter((p) => p.date >= addDays(today, -1) && p.tasks.some((t) => !t.done)).sort((a, b) => a.date.localeCompare(b.date))[0];
  // Promemoria interno: pasti dell'orario già passato senza registrazione.
  const due = [...new Set(d.people.flatMap((p) => p.reminders.filter((r) => r.on && r.time <= `${String(hour).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}` && !d.diary.some((x) => x.date === today && x.meal === r.meal && x.person === p.id)).map((r) => r.meal)))].at(-1);
  const where = (p: string) => d.stock.filter((s) => s.place === p).length;
  return <>
    <Top v={v} title="Buon appetito" eyebrow={fmt(today)} /><Stuck v={v} /><BackupDue v={v} />
    {due && <section className="card sun"><h3>{MEAL_NAME[due]}: cosa avete mangiato?</h3><button onClick={() => setLog({ date: today, meal: due })}>Registra il pasto</button></section>}
    {next && nr ? <section className="hero"><span className="pic" aria-hidden="true"><Pic r={nr} d={d} /></span><span className="eyebrow">{MEAL_NAME[next.meal]} {rel(next.date, today)}</span><h2>{nr.name}{next.dishes[1] ? ` e ${d.recipes.get(next.dishes[1])?.name.toLowerCase()}` : ''}</h2><small>{next.leftover ? 'Avanzi già pronti, da riscaldare bene' : `${nr.minutes ? `${nr.minutes} minuti, ` : ''}${match(nr, portionsOf(d.people, next.eaters), d.stock, d.cat, next.date, d.people.filter((p) => next.eaters.includes(p.id))).ready ? 'hai tutto in casa' : 'manca qualcosa: guarda la lista'}`}</small><div className="act"><button onClick={() => v.recipe(nr.id, { date: next.date, meal: next.meal })}>Apri la ricetta</button><button className="second" onClick={() => go('menu')}>Tutto il menu</button></div></section>
      : <section className="hero"><span className="pic" aria-hidden="true">📅</span><h2>La settimana è ancora vuota</h2><small>Ti propongo un menu con i vostri gusti e quello che c'è in casa.</small><button onClick={() => go('menu', 'genera')}>Crea il menu</button></section>}
    {upcoming.length > 1 && <><Sec title="Prossimi pasti" /><section className="card list">{upcoming.slice(1, 4).map((m) => { const r = d.recipes.get(m.dishes[0] ?? m.leftover ?? ''); return r && <button className="li" key={m.id} onClick={() => v.recipe(r.id, { date: m.date, meal: m.meal })}><span className="em"><Pic r={r} d={d} /></span><span className="g"><strong>{r.name}</strong><small>{MEAL_NAME[m.meal]}, {rel(m.date, today)}</small></span></button>; })}</section></>}
    <Sec title="Cosa cucino oggi?"><button className="plain" onClick={() => go('ricette')}>Vedi tutte</button></Sec>
    {cook.length ? <div className="rail">{cook.map((x) => <RecipeCard key={x.r.id} v={v} r={x.r} pct={x.m.pct} note={useNote(v, x)} />)}</div> : <section className="card"><p>Le proposte partono da quello che avete. Bastano gli scontrini delle ultime settimane, oppure un minuto e qualche tocco.</p><button onClick={() => go('dispensa', 'inventario')}>Inventario rapido</button></section>}
    {soon.length > 0 && <><Sec title="Da usare presto"><button className="plain" onClick={() => go('dispensa')}>Dispensa</button></Sec><section className="card list">{soon.slice(0, 4).map((s) => { const a = alertOf(s, today); return <button key={s.id} className="li" onClick={() => go('dispensa', s.id)}><span className="em">{s.kind === 'avanzo' ? '🥡' : d.cat.get(s.food ?? '')?.icon ?? '📦'}</span><span className="g"><strong>{label(s, d.cat)}</strong><small>{qty(s.qty, s.unit)}</small></span><span className={'tag ' + (a === 'scaduto' ? 'tom' : 'sun')}>{a === 'controlla' ? 'controlla' : a === 'scaduto' ? `scaduto ${rel(s.expires!, today)}` : rel(s.expires!, today)}</span></button>; })}</section></>}
    <div className="tiles">
      <button className="tile" onClick={() => go('dispensa')}><span className="em">🧊</span><span>In casa</span><strong>{d.stock.length}</strong><small>{where('frigo')} in frigo, {where('dispensa')} in dispensa, {where('freezer')} nel congelatore</small></button>
      <button className="tile" onClick={() => go('spesa')}><span className="em">🛒</span><span>Da comprare</span><strong>{shop.length}</strong><small>{shop.slice(0, 3).map((x) => x.name).join(', ') || 'Lista vuota'}</small></button>
      <button className="tile" onClick={() => go('spesa', 'confronto')}><span className="em">💶</span><span>Risparmio possibile</span><strong>{best && best.saving > 0 ? euro(best.saving) : '–'}</strong><small>{!best || !best.compared ? (d.set.city ? 'Apri la lista: cerco i prezzi online' : 'Scegli il comune in Spesa: cerco i prezzi online') : best.saving > 0 ? `dividendo la spesa, su ${best.compared} prodotti con prezzo` : `un solo negozio conviene, su ${best.compared} prodotti con prezzo`}</small></button>
      <button className="tile" onClick={() => go('prep')}><span className="em">🥡</span><span>Meal prep</span><strong>{prep ? prep.tasks.filter((t) => !t.done).length : '–'}</strong><small>{prep ? `attività da fare, ${rel(prep.date, today)}` : 'Niente in programma'}</small></button>
    </div>
    <Sec title="Oggi, a testa"><button className="plain" onClick={() => go('nutrizione')}>Dettagli</button></Sec>
    <section className="card">{d.people.map((p) => { const t = sum(d.diary.filter((x) => x.person === p.id && x.date === today).flatMap((x) => x.items)); const g = target(p).v[0]; return <div key={p.id}><div className="top" style={{ minHeight: 0 }}><strong>{p.name}</strong><small>{Math.round(t.v[0] ?? 0)} kcal{g ? ` di ${g}` : ''}</small></div>{g ? <Meter v={t.v[0] ?? 0} max={g} tone="sun" /> : null}</div>; })}<button className="second" onClick={() => setLog({ date: today, meal: hour < 11 ? 'colazione' : hour < 16 ? 'pranzo' : 'cena' })}>Registra un pasto</button><small>Valori stimati dalle ricette, non misurazioni cliniche.</small></section>
    {log && <LogSheet v={v} {...log} close={() => setLog(null)} />}
  </>;
}
