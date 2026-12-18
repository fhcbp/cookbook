'use strict';
const $=id=>document.getElementById(id);let ready=false;
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('kochbuch',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('recipes'))r.result.createObjectStore('recipes',{keyPath:'id'});};r.onsuccess=()=>{const connection=r.result;connection.onversionchange=()=>connection.close();resolve(connection);};r.onerror=()=>reject(r.error);r.onblocked=()=>{$('status').textContent='Datenbank blockiert. Bitte andere Kochbuch-Fenster schließen.';};});}
async function operation(mode,fn){
  // Use a fresh connection for each transaction, including after sleep/resume.
  for(let attempt=0;attempt<2;attempt++){
    const connection=await openDB();
    try{
      let tx;
      try{tx=connection.transaction('recipes',mode);}catch(e){if(e.name==='InvalidStateError'&&attempt===0)continue;throw e;}
      return await new Promise((resolve,reject)=>{
        tx.onabort=()=>reject(tx.error||new Error('Transaktion abgebrochen.'));
        let request;
        tx.oncomplete=()=>resolve(request.result);
        try{request=fn(tx.objectStore('recipes'));}catch(e){tx.abort();reject(e);}
      });
    }finally{connection.close();}
  }
}
function error(e){$('status').textContent='Fehler: '+e.message;}
async function render(){const rows=await operation('readonly',s=>s.getAll());rows.sort((a,b)=>a.title.localeCompare(b.title,'de'));$('recipes').replaceChildren();$('count').textContent='('+rows.length+')';$('empty').hidden=rows.length>0;for(const row of rows){const li=document.createElement('li'),name=document.createElement('span'),button=document.createElement('button');name.textContent=row.title;button.textContent='Löschen';button.type='button';button.onclick=async()=>{if(!confirm('Rezept wirklich löschen?'))return;try{await operation('readwrite',s=>s.delete(row.id));await render();$('status').textContent='Rezept gelöscht.';}catch(e){error(e);}};li.append(name,button);$('recipes').append(li);}}
$('form').addEventListener('submit',async e=>{e.preventDefault();const title=$('title').value.trim();if(!title||!ready)return;$('add').disabled=true;try{await operation('readwrite',s=>s.add({id:crypto.randomUUID(),title}));$('title').value='';await render();$('status').textContent='Rezept lokal gespeichert.';}catch(e){error(e);}finally{$('add').disabled=false;}});
(async()=>{try{await render();ready=true;$('add').disabled=false;$('status').textContent='Lokale Datenbank bereit.';}catch(e){error(e);}if('serviceWorker' in navigator){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('offline').textContent='Offline-Cache bereit. Beim nächsten Öffnen verfügbar.';}catch(e){$('offline').textContent='Offline-Cache nicht verfügbar: '+e.message;}}})();
