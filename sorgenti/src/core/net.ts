/** Unico punto da cui l'app esce in rete. Prezzi in Vista in sola lettura; lo script della famiglia solo se collegato, e solo con dati cifrati. */
export const PV = 'https://www.prezzinvista.it/api/v1/';
export class NetError extends Error { constructor(public code: 'rete' | 'limite' | 'fonte' | 'script') { super(code); } }
export async function read<T>(url: string): Promise<T> {
  if (!url.startsWith(PV)) throw new Error('indirizzo non ammesso'); let r: Response;
  try { r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); } catch { throw new NetError('rete'); }
  if (r.status === 429) throw new NetError('limite'); if (!r.ok && r.status !== 404) throw new NetError('fonte'); return r.json() as Promise<T>;
}
/** Script personale della famiglia. Testo semplice: un altro tipo farebbe partire un controllo a cui Google non risponde. */
export async function script<T>(url: string, body: unknown): Promise<T> {
  if (!/^https:\/\/script\.google\.com\/(a\/)?macros\//.test(url)) throw new Error('indirizzo non ammesso'); if (navigator.onLine === false) throw new NetError('rete');
  try { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'text/plain;charset=utf-8' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(60000) }); if (!r.ok) throw 0; return (await r.json()) as T; } catch { throw new NetError('script'); }
}
export const why = (e: unknown) => (e instanceof NetError ? { rete: navigator.onLine === false ? 'Non c\'è connessione: uso gli ultimi dati salvati.' : 'La fonte non è raggiungibile adesso: uso gli ultimi dati salvati.', limite: 'Troppe richieste ravvicinate: riprova tra un minuto.', script: 'Lo spazio di famiglia non risponde. Se succede ancora, controlla che lo script sia pubblicato con accesso “Chiunque”.', fonte: 'La fonte non risponde: uso gli ultimi dati salvati.' }[e.code] : 'Operazione non riuscita.');
