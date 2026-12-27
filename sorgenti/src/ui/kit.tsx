import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Food } from '../core/catalog';
import type { Data } from '../core/data';
import type { AppDB, Person } from '../core/db';
import type { Recipe } from '../core/recipes';
import { norm } from '../core/text';
import { Plate } from './Plate';
import { num } from '../core/units';

export type Route = 'home' | 'menu' | 'ricette' | 'dispensa' | 'spesa' | 'prep' | 'nutrizione' | 'famiglia' | 'analisi' | 'impostazioni';
export interface View { fam: import('./Famiglia').Fam; db: AppDB; d: Data; today: string; refresh: () => Promise<void>; go: (r: Route, p?: string) => void; param?: string; say: (t: string, bad?: boolean) => void; run: (f: () => Promise<unknown>, ok?: string) => Promise<boolean>; recipe: (id: string, ctx?: { date?: string; meal?: string }) => void; menu: () => void }
export const P = { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', menu: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 14h2M13 14h2', ricette: 'M5 11h14v3a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6zM3 11h18M9 7c0-2 1.500-2 1.500-4M14 7c0-2 1.500-2 1.500-4', dispensa: 'M6 3h12v18H6zM6 10h12M9 6v1.500M9 13v3', spesa: 'M4 8h16l-1.500 12h-13zM8.500 8V7a3.500 3.500 0 0 1 7 0v1', altro: 'M4 7h16M4 12h16M4 17h16', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.500l4.500 4.500L19 7.500', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', left: 'M14.500 5l-7 7 7 7', right: 'M9.500 5l7 7-7 7', plus: 'M12 5v14M5 12h14', cam: 'M4 8h4l1.500-2.500h5L16 8h4v11H4zM12 10a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400z', heart: 'M12 20s-7.500-4.600-7.500-10A4 4 0 0 1 12 7.500 4 4 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z' };
export const Ico = ({ n, fill }: { n: keyof typeof P; fill?: boolean }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={fill ? { fill: 'currentColor' } : undefined}><path d={P[n]} /></svg>;
export const Top = ({ v, title, eyebrow, children }: { v: View; title: string; eyebrow?: string; children?: ReactNode }) => <div className="top"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1></div><div className="act" style={{ flexWrap: 'nowrap' }}>{children}<button className="icon" aria-label="Tutte le sezioni" onClick={v.menu}><Ico n="altro" /></button></div></div>;
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const e = ref.current!; if (!e.open) e.showModal(); document.documentElement.style.overflow = 'hidden'; return () => { e.close(); if (!document.querySelector('dialog[open]')) document.documentElement.style.overflow = ''; }; }, []);
  return <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}><header><h2>{title}</h2><button className="icon" aria-label="Chiudi" onClick={close}><Ico n="x" /></button></header><div className="body">{children}</div></dialog>;
}
export const Seg = <T extends string>({ value, options, onChange, label }: { value: T; options: Record<T, string>; onChange: (v: T) => void; label: string }) => <div className="seg" role="group" aria-label={label}>{(Object.keys(options) as T[]).map((k) => <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{options[k]}</button>)}</div>;
export const Chips = <T extends string>({ value, options, onChange, scroll }: { value: T[]; options: Record<T, string>; onChange: (v: T[]) => void; scroll?: boolean }) => <div className={scroll ? 'chips x' : 'chips'}>{(Object.keys(options) as T[]).map((k) => <button key={k} className="chip" aria-pressed={value.includes(k)} onClick={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}>{options[k]}</button>)}</div>;
export const Switch = ({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: ReactNode }) => <button className="switch" role="switch" aria-checked={on} onClick={() => set(!on)}><span>{children}</span><i aria-hidden="true" /></button>;
export const Check = ({ on, set, label }: { on: boolean; set: () => void; label: string }) => <button className="check" role="checkbox" aria-checked={on} aria-label={label} onClick={set}><Ico n="check" /></button>;
export const Meter = ({ v, max, tone }: { v: number; max: number; tone?: string }) => <div className="meter" aria-hidden="true"><i className={tone} style={{ width: `${max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 0}%` }} /></div>;
export const Ring = ({ pct }: { pct: number }) => { const C = 2 * Math.PI * 18.5; return <span className="ring" role="img" aria-label={`Compatibilità ${pct}%`}><svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="18.5" stroke="var(--track)" /><circle cx="21" cy="21" r="18.5" stroke={pct >= 90 ? 'var(--leaf)' : pct >= 65 ? 'var(--sun)' : 'var(--mute)'} strokeDasharray={`${(pct / 100) * C} ${C}`} strokeLinecap="round" /></svg><b>{pct}</b></span>; };
export const Step = ({ v, set, step = 1, min = 0, max = 999, show, label }: { v: number; set: (v: number) => void; step?: number; min?: number; max?: number; show?: (v: number) => string; label: string }) => <div className="stepper" role="group" aria-label={label}><button aria-label="Meno" onClick={() => set(Math.max(min, Math.round((v - step) * 100) / 100))}>−</button><b>{show ? show(v) : v.toLocaleString('it-IT')}</b><button aria-label="Più" onClick={() => set(Math.min(max, Math.round((v + step) * 100) / 100))}>+</button></div>;
export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className="field">{label}{children}</label>;
/** Campo numerico con virgola: tiene il testo mentre si scrive e passa il numero quando è valido. */
export function Num({ label, v, set, ph }: { label: string; v: number | undefined; set: (n: number | undefined) => void; ph?: string }) {
  const [t, setT] = useState(v === undefined ? '' : String(v).replace('.', ',')); const last = useRef(v);
  useEffect(() => { if (v !== last.current) { last.current = v; setT(v === undefined ? '' : String(v).replace('.', ',')); } }, [v]);
  return <Field label={label}><input inputMode="decimal" value={t} placeholder={ph} onChange={(e) => { setT(e.target.value); const n = num(e.target.value); const x = e.target.value.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; last.current = x; set(x); }} /></Field>;
}
/** Importo in euro, salvato in centesimi. */
export const Eur = ({ label, v, set }: { label: string; v: number | undefined; set: (n: number | undefined) => void }) => <Num label={label} v={v === undefined ? undefined : v / 100} set={(n) => set(n === undefined ? undefined : Math.round(n * 100))} />;
export const Empty = ({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) => <section className="card empty"><span className="em big">{icon}</span><h2>{title}</h2>{children}</section>;
export const Sec = ({ title, children }: { title: string; children?: ReactNode }) => <div className="sec"><h2>{title}</h2>{children}</div>;
export function Pic({ r, d }: { r: Recipe; d: Data }) { const p = d.photos.get(r.id); return p ? <img src={p.data} alt="" /> : <Plate r={r} cat={d.cat} />; }
export const tone = (id: string) => 't' + ([...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 5);
/** Ricerca di un alimento nel catalogo; se non c'è, si può crearne uno. */
export function PickFood({ d, onPick, onNew, label = 'Cerca un alimento' }: { d: Data; onPick: (f: Food) => void; onNew?: (name: string) => void; label?: string }) {
  const [q, setQ] = useState(''); const id = useId();
  const list = useMemo(() => { const n = norm(q); if (n.length < 2) return []; return [...d.cat.values()].map((f) => { const N = [f.name, ...f.alias].map(norm); const i = N.findIndex((x) => x.startsWith(n)); const j = i >= 0 ? i : N.findIndex((x) => x.includes(n)); return { f, s: j < 0 ? 99 : (i >= 0 ? 0 : 5) + (j ? 1 : 0) }; }).filter((x) => x.s < 99).sort((a, b) => a.s - b.s || a.f.name.length - b.f.name.length).slice(0, 7); }, [q, d.cat]);
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Es. zucchine" autoComplete="off" />{(list.length > 0 || (onNew && q.trim().length > 1)) && <div className="card list">{list.map(({ f }) => <button key={f.id} className="li" onClick={() => { onPick(f); setQ(''); }}><span className="em">{f.icon}</span><span className="g">{f.name}<small>{f.cat}</small></span></button>)}{onNew && q.trim().length > 1 && <button className="li" onClick={() => { onNew(q.trim()); setQ(''); }}><span className="em">➕</span><span className="g">Aggiungi “{q.trim()}”<small>nuovo alimento</small></span></button>}</div>}</div>;
}
/** Menu rapido di alimenti scelti, per gusti e allergie. */
export const FoodTags = ({ d, ids, set, label }: { d: Data; ids: string[]; set: (v: string[]) => void; label: string }) => <div className="field"><PickFood d={d} label={label} onPick={(f) => { if (!ids.includes(f.id)) set([...ids, f.id]); }} />{ids.length > 0 && <div className="chips">{ids.map((i) => <button key={i} className="chip" onClick={() => set(ids.filter((x) => x !== i))} aria-label={`Togli ${d.cat.get(i)?.name ?? i}`}>{d.cat.get(i)?.name ?? i} ✕</button>)}</div>}</div>;
/** Porzioni mangiate da ciascuno: 0 = non ha mangiato. */
export const Eaters = ({ people, eat, set }: { people: Person[]; eat: Record<string, number>; set: (e: Record<string, number>) => void }) => <section className="card list">{people.map((p) => <div className="li" key={p.id}><span className="g"><strong>{p.name}</strong></span><Step label={`Porzioni di ${p.name}`} v={eat[p.id] ?? 0} step={0.25} max={6} set={(x) => set({ ...eat, [p.id]: x })} show={(x) => (x ? x.toLocaleString('it-IT') : 'no')} /></div>)}</section>;
export function Curve({ pts, fmt }: { pts: { d: string; v: number }[]; fmt: (v: number) => string }) { if (pts.length < 2) return null; const v = pts.map((p) => p.v); const lo = Math.min(...v), hi = Math.max(...v), s = hi - lo || 1; const X = (i: number) => 8 + (i / (pts.length - 1)) * 334, Y = (n: number) => 112 - ((n - lo) / s) * 96; return <><svg className="chart" viewBox="0 0 350 124" role="img" aria-label={`Da ${fmt(v[0])} a ${fmt(v.at(-1)!)}`}><path d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(p.v).toFixed(1)}`).join('')} />{pts.map((p, i) => <circle key={i} cx={X(i)} cy={Y(p.v)} r="4" />)}</svg><div className="axis"><span>min {fmt(lo)}</span><span>max {fmt(hi)}</span></div></>; }
export async function share(name: string, data: string, type: string) {
  const f = new File([data], name, { type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** Avviso breve. Sta nello strato più alto del browser, altrimenti una finestra aperta lo copre. */
export function Toast({ toast }: { toast: { t: string; bad?: boolean } | null }) {
  const ref = useRef<HTMLDivElement>(null); useEffect(() => { const e = ref.current; if (e?.showPopover) { if (e.matches(':popover-open')) e.hidePopover(); e.showPopover(); } }, [toast]);
  return toast && <div ref={ref} popover="manual" className={toast.bad ? 'toast bad' : 'toast'} role={toast.bad ? 'alert' : 'status'}>{toast.t}</div>;
}
