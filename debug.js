'use strict';
(() => {
 const out=document.getElementById('linkDebug');
 const initial=location.pathname;
 let count=0;
 function show(event){
  const u=new URL(location.href);
  const safe=v=>v===null?'nicht vorhanden':v==='123'?'123':`vorhanden (${v.length} Zeichen)`;
  const fragment=new URLSearchParams(u.hash.slice(1));
  out.textContent=[`Pfad: ${u.pathname}`,`Startpfad: ${initial}`,`Query import: ${safe(u.searchParams.get('import'))}`,`Fragment import: ${safe(fragment.get('import'))}`,`Query vorhanden: ${!!u.search}`,`Fragment vorhanden: ${!!u.hash}`,`Standalone: ${matchMedia('(display-mode: standalone)').matches || navigator.standalone===true}`,`Ereignis: ${event} (${++count})`].join('\n');
 }
 show('Start');
 for(const event of ['pageshow','focus','hashchange','popstate'])window.addEventListener(event,()=>show(event));
 document.addEventListener('visibilitychange',()=>show('visibility: '+document.visibilityState));
})();
