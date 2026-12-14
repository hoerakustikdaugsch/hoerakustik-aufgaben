/* Hörakustik Daugsch · Portal – Modul Preise
   Geräte mit EK anlegen → Preiskategorie, Kundenstufe und Preise werden automatisch erkannt. */
(() => {
const STAGES=[
 {id:"basis",name:"Basis",sub:"Gut hören im ruhigen Alltag"},
 {id:"komfort",name:"Komfort",sub:"Einfach hören. Bequem aufladen."},
 {id:"balance",name:"Balance",sub:"Mehr Sicherheit im Höralltag"},
 {id:"praezision",name:"Präzision",sub:"Gesprächen leichter folgen"},
 {id:"exzellenz",name:"Exzellenz",sub:"Souverän hören, auch wenn es lebhaft wird"},
 {id:"perfektion",name:"Perfektion",sub:"Höchste Technik für höchste Ansprüche"}];
const FORMS=["RIC (Ex-Hörer)","HdO","HdO mit Schlauch","IdO","CIC / IIC"];
const st={bands:[],extras:[],devices:[],catalog:[],catMissing:false,catQ:"",catMan:"",catCat:"hs",catLimit:150,catSel:new Set(),imp:null,gkv:690,plus:{},sub:"geraete",q:"",stage:"",loaded:false,missing:false,
 calc:{device:"",ins:"gkv",count:2,otos:0},editing:null,chan:null};
const H=()=>window.HD;
const eur=n=>(Math.round(n*100)/100).toLocaleString("de-DE",{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2})+" €";
const num=v=>{const n=parseFloat(String(v).replace(/\./g,"").replace(",","."));return isFinite(n)?n:null};
const stageName=id=>STAGES.find(s=>s.id===id)?.name||id;

/* ---------- Preislogik ---------- */
function bandFor(ek){
 const b=st.bands.slice().sort((a,b)=>a.sort-b.sort);
 return b.find(x=>ek>=Number(x.ek_from)&&(x.ek_to==null||ek<=Number(x.ek_to)))||null;
}
const share=vk=>Math.max(0,vk-st.gkv);
// VK privat je Seite: händisch festgelegter Wert des Geräts, sonst der VK seiner Preiskategorie
const hasOwnVk=d=>d&&d.vk_override!=null&&d.vk_override!==""&&isFinite(Number(d.vk_override));
function vkFor(d){if(hasOwnVk(d))return Number(d.vk_override);const b=d?bandFor(Number(d.ek)):null;return b?Number(b.vk_private):null}
function stageFrom(stage){const bs=st.bands.filter(b=>b.stage===stage);if(!bs.length)return null;
 const own=st.devices.filter(d=>d.active!==false&&hasOwnVk(d)&&bandFor(Number(d.ek))?.stage===stage).map(d=>Number(d.vk_override));
 const vk=Math.min(...bs.map(b=>Number(b.vk_private)),...own);return{vk,gkv:share(vk)}}
function quote(dev,ins,count,otos){
 const band=bandFor(Number(dev.ek));if(!band)return null;
 const vk=vkFor(dev),per=ins==="privat"?vk:share(vk),lines=[];
 lines.push({label:`${count} × Hörsystem ${dev.manufacturer} ${dev.model}${ins==="gkv"?" (Eigenanteil)":""}`,amount:per*count,per});
 const pick=x=>Number(ins==="privat"?x.price_private:x.price_gkv);
 if(dev.receiver){const x=st.extras.find(e=>e.kind==="receiver");if(x)lines.push({label:`${count} × ${x.name}`,amount:pick(x)*count})}
 if(dev.charger_id){const x=st.extras.find(e=>e.id===dev.charger_id);if(x)lines.push({label:x.name,amount:pick(x)})}
 if(otos>0){const x=st.extras.find(e=>e.kind==="otoplastic");if(x)lines.push({label:`${otos} × ${x.name}`,amount:pick(x)*otos})}
 return{band,vk,per,lines,total:lines.reduce((s,l)=>s+l.amount,0)};
}

/* ---------- Laden & Live ---------- */
async function load(){
 const sb=H().sb;if(!sb)return;st.loading=true;
 const [b,e,d,s]=await Promise.all([sb.from("price_bands").select("*").order("sort"),sb.from("extras").select("*").order("sort"),
  sb.from("devices").select("*").order("manufacturer"),sb.from("settings").select("*")]);
 if(b.error||e.error||d.error){st.missing=true;st.loaded=true;st.loading=false;H().rerender();return}
 st.missing=false;st.bands=b.data;st.extras=e.data;st.devices=d.data;
 const g=(s.data||[]).find(x=>x.key==="gkv_share_per_side");if(g)st.gkv=Number(g.value);
 const pl=(s.data||[]).find(x=>x.key==="stage_plus");st.plus=pl&&pl.value&&typeof pl.value==="object"?pl.value:{};
 try{await loadCatalog(sb)}catch(e){st.catMissing=true;st.catalog=[]}
 st.loaded=true;st.loading=false;H().rerender();
 if(!st.chan){st.chan=sb.channel("hd-preise");["price_bands","extras","devices","settings","device_catalog"].forEach(t=>st.chan.on("postgres_changes",{event:"*",schema:"public",table:t},()=>{clearTimeout(st.rt);st.rt=setTimeout(load,300)}));st.chan.subscribe()}
}
async function loadCatalog(sb){
 const all=[];
 for(let from=0;from<20000;from+=1000){
  const{data,error}=await sb.from("device_catalog").select("*").order("manufacturer").order("model").range(from,from+999);
  if(error){st.catMissing=true;st.catalog=[];return}
  all.push(...data);if(data.length<1000)break;
 }
 st.catMissing=false;st.catalog=all;
}
async function up(table,row,ok){
 let{error}=await H().sb.from(table).upsert(row);
 if(error&&/vk_override/.test(error.message||"")){const r={...row};delete r.vk_override;({error}=await H().sb.from(table).upsert(r));if(!error)H().toast("Gespeichert – abweichender VK braucht noch sql/009 in Supabase")}
 if(error){H().toast("Nicht gespeichert: "+error.message);load();return false}
 if(ok)H().toast(ok);return true;
}

/* ---------- Ansicht ---------- */
const esc=s=>H().esc(s),svg=(n,x)=>H().svg(n,x);
function stageStrip(){
 return `<div class="pstages">${STAGES.map((s,i)=>{const f=stageFrom(s.id),n=st.devices.filter(d=>d.active&&bandFor(Number(d.ek))?.stage===s.id).length;
  return `<button class="pstage${st.stage===s.id?" on":""}" data-p-stage="${s.id}"><span class="pnum">${String(i+1).padStart(2,"0")}</span><b>${s.name}</b><small>${esc(s.sub)}</small>
   <span class="pfrom">${f?(s.id==="basis"?"Kassenleistung":"ab "+eur(f.gkv)):"–"}</span><small>${f?(s.id==="basis"?"privat "+eur(f.vk):"Eigenanteil · privat ab "+eur(f.vk)):""} je Seite</small>
   <span class="pcount">${n} ${n===1?"Gerät":"Geräte"}</span></button>`}).join("")}</div>`;
}
function deviceRow(d){
 const b=bandFor(Number(d.ek)),ch=st.extras.find(e=>e.id===d.charger_id),vk=vkFor(d),own=hasOwnVk(d);
 const same=b?st.devices.filter(x=>x.id!==d.id&&x.active!==false&&bandFor(Number(x.ek))?.id===b.id).length:0;
 const chips=[d.receiver?"Ex-Hörer":"",ch?ch.name:"",d.otoplastic?"Otoplastik":""].filter(Boolean).map(c=>`<span class="tag">${esc(c)}</span>`).join("");
 return `<article class="prow${d.active?"":" off"}" data-p-dev="${esc(d.id)}">
  <div class="body"><span class="title">${esc(d.manufacturer)} ${esc(d.model)}</span>
   <div class="meta"><span>${esc(d.form)}</span><span>${esc(d.power)}</span>${b?`<span class="tag work">${esc(b.name)}</span>`:'<span class="tag hot">keine Kategorie</span>'}${own?'<span class="tag ok">VK manuell</span>':same&&d.active!==false?`<span class="tag" title="Weitere Geräte in derselben Preiskategorie haben denselben VK">+${same} gleicher VK</span>`:""}${chips}${d.active?"":'<span class="tag wait">inaktiv</span>'}</div></div>
  <div class="pprice">${vk!=null?`<b>${eur(share(vk))}</b><small>Kasse / Seite</small>`:""}</div>
  <div class="pprice">${vk!=null?`<b>${eur(vk)}</b><small>privat / Seite${own?" ✎":""}</small>`:""}</div>
  <div class="pprice ek"><b>${eur(Number(d.ek))}</b><small>EK</small></div>
 </article>`;
}
function calcBox(){
 const devs=st.devices.filter(d=>d.active).sort((a,b)=>Number(a.ek)-Number(b.ek));
 const c=st.calc,dev=devs.find(d=>d.id===c.device)||devs[0];
 const qq=dev?quote(dev,c.ins,c.count,c.otos):null;
 const seg=(k,opts)=>`<div class="pseg">${opts.map(([v,l])=>`<button data-p-calc="${k}" data-v="${v}" aria-pressed="${String(c[k])===String(v)}">${l}</button>`).join("")}</div>`;
 return `<aside class="aside pcalc"><h3>Preisrechner</h3>
  ${devs.length?`<label class="plbl">Gerät<select id="p_calcdev">${devs.map(d=>`<option value="${esc(d.id)}" ${dev&&d.id===dev.id?"selected":""}>${esc(d.manufacturer)} ${esc(d.model)}</option>`).join("")}</select></label>
  ${seg("ins",[["gkv","Gesetzlich"],["privat","Privat"]])}${seg("count",[[1,"1 Seite"],[2,"Beidseitig"]])}${seg("otos",[[0,"Keine Otoplastik"],[1,"1 Otoplastik"],[2,"2 Otoplastiken"]])}
  ${qq?`<div class="plines">${qq.lines.map(l=>`<div><span>${esc(l.label)}</span><b>${eur(l.amount)}</b></div>`).join("")}<div class="ptotal"><span>${c.ins==="gkv"?"Ihr Eigenanteil":"Gesamtpreis"}</span><b>${eur(qq.total)}</b></div></div>
   <small class="note">${esc(stageName(qq.band.stage))} · Kategorie ${esc(qq.band.name)}. Unverbindliche Preisorientierung. Der endgültige Preis richtet sich nach der gewählten Versorgung und wird in einem Kostenvoranschlag festgehalten.</small>`:'<span class="note">Für dieses Gerät passt keine Preiskategorie.</span>'}`
  :'<span class="note">Lege ein Gerät an, dann rechnet der Preisrechner hier sofort Eigenanteil bzw. Privatpreis aus.</span>'}
 </aside>`;
}
function devicesTab(){
 const sc=d=>H().searchScore([d.manufacturer,d.model,d.form,d.power],st.q,[d.features]);
 const list=st.devices.filter(d=>(!st.stage||bandFor(Number(d.ek))?.stage===st.stage)&&(!st.q.trim()||sc(d)));
 const groups=STAGES.map(s=>[s,list.filter(d=>bandFor(Number(d.ek))?.stage===s.id).sort((a,b)=>Number(a.ek)-Number(b.ek))]).filter(([,l])=>l.length);
 const none=list.filter(d=>!bandFor(Number(d.ek)));
 const body=groups.length||none.length?groups.map(([s,l])=>`<section class="list"><h3>${s.name} <small>${l.length}</small></h3>${l.map(deviceRow).join("")}</section>`).join("")+(none.length?`<section class="list overdue"><h3>Ohne Kategorie <small>${none.length}</small></h3>${none.map(deviceRow).join("")}</section>`:"")
  :`<div class="empty"><p>${st.devices.length?"Keine Geräte für diesen Filter.":"Noch keine Geräte angelegt. Mit „Gerät anlegen“ legst du Hersteller, Modell und EK an – Stufe und Preise erkennt das Tool automatisch."}</p></div>`;
 return `<div class="bar" style="gap:10px"><label class="search">${svg("search")}<input id="p_q" type="search" placeholder="Hersteller oder Modell suchen …" value="${esc(st.q)}" aria-label="Geräte suchen"></label>${st.stage?`<button class="chip" data-p-stage="" aria-pressed="true">${esc(stageName(st.stage))} ✕</button>`:""}</div>
  <div class="grid2"><div>${body}</div>${calcBox()}</div>`;
}
function bandsTab(){
 return `<div class="hint">Hier pflegst du die 11 internen Preiskategorien. Kunden sehen nur die 6 Stufen mit dem jeweils niedrigsten „ab“-Preis. Änderungen gelten sofort für alle Geräte.</div>
 <div class="pcard"><label class="plbl" style="max-width:280px">Kassenanteil je Seite (€)<input data-p-gkv value="${st.gkv}" inputmode="decimal"></label></div>
 <div class="pcard scroll"><table class="ptable"><thead><tr><th>Kategorie</th><th>Kundenstufe</th><th>EK von</th><th>EK bis</th><th>VK privat / Seite</th><th>Eigenanteil Kasse</th></tr></thead><tbody>
 ${st.bands.slice().sort((a,b)=>a.sort-b.sort).map(b=>`<tr><td><input data-p-band="${esc(b.id)}" data-f="name" value="${esc(b.name)}"></td>
  <td><select data-p-band="${esc(b.id)}" data-f="stage">${STAGES.map(s=>`<option value="${s.id}" ${b.stage===s.id?"selected":""}>${s.name}</option>`).join("")}</select></td>
  <td><input data-p-band="${esc(b.id)}" data-f="ek_from" value="${b.ek_from}" inputmode="decimal"></td>
  <td><input data-p-band="${esc(b.id)}" data-f="ek_to" value="${b.ek_to??""}" placeholder="offen" inputmode="decimal"></td>
  <td><input data-p-band="${esc(b.id)}" data-f="vk_private" value="${b.vk_private}" inputmode="decimal"></td>
  <td class="num">${eur(share(Number(b.vk_private)))}</td></tr>`).join("")}</tbody></table></div>`;
}
function extrasTab(){
 return `<div class="hint">Zusatzpositionen werden zusätzlich zum Gerätepreis berechnet. Ob Ex-Hörer, Ladegerät oder Otoplastik anfallen, legst du am jeweiligen Gerät fest.</div>
 <div class="pcard scroll"><table class="ptable"><thead><tr><th>Position</th><th>Privat</th><th>Kasse</th><th>Abrechnung</th><th>Hinweis</th></tr></thead><tbody>
 ${st.extras.map(x=>`<tr><td><input data-p-extra="${esc(x.id)}" data-f="name" value="${esc(x.name)}"></td>
  <td><input data-p-extra="${esc(x.id)}" data-f="price_private" value="${x.price_private}" inputmode="decimal"></td>
  <td><input data-p-extra="${esc(x.id)}" data-f="price_gkv" value="${x.price_gkv}" inputmode="decimal"></td>
  <td><select data-p-extra="${esc(x.id)}" data-f="billing"><option value="side" ${x.billing==="side"?"selected":""}>je Seite</option><option value="fitting" ${x.billing==="fitting"?"selected":""}>1× je Versorgung</option></select></td>
  <td><input data-p-extra="${esc(x.id)}" data-f="note" value="${esc(x.note||"")}"></td></tr>`).join("")}</tbody></table></div>`;
}
/* ---------- Geräte-Datenbank (Excel-Import) → Portfolio ---------- */
const keyOf=(m,mo)=>String(m||"").trim().toLowerCase()+"|"+String(mo||"").trim().toLowerCase().replace(/\s+/g," ");
const portOf=c=>st.devices.find(d=>d.catalog_id===c.id)||st.devices.find(d=>keyOf(d.manufacturer,d.model)===keyOf(c.manufacturer,c.model));
const vkOf=ek=>{const b=ek!=null?bandFor(Number(ek)):null;return b?{b,vk:Number(b.vk_private)}:null};
function parseEk(v){
 if(v==null||v==="")return null;if(typeof v==="number")return isFinite(v)?Math.round(v*100)/100:null;
 let t=String(v).replace(/[€\s]|EUR/gi,"");if(!t)return null;
 if(t.includes(",")&&t.includes("."))t=t.lastIndexOf(",")>t.lastIndexOf(".")?t.replace(/\./g,"").replace(",","."):t.replace(/,/g,"");
 else if(t.includes(","))t=t.replace(",",".");
 const n=parseFloat(t);return isFinite(n)?Math.round(n*100)/100:null;
}
function formGuess(model,cat,form){
 const n=String(model||"").toLowerCase(),c=String(cat||"").toLowerCase(),f=String(form||"").toLowerCase(),all=n+" "+f;
 if(/\b(cic|iic)\b/.test(all))return "CIC / IIC";
 if(/\b(ido|ite|itc|im-ohr)\b/.test(all)||/\bido\b/.test(c))return "IdO";
 if(/\b(bte|minibte|hdo|sp|up|power|naida)\b/.test(all))return /schlauch|tube/.test(all)?"HdO mit Schlauch":"HdO";
 if(/\b(ric|rite|rie|minirite|audeo|styletto)\b|minirite/.test(all))return "RIC (Ex-Hörer)";
 if(/\bhdo\b/.test(c)&&!/ric/.test(c))return "HdO";
 return "RIC (Ex-Hörer)";
}
// Nur Hörsysteme laufen über die EK-Preiskategorien; Zubehör, Ex-Hörer, Ladegeräte, CROS usw. haben einen freien VK
const isHS=c=>!c.category||/hörsystem/i.test(c.category);
const filteredCat=()=>{const q=st.catQ.trim();
 const base=st.catalog.filter(c=>(!st.catMan||c.manufacturer===st.catMan)&&(st.catCat==="alle"||(st.catCat==="hs"?isHS(c):(c.category||"")===st.catCat)));
 if(!q)return base;
 // Volltextsuche über alle Felder; beste Treffer zuerst
 return base.map(c=>[c,H().searchScore([c.manufacturer,c.model,c.category,c.form,c.article_no],q,[c.note])]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);};
function dbTab(){
 if(st.catMissing)return `<div class="empty"><p><b>Die Geräte-Datenbank ist noch nicht eingerichtet.</b><br>Bitte <code>sql/008_geraete_datenbank.sql</code> einmal im Supabase SQL-Editor ausführen, dann diese Seite neu laden.</p></div>`;
 const mans=[...new Set(st.catalog.map(c=>c.manufacturer))].sort((a,b)=>a.localeCompare(b,"de"));
 const list=filteredCat(),shown=list.slice(0,st.catLimit),sel=[...st.catSel].filter(id=>st.catalog.some(c=>c.id===id));
 const head=`<div class="dbbar"><label class="search">${svg("search")}<input id="p_cq" type="search" placeholder="Suchen – z. B. „7ix pure“, „intent 1 mini“, „Ladegerät“ …" value="${esc(st.catQ)}" aria-label="Datenbank durchsuchen"></label>
  <select id="p_cman" aria-label="Hersteller"><option value="">Alle Hersteller (${st.catalog.length})</option>${mans.map(m=>`<option ${st.catMan===m?"selected":""}>${esc(m)}</option>`).join("")}</select>
  <select id="p_ccat" aria-label="Kategorie"><option value="hs" ${st.catCat==="hs"?"selected":""}>Nur Hörsysteme</option><option value="alle" ${st.catCat==="alle"?"selected":""}>Alle Kategorien</option>${[...new Set(st.catalog.map(c=>c.category).filter(Boolean))].sort().map(k=>`<option ${st.catCat===k?"selected":""}>${esc(k)}</option>`).join("")}</select>
  <label class="btn primary dbup">${svg("plus")}Excel-Liste hochladen<input type="file" id="p_file" accept=".xlsx,.xls,.xlsm,.csv" hidden></label></div>`;
 if(!st.catalog.length)return head+`<div class="empty"><p><b>Noch keine Geräte in der Datenbank.</b><br>Lade eine Preisliste als Excel (.xlsx) oder CSV hoch. Du ordnest einmal zu, welche Spalte Hersteller, Bezeichnung und EK ist – der VK wird über deine Preiskategorien berechnet. Was du offiziell anbietest, übernimmst du dann mit „Ins Portfolio“.</p></div>`;
 const allOn=shown.length&&shown.every(c=>st.catSel.has(c.id));
 return head+`${sel.length?`<div class="dbsel"><b>${sel.length} ausgewählt</b><button type="button" class="btn primary" data-db-addsel>Ins Portfolio übernehmen</button><button type="button" class="btn" data-db-delsel>Aus Datenbank löschen</button><button type="button" class="linkbtn" data-db-clear>Auswahl aufheben</button></div>`:""}
 <div class="pcard scroll"><table class="ptable dbtable"><thead><tr><th><input type="checkbox" data-db-all ${allOn?"checked":""} aria-label="Alle sichtbaren auswählen"></th><th>Hersteller</th><th>Bezeichnung</th><th>Kategorie</th><th class="num">EK</th><th class="num">VK privat<br><small>Hörsystem je Seite · Zubehör je Stück</small></th><th>Stufe</th><th>Portfolio</th></tr></thead><tbody>
 ${shown.map(c=>{const hs=isHS(c),p=hs?portOf(c):null,v=p&&hasOwnVk(p)?{b:bandFor(Number(p.ek)),vk:Number(p.vk_override)}:vkOf(c.ek);return `<tr${hs?"":' class="free"'}><td><input type="checkbox" data-db-sel="${esc(c.id)}" ${st.catSel.has(c.id)?"checked":""} aria-label="${esc(c.model)} auswählen"></td>
  <td>${esc(c.manufacturer)}</td><td><b>${esc(c.model)}</b>${c.article_no?`<small class="muted"> · ${esc(c.article_no)}</small>`:""}${c.note?`<small class="dbnote">${esc(c.note)}</small>`:""}</td><td>${esc(c.category||c.form||"")}</td>
  <td class="num">${c.ek!=null?eur(Number(c.ek)):"–"}</td>${hs?`<td class="num"><b>${v?eur(v.vk):"–"}</b></td><td>${v&&v.b?esc(stageName(v.b.stage)):'<span class="muted">ohne Kategorie</span>'}</td>
  <td>${p?`<span class="tag ok">✓ ${p.active===false?"inaktiv":"im Portfolio"}</span>`:`<button type="button" class="btn light small" data-db-add="${esc(c.id)}">Ins Portfolio</button>`}</td>`
  :`<td class="num"><input class="dbvk" data-db-vk="${esc(c.id)}" value="${c.vk!=null?String(c.vk).replace(".",","):""}" inputmode="decimal" placeholder="VK €" aria-label="VK für ${esc(c.model)}"></td><td><span class="tag">freier Preis</span></td><td><span class="muted">–</span></td>`}</tr>`}).join("")}</tbody></table>
 ${list.length>shown.length?`<button type="button" class="linkbtn" data-db-more>Weitere ${Math.min(150,list.length-shown.length)} von ${list.length-shown.length} anzeigen</button>`:""}
 ${!list.length?`<p class="muted">Keine Treffer.</p>`:""}</div>`;
}
async function addToPortfolio(ids){
 const all=ids.map(id=>st.catalog.find(c=>c.id===id)).filter(Boolean),skip=all.filter(c=>!isHS(c)).length;
 if(skip)H().toast(`${skip} Zubehör-/Nicht-Hörsystem-Einträge übersprungen – die haben einen freien VK in der Datenbank`);
 const items=all.filter(c=>isHS(c)&&!portOf(c));
 if(!items.length){H().toast("Schon im Portfolio");return}
 const noEk=items.filter(c=>c.ek==null);if(noEk.length){H().toast(`${noEk.length} ohne EK übersprungen – bitte EK in der Liste ergänzen`)}
 const rows=items.filter(c=>c.ek!=null).map(c=>{const form=formGuess(c.model,c.category,c.form),m=c.manufacturer.toLowerCase();
  const ch=st.extras.find(x=>x.kind==="charger"&&x.name.toLowerCase().includes(m));
  const akku=!/\b(312|13|10|675)\b/.test(c.model)||/\br\b|akku|li|charge|rechargeable/i.test(c.model);
  return{id:crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random()),manufacturer:c.manufacturer,model:c.model,form,power:akku?"Akku":"Batterie",ek:Number(c.ek),
   receiver:form.startsWith("RIC"),otoplastic:false,charger_id:akku&&ch?ch.id:null,active:true,catalog_id:c.id,updated_at:new Date().toISOString()}});
 if(!rows.length)return;
 let{error}=await H().sb.from("devices").insert(rows);
 if(error&&/catalog_id/.test(error.message||"")){rows.forEach(r=>delete r.catalog_id);({error}=await H().sb.from("devices").insert(rows))}
 if(error){H().toast("Nicht übernommen: "+error.message);return}
 st.devices.push(...rows);st.catSel.clear();H().rerender();
 H().toast(rows.length===1?`${rows[0].model.toLowerCase().startsWith(rows[0].manufacturer.toLowerCase())?rows[0].model:rows[0].manufacturer+" "+rows[0].model} ist jetzt im Portfolio`:`${rows.length} Geräte ins Portfolio übernommen`);
}
async function deleteFromCatalog(ids){
 if(!await H().ask("Aus der Datenbank löschen?",`${ids.length} Einträge werden aus der Geräte-Datenbank entfernt. Geräte im Portfolio bleiben erhalten.`,"Löschen"))return;
 for(let i=0;i<ids.length;i+=200){const{error}=await H().sb.from("device_catalog").delete().in("id",ids.slice(i,i+200));if(error){H().toast("Löschen fehlgeschlagen: "+error.message);break}}
 st.catalog=st.catalog.filter(c=>!ids.includes(c.id));st.catSel.clear();H().rerender();H().toast("Gelöscht");
}

/* Excel/CSV lesen – SheetJS wird erst beim Hochladen geladen (mit Ausweich-Servern) */
function loadXLSX(){
 if(window.XLSX)return Promise.resolve(window.XLSX);
 const urls=["https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js","https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"];
 return urls.reduce((p,u)=>p.catch(()=>new Promise((ok,no)=>{const sc=document.createElement("script");sc.src=u;sc.onload=()=>window.XLSX?ok(window.XLSX):no();sc.onerror=no;document.head.appendChild(sc)})),Promise.reject()).catch(()=>{throw new Error("Excel-Leser konnte nicht geladen werden (keine Internetverbindung?)")});
}
const FIELDS=[["man","Hersteller",/hersteller|marke|manufacturer|brand|fabrikat/],["model","Bezeichnung",/bezeichnung|modell|model|produkt|artikelbez|beschreibung|description|name|typ/],["ek","EK (Einkaufspreis)",/^ek\b|ek[ -]?preis|einkauf|netto|hap|händler|price|preis/],["form","Bauform",/bauform|form|style|gehäuse/],["art","Artikel-Nr.",/art.*nr|artikelnummer|artikel-nr|sku|bestell|^nr/],["cat","Kategorie",/kategorie|category|gruppe|warengruppe|art$/],["note","Hinweis",/hinweis|bemerkung|anmerkung|note|info/],["vk","VK (nur Zubehör)",/^vk\b|verkauf/]];
function guessMap(head){
 const m={},used=new Set(),h=head.map(x=>String(x||"").trim().toLowerCase());
 FIELDS.forEach(([k,,re])=>{let i=-1;
  if(k==="ek"){i=h.findIndex((x,j)=>!used.has(j)&&/^ek\b|ek[ -]?preis|einkauf/.test(x));if(i<0)i=h.findIndex((x,j)=>!used.has(j)&&/netto|hap|händler/.test(x))}
  if(i<0)i=h.findIndex((x,j)=>!used.has(j)&&re.test(x));
  m[k]=i;if(i>=0)used.add(i)});
 return m;
}
async function startImport(file){
 let X;try{X=await loadXLSX()}catch(e){H().toast(e.message);return}
 try{
  const buf=await file.arrayBuffer(),wb=X.read(buf,{type:"array"});
  const sh=wb.SheetNames.find(n=>/gesamt|alle|total|übersicht/i.test(n))||wb.SheetNames[0];
  st.imp={file:file.name,wb,sheet:sh,headRow:0,map:{},fixedMan:"",updPort:true,purge:false,busy:false};
  pickSheet(sh);openImport();
 }catch(e){H().toast("Datei konnte nicht gelesen werden: "+(e.message||e))}
}
function pickSheet(name){
 const im=st.imp;im.sheet=name;im.rows=window.XLSX.utils.sheet_to_json(im.wb.Sheets[name],{header:1,raw:true,defval:""}).filter(r=>r.some(c=>String(c).trim()!==""));
 let hr=0;for(let i=0;i<Math.min(30,im.rows.length);i++){const g=guessMap(im.rows[i]);if((g.model>=0)+(g.ek>=0)+(g.man>=0)>=2){hr=i;break}}
 im.headRow=hr;im.map=guessMap(im.rows[hr]||[]);
}
function impRows(){
 const im=st.imp,m=im.map,cell=(r,i)=>i>=0?String(r[i]??"").trim():"";
 const out=im.rows.slice(im.headRow+1).map(r=>({manufacturer:cell(r,m.man)||im.fixedMan.trim(),model:cell(r,m.model),ek:m.ek>=0?parseEk(r[m.ek]):null,form:cell(r,m.form)||null,article_no:cell(r,m.art)||null,category:cell(r,m.cat)||null,note:cell(r,m.note)||null,...(m.vk>=0?{vk:parseEk(r[m.vk])}:{})})).filter(x=>x.model&&x.manufacturer);
 // gleiche Bezeichnung mehrfach (z. B. Kinderpreis) → eindeutig machen, damit nichts überschrieben wird
 const seen=new Map();out.forEach(x=>{if(x.note&&/kinderpreis/i.test(x.note)&&!/kinder/i.test(x.model))x.model+=" (Kinderpreis)";const k=keyOf(x.manufacturer,x.model),n=(seen.get(k)||0)+1;seen.set(k,n);if(n>1)x.model+=` (${n})`});
 return out;
}
function impHtml(){
 const im=st.imp,head=im.rows[im.headRow]||[],cols=head.map((h,i)=>({i,l:`${String.fromCharCode(65+(i%26))}${i>=26?Math.floor(i/26):""}: ${String(h||"").trim()||"(leer)"}`}));
 const rows=impRows(),noEk=rows.filter(r=>r.ek==null).length,keys=new Set(st.catalog.map(c=>keyOf(c.manufacturer,c.model)));
 const upd=rows.filter(r=>keys.has(keyOf(r.manufacturer,r.model))).length;
 const sel=(k,lbl,req)=>`<label>${lbl}${req?" *":""}<select data-imp-map="${k}"><option value="-1">– keine –</option>${cols.map(c=>`<option value="${c.i}" ${im.map[k]===c.i?"selected":""}>${esc(c.l)}</option>`).join("")}</select></label>`;
 return `<h3>Excel-Liste importieren</h3><p class="muted">${esc(im.file)} · ${im.rows.length} Zeilen</p>
 <div class="impgrid">${im.wb.SheetNames.length>1?`<label>Tabellenblatt<select id="imp_sheet">${im.wb.SheetNames.map(n=>`<option ${n===im.sheet?"selected":""}>${esc(n)}</option>`).join("")}</select></label>`:""}
  <label>Überschriften in Zeile<input type="number" id="imp_head" min="1" max="${im.rows.length}" value="${im.headRow+1}"></label>
  ${sel("man","Hersteller-Spalte")}<label>Hersteller für alle Zeilen<input id="imp_fman" value="${esc(im.fixedMan)}" placeholder="falls die Liste keine Hersteller-Spalte hat"></label>
  ${sel("model","Bezeichnung",1)}${sel("ek","EK je Gerät",1)}${sel("cat","Kategorie")}${sel("form","Bauform")}${sel("art","Artikel-Nr.")}${sel("note","Hinweis")}${sel("vk","VK für Zubehör (optional)")}</div>
 <div class="impprev"><table class="ptable"><thead><tr><th>Hersteller</th><th>Bezeichnung</th><th>Kategorie</th><th class="num">EK</th><th class="num">VK / Seite</th><th>Stufe</th></tr></thead><tbody>
  ${rows.slice(0,8).map(r=>{const hs=isHS(r),v=hs?vkOf(r.ek):null;return `<tr><td>${esc(r.manufacturer)}</td><td>${esc(r.model)}</td><td>${esc(r.category||r.form||"")}</td><td class="num">${r.ek!=null?eur(r.ek):'<span class="late">fehlt</span>'}</td><td class="num">${hs?(v?eur(v.vk):"–"):r.vk!=null?eur(r.vk):"frei"}</td><td>${hs?(v?esc(stageName(v.b.stage)):"–"):"freier Preis"}</td></tr>`}).join("")||`<tr><td colspan="6" class="muted">Noch keine gültigen Zeilen – bitte Bezeichnung und Hersteller zuordnen.</td></tr>`}</tbody></table></div>
 <p class="impsum"><b>${rows.length}</b> Geräte erkannt${upd?` · ${upd} schon in der Datenbank (werden aktualisiert)`:""}${noEk?` · <span class="late">${noEk} ohne EK</span>`:""}</p>
 <label class="pcheck"><input type="checkbox" id="imp_upd" ${im.updPort?"checked":""}> Neuen EK auch bei Geräten im Portfolio übernehmen</label>
 <label class="pcheck"><input type="checkbox" id="imp_purge" ${im.purge?"checked":""}> Geräte dieser Hersteller, die nicht mehr in der Liste stehen, aus der Datenbank entfernen</label>
 <div class="actions"><button type="button" class="btn" data-imp-cancel>Abbrechen</button><button type="button" class="btn primary" data-imp-go ${rows.length&&!im.busy?"":"disabled"}>${im.busy?"Wird importiert …":`${rows.length} Geräte importieren`}</button></div>`;
}
function paintImport(){const b=document.getElementById("impBody");if(b)b.innerHTML=impHtml()}
function openImport(){
 let dlg=document.getElementById("impDlg");
 if(!dlg){document.body.insertAdjacentHTML("beforeend",`<dialog id="impDlg"><div class="sheet impsheet" id="impBody"></div></dialog>`);dlg=document.getElementById("impDlg");
  dlg.addEventListener("click",e=>{if(e.target.closest("[data-imp-cancel]")){dlg.close();st.imp=null}if(e.target.closest("[data-imp-go]"))runImport()});
  dlg.addEventListener("change",e=>{const t=e.target,im=st.imp;if(!im)return;
   if(t.dataset.impMap){im.map[t.dataset.impMap]=Number(t.value)}
   else if(t.id==="imp_sheet")pickSheet(t.value);
   else if(t.id==="imp_head"){const n=Math.max(1,Math.min(im.rows.length,Number(t.value)||1));im.headRow=n-1;im.map=guessMap(im.rows[n-1]||[])}
   else if(t.id==="imp_fman")im.fixedMan=t.value;
   else if(t.id==="imp_upd")im.updPort=t.checked;else if(t.id==="imp_purge")im.purge=t.checked;
   paintImport()});
 }
 paintImport();dlg.showModal();
}
async function runImport(){
 const im=st.imp,sb=H().sb;if(!im||im.busy)return;
 const byKey=new Map();impRows().forEach(r=>byKey.set(keyOf(r.manufacturer,r.model),r));
 const rows=[...byKey.values()],old=new Map(st.catalog.map(c=>[keyOf(c.manufacturer,c.model),c])),now=new Date().toISOString();
 const out=rows.map(r=>{const o=old.get(keyOf(r.manufacturer,r.model));return{id:o?o.id:(crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())),...r,source:im.file,imported_at:now}});
 im.busy=true;paintImport();
 for(let i=0;i<out.length;i+=500){let{error}=await sb.from("device_catalog").upsert(out.slice(i,i+500));
  if(error&&/category|note/.test(error.message||"")){const strip=out.slice(i,i+500).map(({category,note,...x})=>x);({error}=await sb.from("device_catalog").upsert(strip))}
  if(error){im.busy=false;paintImport();H().toast("Import abgebrochen: "+error.message);return}}
 let portUpd=0;
 if(im.updPort)for(const d of st.devices){const r=byKey.get(keyOf(d.manufacturer,d.model))||out.find(x=>x.id===d.catalog_id);
  if(r&&r.ek!=null&&Number(d.ek)!==r.ek){const{error}=await sb.from("devices").update({ek:r.ek,updated_at:now}).eq("id",d.id);if(!error){d.ek=r.ek;portUpd++}}}
 let purged=0;
 if(im.purge){const mans=new Set(rows.map(r=>r.manufacturer.toLowerCase())),keep=new Set(out.map(r=>r.id));
  const gone=st.catalog.filter(c=>mans.has(c.manufacturer.toLowerCase())&&!keep.has(c.id)).map(c=>c.id);
  for(let i=0;i<gone.length;i+=200){const{error}=await sb.from("device_catalog").delete().in("id",gone.slice(i,i+200));if(!error)purged+=Math.min(200,gone.length-i)}}
 const neu=out.filter(r=>!old.has(keyOf(r.manufacturer,r.model))).length;
 document.getElementById("impDlg").close();st.imp=null;
 await loadCatalog(sb);st.sub="db";H().rerender();
 H().toast(`Import fertig: ${neu} neu, ${out.length-neu} aktualisiert${portUpd?`, ${portUpd} Portfolio-Preise angepasst`:""}${purged?`, ${purged} entfernt`:""}`);
}

