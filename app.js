'use strict';
let ready=false;
let favOnly=false, filters=new Set();
const load=(k)=>JSON.parse(localStorage.getItem(k)||'[]');
let fav=new Set(load('kochbuch-fav')),meal=new Map(load('kochbuch-meal'));
const persist=()=>{localStorage.setItem('kochbuch-fav',JSON.stringify([...fav]));localStorage.setItem('kochbuch-meal',JSON.stringify([...meal]));};
let username=localStorage.getItem('kochbuch-username')||'', currentView='home', allRecipes=[], detailOrigin='recipes', selectedId=null, layout=localStorage.getItem('kochbuch-layout')==='grid'?'grid':'list';
function showView(view){currentView=view;for(const v of ['home','recipes','add','detail','meal','settings'])$(v+'View').hidden=v!==view;for(const b of document.querySelectorAll('[data-view]')){if(b.dataset.view===(view==='detail'?detailOrigin:view))b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}$('pageTitle').textContent=view==='home'?(username?'Hallo '+username+'!':'Hallo!'):view==='settings'?'Einstellungen':view==='meal'?'Meal Prep':view==='recipes'?(favOnly?'Favoriten':'Meine Rezepte'):view==='detail'?'Rezept':'Rezept hinzufügen';$('settingsOpen').hidden=view!=='home';if(view==='home')suggest();if(view==='recipes')renderCollection();if(view==='meal')renderMeal();window.scrollTo(0,0);}
function suggest(){$('favCount').textContent=allRecipes.filter(r=>fav.has(r.id)).length+' Rezepte';$('mealCount').textContent=allRecipes.filter(r=>meal.has(r.id)).length+' geplante Gerichte';const box=$('suggestions');box.replaceChildren();$('homeEmpty').hidden=allRecipes.length>0;const pool=[...allRecipes];for(let i=0;i<2&&pool.length;i++){const r=pool.splice(Math.floor(Math.random()*pool.length),1)[0];const b=document.createElement('button');b.type='button';b.className='suggestion';if(r.image){const im=document.createElement('img');im.src=r.image;im.alt='';b.append(im);}else{const ph=document.createElement('span');ph.className='placeholder';ph.textContent='🍽';b.append(ph);}const title=document.createElement('strong');title.textContent=r.title;b.append(title);const meta=document.createElement('span');meta.textContent=[r.category,r.durationMinutes!==null?r.durationMinutes+' Min.':''].filter(Boolean).join(' · ');b.append(meta);b.onclick=()=>openRecipe(r,'home');box.append(b);}}
for(const b of document.querySelectorAll('[data-view]'))b.onclick=()=>{if(b.dataset.view==='recipes'){favOnly=false;filters.clear();}showView(b.dataset.view);};
$('nameForm').onsubmit=e=>{e.preventDefault();const name=$('username').value.trim();if(!name){$('nameError').textContent='Bitte gib einen Namen ein.';return;}try{localStorage.setItem('kochbuch-username',name);username=name;$('welcome').close();showView('home');}catch(e){$('nameError').textContent='Name konnte nicht gespeichert werden.';}};
$('welcome').addEventListener('cancel',e=>e.preventDefault());
const requestedView=new URLSearchParams(location.search).get('view');
showView(username&&['recipes','add'].includes(requestedView)?requestedView:'home');
if(requestedView)history.replaceState(null,'',location.pathname);
if(!username)$('welcome').showModal();
let photo='';let photoPending=false;let photoToken=0;
function setPhoto(v){photo=v;$('photoPreview').hidden=!v;$('removePhoto').hidden=!v;if(v)$('photoPreview').src=v;else $('photoPreview').removeAttribute('src');}
$('removePhoto').onclick=()=>{photoToken++;photoPending=false;$('photo').value='';setPhoto('');};
$('photo').onchange=async()=>{const f=$('photo').files[0];if(!f)return;const token=++photoToken;photoPending=true;let u;try{if(f.size>20*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Bitte JPEG, PNG oder WebP bis 20 MB wählen.');u=URL.createObjectURL(f);const im=new Image();im.src=u;await im.decode();const scale=Math.min(1,800/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);if(token===photoToken)setPhoto(validImage(c.toDataURL('image/jpeg',0.75)));}catch(e){if(token===photoToken)error(e);}finally{if(u)URL.revokeObjectURL(u);if(token===photoToken)photoPending=false;}};
function status(s){$('status').textContent=s;}
function button(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>run(fn);return b;}
async function run(fn){if(busy||!ready)return;busy=true;try{await fn();}catch(e){error(e);}finally{busy=false;}}
function reset(){editing=null;photoToken++;photoPending=false;setPhoto('');$('form').reset();$('items').replaceChildren();addItem();$('formHeading').textContent='Neues Rezept';$('cancel').hidden=true;}
function edit(r){editing=r;photoToken++;photoPending=false;$('photo').value='';setPhoto(r.image);for(const k of fields.filter(k=>k!=='ingredients'))$(k).value=Array.isArray(r[k])?r[k].join('\n'):r[k]??'';$('tags').value=r.tags.join(', ');$('items').replaceChildren();r.items.forEach(addItem);if(!r.items.length)addItem();$('formHeading').textContent='Rezept bearbeiten';$('cancel').hidden=false;showView('add');}
function exportFile(rows,backup=false){const data={format:'kochbuch',version:1,type:backup?'backup':'recipe',...(backup?{recipes:rows}:{recipe:rows[0]})};const name=backup?'kochbuch-backup-'+new Date().toISOString().slice(0,10):rows[0].title.replace(/[^\p{L}\p{N}-]+/gu,'-').slice(0,80)||'rezept';return new File([JSON.stringify(data,null,2)],name+'.kochbuch.json',{type:'application/json'});}
function download(file){const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('Dateiexport gestartet.');}
async function share(file){if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file],title:'Kochbuch'});status('Teilen abgeschlossen.');}catch(e){if(e.name!=='AbortError')download(file);}}else download(file);}
function renderCollection(){const box=$('recipes');box.className=layout==='grid'?'recipeGrid':'recipeList';$('listMode').setAttribute('aria-pressed',String(layout==='list'));$('gridMode').setAttribute('aria-pressed',String(layout==='grid'));box.replaceChildren();renderFilters();const visible=allRecipes.filter(r=>(!favOnly||fav.has(r.id))&&[...filters].every(t=>r.tags.includes(t)));$('count').textContent=visible.length+' Rezepte';$('empty').hidden=visible.length>0;$('empty').textContent='Keine passenden Rezepte.';for(const r of visible){const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.className='recipeTile';if(layout==='grid'){if(r.image){const im=document.createElement('img');im.src=r.image;im.alt='';b.append(im);}else{const ph=document.createElement('span');ph.className='tilePlaceholder';ph.textContent='🍽';b.append(ph);}}const name=document.createElement('span');name.className='tileName';name.textContent=r.title;b.append(name);b.onclick=()=>openRecipe(r,'recipes');li.append(b);box.append(li);}}
function setLayout(v){layout=v;try{localStorage.setItem('kochbuch-layout',v);}catch{}renderCollection();}
$('listMode').onclick=()=>setLayout('list');$('gridMode').onclick=()=>setLayout('grid');
$('backRecipe').onclick=()=>showView(detailOrigin);
function openRecipe(r,origin){detailOrigin=origin;selectedId=r.id;const box=$('recipeDetail');box.replaceChildren();const li=document.createElement('div'),h=document.createElement('h2');li.className='detailCard';h.textContent=r.title;li.append(h);if(r.image){const im=document.createElement('img');im.className='recipePhoto';im.alt='Rezeptbild';im.src=r.image;li.append(im);}const p=document.createElement('p');p.textContent=[r.category,r.servings&&r.servings+' Portionen',r.durationMinutes!==null?r.durationMinutes+' Min.':''].filter(Boolean).join(' · ');li.append(p);const author=document.createElement('p');author.className='authorLine';author.textContent=r.author?'Erstellt von '+r.author:'Ersteller unbekannt';li.append(author);if(r.description){const d=document.createElement('p');d.textContent=r.description;li.append(d);}for(const [label,key,tag] of [['Zutaten','ingredients','ul'],['Zubereitung','steps','ol']]){if(!(key==='ingredients'?r.items:r[key]).length)continue;const heading=document.createElement('strong'),list=document.createElement(tag);heading.textContent=label;for(const x of (key==='ingredients'?r.items.map(ingredientDisplay):r[key])){const item=document.createElement('li');item.textContent=x;list.append(item);}li.append(heading,list);}const actions=document.createElement('div');actions.className='row';actions.append(button('Bearbeiten',()=>edit(r)),button('Exportieren',()=>download(exportFile([r]))),button('Teilen',()=>share(exportFile([r]))),button('Löschen',async()=>{if(confirm('Rezept wirklich löschen?')){await operation('readwrite',s=>s.delete(r.id));fav.delete(r.id);meal.delete(r.id);persist();if(editing?.id===r.id)reset();await render();showView('recipes');status('Rezept gelöscht.');}}));const tools=document.createElement('div');tools.className='featureActions';tools.append(button(fav.has(r.id)?'♥ Favorit entfernen':'♡ Favorit',()=>{if(fav.has(r.id))fav.delete(r.id);else fav.add(r.id);persist();openRecipe(r,origin);}),button(meal.has(r.id)?'Meal Prep öffnen':'＋ Meal Prep',()=>{if(!meal.has(r.id))meal.set(r.id,r.servings||1);persist();showView('meal');}),button('Kochmodus',()=>startCook(r)));li.prepend(tools);const tagLine=document.createElement('p');tagLine.textContent=r.tags.join(' · ');li.append(tagLine,actions);box.append(li);showView('detail');$('pageTitle').textContent=r.title;h.hidden=true;}
async function render(){const rows=(await operation('readonly',s=>s.getAll())).map(normalize);rows.sort((a,b)=>a.title.localeCompare(b.title,'de'));allRecipes=rows;if(currentView==='home')suggest();renderCollection();}
$('cancel').onclick=()=>{const r=editing;reset();if(r)openRecipe(r,detailOrigin);else showView('recipes');};
$('form').onsubmit=e=>{e.preventDefault();run(async()=>{if(photoPending)throw Error('Bild wird noch verarbeitet.');const now=new Date().toISOString(),r={image:photo,id:editing?.id??crypto.randomUUID(),createdAt:editing?.createdAt||now,updatedAt:now,author:editing?editing.author:username};for(const k of fields.filter(k=>k!=='ingredients'))r[k]=['ingredients','steps'].includes(k)?lines($(k).value):['servings','durationMinutes'].includes(k)?($(k).value===''?null:Number($(k).value)):$(k).value.trim();r.items=readItems();r.ingredients=r.items.map(label);r.tags=$('tags').value.split(',').map(t=>t.trim()).filter(Boolean);if(r.items.some(x=>x.amount!==null)&&!r.servings)throw Error('Bitte Grundportionen angeben.');const wasEditing=!!editing;await operation('readwrite',s=>s.put(normalize(r)));reset();await render();if(wasEditing)openRecipe(allRecipes.find(x=>x.id===r.id),detailOrigin);else showView('recipes');status('Rezept lokal gespeichert.');});};
async function merge(rows){let added=0,skipped=0;for(const r of rows){try{await operation('readwrite',s=>s.add(r));added++;}catch(e){if(e.name==='ConstraintError')skipped++;else throw Error(`${added} gespeichert, ${skipped} übersprungen; Import unterbrochen: ${e.message}`);}}await render();status(`${added} hinzugefügt, ${skipped} bereits vorhanden.`);}
$('backup').onclick=()=>run(async()=>download(exportFile((await operation('readonly',s=>s.getAll())).map(normalize),true)));
$('import').onclick=()=>$('file').click();
async function importText(text){const rows=parseImport(text);if(confirm(`${rows.length} Rezept(e) importieren?\nVorhandene IDs werden nicht überschrieben.`))await merge(rows);}
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)run(async()=>{if(f.size>5*1024*1024)throw Error('Datei zu groß (max. 5 MB).');await importText(await f.text());});};
$('samples').onclick=()=>run(async()=>{const samples=[
  {
    "id": "d1a00000-0000-4000-8000-000000000001",
    "title": "Spaghetti Carbonara",
    "category": "Hauptgericht",
    "durationMinutes": 25,
    "servings": 2,
    "tags": [
      "Italienisch",
      "Schnell"
    ],
    "items": [
      {
        "name": "Spaghetti",
        "amount": 200.0,
        "unit": "g"
      },
      {
        "name": "Eier",
        "amount": 2.0,
        "unit": "Stück"
      },
      {
        "name": "Guanciale",
        "amount": 100.0,
        "unit": "g"
      },
      {
        "name": "Pecorino",
        "amount": 50.0,
        "unit": "g"
      },
      {
        "name": "Pfeffer",
        "amount": null,
        "unit": ""
      }
    ],
    "ingredients": [
      "200.0 g Spaghetti",
      "2.0 Stück Eier",
      "100.0 g Guanciale",
      "50.0 g Pecorino",
      "Pfeffer"
    ],
    "steps": [
      "Spaghetti in Salzwasser kochen.",
      "Guanciale knusprig braten.",
      "Eier und Pecorino verrühren.",
      "Pasta abseits der Hitze mit der Eiermischung und etwas Kochwasser vermengen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000002",
    "title": "Bananen-Pancakes",
    "category": "Frühstück",
    "durationMinutes": 15,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Schnell"
    ],
    "items": [
      {
        "name": "Banane",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Eier",
        "amount": 2.0,
        "unit": "Stück"
      },
      {
        "name": "Haferflocken",
        "amount": 60.0,
        "unit": "g"
      },
      {
        "name": "Öl",
        "amount": 1.0,
        "unit": "TL"
      }
    ],
    "ingredients": [
      "1.0 Stück Banane",
      "2.0 Stück Eier",
      "60.0 g Haferflocken",
      "1.0 TL Öl"
    ],
    "steps": [
      "Banane, Eier und Haferflocken pürieren.",
      "Öl in einer Pfanne erhitzen.",
      "Kleine Pancakes von beiden Seiten ausbacken."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000003",
    "title": "Tomaten-Mozzarella-Salat",
    "category": "Vorspeise",
    "durationMinutes": 10,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Italienisch",
      "Schnell"
    ],
    "items": [
      {
        "name": "Tomaten",
        "amount": 3.0,
        "unit": "Stück"
      },
      {
        "name": "Mozzarella",
        "amount": 125.0,
        "unit": "g"
      },
      {
        "name": "Basilikum",
        "amount": null,
        "unit": ""
      },
      {
        "name": "Olivenöl",
        "amount": 2.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "3.0 Stück Tomaten",
      "125.0 g Mozzarella",
      "Basilikum",
      "2.0 EL Olivenöl"
    ],
    "steps": [
      "Tomaten und Mozzarella schneiden.",
      "Mit Basilikum und Olivenöl anrichten."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000004",
    "title": "Linsen-Dal",
    "category": "Hauptgericht",
    "durationMinutes": 35,
    "servings": 2,
    "tags": [
      "Vegan",
      "Indisch",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Rote Linsen",
        "amount": 180.0,
        "unit": "g"
      },
      {
        "name": "Zwiebel",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Kokosmilch",
        "amount": 200.0,
        "unit": "ml"
      },
      {
        "name": "Wasser",
        "amount": 300.0,
        "unit": "ml"
      },
      {
        "name": "Currypulver",
        "amount": 2.0,
        "unit": "TL"
      },
      {
        "name": "Öl",
        "amount": 1.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "180.0 g Rote Linsen",
      "1.0 Stück Zwiebel",
      "200.0 ml Kokosmilch",
      "300.0 ml Wasser",
      "2.0 TL Currypulver",
      "1.0 EL Öl"
    ],
    "steps": [
      "Zwiebel würfeln und in Öl anbraten.",
      "Currypulver und gewaschene Linsen hinzugeben.",
      "Kokosmilch und Wasser zugießen und 20 Minuten köcheln lassen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000005",
    "title": "Pasta mit Tomatensauce",
    "category": "Hauptgericht",
    "durationMinutes": 25,
    "servings": 2,
    "tags": [
      "Vegan",
      "Italienisch",
      "Schnell"
    ],
    "items": [
      {
        "name": "Spaghetti",
        "amount": 200.0,
        "unit": "g"
      },
      {
        "name": "Gehackte Tomaten",
        "amount": 400.0,
        "unit": "g"
      },
      {
        "name": "Zwiebel",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Knoblauch",
        "amount": 2.0,
        "unit": "Zehen"
      },
      {
        "name": "Olivenöl",
        "amount": 1.0,
        "unit": "EL"
      },
      {
        "name": "Basilikum",
        "amount": null,
        "unit": ""
      }
    ],
    "ingredients": [
      "200.0 g Spaghetti",
      "400.0 g Gehackte Tomaten",
      "1.0 Stück Zwiebel",
      "2.0 Zehen Knoblauch",
      "1.0 EL Olivenöl",
      "Basilikum"
    ],
    "steps": [
      "Pasta kochen.",
      "Zwiebel und Knoblauch in Öl anschwitzen.",
      "Tomaten hinzufügen und 15 Minuten köcheln.",
      "Mit Pasta und Basilikum servieren."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000006",
    "title": "Ofengemüse mit Feta",
    "category": "Hauptgericht",
    "durationMinutes": 40,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Kartoffeln",
        "amount": 400.0,
        "unit": "g"
      },
      {
        "name": "Zucchini",
        "amount": 200.0,
        "unit": "g"
      },
      {
        "name": "Paprika",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Feta",
        "amount": 150.0,
        "unit": "g"
      },
      {
        "name": "Olivenöl",
        "amount": 2.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "400.0 g Kartoffeln",
      "200.0 g Zucchini",
      "1.0 Stück Paprika",
      "150.0 g Feta",
      "2.0 EL Olivenöl"
    ],
    "steps": [
      "Ofen auf 200 °C Ober-/Unterhitze vorheizen.",
      "Gemüse klein schneiden und mit Öl mischen.",
      "25 Minuten backen, Feta darübergeben und weitere 10 Minuten backen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000007",
    "title": "Overnight Oats",
    "category": "Frühstück",
    "durationMinutes": 10,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Haferflocken",
        "amount": 100.0,
        "unit": "g"
      },
      {
        "name": "Milch",
        "amount": 250.0,
        "unit": "ml"
      },
      {
        "name": "Joghurt",
        "amount": 100.0,
        "unit": "g"
      },
      {
        "name": "Banane",
        "amount": 1.0,
        "unit": "Stück"
      }
    ],
    "ingredients": [
      "100.0 g Haferflocken",
      "250.0 ml Milch",
      "100.0 g Joghurt",
      "1.0 Stück Banane"
    ],
    "steps": [
      "Haferflocken, Milch und Joghurt mischen.",
      "Über Nacht im Kühlschrank ziehen lassen.",
      "Banane schneiden und darübergeben."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000008",
    "title": "Kichererbsensalat",
    "category": "Hauptgericht",
    "durationMinutes": 15,
    "servings": 2,
    "tags": [
      "Vegan",
      "Schnell",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Kichererbsen (abgetropft)",
        "amount": 240.0,
        "unit": "g"
      },
      {
        "name": "Tomaten",
        "amount": 2.0,
        "unit": "Stück"
      },
      {
        "name": "Gurke",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Olivenöl",
        "amount": 2.0,
        "unit": "EL"
      },
      {
        "name": "Zitronensaft",
        "amount": 2.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "240.0 g Kichererbsen (abgetropft)",
      "2.0 Stück Tomaten",
      "1.0 Stück Gurke",
      "2.0 EL Olivenöl",
      "2.0 EL Zitronensaft"
    ],
    "steps": [
      "Kichererbsen abspülen und abtropfen lassen.",
      "Tomaten und Gurke würfeln.",
      "Alles mit Öl und Zitronensaft mischen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000009",
    "title": "Gemüse-Reis-Pfanne",
    "category": "Hauptgericht",
    "durationMinutes": 30,
    "servings": 2,
    "tags": [
      "Vegan",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Reis",
        "amount": 150.0,
        "unit": "g"
      },
      {
        "name": "Paprika",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Zucchini",
        "amount": 200.0,
        "unit": "g"
      },
      {
        "name": "Karotten",
        "amount": 150.0,
        "unit": "g"
      },
      {
        "name": "Sojasauce",
        "amount": 2.0,
        "unit": "EL"
      },
      {
        "name": "Öl",
        "amount": 1.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "150.0 g Reis",
      "1.0 Stück Paprika",
      "200.0 g Zucchini",
      "150.0 g Karotten",
      "2.0 EL Sojasauce",
      "1.0 EL Öl"
    ],
    "steps": [
      "Reis nach Packungsangabe kochen.",
      "Gemüse klein schneiden und in Öl braten.",
      "Reis und Sojasauce hinzufügen und vermengen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000010",
    "title": "Shakshuka",
    "category": "Hauptgericht",
    "durationMinutes": 30,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Frühstück"
    ],
    "items": [
      {
        "name": "Eier",
        "amount": 4.0,
        "unit": "Stück"
      },
      {
        "name": "Gehackte Tomaten",
        "amount": 400.0,
        "unit": "g"
      },
      {
        "name": "Paprika",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Zwiebel",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Olivenöl",
        "amount": 1.0,
        "unit": "EL"
      },
      {
        "name": "Paprikapulver",
        "amount": 1.0,
        "unit": "TL"
      }
    ],
    "ingredients": [
      "4.0 Stück Eier",
      "400.0 g Gehackte Tomaten",
      "1.0 Stück Paprika",
      "1.0 Stück Zwiebel",
      "1.0 EL Olivenöl",
      "1.0 TL Paprikapulver"
    ],
    "steps": [
      "Zwiebel und Paprika würfeln und in Öl braten.",
      "Tomaten und Paprikapulver hinzufügen und 10 Minuten köcheln.",
      "Mulden formen, Eier hineingeben und zugedeckt vollständig stocken lassen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000011",
    "title": "Kartoffel-Lauch-Suppe",
    "category": "Suppe",
    "durationMinutes": 35,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Kartoffeln",
        "amount": 400.0,
        "unit": "g"
      },
      {
        "name": "Lauch",
        "amount": 200.0,
        "unit": "g"
      },
      {
        "name": "Gemüsebrühe",
        "amount": 600.0,
        "unit": "ml"
      },
      {
        "name": "Sahne",
        "amount": 100.0,
        "unit": "ml"
      },
      {
        "name": "Öl",
        "amount": 1.0,
        "unit": "EL"
      }
    ],
    "ingredients": [
      "400.0 g Kartoffeln",
      "200.0 g Lauch",
      "600.0 ml Gemüsebrühe",
      "100.0 ml Sahne",
      "1.0 EL Öl"
    ],
    "steps": [
      "Kartoffeln und Lauch putzen und schneiden.",
      "Lauch in Öl anschwitzen, Kartoffeln und Brühe hinzufügen.",
      "20 Minuten köcheln, pürieren und Sahne unterrühren."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000012",
    "title": "Apfel-Crumble",
    "category": "Dessert",
    "durationMinutes": 40,
    "servings": 2,
    "tags": [
      "Vegetarisch",
      "Dessert"
    ],
    "items": [
      {
        "name": "Äpfel",
        "amount": 300.0,
        "unit": "g"
      },
      {
        "name": "Mehl",
        "amount": 80.0,
        "unit": "g"
      },
      {
        "name": "Butter",
        "amount": 50.0,
        "unit": "g"
      },
      {
        "name": "Zucker",
        "amount": 40.0,
        "unit": "g"
      },
      {
        "name": "Zimt",
        "amount": 1.0,
        "unit": "TL"
      }
    ],
    "ingredients": [
      "300.0 g Äpfel",
      "80.0 g Mehl",
      "50.0 g Butter",
      "40.0 g Zucker",
      "1.0 TL Zimt"
    ],
    "steps": [
      "Ofen auf 180 °C Ober-/Unterhitze vorheizen.",
      "Äpfel schneiden und in eine Form geben.",
      "Mehl, Butter, Zucker und Zimt zu Streuseln verkneten.",
      "Über die Äpfel geben und 30 Minuten backen."
    ]
  },
  {
    "id": "d1a00000-0000-4000-8000-000000000013",
    "title": "Hähnchen mit Reis",
    "category": "Hauptgericht",
    "durationMinutes": 30,
    "servings": 2,
    "tags": [
      "High Protein",
      "Meal Prep"
    ],
    "items": [
      {
        "name": "Hähnchenbrust",
        "amount": 300.0,
        "unit": "g"
      },
      {
        "name": "Reis",
        "amount": 150.0,
        "unit": "g"
      },
      {
        "name": "Paprika",
        "amount": 1.0,
        "unit": "Stück"
      },
      {
        "name": "Öl",
        "amount": 1.0,
        "unit": "EL"
      },
      {
        "name": "Paprikapulver",
        "amount": 1.0,
        "unit": "TL"
      }
    ],
    "ingredients": [
      "300.0 g Hähnchenbrust",
      "150.0 g Reis",
      "1.0 Stück Paprika",
      "1.0 EL Öl",
      "1.0 TL Paprikapulver"
    ],
    "steps": [
      "Reis nach Packungsangabe kochen.",
      "Hähnchen und Paprika schneiden, getrennte Arbeitsflächen für rohes Fleisch verwenden.",
      "Hähnchen in Öl vollständig durchgaren (mindestens 74 °C Kerntemperatur).",
      "Paprika und Gewürz hinzufügen, fertig braten und mit Reis servieren."
    ]
  }
];await merge(samples.map(r=>normalize({...r,author:'Kochbuch · Testrezept'})));});
(async()=>{try{await render();ready=true;for(const id of ['add','samples','backup','import'])$(id).disabled=false;status('Lokale Datenbank bereit.');}catch(e){error(e);}if('serviceWorker' in navigator){try{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('offline').textContent='Offline-Cache bereit. Bei Updates App erneut öffnen.';}catch(e){$('offline').textContent='Offline-Cache nicht verfügbar: '+e.message;}}})();
function addItem(x={name:'',amount:null,unit:''}){const row=document.createElement('div');row.className='ingredientRow';for(const [key,placeholder] of [['name','Zutat'],['amount','Menge'],['unit','Einheit (g, ml …)']]){const i=document.createElement('input');i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);i.value=x[key]??'';if(key==='amount'){i.type='number';i.step='any';i.min='0.000001';i.max='1000000000';}else i.maxLength=key==='unit'?60:20000;row.append(i);}const b=document.createElement('button');b.type='button';b.textContent='✕';b.setAttribute('aria-label','Zutat entfernen');b.onclick=()=>row.remove();row.append(b);$('items').append(row);}
function readItems(){return [...$('items').children].flatMap(row=>{const [n,a,u]=row.querySelectorAll('input');if(!n.value.trim()){if(a.value||u.value.trim())throw Error('Zutatenname fehlt.');return [];}return [{name:n.value.trim(),amount:a.value===''?null:Number(a.value),unit:u.value.trim()}];});}
$('itemAdd').onclick=()=>addItem();addItem();
$('favOpen').onclick=()=>{favOnly=true;filters.clear();showView('recipes');};$('mealOpen').onclick=()=>showView('meal');
function renderFilters(){const box=$('filters');box.replaceChildren();const tags=[...new Set(allRecipes.flatMap(r=>r.tags))].sort();for(const t of [...filters])if(!tags.includes(t))filters.delete(t);for(const t of tags){const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-pressed',String(filters.has(t)));b.onclick=()=>{if(filters.has(t))filters.delete(t);else filters.add(t);renderCollection();};box.append(b);}}
function entries(){return [...meal].flatMap(([id,n])=>{const r=allRecipes.find(x=>x.id===id);return r?[[r,n]]:[];});}
function renderMeal(){
 const box=$('mealRows');box.replaceChildren();$('shopBox').hidden=true;const e=entries();
 if(!e.length)box.textContent='Noch keine Gerichte geplant.';
 for(const [r,n] of e){
  const row=document.createElement('div');row.className='mealRow';
  const title=button(r.title,()=>openRecipe(r,'meal'));title.className='mealTitle';
  const l=document.createElement('label');l.className='mealPortions';l.textContent='Portionen';
  const i=document.createElement('input');i.type='number';i.inputMode='numeric';i.min=1;i.max=1000;i.step=1;i.value=n;i.setAttribute('aria-label','Portionen für '+r.title);
  i.onchange=()=>{const v=Number(i.value);if(!Number.isInteger(v)||v<1||v>1000){i.value=meal.get(r.id);return;}meal.set(r.id,v);persist();$('shopBox').hidden=true;};l.append(i);
  const remove=button('−',()=>{meal.delete(r.id);persist();renderMeal();});remove.className='mealRemove';remove.setAttribute('aria-label',r.title+' aus Meal Prep entfernen');remove.title='Entfernen';
  row.append(title,l,remove);box.append(row);
 }
 $('shop').disabled=!e.length;$('clearMeal').disabled=!e.length;
}
$('clearMeal').onclick=()=>run(()=>{if(confirm('Meal Prep leeren?')){meal.clear();persist();renderMeal();}});
let shopText='';$('shop').onclick=()=>{const rows=shopping(entries()),box=$('shopRows');$('copyShop').textContent='Für Erinnerungen kopieren';box.replaceChildren();shopText=rows.map(text=>text.replace(/[\r\n]+/g,' ').trim()).filter(Boolean).join('\n');for(const text of rows){const l=document.createElement('label');l.className='shoppingItem';const c=document.createElement('input');c.type='checkbox';l.append(c,document.createTextNode(text));box.append(l);}if(!rows.length)box.textContent='Keine Zutaten vorhanden.';$('shopBox').hidden=false;};$('copyShop').onclick=()=>run(async()=>{await navigator.clipboard.writeText(shopText);status('Einkaufsliste kopiert. In Erinnerungen als neue Einträge einfügen.');$('copyShop').textContent='Kopiert ✓';});
let cooking=null,stepIndex=0,startX=null,startY=null;function startCook(r){if(!r.steps.length){alert('Keine Zubereitungsschritte vorhanden.');return;}cooking=r;stepIndex=0;renderStep();$('cook').showModal();}function renderStep(){$('cookTitle').textContent=cooking.title;$('progress').textContent=`Schritt ${stepIndex+1} von ${cooking.steps.length}`;$('step').textContent=cooking.steps[stepIndex];$('step').scrollTop=0;$('prev').disabled=stepIndex===0;$('next').textContent=stepIndex===cooking.steps.length-1?'Fertig ✓':'Weiter ›';}function moveStep(n){if(n>0&&stepIndex===cooking.steps.length-1){$('cook').close();return;}stepIndex=Math.max(0,Math.min(cooking.steps.length-1,stepIndex+n));renderStep();}$('prev').onclick=()=>moveStep(-1);$('next').onclick=()=>moveStep(1);$('cookClose').onclick=()=>$('cook').close();$('step').addEventListener('touchstart',e=>{startX=e.changedTouches[0].clientX;startY=e.changedTouches[0].clientY;},{passive:true});$('step').addEventListener('touchend',e=>{if(startX===null)return;const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;startX=null;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)moveStep(dx<0?1:-1);},{passive:true});

$('settingsOpen').onclick=()=>showView('settings');$('settingsBack').onclick=()=>showView('home');function syncThemeButtons(){for(const mode of ['light','dark'])$(mode+'Mode').setAttribute('aria-pressed',String(document.documentElement.dataset.theme===mode));}for(const mode of ['light','dark'])$(mode+'Mode').onclick=()=>{setTheme(mode);syncThemeButtons();};syncThemeButtons();
