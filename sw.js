const CACHE='spesa-464204e51581e2f8',MODEL='spesa-modelli-3';
const FILES=["./assets/index-CeaBLQ3Y.css","./assets/index-D28EeFHq.js","./assets/jsQR-DLOXUnHR.js","./assets/pdf-Dtn7RWci.js","./assets/pdf.worker.min-B5Yc7dP4.mjs","./assets/pdf.worker.min-KjUCs6t_.js","./assets/qrcode-Dcoq6G-a.js","./assets/sansita-Dqqg9km2.woff2","./assets/src-CqJjauhU.js","./assets/vision.worker-CAjk_wvO.js","./icon-180.png","./icon-192.png","./icon-512.png","./","./manifest.webmanifest","./ocr/core.wasm.js","./ocr/ita.traineddata","./ocr/worker.min.js","./ricette.json"];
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