/* ---------- Mehrwert je Technikstufe (für Leistungstreppe & Broschüre) ---------- */
const defPlus=id=>{const B=window.HD_BERATUNG;return B&&B.defaultPlus?B.defaultPlus(id):[]};
const curPlus=id=>Array.isArray(st.plus[id])&&st.plus[id].length?st.plus[id]:defPlus(id);
function nutzenTab(){
 return `<div class="hint">Diese Punkte erscheinen in der Beratung in der Leistungstreppe, in der Kundenansicht und in der Broschüre. Pro Stufe nur das eintragen, was <b>neu dazukommt</b> – die Treppe zeigt, dass höhere Stufen alles der vorherigen enthalten. Kurz halten: 2–4 Punkte, je Punkt wenige Wörter.</div>
 <div class="nutzen">${STAGES.map((s,i)=>{const own=Array.isArray(st.plus[s.id])&&st.plus[s.id].length,list=curPlus(s.id);
  return `<section class="ncard"><header><span class="pnum">${String(i+1).padStart(2,"0")}</span><div><b>${s.name}</b><small>${esc(s.sub)}</small></div>${own?`<button type="button" class="linkbtn" data-n-reset="${s.id}">Auf Standard zurück</button>`:'<span class="tag">Standardtexte</span>'}</header>
   <div class="nlist">${list.map((t,j)=>`<div class="nrow"><span aria-hidden="true">+</span><input data-n-stage="${s.id}" data-n-i="${j}" value="${esc(t)}" maxlength="60" aria-label="${esc(s.name)} Punkt ${j+1}"><button type="button" class="nx" data-n-del="${s.id}" data-n-i="${j}" aria-label="Punkt löschen">×</button></div>`).join("")}</div>
   ${list.length<5?`<button type="button" class="btn light" data-n-add="${s.id}">${svg("plus")}Punkt hinzufügen</button>`:""}</section>`}).join("")}</div>
 <p class="muted" style="margin-top:12px">Bei Basis wird für Kassenpatienten automatisch „Zuzahlungsfrei“ ergänzt.</p>`;
}
async function savePlus(id,list){
 st.plus={...st.plus,[id]:list};
 await up("settings",{key:"stage_plus",value:st.plus},"Mehrwert gespeichert");H().rerender();
}
function render(){
 if(!st.loaded&&!st.loading&&H().sb)setTimeout(load,0);
 if(!st.loaded)return `<div class="empty"><p>Preise werden geladen …</p></div>`;
 if(st.missing)return `<div class="bar"><h2>Preise</h2></div><div class="empty"><p><b>Die Preis-Tabellen sind noch nicht eingerichtet.</b><br>Bitte das Skript <code>sql/002_preise.sql</code> einmal im Supabase SQL-Editor ausführen, dann diese Seite neu laden.</p></div>`;
 const tab=(id,l)=>`<button data-p-sub="${id}" aria-pressed="${st.sub===id}">${l}</button>`;
 return `<div class="bar"><h2>Preise</h2><div class="tabs ptabs" role="group" aria-label="Bereich">${tab("geraete","Portfolio")}${tab("db","Datenbank")}${tab("stufen","Preiskategorien")}${tab("extras","Zusatzpositionen")}${tab("nutzen","Mehrwert je Stufe")}</div>
  ${st.sub==="nutzen"||st.sub==="db"?"":`<button class="btn primary" data-p-new style="margin-left:auto">${svg("plus")}Gerät anlegen</button>`}</div>`+
  (st.sub==="nutzen"?nutzenTab():st.sub==="db"?dbTab():stageStrip()+(st.sub==="stufen"?bandsTab():st.sub==="extras"?extrasTab():devicesTab()));
}

