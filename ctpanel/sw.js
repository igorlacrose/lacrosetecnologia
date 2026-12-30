/* LKZ ADM · Só a tela de cadastro sem internet fica em cache. O painel, os dados e as chamadas ao servidor não. */
'use strict';
const CACHE='lkz-adm-offline-v1';
const ARQUIVOS=['offline.html','offline.js?v=1','fila.js?v=1','central.css?v=3'].map(a=>new URL(a,self.location).href);
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ARQUIVOS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys()
  .then(n=>Promise.all(n.filter(x=>x.startsWith('lkz-adm-')&&x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET'||new URL(r.url).origin!==self.location.origin)return;
  if(r.mode==='navigate')e.respondWith(fetch(r).catch(()=>caches.match(ARQUIVOS[0])));
  else if(ARQUIVOS.includes(r.url))e.respondWith(fetch(r).catch(()=>caches.match(r)));
});
