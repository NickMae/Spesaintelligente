import type { AppDB, Row, TableName } from './db';
type Input<T extends Row> = Omit<T, 'upd'> & { upd?: number };
/** Unica strada per scrivere: aggiorna la data di modifica e toglie l'eventuale segno di cancellazione. */
export async function put<T extends Row>(db: AppDB, table: TableName, rows: Input<T> | Input<T>[]) {
  const l = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r, upd: Date.now() })); if (!l.length) return;
  await db.transaction('rw', db.table(table), db.dead, async () => { await db.table(table).bulkPut(l); await db.dead.bulkDelete(l.map((r) => `${table}|${r.id}`)); });
}
/** La cancellazione lascia un segno, così l'unione con un altro telefono non fa tornare la riga. */
export async function del(db: AppDB, table: TableName, ids: string | string[]) {
  const l = Array.isArray(ids) ? ids : [ids]; if (!l.length) return;
  await db.transaction('rw', db.table(table), db.dead, async () => { await db.table(table).bulkDelete(l); await db.dead.bulkPut(l.map((id) => ({ id: `${table}|${id}`, table, upd: Date.now() }))); });
}
export const all = (db: AppDB) => db.tables;
export const tx = <T,>(db: AppDB, f: () => Promise<T>) => db.transaction('rw', db.tables, f);
export const setSetting = (db: AppDB, id: string, value: unknown) => put(db, 'settings', { id, value } as never);