/* ---------- Geräte-Dialog ---------- */
function ensureDialog(){
 if(document.getElementById("devDlg"))return;
 document.body.insertAdjacentHTML("beforeend",`<dialog id="devDlg"><form class="sheet" id="devForm" method="dialog">
  <h3 id="devTitle">Gerät anlegen</h3>
  <label>Hersteller<input id="d_man" list="makers" required autocomplete="off"></label>
  <label>Modell<input id="d_model" required autocomplete="off" placeholder="z. B. Audéo Sphere I90"></label>
  <label>Bauform<select id="d_form">${FORMS.map(f=>`<option>${f}</option>`).join("")}</select></label>
  <label>Energie<select id="d_power"><option>Akku</option><option>Batterie</option></select></label>
  <label>Einkaufspreis (EK) je Gerät in €<input id="d_ek" required inputmode="decimal" placeholder="z. B. 550"></label>
  <label>VK privat je Seite – abweichend (optional)<input id="d_vk" inputmode="decimal" placeholder="leer = VK der Preiskategorie"></label>
  <div class="ppreview full" id="d_prev"></div>
  <div class="full" style="display:grid;gap:8px"><span class="lbl">Zusatzpositionen</span>
   <label class="pcheck"><input type="checkbox" id="d_rec"> Ex-Hörer wird berechnet (je Seite)</label>
   <label class="pcheck"><input type="checkbox" id="d_oto"> Otoplastik ist in der Regel erforderlich</label>
   <label>Ladegerät<select id="d_charger"></select></label></div>
  <label class="full">Besonderheiten (für Beratung &amp; Broschüre)<textarea id="d_feat" placeholder="z. B. Bluetooth-Streaming, Tinnitus-Funktion, wasserfest"></textarea></label>
  <label class="full">Interne Notiz<input id="d_notes"></label>
  <label class="pcheck full"><input type="checkbox" id="d_active" checked> Aktiv (wird in Beratung und Preisrechner angeboten)</label>
  <div class="actions"><button type="button" class="btn danger" id="d_del">Löschen</button><button type="button" class="btn" id="d_cancel">Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div>
 </form></dialog>`);
 const $=id=>document.getElementById(id);
 const prev=()=>{const ek=num($("d_ek").value),b=ek!=null?bandFor(ek):null,own=num($("d_vk").value),vk=own!=null?own:b?Number(b.vk_private):null;
  $("d_vk").placeholder=b?`leer = ${eur(Number(b.vk_private))} (Kategorie ${b.name})`:"leer = VK der Preiskategorie";
  const sib=b?st.devices.filter(x=>x.id!==st.editing?.id&&bandFor(Number(x.ek))?.id===b.id).sort((a,c)=>Number(a.ek)-Number(c.ek)):[];
  $("d_prev").innerHTML=ek==null?'<span>Nach Eingabe des EK siehst du hier Stufe und Preise.</span>':b?`<span>Erkannt: <b>${esc(stageName(b.stage))}</b> · Kategorie ${esc(b.name)} (EK ${eur(Number(b.ek_from))}${b.ek_to!=null?" – "+eur(Number(b.ek_to)):" und mehr"})</span><span>Privat <b>${eur(vk)}</b> / Seite${own!=null?" (manuell)":""} · Kasse Eigenanteil <b>${eur(share(vk))}</b> / Seite</span>${sib.length?`<span class="psib">Gleiche Kategorie im Portfolio: ${sib.map(x=>`${esc(x.manufacturer)} ${esc(x.model)} – EK ${eur(Number(x.ek))}, VK ${eur(vkFor(x))}${hasOwnVk(x)?" ✎":""}`).join(" · ")}</span>`:""}`:'<span style="color:var(--hot)">Für diesen EK gibt es keine Preiskategorie.</span>'};
 $("d_vk").addEventListener("input",prev);
 $("d_ek").addEventListener("input",prev);
 $("d_form").addEventListener("change",()=>{if(!st.editing)$("d_rec").checked=$("d_form").value.startsWith("RIC")});
 $("d_man").addEventListener("change",()=>{if(st.editing)return;const m=$("d_man").value.toLowerCase(),c=st.extras.find(x=>x.kind==="charger"&&x.name.toLowerCase().includes(m)&&m);if(c&&$("d_power").value==="Akku")$("d_charger").value=c.id});
 $("d_cancel").onclick=()=>$("devDlg").close();
 $("d_del").onclick=async()=>{const b=$("d_del");if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Wirklich löschen?";return}
  const d=st.editing;$("devDlg").close();const{error}=await H().sb.from("devices").delete().eq("id",d.id);if(error)H().toast("Löschen fehlgeschlagen");else{st.devices=st.devices.filter(x=>x.id!==d.id);H().rerender();H().toast("Gerät gelöscht")}};
 $("devForm").addEventListener("submit",async e=>{e.preventDefault();const ek=num($("d_ek").value);if(ek==null){$("d_ek").focus();return}
  const row={...(st.editing?{id:st.editing.id}:{}),manufacturer:$("d_man").value.trim(),model:$("d_model").value.trim(),form:$("d_form").value,power:$("d_power").value,ek,
   vk_override:num($("d_vk").value),receiver:$("d_rec").checked,otoplastic:$("d_oto").checked,charger_id:$("d_charger").value||null,features:$("d_feat").value.trim()||null,notes:$("d_notes").value.trim()||null,active:$("d_active").checked,updated_at:new Date().toISOString()};
  if(!row.id)row.id=crypto.randomUUID?crypto.randomUUID():String(Date.now());
  $("devDlg").close();const i=st.devices.findIndex(x=>x.id===row.id);i<0?st.devices.push(row):st.devices[i]={...st.devices[i],...row};H().rerender();
  await up("devices",row,st.editing?"Gerät gespeichert":"Gerät angelegt");});
 st.prev=prev;
}
function openDevice(d){
 ensureDialog();st.editing=d||null;const $=id=>document.getElementById(id);
 $("devTitle").textContent=d?"Gerät bearbeiten":"Gerät anlegen";
 $("d_charger").innerHTML='<option value="">kein Ladegerät</option>'+st.extras.filter(x=>x.kind==="charger").map(x=>`<option value="${esc(x.id)}">${esc(x.name)} (${eur(Number(x.price_private))})</option>`).join("");
 $("d_man").value=d?.manufacturer||"";$("d_model").value=d?.model||"";$("d_form").value=d?.form||FORMS[0];$("d_power").value=d?.power||"Akku";
 $("d_ek").value=d?String(d.ek).replace(".",","):"";$("d_vk").value=hasOwnVk(d)?String(d.vk_override).replace(".",","):"";$("d_rec").checked=d?!!d.receiver:true;$("d_oto").checked=!!d?.otoplastic;$("d_charger").value=d?.charger_id||"";
 $("d_feat").value=d?.features||"";$("d_notes").value=d?.notes||"";$("d_active").checked=d?d.active!==false:true;
 $("d_del").style.display=d?"":"none";$("d_del").textContent="Löschen";delete $("d_del").dataset.sure;
 st.prev();$("devDlg").showModal();if(!d)$("d_man").focus();
}

