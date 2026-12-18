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
let editing=null,busy=false;
const fields=['title','description','category','servings','durationMinutes','ingredients','steps'];
const lines=s=>s.split('\n').map(x=>x.trim()).filter(Boolean);
function normalize(r){
 if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.id!=='string'||!r.id.trim()||r.id.length>150||typeof r.title!=='string'||!r.title.trim()||r.title.length>150)throw Error('Ungültiges Rezept (ID oder Titel).');
 const str=(k,max)=>{const v=r[k]??'';if(typeof v!=='string'||v.length>max)throw Error('Ungültiges Feld: '+k);return v;};
 const num=(k,min,max)=>{const v=r[k]??null;if(v!==null&&(!Number.isInteger(v)||v<min||v>max))throw Error('Ungültiges Feld: '+k);return v;};
 const arr=k=>{const v=r[k]??[];if(!Array.isArray(v)||v.length>1000||v.some(x=>typeof x!=='string')||v.join('\n').length>20000)throw Error('Ungültiges Feld: '+k);return v;};
 return {id:r.id,title:r.title.trim(),description:str('description',4000),category:str('category',100),servings:num('servings',1,1000),durationMinutes:num('durationMinutes',0,100000),ingredients:arr('ingredients'),steps:arr('steps'),createdAt:str('createdAt',100),updatedAt:str('updatedAt',100),image:validImage(r.image)};
}
function validImage(v){if(v==null||v==='')return '';if(typeof v!=='string'||v.length>1400000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))throw Error('Ungültiges oder zu großes Bild.');return v;}
let photo='';let photoPending=false;let photoToken=0;
function setPhoto(v){photo=v;$('photoPreview').hidden=!v;$('removePhoto').hidden=!v;if(v)$('photoPreview').src=v;else $('photoPreview').removeAttribute('src');}
$('removePhoto').onclick=()=>{photoToken++;photoPending=false;$('photo').value='';setPhoto('');};
$('photo').onchange=async()=>{const f=$('photo').files[0];if(!f)return;const token=++photoToken;photoPending=true;let u;try{if(f.size>20*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Bitte JPEG, PNG oder WebP bis 20 MB wählen.');u=URL.createObjectURL(f);const im=new Image();im.src=u;await im.decode();const scale=Math.min(1,800/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);if(token===photoToken)setPhoto(validImage(c.toDataURL('image/jpeg',0.75)));}catch(e){if(token===photoToken)error(e);}finally{if(u)URL.revokeObjectURL(u);if(token===photoToken)photoPending=false;}};
function status(s){$('status').textContent=s;}
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>run(fn);return b;}
async function run(fn){if(busy||!ready)return;busy=true;try{await fn();}catch(e){error(e);}finally{busy=false;}}
function reset(){editing=null;photoToken++;photoPending=false;setPhoto('');$('form').reset();$('formHeading').textContent='Neues Rezept';$('cancel').hidden=true;}
function edit(r){editing=r;photoToken++;photoPending=false;$('photo').value='';setPhoto(r.image);for(const k of fields)$(k).value=Array.isArray(r[k])?r[k].join('\n'):r[k]??'';$('formHeading').textContent='Rezept bearbeiten';$('cancel').hidden=false;$('form').scrollIntoView();}
function exportFile(rows,backup=false){const data={format:'kochbuch',version:1,type:backup?'backup':'recipe',...(backup?{recipes:rows}:{recipe:rows[0]})};const name=backup?'kochbuch-backup-'+new Date().toISOString().slice(0,10):rows[0].title.replace(/[^\p{L}\p{N}-]+/gu,'-').slice(0,80)||'rezept';return new File([JSON.stringify(data,null,2)],name+'.kochbuch.json',{type:'application/json'});}
function download(file){const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Dateiexport gestartet.');}
async function share(file){if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'Kochbuch'});status('Teilen abgeschlossen.');}catch(e){if(e.name!=='AbortError')download(file);}}else download(file);}
async function render(){const rows=(await operation('readonly',s=>s.getAll())).map(normalize);rows.sort((a,b)=>a.title.localeCompare(b.title,'de'));$('recipes').replaceChildren();$('count').textContent='('+rows.length+')';$('empty').hidden=rows.length>0;for(const r of rows){const li=document.createElement('li'),h=document.createElement('h3');h.textContent=r.title;li.append(h);if(r.image){const im=document.createElement('img');im.className='recipePhoto';im.alt='Rezeptbild';im.src=r.image;li.append(im);}const p=document.createElement('p');p.textContent=[r.category,r.servings&&r.servings+' Portionen',r.durationMinutes!==null?r.durationMinutes+' Min.':''].filter(Boolean).join(' · ');li.append(p);if(r.description){const d=document.createElement('p');d.textContent=r.description;li.append(d);}for(const [label,key,tag] of [['Zutaten','ingredients','ul'],['Zubereitung','steps','ol']]){if(!r[key].length)continue;const heading=document.createElement('strong'),list=document.createElement(tag);heading.textContent=label;for(const x of r[key]){const item=document.createElement('li');item.textContent=x;list.append(item);}li.append(heading,list);}const actions=document.createElement('div');actions.className='row';actions.append(button('Bearbeiten',()=>edit(r)),button('Exportieren',()=>download(exportFile([r]))),button('Teilen',()=>share(exportFile([r]))),button('Löschen',async()=>{if(confirm('Rezept wirklich löschen?')){await operation('readwrite',s=>s.delete(r.id));if(editing?.id===r.id)reset();await render();status('Rezept gelöscht.');}}));li.append(actions);$('recipes').append(li);}}
$('cancel').onclick=reset;
$('form').onsubmit=e=>{e.preventDefault();run(async()=>{if(photoPending)throw Error('Bild wird noch verarbeitet.');const now=new Date().toISOString(),r={image:photo,id:editing?.id??crypto.randomUUID(),createdAt:editing?.createdAt||now,updatedAt:now};for(const k of fields)r[k]=['ingredients','steps'].includes(k)?lines($(k).value):['servings','durationMinutes'].includes(k)?($(k).value===''?null:Number($(k).value)):$(k).value.trim();await operation('readwrite',s=>s.put(normalize(r)));reset();await render();status('Rezept lokal gespeichert.');});};
async function merge(rows){let added=0,skipped=0;for(const r of rows){try{await operation('readwrite',s=>s.add(r));added++;}catch(e){if(e.name==='ConstraintError')skipped++;else throw Error(`${added} gespeichert, ${skipped} übersprungen; Import unterbrochen: ${e.message}`);}}await render();status(`${added} hinzugefügt, ${skipped} bereits vorhanden.`);}
$('backup').onclick=()=>run(async()=>download(exportFile((await operation('readonly',s=>s.getAll())).map(normalize),true)));
$('import').onclick=()=>$('file').click();
async function importText(text){if(typeof text!=='string'||text.length>7500000)throw Error('Import zu groß.');text=text.trim();if(text.startsWith(IMPORT_PREFIX))text=text.slice(IMPORT_PREFIX.length).trim();if(!text.startsWith('{')){const clean=text.replace(/\s/g,'');text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(clean),c=>c.charCodeAt(0)));}if(new TextEncoder().encode(text).length>5*1024*1024)throw Error('JSON zu groß (max. 5 MB).');const d=JSON.parse(text);if(!d||d.format!=='kochbuch'||d.version!==1)throw Error('Unbekanntes Dateiformat oder Version.');const raw=d.type==='recipe'?[d.recipe]:d.type==='backup'?d.recipes:null;if(!Array.isArray(raw)||raw.length>1000)throw Error('Ungültige Rezeptliste.');const rows=raw.map(normalize);if(confirm(`${rows.length} Rezept(e) importieren?\n${rows.slice(0,5).map(r=>r.title).join('\n')}\nVorhandene IDs werden nicht überschrieben.`))await merge(rows);}
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)run(async()=>{if(f.size>5*1024*1024)throw Error('Datei zu groß (max. 5 MB).');await importText(await f.text());});};
function showHash(){const h=location.hash;$('hashInfo').textContent=h==='#import=test123'?'URL-Test erfolgreich: test123':h.startsWith('#import=')?'Import-Fragment empfangen: '+(h.length-8)+' Zeichen':h?'Anderes URL-Fragment empfangen.':'Kein URL-Fragment.';$('urlImport').disabled=!ready||!h.startsWith('#import=')||h==='#import=test123';}
window.addEventListener('hashchange',showHash);window.addEventListener('pageshow',showHash);
$('urlImport').onclick=()=>run(async()=>{const payload=decodeURIComponent(location.hash.slice(8));history.replaceState(null,'',location.pathname+location.search);showHash();await importText(payload);});
const IMPORT_PREFIX='KOCHBUCH_IMPORT_V1:';
let autoChecking=false,lastAutoPayload=null,lastAutoAttempt=0;
function autoInfo(message){$('autoInfo').textContent=message;}
async function autoImport(){
 if(!ready||busy||autoChecking||document.visibilityState!=='visible'||!$('autoEnabled').checked)return;
 if(Date.now()-lastAutoAttempt<1500)return;
 lastAutoAttempt=Date.now();autoChecking=true;
 try{
  if(!navigator.clipboard?.readText){autoInfo('Automatisches Lesen nicht verfügbar. Bitte manuell importieren.');return;}
  const text=await navigator.clipboard.readText();
  if(!text.startsWith(IMPORT_PREFIX)){autoInfo('Keine markierte Rezeptübergabe erkannt.');return;}
  if(text.length>7500000){autoInfo('Rezeptübergabe zu groß. Bitte Dateiimport verwenden.');return;}
  if(busy||document.visibilityState!=='visible'||!$('autoEnabled').checked)return;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  const key=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(key===lastAutoPayload||localStorage.getItem('kochbuch-last-auto')===key){autoInfo('Diese Übergabe wurde bereits angeboten. Manueller Import bleibt möglich.');return;}
  if(busy||document.visibilityState!=='visible'||!$('autoEnabled').checked)return;
  lastAutoPayload=key;localStorage.setItem('kochbuch-last-auto',key);
  autoInfo('Rezeptübergabe erkannt.');await run(()=>importText(text));
 }catch(e){autoInfo('Automatischer Zugriff nicht möglich. Bitte Zwischenablage importieren.');}
 finally{autoChecking=false;}
}
$('autoEnabled').checked=localStorage.getItem('kochbuch-auto')==='1';
$('autoEnabled').onchange=()=>{localStorage.setItem('kochbuch-auto',$('autoEnabled').checked?'1':'0');autoInfo($('autoEnabled').checked?'Automatik aktiviert. Beim nächsten Öffnen wird geprüft.':'Automatik deaktiviert.');};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')autoImport();});
window.addEventListener('pageshow',autoImport);
window.addEventListener('focus',autoImport);
$('clipImport').onclick=()=>run(async()=>{if(!navigator.clipboard?.readText)throw Error('Bitte Text manuell einfügen.');await importText(await navigator.clipboard.readText());});
$('pasteImport').onclick=()=>run(async()=>{await importText($('paste').value);$('paste').value='';});
$('samples').onclick=()=>run(async()=>{const samples=[['Spaghetti Carbonara','Hauptgericht',25,['200 g Spaghetti','2 Eier','100 g Guanciale','50 g Pecorino','Pfeffer'],['Pasta kochen.','Guanciale braten.','Eier und Käse mischen, abseits der Hitze mit Pasta vermengen.']],['Bananen-Pancakes','Frühstück',15,['1 Banane','2 Eier','60 g Haferflocken'],['Alles pürieren.','Kleine Pancakes in einer Pfanne ausbacken.']],['Tomaten-Mozzarella-Salat','Vorspeise',10,['3 Tomaten','125 g Mozzarella','Basilikum','Olivenöl'],['Tomaten und Mozzarella schneiden.','Mit Basilikum und Öl anrichten.']]];await merge(samples.map(([title,category,durationMinutes,ingredients,steps],i)=>normalize({id:['d1a00000-0000-4000-8000-000000000001','d1a00000-0000-4000-8000-000000000002','d1a00000-0000-4000-8000-000000000003'][i],title,category,durationMinutes,ingredients,steps,servings:2})));});
(async()=>{try{await render();ready=true;for(const id of ['add','samples','backup','import','clipImport','pasteImport'])$(id).disabled=false;showHash();status('Lokale Datenbank bereit.');autoImport();}catch(e){error(e);}if('serviceWorker' in navigator){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('offline').textContent='Offline-Cache bereit. Bei Updates App erneut öffnen.';}catch(e){$('offline').textContent='Offline-Cache nicht verfügbar: '+e.message;}}})();
