// Genera il service worker con l'elenco esatto dei file pubblicati.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
const out = process.env.OUT ?? 'dist';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
// Il modello di visione (77 MB) si conserva al primo uso, tutto il resto all'installazione.
const all = walk(out).map((f) => relative(out, f)).filter((f) => !['sw.js', 'probe.txt', '.nojekyll'].includes(f) && !f.startsWith('vision/')).sort();
const h = createHash('sha256');
for (const f of all) h.update(f).update(readFileSync(join(out, f)));
const id = h.digest('hex').slice(0, 16);
// index.html si chiede come "./": una risposta reindirizzata non puo' aprire l'app offline.
const urls = all.map((f) => (f === 'index.html' ? './' : './' + f));
writeFileSync(join(out, 'sw.js'), `const CACHE='spesa-${id}',MODEL='spesa-modelli-3';
const FILES=${JSON.stringify(urls)};
self.addEventListener('install',(e)=>e.waitUntil(caches.open(CACHE).then((c)=>c.addAll(FILES.map((u)=>new Request(u,{cache:'reload'}))))));
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((ks)=>Promise.all(ks.filter((k)=>k.startsWith('spesa-')&&k!==CACHE&&k!==MODEL).map((k)=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',(e)=>{if(e.data==='ATTIVA')self.skipWaiting();});
self.addEventListener('fetch',(e)=>{const r=e.request;const u=new URL(r.url);
if(r.method==='GET'&&u.origin==='https://www.prezzinvista.it')return;
if(u.origin==='https://script.google.com'||u.origin==='https://script.googleusercontent.com')return;
if(u.origin!==location.origin){if(u.protocol!=='blob:'&&u.protocol!=='data:')e.respondWith(Response.error());return;}
if(r.method!=='GET'||u.pathname.endsWith('/probe.txt'))return;
if(r.mode==='navigate'){e.respondWith(caches.open(CACHE).then((c)=>c.match('./')).then((x)=>x||fetch(r)));return;}
if(u.pathname.includes('/vision/')){e.respondWith(caches.open(MODEL).then((c)=>c.match(r).then((x)=>x||fetch(r).then((n)=>{if(n.ok)e.waitUntil(c.put(r,n.clone()));return n;}))));return;}
e.respondWith(caches.open(CACHE).then((c)=>c.match(r)).then((x)=>x||fetch(r)));});
`);
console.log('sw', id, urls.length, 'file');
