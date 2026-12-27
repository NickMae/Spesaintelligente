// Copia dist nella cartella principale del repository, da cui GitHub Pages serve l'app.
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..'), dist = resolve(import.meta.dirname, '../dist');
if (!existsSync(join(dist, 'sw.js'))) throw new Error('Prima: npm run build');
rmSync(join(root, 'assets'), { recursive: true, force: true });
for (const f of readdirSync(dist)) cpSync(join(dist, f), join(root, f), { recursive: true });
console.log('pubblicato in', root);
