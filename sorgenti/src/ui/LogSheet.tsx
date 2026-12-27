import { useState } from 'react';
import { diaryId, saveDiary } from '../core/actions';
import type { DiaryItem } from '../core/db';
import { fmt } from '../core/dates';
import { foodItem, plannedFor, recipeItem } from '../core/nutrition';
import { MEAL_NAME, type Meal } from '../core/recipes';
import { del, tx } from '../core/store';
import { qty } from '../core/units';
import { norm } from '../core/text';
import type { Recipe } from '../core/recipes';
import { Field, Num, Pic, PickFood, Seg, Sheet, Step, type View } from './kit';

/** Diario: chi, cosa, quanto, quando. Parte dal menu previsto e si corregge persona per persona. Non tocca la dispensa. */
export function LogSheet({ v, date, meal: m0, close }: { v: View; date: string; meal: Meal; close: () => void }) {
  const { d } = v; const [meal, setMeal] = useState(m0); const [who, setWho] = useState(d.people[0].id);
  const start = (m: Meal) => { const plan = d.plan.find((x) => x.date === date && x.meal === m); return Object.fromEntries(d.people.map((p) => { const e = d.diary.find((x) => x.id === diaryId(date, m, p.id)); return [p.id, { items: e?.items ?? (plan ? plannedFor(plan, p, d.recipes, d.cat) : []), out: e?.out ?? !!plan?.out, on: true }]; })); };
  const [all, setAll] = useState<Record<string, { items: DiaryItem[]; out: boolean; on: boolean }>>(() => start(m0)); const cur = all[who]; const plan = d.plan.find((x) => x.date === date && x.meal === meal); const set = (x: Partial<typeof cur>) => setAll({ ...all, [who]: { ...cur, ...x } });
  const [text, setText] = useState(''); const [kcal, setKcal] = useState<number>(); const person = d.people.find((p) => p.id === who)!;
  const step = (i: DiaryItem) => (i.unit === 'porz' ? 0.25 : i.unit === 'pz' ? 0.5 : 10); const re = (i: DiaryItem, q: number): DiaryItem => (i.recipe && d.recipes.has(i.recipe) ? recipeItem(d.recipes.get(i.recipe)!, q, d.cat) : i.food && d.cat.has(i.food) ? foodItem(i.food, q, d.cat) : { ...i, qty: q, nutr: i.nutr?.map((n) => (n === null ? null : (n / i.qty) * q)) ?? null });
  const save = () => v.run(() => tx(v.db, async () => { for (const p of d.people) { const x = all[p.id]; if (x.items.length || x.out) await saveDiary(v.db, date, meal, p.id, x.items, { ...(x.out ? { out: true } : {}), ...(plan ? { planned: plan.dishes } : {}) }); else if (d.diary.some((e) => e.id === diaryId(date, meal, p.id))) await del(v.db, 'diary', diaryId(date, meal, p.id)); } }), 'Pasto registrato').then((ok) => ok && close());
  return <Sheet title={fmt(date, { weekday: 'long', day: 'numeric', month: 'short' })} close={close}>
    <Seg label="Pasto" value={meal} options={{ ...MEAL_NAME, spuntino: 'Spunt.' }} onChange={(m) => { setMeal(m); setAll(start(m)); }} />
    {d.people.length > 1 && <Seg label="Persona" value={who} options={Object.fromEntries(d.people.map((p) => [p.id, p.name]))} onChange={setWho} />}
    <section className="card list">{cur.items.map((i, n) => <div className="li" key={n}><span className="g"><strong>{i.name}</strong><small>{i.nutr?.[0] != null ? `${Math.round(i.nutr[0])} kcal${i.est ? ', stima' : ''}` : 'valori non disponibili'}</small></span><Step label={i.name} v={i.qty} step={step(i)} set={(q) => set({ items: q <= 0 ? cur.items.filter((_, j) => j !== n) : cur.items.map((x, j) => (j === n ? re(x, q) : x)) })} show={(q) => (i.unit === 'porz' ? q.toLocaleString('it-IT') : qty(q, i.unit))} /></div>)}{!cur.items.length && <p className="small" style={{ padding: '12px 0' }}>Per {person.name} non c'è ancora nulla. Con “−” fino a zero togli una voce.</p>}</section>
    <section className="card"><PickRecipe v={v} onPick={(r) => set({ items: [...cur.items, recipeItem(r, person.portion, d.cat)] })} />
      <PickFood d={d} label="Aggiungi un alimento" onPick={(f) => set({ items: [...cur.items, foodItem(f.id, f.unit === 'pz' ? 1 : f.unit === 'ml' ? 200 : 100, d.cat)] })} />
      <details><summary>Altro, scritto a mano</summary><div><Field label="Cosa"><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Es. pizza al ristorante" /></Field><Num label="Calorie, se le conosci" v={kcal} set={setKcal} /><button className="second" disabled={!text.trim()} onClick={() => { set({ items: [...cur.items, { name: text.trim(), qty: 1, unit: 'porz', nutr: kcal ? [kcal, ...Array(14).fill(null)] : null, est: true }] }); setText(''); setKcal(undefined); }}>Aggiungi</button></div></details></section>
    <div className="act"><button className="chip" aria-pressed={cur.out} onClick={() => set({ out: !cur.out })}>Fuori casa</button>{d.people.length > 1 && <button className="second" onClick={() => setAll(Object.fromEntries(d.people.map((p) => [p.id, { ...cur, items: cur.items.map((i) => (i.recipe ? re(i, p.portion) : i)) }])))}>Uguale per tutti</button>}</div>
    <small>Qui registri solo cosa si è mangiato. Per scalare gli ingredienti dalla dispensa usa “Ho cucinato” nella ricetta.</small><button onClick={save}>Salva</button>
  </Sheet>;
}
function PickRecipe({ v, onPick }: { v: View; onPick: (r: Recipe) => void }) { const { d } = v; const [q, setQ] = useState(''); const n = norm(q); const l = n.length < 2 ? [] : [...d.recipes.values()].filter((r) => norm(r.name).includes(n)).sort((a, b) => Number(!!a.src) - Number(!!b.src) || a.name.length - b.name.length).slice(0, 7); return <div className="field"><label htmlFor="cerca-piatto">Aggiungi un piatto</label><input id="cerca-piatto" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Es. lasagne" autoComplete="off" />{l.length > 0 && <div className="card list">{l.map((r) => <button className="li" key={r.id} onClick={() => { onPick(r); setQ(''); }}><span className="em"><Pic r={r} d={d} /></span><span className="g">{r.name}<small>{r.type}</small></span></button>)}</div>}</div>; }
