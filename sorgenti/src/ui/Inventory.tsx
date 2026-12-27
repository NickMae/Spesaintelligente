import { useMemo, useState } from 'react';
import type { Food } from '../core/catalog';
import { align, COMMON, probable, soonest } from '../core/inventario';
import { PickFood, Sheet, type View } from './kit';
import { NewFood } from './Recipes';

/** Inventario senza foto: l'app propone ciò che dovrebbe esserci, si tocca solo ciò che non torna. */
export function QuickInventory({ v, close, receipts }: { v: View; close: () => void; receipts: () => void }) {
  const { d, today } = v; const inside = useMemo(() => new Set(d.stock.filter((s) => s.food && s.kind === 'crudo').map((s) => s.food!)), []); const guess = useMemo(() => probable(d.receipts, d.usual, d.cat, today, d.moves), []); const from = new Map(guess.map((g) => [g.food, g]));
  const [on, setOn] = useState(() => new Set([...inside, ...guess.map((g) => g.food)])); const [more, setMore] = useState<string[]>([]); const [nf, setNf] = useState<string | null>(null); const flip = (id: string) => setOn((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const a = guess.filter((g) => !inside.has(g.food)).map((g) => g.food); const used = new Set([...inside, ...a]); const habit = [...d.usual].filter(([f]) => !used.has(f) && d.cat.has(f)).sort((x, y) => y[1].score - x[1].score).slice(0, 24).map(([f]) => f); habit.forEach((f) => used.add(f)); more.forEach((f) => used.add(f));
  const G: [string, string, string[]][] = [['Dagli scontrini, dovreste averli', 'Tocca quelli finiti.', a], ['Già segnati in casa', 'Tocca quelli finiti.', [...inside]], ['Li comprate spesso', 'Tocca quelli che ci sono.', habit], ['Aggiunti ora', '', more.filter((f) => !inside.has(f) && !a.includes(f) && !habit.includes(f))], ...(['frigo', 'dispensa', 'freezer'] as const).map((p): [string, string, string[]] => [{ frigo: 'In frigo', dispensa: 'In dispensa', freezer: 'Nel congelatore' }[p], 'Tocca quelli che ci sono.', COMMON[p].filter((f) => !used.has(f) && d.cat.has(f))])];
  const shown = new Set(G.flatMap((g) => g[2])); const add = (f: Food) => { setMore((m) => (m.includes(f.id) ? m : [f.id, ...m])); setOn((s) => new Set(s).add(f.id)); }; const news = [...on].filter((f) => !inside.has(f)).length, gone = [...inside].filter((f) => !on.has(f)).length;
  return <Sheet title="Inventario rapido" close={close}><p className="mute">Un'occhiata al frigo e qualche tocco. Niente foto e niente pesi: le quantità restano stimate finché non le scrivi.</p>
    {!d.receipts.length && <section className="card leaf"><h3>Ancora più veloce</h3><p>Carica gli scontrini delle ultime settimane: spunto io quello che dovreste avere.</p><button onClick={receipts}>Carica gli scontrini</button></section>}
    <section className="card"><PickFood d={d} label="Manca qualcosa?" onPick={add} onNew={setNf} /></section>
    {G.map(([t, h, l]) => l.length > 0 && <section className="card" key={t}><h3>{t}</h3>{h && <small>{h}</small>}<div className="chips">{l.map((id) => { const f = d.cat.get(id); const g = from.get(id); return f && <button key={id} className="chip" aria-pressed={on.has(id)} data-cibo={id} onClick={() => flip(id)}>{f.icon} {f.name}{g && !inside.has(id) ? <small style={{ color: 'inherit', display: 'inline', opacity: 0.8 }}> {soonest(g, today)}</small> : null}</button>; })}</div></section>)}
    {(news > 0 || gone > 0) && <div className="foot" style={{ position: 'sticky', bottom: 0 }}><button onClick={async () => { if (await v.run(() => align(v.db, d.stock, d.cat, on, shown, from, today), `${news ? `${news} in casa` : ''}${news && gone ? ', ' : ''}${gone ? `${gone} finiti` : ''}`)) { close(); v.go('ricette'); } }}>{news || gone ? `Salva: ${news ? `${news} da aggiungere` : ''}${news && gone ? ', ' : ''}${gone ? `${gone} finiti` : ''}` : ''}</button></div>}
    {nf !== null && <NewFood v={v} name={nf} close={() => setNf(null)} done={add} />}</Sheet>;
}
