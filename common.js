'use strict';
const $=id=>document.getElementById(id);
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
 return {id:r.id,title:r.title.trim(),author:str('author',60).trim(),description:str('description',4000),category:str('category',100),servings:num('servings',1,1000),durationMinutes:num('durationMinutes',0,100000),ingredients:arr('ingredients'),items:items(r),tags:tags(r),steps:arr('steps'),createdAt:str('createdAt',100),updatedAt:str('updatedAt',100),image:validImage(r.image)};
}
function validImage(v){if(v==null||v==='')return '';if(typeof v!=='string'||v.length>1400000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))throw Error('Ungültiges oder zu großes Bild.');return v;}

const IMPORT_PREFIX='KOCHBUCH_IMPORT_V1:';
function parseImport(text){if(typeof text!=='string'||text.length>7500000)throw Error('Import zu groß.');text=text.trim();if(text.startsWith(IMPORT_PREFIX))text=text.slice(IMPORT_PREFIX.length).trim();if(!text.startsWith('{')){const clean=text.replace(/\s/g,'');text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(clean),c=>c.charCodeAt(0)));}if(new TextEncoder().encode(text).length>5*1024*1024)throw Error('JSON zu groß (max. 5 MB).');const d=JSON.parse(text);if(!d||d.format!=='kochbuch'||d.version!==1)throw Error('Unbekanntes Dateiformat oder Version.');const raw=d.type==='recipe'?[d.recipe]:d.type==='backup'?d.recipes:null;if(!Array.isArray(raw)||raw.length>1000)throw Error('Ungültige Rezeptliste.');const rows=raw.map(normalize);return rows;}

function items(r){const a=r.items??(r.ingredients??[]).map(name=>({name,amount:null,unit:''}));if(!Array.isArray(a)||a.length>1000)throw Error('Ungültige Zutaten');return a.map(x=>{if(!x||typeof x.name!=='string'||!x.name.trim()||x.name.length>20000||typeof x.unit!=='string'||x.unit.length>60||!(x.amount===null||Number.isFinite(x.amount)&&x.amount>0&&x.amount<=1e9))throw Error('Ungültige Zutat');return {name:x.name.trim(),amount:x.amount,unit:x.unit.trim()};});}
function tags(r){const a=r.tags??(r.category?[r.category]:[]);if(!Array.isArray(a)||a.length>50||a.some(x=>typeof x!=='string'||x.length>100))throw Error('Ungültige Tags');return [...new Set(a.map(x=>x.trim()).filter(Boolean))];}
function label(x){return [x.amount===null?'':new Intl.NumberFormat('de-DE',{maximumFractionDigits:6}).format(x.amount),x.unit,x.name].filter(Boolean).join(' ');}
function shopping(entries){const m=new Map(),unknown=[];for(const [r,n] of entries)for(const x of r.items){if(x.amount===null||!r.servings){unknown.push(label(x)+' – '+r.title+' (Menge prüfen)');continue;}let u=x.unit.toLowerCase(),a=x.amount*n/r.servings;if(u==='kg'){u='g';a*=1000;}if(u==='l'){u='ml';a*=1000;}const k=JSON.stringify([x.name.toLowerCase(),u]);if(m.has(k))m.get(k).amount+=a;else m.set(k,{name:x.name,unit:u,amount:a});}return [...m.values()].map(label).concat(unknown);}

const ingredientDisplay=label;

function setTheme(mode){document.documentElement.dataset.theme=mode;const meta=document.querySelector('meta[name=theme-color]');if(meta)meta.content=mode==='dark'?'#161619':'#f2f2f7';try{localStorage.setItem('kochbuch-theme',mode);}catch{}}
setTheme(localStorage.getItem('kochbuch-theme')==='dark'?'dark':'light');
