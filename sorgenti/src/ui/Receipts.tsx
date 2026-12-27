import { useState } from 'react';
import { removeReceipt } from '../core/actions';
import type { Receipt } from '../core/db';
import { fmt, short } from '../core/dates';
import { norm } from '../core/text';
import { euro, qty } from '../core/units';
import { Sheet, type View } from './kit';

const shop = (v: View, r: Receipt) => v.d.stores.find((s) => s.id === r.store)?.name ?? 'Negozio eliminato';
/** Contenuto di uno scontrino già salvato, riga per riga. La foto o il PDF non si conservano: resta il testo letto. */
export function ReceiptView({ v, r, close }: { v: View; r: Receipt; close: () => void }) {
  const { d } = v; const sum = r.lines.reduce((a, l) => a + l.cents - l.discount, 0); const off = r.lines.reduce((a, l) => a + l.discount, 0);
  return <Sheet title={shop(v, r)} close={close}><section className="card"><div className="top"><h2>{euro(r.total)}</h2><span>{fmt(r.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div><small>{r.lines.length} righe{off > 0 ? `, ${euro(off)} di sconti` : ''}{Math.abs(sum - r.total) > 1 ? `. Le righe fanno ${euro(sum)}: qualcosa non è stato letto bene` : ''}.</small></section>
    <section className="card list">{r.lines.map((l, i) => { const f = l.food ? d.cat.get(l.food) : undefined; const per = f && l.qty > 0 && !l.skip ? (l.cents - l.discount) / l.qty * (l.unit === 'pz' ? 1 : 1000) : 0; return <div className="li sep" key={i} data-riga style={{ alignItems: 'flex-start' }}><span className="em" aria-hidden="true">{f?.icon ?? '🧾'}</span><span className="g"><strong>{f?.name ?? l.name}</strong><small>{f ? (l.qty > 0 ? qty(l.qty, l.unit) : 'quantità non indicata') : 'non abbinato a un alimento'}{per > 0 && (l.unit !== 'pz' || l.qty > 1) ? `, ${euro(Math.round(per))} ${l.unit === 'g' ? 'al kg' : l.unit === 'ml' ? 'al litro' : 'l\'uno'}` : ''}</small><small>Sullo scontrino: {l.text}</small></span><span className="r"><strong>{euro(l.cents - l.discount)}</strong>{l.discount > 0 && <small>sconto {euro(l.discount)}</small>}</span></div>; })}</section>
    <small>Foto e PDF non vengono conservati: qui c'è tutto ciò che è stato letto.</small><button className="danger" onClick={async () => { if (confirm('Eliminare lo scontrino e i suoi prezzi? La dispensa non cambia.') && await v.run(() => removeReceipt(v.db, r.id), 'Scontrino eliminato')) close(); }}>Elimina lo scontrino</button></Sheet>;
}
/** Tutti gli scontrini salvati, per mese. La ricerca guarda negozio, prodotti e testo originale. */
export function ReceiptList({ v }: { v: View }) {
  const { d } = v; const [q, setQ] = useState(''); const [n, setN] = useState(12); const [open, setOpen] = useState<string | null>(null); const T = norm(q).split(' ').filter((x) => x.length > 1); if (!d.receipts.length) return null;
  const hit = (r: Receipt) => (T.length ? r.lines.filter((l) => { const x = norm(`${l.text} ${l.name} ${d.cat.get(l.food ?? '')?.name ?? ''}`); return T.every((w) => x.includes(w)); }) : []);
  const l = [...d.receipts].sort((a, b) => b.date.localeCompare(a.date)).map((r) => ({ r, h: hit(r) })).filter((x) => !T.length || x.h.length || T.every((w) => norm(shop(v, x.r)).includes(w))); const cur = open ? d.receipts.find((r) => r.id === open) : undefined;
  return <section className="card list"><h3 style={{ padding: '8px 0' }}>Scontrini salvati, {d.receipts.length}</h3>{d.receipts.length > 3 && <input className="search" type="search" aria-label="Cerca negli scontrini" placeholder="Prodotto o negozio" value={q} onChange={(e) => { setQ(e.target.value); setN(12); }} />}
    {l.slice(0, n).map(({ r, h }, i) => <div key={r.id}>{(i === 0 || l[i - 1].r.date.slice(0, 7) !== r.date.slice(0, 7)) && <h3 className="mute" style={{ padding: '10px 0 0', textTransform: 'capitalize' }}>{fmt(r.date, { month: 'long', year: 'numeric' })}</h3>}<button className="li sep" data-scontrino={r.id} onClick={() => setOpen(r.id)}><span className="g"><strong>{shop(v, r)}</strong><small>{short(r.date)}, {h.length ? h.slice(0, 2).map((x) => `${x.name.toLowerCase()} ${euro(x.cents - x.discount)}`).join(', ') : `${r.lines.length} righe`}</small></span><strong>{euro(r.total)}</strong></button></div>)}
    {!l.length && <p style={{ padding: '10px 0' }}>Nessuno scontrino con “{q}”.</p>}{l.length > n && <button className="second" onClick={() => setN(n + 24)}>Mostra altri, {l.length - n}</button>}{cur && <ReceiptView v={v} r={cur} close={() => setOpen(null)} />}</section>;
}
