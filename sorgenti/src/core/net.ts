/** Unico punto da cui l'app esce in rete. Solo letture, solo due indirizzi, nessun cookie, nessun dato personale. */
export const PV = 'https://www.prezzinvista.it/api/v1/'; export const OFF = 'https://world.openfoodfacts.org/api/v2/product/';
export class NetError extends Error { constructor(public code: 'rete' | 'limite' | 'fonte') { super(code); } }
export async function read<T>(url: string): Promise<T> {
  if (!url.startsWith(PV) && !url.startsWith(OFF)) throw new Error('indirizzo non ammesso'); let r: Response;
  try { r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); } catch { throw new NetError('rete'); }
  if (r.status === 429) throw new NetError('limite'); if (!r.ok && r.status !== 404) throw new NetError('fonte'); return r.json() as Promise<T>;
}
export const why = (e: unknown) => (e instanceof NetError ? { rete: navigator.onLine === false ? 'Non c\'è connessione: uso gli ultimi dati salvati.' : 'La fonte non è raggiungibile adesso: uso gli ultimi dati salvati.', limite: 'Troppe richieste ravvicinate: riprova tra un minuto.', fonte: 'La fonte non risponde: uso gli ultimi dati salvati.' }[e.code] : 'Operazione non riuscita.');
