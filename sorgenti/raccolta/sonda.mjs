// Sonda: verifica formati, licenze, quantità e intestazioni CORS delle fonti pubbliche. Nessun dato dell'utente.
import { writeFileSync, mkdirSync } from 'node:fs'; mkdirSync('sonda', { recursive: true });
const UA = { 'user-agent': 'SpesaIntelligente/1.0 (https://github.com/NickMae/Spesaintelligente)', origin: 'https://nickmae.github.io' };
const out = []; const get = async (n, u, max = 60000) => { try { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); const t = await r.text(); out.push({ n, u, code: r.status, cors: r.headers.get('access-control-allow-origin'), type: r.headers.get('content-type'), limit: r.headers.get('x-ratelimit-limit'), size: t.length }); writeFileSync(`sonda/${n}.txt`, t.slice(0, max)); } catch (e) { out.push({ n, u, err: String(e) }); } };
const V = 'https://www.prezzinvista.it/api/v1/'; await get('pv-openapi', V + 'openapi.json', 200000); await get('pv-offerte', V + 'offers?query=pasta&city=Milano'); await get('pv-prezzi', V + 'prices?query=pasta'); await get('pv-volantini', V + 'flyers?city=Milano');
const W = (l, q) => `https://${l}.wikibooks.org/w/api.php?format=json&formatversion=2&origin=*&${q}`;
await get('wb-it-cat', W('it', 'action=query&prop=categoryinfo&titles=Categoria:Ricette&meta=siteinfo&siprop=rightsinfo'));
await get('wb-it-lista', W('it', 'action=query&list=allpages&apprefix=' + encodeURIComponent('Libro di cucina/Ricette/') + '&aplimit=500'));
await get('wb-it-testo', W('it', 'action=query&generator=categorymembers&gcmtitle=Categoria:Primi_piatti-Pasta&gcmlimit=6&gcmtype=page&prop=revisions&rvprop=content&rvslots=main'));
await get('wb-en-cat', W('en', 'action=query&prop=categoryinfo&titles=Category:Recipes')); await get('wb-en-testo', W('en', 'action=query&generator=categorymembers&gcmtitle=Category:Italian_recipes&gcmlimit=6&gcmtype=page&prop=revisions&rvprop=content&rvslots=main'));
await get('mealdb', 'https://www.themealdb.com/api/json/v1/1/search.php?f=a', 9000);
await get('off', 'https://world.openfoodfacts.org/api/v2/product/8076800195057.json?fields=code,product_name,product_name_it,brands,quantity,product_quantity,product_quantity_unit,categories_tags,allergens_tags,nutriments');
for (const m of ['onnx-community/siglip2-base-patch16-224-ONNX', 'Xenova/siglip-base-patch16-224', 'Xenova/clip-vit-base-patch16', 'Xenova/clip-vit-base-patch32', 'Xenova/mobileclip_s0', 'Xenova/mobileclip_s2']) await get('hf-' + m.replace('/', '_'), `https://huggingface.co/api/models/${m}?blobs=true`, 20000);
writeFileSync('sonda/_riepilogo.json', JSON.stringify(out, null, 1)); console.log(out);
