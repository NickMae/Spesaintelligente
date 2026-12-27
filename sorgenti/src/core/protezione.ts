import type { Data } from './data';
import { diff } from './dates';
import type { Link } from './famiglia';

/** Come sono protetti i dati se il telefono si perde o si dimentica il PIN. */
export interface Safe { family: boolean; backup: string | null; days: number | null; /** c'è una copia da cui ripartire */ ok: boolean; /** copia assente o vecchia */ due: boolean }
export const BACKUP_DAYS = 30;
const day = (iso: string) => new Date(iso).toLocaleDateString('sv');
export function safety(d: Pick<Data, 'backupAt' | 'stock' | 'receipts' | 'diary'>, link: Link | undefined, today: string, now = Date.now()): Safe {
  // Lo spazio di famiglia conta solo se si è allineato da poco: un collegamento fermo non protegge.
  const family = !!link?.at && now - link.at < 7 * 86400_000; const days = d.backupAt ? Math.max(0, diff(day(d.backupAt), today)) : null; const some = d.stock.length + d.receipts.length + d.diary.length > 5;
  return { family, backup: d.backupAt, days, ok: family || days !== null, due: some && !family && (days === null || days >= BACKUP_DAYS) };
}
export const saved = (s: Safe) => s.days === null ? 'Nessun backup fatto' : s.days === 0 ? 'Ultimo backup: oggi' : s.days === 1 ? 'Ultimo backup: ieri' : `Ultimo backup: ${s.days} giorni fa`;
