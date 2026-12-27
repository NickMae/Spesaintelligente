import type { Person } from './db';
import { MEAL_NAME } from './recipes';
const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
const fold = (l: string) => { const out: string[] = []; let s = l; while (new TextEncoder().encode(s).length > 73) { let n = 73; while (new TextEncoder().encode(s.slice(0, n)).length > 73) n--; out.push(s.slice(0, n)); s = ' ' + s.slice(n); } return [...out, s].join('\r\n'); };
/** Promemoria come eventi ripetuti del Calendario: su iPhone è l'unica notifica locale possibile per una PWA senza server push. */
export function calendar(people: Person[], day: string, stamp = new Date()): { text: string; count: number } {
  const slots = new Map<string, { time: string; meal: Person['reminders'][number]['meal']; who: string[] }>();
  for (const p of people) for (const r of p.reminders) if (r.on && /^\d{2}:\d{2}$/.test(r.time)) { const k = r.time + r.meal; const s = slots.get(k); if (s) s.who.push(p.name); else slots.set(k, { time: r.time, meal: r.meal, who: [p.name] }); }
  const z = stamp.toISOString().replace(/[-:]|\.\d+/g, ''); const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Spesa Intelligente//Promemoria pasti//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const s of slots.values()) { const t = s.time.replace(':', '') + '00'; const title = `${MEAL_NAME[s.meal]}: cosa avete mangiato?`; L.push('BEGIN:VEVENT', `UID:spesa-${s.meal}-${s.time.replace(':', '')}@locale`, `DTSTAMP:${z}`, `DTSTART:${day.replace(/-/g, '')}T${t}`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(`Apri Spesa Intelligente dall'icona e registra il pasto. Per: ${s.who.join(', ')}`)}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'); }
  L.push('END:VCALENDAR'); return { text: L.map(fold).join('\r\n') + '\r\n', count: slots.size };
}
