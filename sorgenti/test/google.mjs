// Esegue il vero src/data/famiglia-script.js con i servizi di Google simulati.
import { readFileSync } from 'node:fs';
export function google() {
  const props = new Map(); const files = new Map(); let n = 0; const file = (id) => ({ getId: () => id, isTrashed: () => files.get(id).trash, setContent: (t) => { files.get(id).text = t; }, getBlob: () => ({ getDataAsString: () => files.get(id).text }) });
  const env = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)) }) }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, DriveApp: { getFileById: (id) => { if (!files.has(id)) throw new Error('assente'); return file(id); }, createFile: (_n, text) => { const id = 'F' + ++n; files.set(id, { text, trash: false }); return file(id); } }, ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) } };
  const doPost = new Function(...Object.keys(env), readFileSync('src/data/famiglia-script.js', 'utf8') + ';return doPost;')(...Object.values(env));
  return { down: false, post: (body) => doPost({ postData: { contents: body } }).t, giro: () => Number(props.get('giro') ?? 0), text: () => files.get(props.get('file')).text, trash: () => { files.get(props.get('file')).trash = true; } };
}
