import type { AppDB, Pref } from './db';
import type { Route } from '../ui/kit';
import { addDays, diff, rel } from './dates';
import type { Link } from './famiglia';
import { alertOf } from './inventory';
import { deals } from './prezzi';
import { ends, forgotten, shopDay, type Buys, type Test } from './previsione';
import { muted, type Ctx } from './proposte';
import { saved, safety } from './protezione';
import { MEAL_NAME, type Meal } from './recipes';
import { open } from './shopping';
import { put } from './store';

export interface Tip { id: string; icon: string; title: string; text: string; label: string; go: [Route, string?]; meal?: Meal; w: number }
const names = (l: string[], n = 3) => { const s = l.slice(0, n).map((x) => x.toLowerCase()); return l.length > n ? `${s.join(', ')} e altri ${l.length - n}` : s.length > 1 ? `${s.slice(0, -1).join(', ')} e ${s.at(-1)}` : s[0]; };
/** Al massimo tre, i più utili adesso. "Non mi interessa" fa tacere quel tipo per una settimana, poi per due, poi per quattro. */
export function tips(c: Ctx, o: { buys: Buys; test: Test; link?: Link; hour: number; time: string; n?: number }): Tip[] {
  const { d, today } = c; const L: Tip[] = []; const add = (t: Tip) => L.push(t);
  const safe = safety(d, o.link, today); if (safe.due) add({ id: 'backup', icon: '🔐', title: saved(safe), text: 'Se perdi il telefono perdi i dati. Bastano una password e un file.', label: 'Fai il backup', go: ['impostazioni', 'backup'], w: 95 });
  const bad = d.stock.filter((s) => ['scaduto', 'oggi', 'presto'].includes(alertOf(s, today) ?? '')); if (bad.length) { const now = bad.filter((s) => diff(today, s.expires!) <= 1); add({ id: 'scade', icon: '⏳', title: now.length ? `Da usare subito: ${names(now.map((s) => s.name))}` : `Scadono presto: ${names(bad.map((s) => s.name))}`, text: 'Le proposte di stasera ne tengono già conto.', label: 'Vedi in dispensa', go: ['dispensa', bad.length === 1 ? bad[0].id : undefined], w: now.length ? 90 : 60 }); }
  const trip = d.set.trip; if (trip && trip.to >= today && diff(today, trip.from) <= 5) add({ id: 'viaggio', icon: '🧳', title: today < trip.from ? `Partite ${rel(trip.from, today)}` : `Rientrate ${rel(trip.to, today)}`, text: today < trip.from ? 'Menu e lista finiscono prima il fresco.' : 'La spesa del rientro è già nella lista.', label: 'Vedi il menu', go: ['menu'], w: 88 });
  const day = shopDay(d.receipts, today); const list = open(d.shop).filter((x) => !x.done); const fin = [...o.buys.keys()].map((f) => ends(f, o.buys, o.test.use)).filter((e) => e && e.sure !== 'bassa' && !d.shop.some((x) => x.food === e.food && !x.removed)).map((e) => e!); const until = day && diff(today, day.next) <= 1 ? addDays(day.next, 7) : addDays(today, 2); const ending = fin.filter((e) => e.date <= until && diff(e.date, today) <= 21).sort((a, b) => a.date.localeCompare(b.date));
  if (day && diff(today, day.next) <= 1 && (list.length || ending.length)) add({ id: 'spesa', icon: '🛒', title: `${day.next === today ? 'Oggi' : 'Domani'} di solito fate la spesa`, text: `${list.length ? `In lista ci sono ${list.length} prodotti. ` : ''}${ending.length ? `Stanno per finire: ${names(ending.map((e) => d.cat.get(e.food)!.name))}.` : ''}`.trim(), label: 'Apri la lista', go: ['spesa'], w: 80 });
  else if (ending.length) add({ id: 'finisce', icon: '📉', title: `Stanno per finire: ${names(ending.map((e) => d.cat.get(e.food)!.name))}`, text: 'Stima dai vostri acquisti passati.', label: 'Controlla in Spesa', go: ['spesa', 'scorte'], w: 55 });
  const due = [...new Set(d.people.flatMap((p) => p.reminders.filter((r) => r.on && r.time <= o.time && !d.diary.some((x) => x.date === today && x.meal === r.meal && x.person === p.id)).map((r) => r.meal)))].at(-1); if (due && !d.plan.some((m) => m.date === today && m.meal === due && (m.skip || m.out))) add({ id: 'pasto', icon: '📝', title: `${MEAL_NAME[due]}: cosa avete mangiato?`, text: 'Facoltativo. Serve a non riproporre gli stessi piatti.', label: 'Registra il pasto', go: ['home'], meal: due, w: 50 });
  const prep = d.preps.filter((p) => p.date >= addDays(today, -1) && p.date <= addDays(today, 1) && p.tasks.some((t) => !t.done)).sort((a, b) => a.date.localeCompare(b.date))[0]; if (prep) add({ id: 'prep', icon: '🥡', title: `Preparazioni ${rel(prep.date, today)}`, text: `${prep.tasks.filter((t) => !t.done).length} cose da anticipare per la settimana.`, label: 'Vedi cosa fare', go: ['prep'], w: 70 });
  const next = [1, 2, 3].map((n) => addDays(today, n)); const empty = next.filter((x) => !d.plan.some((m) => m.date === x && (m.dishes.length || m.leftover || m.out || m.skip || m.text))); if (empty.length === 3) add({ id: 'settimana', icon: '🗓️', title: 'La settimana è da decidere', text: 'Menu, lista e preparazioni pronti da approvare con un tocco.', label: 'Prepara la settimana', go: ['menu', 'pronta'], w: d.stock.length ? 72 : 40 });
  const old = forgotten(d.stock, d.moves, today); if (old.length) add({ id: 'aperti', icon: '🫙', title: `Iniziati e fermi: ${names(old.map((s) => s.name))}`, text: 'Li metto davanti nelle proposte. Prima controlla data, aspetto e odore.', label: 'Trova una ricetta', go: ['ricette', 'con:' + old[0].food], w: 48 });
  const off = deals(d, o.buys, today)[0]; if (off) add({ id: 'prezzo', icon: '🏷️', title: `${d.cat.get(off.food)!.name} al ${off.pct}% in meno`, text: `Da ${d.stores.find((s) => s.id === off.store)?.name ?? 'un negozio'} rispetto a quanto pagate di solito. ${off.stock ? `Conviene la scorta: ${off.why}.` : `${off.why[0].toUpperCase()}${off.why.slice(1)}.`}`, label: 'Vedi in Spesa', go: ['spesa', 'scorte'], w: off.stock ? 58 : 42 });
  return L.filter((t) => !muted(d.prefs.get('sugg|' + t.id), today, 7)).sort((a, b) => b.w - a.w).slice(0, o.n ?? 3);
}
/** Vale per tutta la famiglia, sia per le ricette sia per i suggerimenti. */
export const refuse = (db: AppDB, c: Ctx, id: string) => { const p = c.d.prefs.get(id); return put<Pref>(db, 'prefs', { id, ...p, no: [...(p?.no ?? []), c.today].slice(-6) }); };
