// Scrive public/LICENZE.txt: autori e testi di licenza di tutto ciò che l'app pubblicata contiene.
// Da rilanciare quando cambiano le dipendenze. Se di una libreria manca il testo lo script si ferma.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..'), extra = join(root, 'licenze');
const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n').trim();
const blocks = new Map(); // testo -> nomi, così le licenze identiche compaiono una volta sola
const add = (name, text) => blocks.set(text, [...(blocks.get(text) ?? []), name]);
const lock = JSON.parse(read(join(root, 'package-lock.json'))).packages;
for (const [path, p] of Object.entries(lock)) {
  if (!path || p.dev || path.includes('node_modules/@types/')) continue;
  const dir = join(root, path), name = path.split('node_modules/').at(-1), title = `${name} ${p.version} (${p.license})`;
  if (!existsSync(dir)) { if (p.optional) continue; throw new Error('Prima: npm ci. Manca ' + path); }
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f));
  const own = join(extra, name.replace('/', '__') + '.txt');
  if (!files.length && !existsSync(own)) throw new Error('Testo di licenza mancante: ' + title);
  for (const f of files) add(title, read(join(dir, f)));
  if (!files.length) add(title, read(own));
}
for (const f of readdirSync(extra).filter((f) => f.startsWith('_')).sort()) { const [title, ...rest] = read(join(extra, f)).split('\n'); add(title, rest.join('\n').trim()); }
const line = '='.repeat(72);
const out = [read(join(extra, 'INTRO.txt')), ...[...blocks].map(([t, n]) => `${line}\n${[...new Set(n)].join('\n')}\n${line}\n\n${t}`)].join('\n\n') + '\n';
writeFileSync(join(root, 'public/LICENZE.txt'), out); console.log('LICENZE.txt', blocks.size, 'testi,', out.length, 'caratteri');