/* ---------- Ereignisse ---------- */
document.addEventListener("click",e=>{
 if(!H()||H().page()!=="preise")return;const el=e.target;if(el.closest("dialog"))return;
 const s=el.closest("[data-p-sub]");if(s){st.sub=s.dataset.pSub;H().rerender();return}
 const g=el.closest("[data-p-stage]");if(g){st.stage=st.stage===g.dataset.pStage?"":g.dataset.pStage;st.sub="geraete";H().rerender();return}
 if(el.closest("[data-p-new]")){openDevice();return}
 const da=el.closest("[data-db-add]");if(da){addToPortfolio([da.dataset.dbAdd]);return}
 if(el.closest("[data-db-addsel]")){addToPortfolio([...st.catSel]);return}
 if(el.closest("[data-db-delsel]")){deleteFromCatalog([...st.catSel]);return}
 if(el.closest("[data-db-clear]")){st.catSel.clear();H().rerender();return}
 if(el.closest("[data-db-more]")){st.catLimit+=150;H().rerender();return}
 const na=el.closest("[data-n-add]");if(na){const id=na.dataset.nAdd;st.plus={...st.plus,[id]:[...curPlus(id),""]};H().rerender();setTimeout(()=>{const ins=document.querySelectorAll(`[data-n-stage="${id}"]`);ins[ins.length-1]?.focus()},30);return}
 const nd=el.closest("[data-n-del]");if(nd){const id=nd.dataset.nDel,l=[...curPlus(id)];l.splice(Number(nd.dataset.nI),1);savePlus(id,l.filter(Boolean).length?l.filter(Boolean):[]);return}
 const nr=el.closest("[data-n-reset]");if(nr){H().ask("Standard wiederherstellen?",`Die eigenen Punkte für ${STAGES.find(s=>s.id===nr.dataset.nReset).name} werden durch die Standardtexte ersetzt.`,()=>savePlus(nr.dataset.nReset,[]));return}
 const c=el.closest("[data-p-calc]");if(c){const k=c.dataset.pCalc;st.calc[k]=k==="ins"?c.dataset.v:Number(c.dataset.v);H().rerender();return}
 const d=el.closest("[data-p-dev]");if(d){const dev=st.devices.find(x=>x.id===d.dataset.pDev);if(dev){st.calc.device=dev.id;openDevice(dev)}}
});
document.addEventListener("input",e=>{if(e.target.id==="p_q"){st.q=e.target.value;H().rerender()}if(e.target.id==="p_cq"){st.catQ=e.target.value;st.catLimit=150;H().rerender()}});
document.addEventListener("change",async e=>{
 const t=e.target;if(!H()||H().page()!=="preise")return;
 if(t.id==="p_calcdev"){st.calc.device=t.value;H().rerender();return}
 if(t.id==="p_file"){const f=t.files&&t.files[0];t.value="";if(f)startImport(f);return}
 if(t.id==="p_cman"){st.catMan=t.value;st.catLimit=150;H().rerender();return}
 if(t.id==="p_ccat"){st.catCat=t.value;st.catLimit=150;H().rerender();return}
 if(t.dataset.dbVk){const c=st.catalog.find(x=>x.id===t.dataset.dbVk);if(!c)return;const v=t.value.trim()===""?null:num(t.value);if(t.value.trim()!==""&&v==null){H().toast("Bitte einen Betrag eingeben, z. B. 89 oder 89,50");return}
  const{error}=await H().sb.from("device_catalog").update({vk:v}).eq("id",c.id);
  if(error){H().toast(/vk/.test(error.message||"")?"Freier VK braucht noch sql/010 in Supabase":"Nicht gespeichert: "+error.message);return}
  c.vk=v;H().toast(v==null?"VK entfernt":`VK ${eur(v)} gespeichert`);return}
 if(t.dataset.dbSel){t.checked?st.catSel.add(t.dataset.dbSel):st.catSel.delete(t.dataset.dbSel);H().rerender();return}
 if(t.dataset.dbAll!==undefined){filteredCat().slice(0,st.catLimit).forEach(c=>t.checked?st.catSel.add(c.id):st.catSel.delete(c.id));H().rerender();return}
 if(t.dataset.nStage){const id=t.dataset.nStage,l=[...curPlus(id)];l[Number(t.dataset.nI)]=t.value.trim();await savePlus(id,l.filter(Boolean));return}
 if(t.dataset.pGkv!==undefined){const v=num(t.value);if(v==null)return H().toast("Bitte eine Zahl eingeben");st.gkv=v;await up("settings",{key:"gkv_share_per_side",value:v},"Kassenanteil gespeichert");H().rerender();return}
 const isB=t.dataset.pBand,isX=t.dataset.pExtra;if(!isB&&!isX)return;
 const f=t.dataset.f,list=isB?st.bands:st.extras,row=list.find(x=>x.id===(isB||isX));if(!row)return;
 let v=t.value;if(["ek_from","ek_to","vk_private","price_private","price_gkv"].includes(f)){v=f==="ek_to"&&v.trim()===""?null:num(v);if(v==null&&f!=="ek_to")return H().toast("Bitte eine Zahl eingeben")}
 row[f]=v;await up(isB?"price_bands":"extras",{...row},"Gespeichert");H().rerender();
});

window.HD_PREISE={render,load,quote,bandFor,vkFor,stageFrom,STAGES,state:st,stagePlus:id=>Array.isArray(st.plus[id])&&st.plus[id].length?st.plus[id]:null,count:()=>st.devices.filter(d=>d.active).length};
})();
