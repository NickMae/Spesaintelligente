// Icone PNG da scripts/icona.svg. Uso: CHROMIUM=percorso node scripts/icone.mjs
import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const b = await chromium.launch({ executablePath: process.env.CHROMIUM }); const svg = readFileSync(new URL('./icona.svg', import.meta.url), 'utf8');
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<body style="margin:0">${svg.replace('<svg', `<svg width="${s}" height="${s}" style="display:block"`)}</body>`); await p.screenshot({ path: new URL(`../public/icon-${s}.png`, import.meta.url).pathname }); }
await b.close();
