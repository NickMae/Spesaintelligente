const CACHE='spesa-87e14beffafa7c10',MODEL='spesa-modelli-1';
const FILES=["./assets/dist-BLLte47u.js","./assets/dist-BQ7r2uUp.js","./assets/dist-CgjBYaqc.js","./assets/dist-DQ5Gh7Q6.js","./assets/index-BJdl73lL.css","./assets/index-DyASm68c.js","./assets/jsQR-DZHfP9Sl.js","./assets/pdf-Dtn7RWci.js","./assets/pdf.worker.min-B5Yc7dP4.mjs","./assets/pdf.worker.min-KjUCs6t_.js","./assets/qrcode-Dcoq6G-a.js","./assets/shared-CEYdk3DX.js","./assets/src-BGwUR3AW.js","./icon-180.png","./icon-192.png","./icon-512.png","./","./manifest.webmanifest","./ocr/core.wasm.js","./ocr/ita.traineddata","./ocr/worker.min.js"];
self.addEventListener('install',(e)=>e.waitUntil(caches.open(CACHE).then((c)=>c.addAll(FILES.map((u)=>new Request(u,{cache:'reload'}))))));
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((ks)=>Promise.all(ks.filter((k)=>k.startsWith('spesa-')&&k!==CACHE&&k!==MODEL).map((k)=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('message',(e)=>{if(e.data==='ATTIVA')self.skipWaiting();});
self.addEventListener('fetch',(e)=>{const r=e.request;const u=new URL(r.url);
if(u.origin!==location.origin){if(u.protocol!=='blob:'&&u.protocol!=='data:')e.respondWith(Response.error());return;}
if(r.method!=='GET'||u.pathname.endsWith('/probe.txt'))return;
if(r.mode==='navigate'){e.respondWith(caches.open(CACHE).then((c)=>c.match('./')).then((x)=>x||fetch(r)));return;}
if(u.pathname.includes('/vision/')){e.respondWith(caches.open(MODEL).then((c)=>c.match(r).then((x)=>x||fetch(r).then((n)=>{if(n.ok)e.waitUntil(c.put(r,n.clone()));return n;}))));return;}
e.respondWith(caches.open(CACHE).then((c)=>c.match(r)).then((x)=>x||fetch(r)));});
