const CACHE='spesa-ebd1f414ed121c0a',MODEL='spesa-modelli-2';
const FILES=["./assets/dist-B-vOGLzr.js","./assets/dist-B1BFI1Pw.js","./assets/dist-BhBgyIND.js","./assets/dist-D98w4VKI.js","./assets/index-BJdl73lL.css","./assets/index-ByG1H9mv.js","./assets/jsQR-dzvSOvLT.js","./assets/ort.wasm.bundle.min-DqYnV5gm.js","./assets/qrcode-Dcoq6G-a.js","./assets/reader-C5fmyoV7.js","./assets/shared-CmZTWpfh.js","./assets/src-fJyxMJVr.js","./icon-180.png","./icon-192.png","./icon-512.png","./","./manifest.webmanifest","./ocr/core.wasm.js","./ocr/ita.traineddata","./ocr/worker.min.js","./ricette.json","./zxing_reader.wasm"];
self.addEventListener('install',(e)=>e.waitUntil(caches.open(CACHE).then((c)=>c.addAll(FILES.map((u)=>new Request(u,{cache:'reload'}))))));
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((ks)=>Promise.all(ks.filter((k)=>k.startsWith('spesa-')&&k!==CACHE&&k!==MODEL).map((k)=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',(e)=>{if(e.data==='ATTIVA')self.skipWaiting();});
self.addEventListener('fetch',(e)=>{const r=e.request;const u=new URL(r.url);
if(r.method==='GET'&&(u.origin==='https://www.prezzinvista.it'||u.origin==='https://world.openfoodfacts.org'))return;
if(u.origin!==location.origin){if(u.protocol!=='blob:'&&u.protocol!=='data:')e.respondWith(Response.error());return;}
if(r.method!=='GET'||u.pathname.endsWith('/probe.txt'))return;
if(r.mode==='navigate'){e.respondWith(caches.open(CACHE).then((c)=>c.match('./')).then((x)=>x||fetch(r)));return;}
if(u.pathname.includes('/vision/')){e.respondWith(caches.open(MODEL).then((c)=>c.match(r).then((x)=>x||fetch(r).then((n)=>{if(n.ok)e.waitUntil(c.put(r,n.clone()));return n;}))));return;}
e.respondWith(caches.open(CACHE).then((c)=>c.match(r)).then((x)=>x||fetch(r)));});
