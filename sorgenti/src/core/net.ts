/** Unico punto da cui l'app esce in rete. Prezzi in Vista in sola lettura; Google Drive solo se la famiglia lo collega, e solo per il file cifrato. */
export const PV = 'https://www.prezzinvista.it/api/v1/';
export class NetError extends Error { constructor(public code: 'rete' | 'limite' | 'fonte' | 'accesso' | 'perso' | 'drive') { super(code); } }
export async function read<T>(url: string): Promise<T> {
  if (!url.startsWith(PV)) throw new Error('indirizzo non ammesso'); let r: Response;
  try { r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) }); } catch { throw new NetError('rete'); }
  if (r.status === 429) throw new NetError('limite'); if (!r.ok && r.status !== 404) throw new NetError('fonte'); return r.json() as Promise<T>;
}
export const GD = 'https://www.googleapis.com/';
export async function drive(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  if (!/^(upload\/)?drive\/v3\//.test(path)) throw new Error('indirizzo non ammesso'); let r: Response;
  try { r = await fetch(GD + path, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45000) }); } catch { throw new NetError('rete'); }
  if (r.status === 401) throw new NetError('accesso'); if (r.status === 429) throw new NetError('limite'); if (r.status === 404) throw new NetError('perso'); if (!r.ok) throw new NetError('drive'); return r;
}
export const why = (e: unknown) => (e instanceof NetError ? { rete: navigator.onLine === false ? 'Non c\'è connessione: uso gli ultimi dati salvati.' : 'La fonte non è raggiungibile adesso: uso gli ultimi dati salvati.', limite: 'Troppe richieste ravvicinate: riprova tra un minuto.', accesso: 'Il permesso di Google è scaduto: tocca “Collega Drive”.', perso: 'Non trovo più lo spazio di famiglia su Drive. I dati di questo telefono sono al sicuro.', drive: 'Google Drive ha rifiutato la richiesta. Riprova tra poco.', fonte: 'La fonte non risponde: uso gli ultimi dati salvati.' }[e.code] : 'Operazione non riuscita.');
