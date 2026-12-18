/* Hörakustik Daugsch · Portal – Start & Aufgaben
   Daten: Supabase (Postgres + Live-Sync). */
(() => {
const VERSION="1.25.0 · Seitenleiste";
const CATS=[["Kunden",["Rückruf","Anpassung","Reservierung"]],["Werkstatt",["Aufarbeitung","Reparatur","Otoplastik"]],["Einkauf & Lager",["Bestellung","Zubehör","Lagerausbuchung","Rücksendung Hersteller"]],["Verwaltung",["Krankenkasse","Buchhaltung","Marketing","Sonstiges"]]];
const GROUP_OF={};CATS.forEach(([g,cs])=>cs.forEach(c=>GROUP_OF[c]=g));
const TILE={"Kunden":"t-kunden","Werkstatt":"t-werkstatt","Einkauf & Lager":"t-lager","Verwaltung":"t-verwaltung"};
const IC={
 phone:'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
 wrench:'<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
 box:'<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
 doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
 check:'<path d="M20 6 9 17l-5-5"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
 chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
 euro:'<path d="M17 6.5A6.5 6.5 0 1 0 17 17.5M4 10h9M4 14h9"/>',
 cal:'<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 arrow:'<path d="M5 12h14M13 6l6 6-6 6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 flask:'<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/>'};
const ICON_OF={"Rückruf":"phone","Anpassung":"user","Reservierung":"user","Aufarbeitung":"wrench","Reparatur":"wrench","Otoplastik":"wrench","Bestellung":"box","Zubehör":"box","Lagerausbuchung":"box","Rücksendung Hersteller":"box"};
const svg=(n,s="")=>`<svg class="i" viewBox="0 0 24 24"${s}>${IC[n]}</svg>`;
const PRIO={hoch:0,normal:1,niedrig:2};
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ls={get(k,d){try{const v=localStorage.getItem("hd_"+k);return v==null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem("hd_"+k,JSON.stringify(v))}catch{}}};
const pad=n=>String(n).padStart(2,"0");
const iso=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const addDays=(n,base=new Date())=>{const d=new Date(base);d.setDate(d.getDate()+n);return iso(d)};
const fmtDate=s=>{if(!s)return"";const[y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d).toLocaleDateString("de-DE",{weekday:"short",day:"numeric",month:"short"})};
const relDate=s=>{const T=iso(new Date());if(!s)return"";if(s===T)return"Heute";if(s===addDays(1))return"Morgen";if(s===addDays(-1))return"seit gestern";if(s<T)return"seit "+fmtDate(s);return fmtDate(s)};
const uid=()=>(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,10));
const show=v=>["setupView","loginView","pwView","nameView","appView"].forEach(x=>$(x).classList.toggle("hidden",x!==v));

let sb=null,me=null,tasks=[],team=[],page=location.hash==="#chat"?"chat":ls.get("page","start"),tab="tag",person=ls.get("person","alle"),cat=ls.get("cat",""),q="",editing=null,loaded=false,live=false,channel=null,timer=null;
$("ver").textContent=VERSION;
/* ---------- Volltextsuche: Reihenfolge egal, Leerzeichen/Sonderzeichen egal, kleine Tippfehler erlaubt ---------- */
const sNorm=t=>String(t??"").toLowerCase().replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/ß/g,"ss")
 .normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/([a-z])(?=\d)|(\d)(?=[a-z])/g,"$1$2 ").replace(/[^a-z0-9]+/g," ").trim();
function sDist(a,b,max){ // Tippfehler-Abstand (vertauschte Buchstaben zählen als einer)
 if(Math.abs(a.length-b.length)>max)return max+1;
 let p2=null,p=Array.from({length:b.length+1},(_,j)=>j);
 for(let i=1;i<=a.length;i++){const c=[i];let lo=i;
  for(let j=1;j<=b.length;j++){let v=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));
   if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,p2[j-2]+1);c[j]=v;if(v<lo)lo=v}
  if(lo>max)return max+1;p2=p;p=c}
 return p[b.length];
}
const sCache=new Map();
function sPrep(hay){let r=sCache.get(hay);if(r)return r;const n=sNorm(hay);r={n,c:n.replace(/ /g,""),w:n.split(" ").filter(Boolean)};if(sCache.size>5000)sCache.clear();sCache.set(hay,r);return r}
// Fachbegriffe deutsch ↔ Herstellerschreibweise
const SYN=[["ladegeraet","charger","ladestation","ladeschale"],["hoerer","receiver","exhoerer"],["fernbedienung","remote"],["ido","ite","itc","cic","iic","im ohr"],["hdo","bte","hinter dem ohr"],["ric","rite","rie","exhoerer"],["akku","li","charge","rechargeable"],["mikrofon","mic","microphone"],["fernseher","tv"],["otoplastik","schale","dome"]];
function tokOk(H,t){
 if((" "+H.n).includes(" "+t))return 6;
 if(t.length>1&&(H.n.includes(t)||H.c.includes(t)))return 3;
 const max=t.length>=7?2:t.length>=4?1:0;
 if(max&&H.w.some(w=>sDist(t,w.slice(0,t.length),max)<=max||sDist(t,w,max)<=max))return 1;
 return 0;
}
function scoreIn(H,qn,raw){
 let score=0;const qc=qn.replace(/ /g,"");if(qc.length>1&&H.c.includes(qc))score+=20;
 raw.forEach(w=>{if(w.length>1&&H.c.includes(w))score+=8}); // „l90“, „7ix“ zusammenhängend gefunden
 for(const t of qn.split(" ")){
  let v=tokOk(H,t);
  if(!v){const g=SYN.find(g=>g.some(x=>x===t||(t.length>=4&&x.startsWith(t))));if(g)v=Math.max(0,...g.map(x=>{const r=x.split(" ").map(y=>tokOk(H,y));return Math.min(...r)>1?Math.min(...r)-1:0}))}
  if(!v){if(t.length===1&&score)continue;return 0}  // einzelne Buchstaben/Ziffern dürfen fehlen, wenn der Rest zusammenhängend passt
  score+=v;
 }
 return score;
}
// 0 = kein Treffer, sonst Relevanz (höher = besser). hay = Hauptfelder (Name …), extra = Nebenfelder (Hinweis …) mit weniger Gewicht
function searchScore(hay,query,extra){
 const qn=sNorm(query).replace(/\bim ohr\b/g,"ido").replace(/\bhinter dem ohr\b/g,"hdo").replace(/\bex hoerer\b/g,"exhoerer");if(!qn)return 1;
 const raw=String(query).toLowerCase().split(/[\s,;/]+/).map(w=>sNorm(w).replace(/ /g,"")).filter(Boolean);
 const join=h=>Array.isArray(h)?h.filter(x=>x!=null&&x!=="").join(" "):h;
 const a=scoreIn(sPrep(join(hay)),qn,raw);if(a)return a+5;
 if(extra){const b=scoreIn(sPrep(join(hay)+" "+join(extra)),qn,raw);if(b)return Math.max(1,Math.round(b/4))}
 return 0;
}
window.HD={searchScore:(h,q,x)=>searchScore(h,q,x),searchNorm:t=>sNorm(t),get tasks(){return tasks},akAttach:(i,d,f)=>akAttach(i,d,f),cats:CATS,iso:d=>iso(d),uid:()=>uid(),newTask:p=>openForm(null,p),saveTask:(t,b)=>save(t,b),esc:s=>esc(s),svg:(n,x)=>svg(n,x),toast:(m,u)=>toast(m,u),rerender:()=>render(),page:()=>page,get sb(){return sb},get me(){return me},team:()=>team,go:t=>go(t),ask:(title,text,ok="Löschen",info=false)=>new Promise(res=>{const d=$("askDlg");$("askTitle").textContent=title;$("askText").textContent=text||"";$("askYes").textContent=ok;$("askNo").style.display=info?"none":"";$("askYes").className="btn "+(info||!/lösch|entfern/i.test(ok)?"primary":"danger");d.returnValue="";d.onclose=()=>res(d.returnValue==="yes");d.showModal();setTimeout(()=>$("askNo").focus(),30)}),
 setTab:t=>{if(t==="labor"){go("labor");return}tab=t;render()},laborActive:()=>page==="labor"};

/* ---------- Datenbank <-> App ---------- */
const fromRow=r=>({id:r.id,title:r.title,category:r.category,assignee:r.assignee||"",due:r.due||"",priority:r.priority,status:r.status,prevStatus:r.prev_status||null,
 customer:r.customer||"",phone:r.phone||"",manufacturer:r.manufacturer||"",model:r.model||"",notes:r.notes||"",
 createdAt:r.created_at?Date.parse(r.created_at):0,doneAt:r.done_at?Date.parse(r.done_at):null,labOrderId:r.lab_order_id||null,consultationId:r.consultation_id||null,akuwinId:r.akuwin_id||null});
const toRow=t=>({id:t.id,title:t.title,category:t.category||"Sonstiges",assignee:t.assignee||null,due:t.due||null,priority:t.priority||"normal",status:t.status||"offen",
 prev_status:t.prevStatus||null,customer:t.customer||null,phone:t.phone||null,manufacturer:t.manufacturer||null,model:t.model||null,notes:t.notes||null,
 created_at:new Date(t.createdAt||Date.now()).toISOString(),updated_at:new Date().toISOString(),done_at:t.doneAt?new Date(t.doneAt).toISOString():null,...(t.labOrderId?{lab_order_id:t.labOrderId}:{}),...(t.consultationId?{consultation_id:t.consultationId}:{}),...(t.akuwinId?{akuwin_id:t.akuwinId}:{})});
const putLocal=t=>{const i=tasks.findIndex(x=>x.id===t.id);i<0?tasks.push(t):tasks[i]=t};
const cache=()=>ls.set("cache",{tasks,team,at:Date.now()});

async function save(t,before){
 putLocal(t);render();
 let{error}=await sb.from("tasks").upsert(toRow(t));
 if(error&&/lab_order_id|consultation_id|akuwin_id/.test(error.message||"")){const r=toRow(t);delete r.lab_order_id;delete r.consultation_id;delete r.akuwin_id;({error}=await sb.from("tasks").upsert(r))}
 if(error){before?putLocal(before):(tasks=tasks.filter(x=>x.id!==t.id));render();toast("Nicht gespeichert – keine Verbindung?");return false}
 cache();return true;
}
async function removeTask(t){
 tasks=tasks.filter(x=>x.id!==t.id);render();
 const{error}=await sb.from("tasks").delete().eq("id",t.id);
 if(error){putLocal(t);render();toast("Löschen fehlgeschlagen");return false}
 cache();return true;
}
async function loadAll(){
 const [o,d,p]=await Promise.all([
  sb.from("tasks").select("*").neq("status","erledigt"),
  sb.from("tasks").select("*").eq("status","erledigt").order("done_at",{ascending:false}).limit(200),
  sb.from("profiles").select("id,name").order("created_at")]);
 if(o.error||d.error||p.error){setSync(false,"keine Verbindung");return}
 tasks=[...o.data,...d.data].map(fromRow);team=p.data;loaded=true;cache();render();
}
function subscribe(){
 if(channel)sb.removeChannel(channel);
 channel=sb.channel("hd-live")
  .on("postgres_changes",{event:"*",schema:"public",table:"tasks"},p=>{
    if(p.eventType==="DELETE")tasks=tasks.filter(t=>t.id!==(p.old&&p.old.id));else putLocal(fromRow(p.new));
    cache();render()})
  .on("postgres_changes",{event:"*",schema:"public",table:"profiles"},()=>{
    sb.from("profiles").select("id,name").order("created_at").then(({data})=>{if(data){team=data;cache();render()}})})
  .subscribe(s=>{if(s==="SUBSCRIBED")setSync(true,"live synchron");else if(s==="CHANNEL_ERROR"||s==="TIMED_OUT"||s==="CLOSED")setSync(false,"Sync unterbrochen")});
}
function setSync(ok,txt){live=ok;$("sync").classList.toggle("off",!ok);$("syncTxt").textContent=txt}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&me){loadAll();if(!live)subscribe()}});
window.addEventListener("online",()=>{if(me){loadAll();subscribe()}});
window.addEventListener("offline",()=>{setSync(false,"offline");render()});

/* ---------- Helfer ---------- */
function match(t,withQ=true){
 if(person!=="alle"&&(t.assignee||"")!==person)return false;
 if(cat&&t.category!==cat&&GROUP_OF[t.category]!==cat)return false;
 if(withQ&&q){if(!searchScore([t.title,t.customer,t.akuwinId?"kd "+t.akuwinId:"",t.phone,t.manufacturer,t.model,t.category],q,[t.notes]))return false}
 return true;
}
const sortT=(a,b)=>(PRIO[a.priority]??1)-(PRIO[b.priority]??1)||(a.due||"9").localeCompare(b.due||"9")||(a.createdAt||0)-(b.createdAt||0);
const urgency=(a,b)=>(a.due||"9").localeCompare(b.due||"9")||(PRIO[a.priority]??1)-(PRIO[b.priority]??1);
const nameOf=id=>team.find(x=>x.id===id)?.name||"";
const firstName=id=>nameOf(id).split(/\s+/)[0]||"";
const initials=id=>nameOf(id).split(/\s+/).filter(Boolean).map(w=>w[0]).join("").slice(0,2).toUpperCase();
const greeting=()=>{const h=new Date().getHours();return h<11?"Guten Morgen":h<18?"Guten Tag":"Guten Abend"};
const isToday=ms=>ms&&iso(new Date(ms))===iso(new Date());

function stats(){
 const T=iso(new Date()),open=tasks.filter(t=>t.status!=="erledigt"&&match(t,false));
 const od=open.filter(t=>t.due&&t.due<T),td=open.filter(t=>t.due===T),wait=open.filter(t=>t.status==="wartet");
 const doneToday=tasks.filter(t=>t.status==="erledigt"&&isToday(t.doneAt)&&match(t,false)).length;
 return{open,od,td,wait,doneToday,ringTotal:doneToday+od.length+td.length};
}
function hero(){
 const s=stats(),now=new Date(),who=person==="alle"?firstName(me.id):person===me.id?firstName(me.id):firstName(person);
 const forOther=person!=="alle"&&person!==me.id;
 const todo=s.od.length+s.td.length;
 const line=todo===0?(s.open.length?"Für heute ist alles erledigt. Stark!":"Keine offenen Aufgaben."):
  `Heute ${todo===1?"steht 1 Aufgabe":"stehen "+todo+" Aufgaben"} an${s.od.length?` – ${s.od.length===1?"eine davon ist":s.od.length+" davon sind"} überfällig`:""}.`;
 const pct=s.ringTotal?s.doneToday/s.ringTotal:0,C=2*Math.PI*50;
 return `<div class="hero">
  <div class="txt"><span class="date">${now.toLocaleDateString("de-DE",{weekday:"long",day:"numeric",month:"long"})}</span>
   <h1>${forOther?"Aufgaben von "+esc(who):esc(greeting())+(who?", "+esc(who):"")}</h1><p>${line}</p></div>
  <div class="kpis">
   <button class="kpi ${s.od.length?"hot":""}" data-go="aufgaben"><strong>${s.od.length}</strong><span>Überfällig</span></button>
   <button class="kpi" data-go="aufgaben"><strong>${s.td.length}</strong><span>Heute</span></button>
   <button class="kpi" data-go="aufgaben"><strong>${s.wait.length}</strong><span>Wartet</span></button>
  </div>
  <div class="ring" role="img" aria-label="${s.doneToday} von ${s.ringTotal} heute erledigt"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="#E3EBE8" stroke-width="12"/>${pct>0?`<circle cx="60" cy="60" r="50" fill="none" stroke="#276955" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(pct*C).toFixed(1)} ${C.toFixed(1)}"/>`:""}</svg>
   <div><b>${s.doneToday}/${s.ringTotal}</b><small>heute erledigt</small></div></div>
 </div>`;
}
function peopleRow(){
 const T=iso(new Date()),open=tasks.filter(t=>t.status!=="erledigt");
 return `<div class="people" role="group" aria-label="Aufgaben von">${[["alle","Alle"],...team.map(m=>[m.id,m.name])].map(([id,n])=>{
  const own=open.filter(t=>id==="alle"||t.assignee===id),late=own.filter(t=>t.due&&t.due<T).length;
  return `<button class="pbtn" data-person="${esc(id)}" aria-pressed="${person===id}"><i class="av">${id==="alle"?"★":esc(initials(id))}</i><span><b>${esc(n)}${id===me.id?" (ich)":""}</b><small>${own.length} offen${late?` · <em>${late} überfällig</em>`:""}</small></span></button>`}).join("")}</div>`;
}
function card(t){
 const T=iso(new Date()),late=t.due&&t.due<T&&t.status!=="erledigt",g=GROUP_OF[t.category]||"Verwaltung";
 const tile=late||t.priority==="hoch"&&t.status!=="erledigt"?"t-hot":TILE[g];
 const ic=ICON_OF[t.category]||(g==="Verwaltung"?"doc":"user");
 const st=t.status==="wartet"?'<span class="tag wait">Wartet</span>':t.status==="arbeit"?'<span class="tag work">In Arbeit</span>':"";
 const device=[t.manufacturer,t.model].filter(Boolean).join(" ");
 const tel=t.phone?`<a href="tel:${esc(t.phone.replace(/[^\d+]/g,""))}" data-stop>${esc(t.phone)}</a>`:"";
 const dl=t.status==="erledigt"&&t.doneAt?"erledigt "+new Date(t.doneAt).toLocaleDateString("de-DE",{day:"numeric",month:"short"}):relDate(t.due);
 const lo=t.labOrderId&&window.HD_LABOR?window.HD_LABOR.state.orders.find(o=>o.id===t.labOrderId):null;
 const labTag=lo?`<span class="tag lab">Labor: ${esc(lo.delivered_at?"übergeben":(window.HD_LABOR.COLS.find(c=>c.stages.includes(lo.stage))||{}).t||"")}</span>`:"";
 const av=t.assignee&&initials(t.assignee)?`<span class="who" title="${esc(nameOf(t.assignee))}">${esc(initials(t.assignee))}</span>`:"";
 return `<article class="task${t.priority==="hoch"||late?" urgent":""}${t.status==="erledigt"?" done":""}${t.id===arrived?" arrive":""}" data-id="${esc(t.id)}">
  <span class="tile ${tile}">${svg(ic)}</span>
  <div class="body"><span class="title">${esc(t.title)}</span>
   <div class="meta">${t.category&&t.category!=="Sonstiges"?`<span>${esc(t.category)}</span>`:""}${t.priority==="hoch"&&t.status!=="erledigt"?'<span class="tag hot">Dringend</span>':""}${st}${labTag}${t.customer?`<span><b>${esc(t.customer)}</b>${t.akuwinId?` <span class="kdnr">Kd. ${esc(t.akuwinId)}</span>`:""}</span>`:""}${tel}${device?`<span>${esc(device)}</span>`:""}</div>
   ${t.notes?`<div class="meta">${esc(t.notes.length>120?t.notes.slice(0,120)+"…":t.notes)}</div>`:""}
   <div class="meta mside">${dl?`<span class="${late?"late":""}" style="${late?"color:var(--hot);font-weight:700":""}">${esc(dl)}</span>`:""}${t.assignee?`<span>${esc(firstName(t.assignee))}</span>`:""}</div></div>
  <div class="side">${dl?`<span class="${late?"late":""}">${esc(dl)}</span>`:""}${av}</div>
  <button class="check" data-check aria-label="${t.status==="erledigt"?"Wieder öffnen":"Als erledigt markieren"}">${t.status==="erledigt"?svg("check",' style="width:18px;height:18px;stroke-width:3"'):""}</button>
 </article>`;
}
const sec=(title,list,cls="")=>list.length?`<section class="list ${cls}"><h3>${title} <small>${list.length}</small></h3>${list.sort(sortT).map(card).join("")}</section>`:"";
const emptyBox=txt=>`<div class="empty"><svg viewBox="0 0 120 50" width="120" height="50" aria-hidden="true"><path d="M2 25 C22 5 42 45 62 25 S102 5 118 25" fill="none" stroke="#8BAAA2" stroke-width="4" stroke-linecap="round"/><path d="M2 40 C22 20 42 60 62 40 S102 20 118 40" fill="none" stroke="#B7C6C2" stroke-width="4" stroke-linecap="round"/></svg><p>${txt}</p></div>`;

/* ---------- Seiten ---------- */
/* Startseite als Cockpit: Termine · Aufgaben · Labor, je höchstens 5 Einträge */
let ckTab=ls.get("ckTab")||"aufgaben";
function ckTask(t){
 const T=iso(new Date()),late=t.due&&t.due<T;
 const meta=[t.customer?esc(t.customer)+(t.akuwinId?` <span class="kdnr">Kd. ${esc(t.akuwinId)}</span>`:""):"",late?'<span class="late">überfällig</span>':t.due&&t.due>T?esc(relDate(t.due)):"",person==="alle"&&t.assignee?esc(firstName(t.assignee)):""].filter(Boolean).join(" · ");
 return `<article class="task ckrow${late||t.priority==="hoch"?" urgent":""}${t.id===arrived?" arrive":""}" data-id="${esc(t.id)}">
  <button class="check" data-check aria-label="Als erledigt markieren"></button>
  <span class="ckn"><b>${esc(t.title)}</b>${meta?`<small>${meta}</small>`:""}</span></article>`;
}
function startPage(){
 const s=stats(),now=new Date(),who=firstName(me.id);
 const next=s.open.slice().sort(urgency).slice(0,5),pct=s.ringTotal?Math.round(s.doneToday/s.ringTotal*100):0;
 const K=window.HD_KALENDER?window.HD_KALENDER.cockpitHtml():{n:0,html:""},kk=typeof K==="string"?{n:"",html:K}:K;
 const L=window.HD_LABOR,lopen=L?L.openCount():0;
 const col=(id,ic,cls,title,count,body,link,linkTxt)=>`<section class="ckcol${ckTab===id?" show":""}" aria-label="${title}">
   <header><span class="ckic ${cls}">${svg(ic)}</span><h2>${title}</h2><span class="ckcount">${count}</span>${id==="termine"&&window.HD_KALENDER&&window.HD_KALENDER.openNew?`<button type="button" class="ckadd" data-knew aria-label="Termin erstellen" title="Termin erstellen">${svg("plus")}</button>`:""}</header>${body}
   <button type="button" class="cklink" data-go="${link}">${linkTxt} ${svg("arrow")}</button></section>`;
 const noteAsk=window.HD_CHAT&&window.HD_CHAT.state.loaded&&!window.HD_CHAT.state.missing&&"Notification" in window&&Notification.permission==="default"&&!ls.get("noteAskHidden",false);
 return `${noteAsk?`<div class="wcperm ckperm"><span><b>Website-Chat nicht verpassen:</b> Neue Nachrichten als Hinweis am Bildschirmrand anzeigen – auch wenn das Portal im Hintergrund ist.</span><span class="ckpermbtn"><button type="button" class="btn primary" data-ck-perm>Aktivieren</button><button type="button" class="linkbtn" data-ck-permno>Später</button></span></div>`:""}<div class="ckhead"><div><span class="date">${now.toLocaleDateString("de-DE",{weekday:"long",day:"numeric",month:"long"})}</span><h1>${esc(greeting())}${who?", "+esc(who):""}</h1></div>
  <div class="ckquick"><button type="button" class="btn primary" data-ck-task>${svg("plus")}Aufgabe</button><button type="button" class="btn light" data-ck-bnew>${svg("chat")}Beratung starten</button><button type="button" class="btn light" data-ck-labnew>${svg("flask")}Laborauftrag</button></div></div>
 ${window.HD_ZEIT?window.HD_ZEIT.cockpitHtml():""}
 <div class="cktabs" role="group" aria-label="Bereich">${[["termine","Termine",kk.n],["aufgaben","Aufgaben",s.od.length+s.td.length],["labor","Labor",lopen]].map(([id,t,n])=>`<button type="button" data-ck-tab="${id}" aria-pressed="${ckTab===id}">${t}${n?` <small>${n}</small>`:""}</button>`).join("")}</div>
 <div class="cockpit">
  ${col("termine","cal","ic-t","Termine heute",kk.n,kk.html,"kalender","Zum Kalender")}
  ${col("aufgaben","check","ic-a",person==="alle"?"Aufgaben":person===me.id?"Meine Aufgaben":"Aufgaben von "+esc(firstName(person)),`${s.doneToday} / ${s.ringTotal} erledigt`,
   `<div class="ckbar" role="img" aria-label="${s.doneToday} von ${s.ringTotal} heute erledigt"><i style="width:${pct}%"></i></div>
    <div class="ckwho" role="group" aria-label="Aufgaben von">${[["alle","Alle"],...team.map(m=>[m.id,firstName(m.id)||m.name])].map(([id,n])=>`<button type="button" data-person="${esc(id)}" aria-pressed="${person===id}">${esc(n)}</button>`).join("")}</div>
    ${next.length?next.map(ckTask).join(""):`<p class="ckempty">${s.open.length?"":"Keine offenen Aufgaben."}</p>`}`,"aufgaben",s.open.length>5?`Alle ${s.open.length} Aufgaben`:"Alle Aufgaben")}
  ${col("labor","flask","ic-l","Labor",lopen?lopen+" offen":"",L?L.cockpitHtml():"","labor","Zum Labor-Board")}
 </div>`;
}
function tasksPage(){
 if(tab==="labor")tab="tag";
 const T=iso(new Date()),TM=addDays(1),now=new Date(),SUN=addDays(6-(now.getDay()+6)%7);
 const open=tasks.filter(t=>t.status!=="erledigt"),mine=open.filter(t=>match(t));
 const doneAll=tasks.filter(t=>t.status==="erledigt"&&match(t)).sort((a,b)=>(b.doneAt||0)-(a.doneAt||0));
 let h="";
 if(tab==="tag"){
  const od=mine.filter(t=>t.due&&t.due<T),td=mine.filter(t=>t.due===T);
  const rest=mine.filter(t=>!(t.due&&t.due<=T)),nw=rest.filter(t=>t.status!=="wartet");
  h=sec("Überfällig",od,"overdue")+sec("Heute",td)+sec("Morgen",nw.filter(t=>t.due===TM))+sec("Diese Woche",nw.filter(t=>t.due>TM&&t.due<=SUN))+
   sec("Später",nw.filter(t=>t.due>SUN&&t.due>TM))+sec("Ohne Datum",nw.filter(t=>!t.due))+sec("Wartet auf Rückmeldung",rest.filter(t=>t.status==="wartet"));
 }else if(tab==="alle")h=sec("Alle offenen Aufgaben",mine.slice());
 else{const d=doneAll.slice(0,150);h=d.length?`<section class="list"><h3>Verlauf – zuletzt erledigt <small>${d.length}</small></h3>${d.map(card).join("")}</section>`:""}
 if(!h)h=emptyBox(!loaded&&!tasks.length?"Aufgaben werden geladen …":tab==="erledigt"?"Noch nichts erledigt.":q||cat||person!=="alle"?"Keine Aufgaben für diesen Filter.":"Keine offenen Aufgaben. Mit „Aufgabe“ legst du die erste an.");
 const offline=!navigator.onLine?(()=>{const c=ls.get("cache",null);return `<div class="hint">Keine Internetverbindung – Stand von ${c?new Date(c.at).toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"}):"vorhin"} Uhr.</div>`})():"";
 const today=doneAll.filter(t=>isToday(t.doneAt));
 const st=stats(),left=st.od.length+st.td.length;
 const doneCol=`<aside class="donecol"><div class="dhead"><h3>Heute erledigt <small>${today.length}</small></h3>${left===0&&today.length?'<span class="yay">Tagesziel erreicht 🎉</span>':left?`<span class="dleft">noch ${left} für heute</span>`:""}</div>
  ${today.length?today.map(card).join(""):`<div class="dempty">${svg("check")}<p>Erledigte Aufgaben landen hier.<br>Einfach links abhaken.</p></div>`}
  ${doneAll.length>today.length?`<button class="linkbtn" data-tab="erledigt">Ganzer Verlauf (${doneAll.length}) ${svg("arrow")}</button>`:""}</aside>`;
 return `<div class="bar"><h2>Aufgaben</h2>
   <div class="tabs" role="group" aria-label="Ansicht"><button data-tab="tag" aria-pressed="${tab==="tag"}">Tagesübersicht</button><button data-tab="alle" aria-pressed="${tab==="alle"}">Alle offenen</button><button data-tab="erledigt" aria-pressed="${tab==="erledigt"}">Verlauf</button></div>
   <label class="search">${svg("search")}<input id="q" type="search" placeholder="Kunde, Gerät, Notiz suchen …" aria-label="Suchen" value="${esc(q)}"></label>
   <button type="button" class="btn primary taskadd" data-ck-task>${svg("plus")}Aufgabe</button></div>`+
  peopleRow()+
  `<div class="chips"><button class="chip" data-cat="" aria-pressed="${!cat}">Alle Kategorien</button>${CATS.map(([g])=>`<button class="chip" data-cat="${esc(g)}" aria-pressed="${cat===g}">${esc(g)}</button>`).join("")}<select id="catSel" aria-label="Einzelne Kategorie"><option value="">Genauer …</option>${CATS.map(([g,cs])=>`<optgroup label="${esc(g)}">${cs.map(c=>`<option ${cat===c?"selected":""}>${esc(c)}</option>`).join("")}</optgroup>`).join("")}</select></div>`+
  offline+(tab==="erledigt"?`<div>${h}</div>`:`<div class="board"><div class="opencol">${h}</div>${doneCol}</div>`);
}
function laborPage(){return window.HD_LABOR?window.HD_LABOR.render():emptyBox("Labor wird geladen …")}
function render(){
 if(!me)return;
 const p=page==="erledigt"?"aufgaben":page;
 if(person!=="alle"&&team.length&&!team.some(m=>m.id===person))person="alle";
 document.querySelectorAll("[data-go]").forEach(b=>{if(b.closest(".snav,.mobnav,.mgrid")){const g=b.dataset.go;b.setAttribute("aria-current",(g===p&&!(g==="aufgaben"&&tab==="erledigt"))||(g==="erledigt"&&p==="aufgaben"&&tab==="erledigt")?"page":"false")}});
 // Fokus und Cursor eines Text-/Suchfelds über das Neuzeichnen retten (sonst springt man nach jedem Buchstaben raus)
 const ae=document.activeElement,keep=ae&&ae.id&&$("main").contains(ae)&&(ae.tagName==="TEXTAREA"||(ae.tagName==="INPUT"&&/^(text|search|tel|email|number|)$/.test(ae.type)))?{id:ae.id,s:ae.selectionStart,e:ae.selectionEnd}:null;
 const focusId=!keep&&ae&&["q","wcReply"].includes(ae.id)?ae.id:null;
 const MORE=["beratung","labor","preise","zeit"];$("moreBtn").setAttribute("aria-current",MORE.includes(p)?"page":"false");$("moreSheet").hidden=true;$("moreBtn").setAttribute("aria-expanded","false");
 const td=iso(new Date()),tn=tasks.filter(t=>t.status!=="erledigt"&&(!t.due||t.due<=td)).length;document.querySelectorAll(".taskcnt").forEach(x=>{x.textContent=tn||"";x.hidden=!tn});
 sideUser();
 const ln=window.HD_LABOR?window.HD_LABOR.openCount():0;document.querySelectorAll(".labcnt").forEach(x=>{x.textContent=ln||"";x.hidden=!ln});
 const cn=window.HD_CHAT?window.HD_CHAT.openCount():0;document.querySelectorAll(".chatcnt").forEach(x=>{x.textContent=cn||"";x.hidden=!cn});
 $("main").innerHTML=p==="aufgaben"?tasksPage():p==="labor"?laborPage():p==="kalender"?(window.HD_KALENDER?window.HD_KALENDER.render():emptyBox("Kalender wird geladen …")):p==="preise"&&window.HD_PREISE?window.HD_PREISE.render():p==="beratung"&&window.HD_BERATUNG?window.HD_BERATUNG.render():p==="chat"?(window.HD_CHAT?window.HD_CHAT.render():emptyBox("Website-Chat wird geladen …")):p==="zeit"?(window.HD_ZEIT?window.HD_ZEIT.render():emptyBox("Zeiterfassung wird geladen …")):startPage();
 if(p==="chat"&&window.HD_CHAT)window.HD_CHAT.afterPaint();
 if(keep){const i=$(keep.id);if(i){i.focus();try{i.setSelectionRange(keep.s??i.value.length,keep.e??i.value.length)}catch(e){}}}
 else if(focusId){const i=$(focusId);if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}
 $("meLine").textContent="Angemeldet als "+(nameOf(me.id)||me.email);
}
function go(target){
 if(target==="erledigt"){page="aufgaben";tab="erledigt"}
 else{page=target;if(target==="aufgaben"&&tab==="erledigt")tab="tag"}
 ls.set("page",page);render();window.scrollTo({top:0,behavior:"smooth"});
}

/* ---------- Formular ---------- */
const segSet=(id,v)=>$(id).querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.v===v));
const segGet=id=>$(id).querySelector('[aria-pressed="true"]')?.dataset.v;
function openForm(t,pre){
 editing=t||null;
 $("formTitle").textContent=t?"Aufgabe bearbeiten":"Neue Aufgabe";
 $("f_who").innerHTML=`<option value="">– niemand –</option>`+team.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
 const d=t||{assignee:person!=="alle"?person:me.id,due:iso(new Date()),priority:"normal",status:"offen",...(pre||{})};
 $("f_title").value=d.title||"";$("f_who").value=d.assignee||"";$("f_due").value=d.due||"";
 $("f_cust").value=d.customer||"";$("f_phone").value=d.phone||"";$("f_urgent").checked=d.priority==="hoch";
 // alte Aufgaben: Notiz/Gerät bleiben sichtbar und bearbeitbar
 const old=[d.notes,[d.manufacturer,d.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
 $("f_notes").value=old;$("f_notesWrap").hidden=!old;
 akSet(d.akuwinId||null);
 $("delBtn").style.display=t?"":"none";$("delBtn").textContent="Löschen";delete $("delBtn").dataset.sure;
 $("dlg").showModal();if(!t)(d.customer?$("f_title"):$("f_cust")).focus();
}
$("form").addEventListener("submit",async e=>{
 e.preventDefault();
 const title=$("f_title").value.trim();if(!title){$("f_title").focus();return}
 const prev=editing||{},was=editing?{...editing}:null,status=prev.status||"offen";
 const prio=$("f_urgent").checked?"hoch":(prev.priority==="hoch"||!prev.priority?"normal":prev.priority);
 const t={...prev,id:prev.id||uid(),title,category:prev.category||"Sonstiges",assignee:$("f_who").value,due:$("f_due").value,priority:prio,status,
  customer:$("f_cust").value.trim(),phone:$("f_phone").value.trim(),akuwinId:akCur||null,
  notes:$("f_notesWrap").hidden?(prev.notes||""):$("f_notes").value.trim(),manufacturer:$("f_notesWrap").hidden?prev.manufacturer:"",model:$("f_notesWrap").hidden?prev.model:"",
  createdAt:prev.createdAt||Date.now(),doneAt:status==="erledigt"?(prev.doneAt||Date.now()):null};
 $("dlg").close();
 if(await save(t,was))toast(was?"Gespeichert":"Aufgabe angelegt");
});
$("cancelBtn").onclick=()=>$("dlg").close();
$("dueQuick").onclick=e=>{const b=e.target.closest("button");if(b)$("f_due").value=addDays(+b.dataset.d)};
$("delBtn").onclick=async()=>{const b=$("delBtn");if(!b.dataset.sure){b.dataset.sure=1;b.textContent="Wirklich löschen?";return}
 const t={...editing};$("dlg").close();if(await removeTask(t))toast("Aufgabe gelöscht",()=>save(t))};

let tt;function toast(msg,undo){$("toastMsg").textContent=msg;$("toastUndo").style.display=undo?"":"none";$("toastUndo").onclick=()=>{undo&&undo();$("toast").style.display="none"};
 $("toast").style.display="flex";clearTimeout(tt);tt=setTimeout(()=>$("toast").style.display="none",undo?6000:2200)}

/* ---------- AkuWin-Kundensuche (gemeinsam für Aufgabe und Laborauftrag) ---------- */
async function akClients(q){
 const r=await sb.functions.invoke("akuwin",{body:{action:"clients",q}});
 if(r.error){let m=String(r.error.message||r.error);try{m=(await r.error.context.json()).error||m}catch{}throw new Error(m)}
 return r.data.clients||[];
}
const akName=c=>[c.first,c.last].filter(Boolean).join(" ");
/* Hängt die Suche an ein Eingabefeld: Vorschläge ab 2 Zeichen, Klick übernimmt den Kunden */
function akAttach(input,drop,onPick){
 let tm=null,seq=0;
 const hide=()=>{drop.hidden=true;drop.innerHTML=""};
 input.addEventListener("input",()=>{const q=input.value.trim();clearTimeout(tm);if(input.dataset.akLock===q)return;if(q.length<2){hide();return}
  tm=setTimeout(async()=>{const my=++seq;drop.hidden=false;drop.innerHTML="<p>Suche in AkuWin …</p>";
   try{const list=await akClients(q);if(my!==seq)return;
    drop.innerHTML=list.length?list.slice(0,12).map((c,i)=>`<button type="button" data-i="${i}"><b>${esc(c.last)}, ${esc(c.first)}</b><small>Kd. ${esc(c.id)}${c.birthday?" · geb. "+new Date(c.birthday+"T12:00").toLocaleDateString("de-DE"):""}${c.city?" · "+esc(c.city):""}</small></button>`).join(""):"<p>Kein Kunde in AkuWin gefunden – Name bleibt als Freitext.</p>";
    drop.onclick=e=>{const b=e.target.closest("button[data-i]");if(!b)return;const c=list[Number(b.dataset.i)];input.dataset.akLock=akName(c);input.value=akName(c);hide();onPick(c)};
   }catch(err){if(my===seq)drop.innerHTML=`<p>AkuWin nicht erreichbar: ${esc(err.message)}</p>`}},350)});
 input.addEventListener("keydown",e=>{if(e.key==="Escape"&&!drop.hidden){e.preventDefault();e.stopPropagation();hide()}});
 input.addEventListener("blur",()=>setTimeout(hide,200));
}
let akCur=null;
function akSet(id){akCur=id||null;const el=$("f_akid");el.hidden=!akCur;el.innerHTML=akCur?`AkuWin Kd. ${esc(akCur)} <button type="button" aria-label="Verknüpfung lösen">×</button>`:"";$("f_cust").dataset.akLock=akCur?$("f_cust").value.trim():""}
$("f_akid").addEventListener("click",e=>{if(e.target.closest("button"))akSet(null)});
akAttach($("f_cust"),$("f_custDrop"),c=>{akSet(c.id);if(c.phone&&!$("f_phone").value.trim())$("f_phone").value=c.phone;$("f_title").focus()});
$("f_cust").addEventListener("input",()=>{if(akCur&&$("f_cust").value.trim()!==$("f_cust").dataset.akLock)akSet(null)});

/* ---------- Animation & Konfetti ---------- */
let arrived=null,arrT;
const reduced=()=>window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
function confetti(undo){
 if(reduced()){toast("Alles für heute erledigt – stark! 🎉",undo);return}
 const c=document.createElement("canvas");c.className="confetti";document.body.appendChild(c);
 const x=c.getContext("2d"),dpr=window.devicePixelRatio||1,W=innerWidth,H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.scale(dpr,dpr);
 const COL=["#276955","#1B493B","#8BAAA2","#E9C46A","#F4A261","#E5989B","#B7C6C2","#ffffff"];
 const P=[];for(let i=0;i<220;i++){const left=i%2===0;P.push({x:left?-10:W+10,y:H*(.55+Math.random()*.3),vx:(left?1:-1)*(6+Math.random()*9),vy:-(10+Math.random()*12),r:4+Math.random()*6,rot:Math.random()*6,vr:(Math.random()-.5)*.4,c:COL[i%COL.length],s:Math.random()<.5})}
 for(let i=0;i<90;i++)P.push({x:Math.random()*W,y:-20-Math.random()*H*.5,vx:(Math.random()-.5)*2,vy:2+Math.random()*3,r:4+Math.random()*5,rot:Math.random()*6,vr:(Math.random()-.5)*.3,c:COL[i%COL.length],s:Math.random()<.5});
 const t0=performance.now();
 (function f(now){const el=now-t0;x.clearRect(0,0,W,H);x.globalAlpha=el>2600?Math.max(0,1-(el-2600)/900):1;
  for(const p of P){p.vy+=.32;p.vx*=.985;p.x+=p.vx;p.y+=p.vy;p.rot+=p.vr;x.save();x.translate(p.x,p.y);x.rotate(p.rot);x.fillStyle=p.c;
   if(p.s)x.fillRect(-p.r/2,-p.r/4,p.r,p.r/2);else{x.beginPath();x.arc(0,0,p.r/2.4,0,7);x.fill()}x.restore()}
  if(el<3500)requestAnimationFrame(f);else c.remove()})(t0);
 toast("Alles für heute erledigt – stark! 🎉",undo);
}

/* ---------- Klicks ---------- */
document.addEventListener("click",e=>{
 const el=e.target;if(!me||el.closest("[data-stop]")||el.closest("dialog"))return;
 const g=el.closest("[data-go]");if(g){e.preventDefault();go(g.dataset.go);return}
 const tb=el.closest("[data-tab]");if(tb){tab=tb.dataset.tab;render();return}
 if(el.closest("[data-ck-perm]")){window.HD_CHAT&&window.HD_CHAT.askPermission();return}
 if(el.closest("[data-ck-permno]")){ls.set("noteAskHidden",true);render();return}
 const ckt=el.closest("[data-ck-tab]");if(ckt){ckTab=ckt.dataset.ckTab;ls.set("ckTab",ckTab);render();return}
 if(el.closest("[data-ck-task]")){openForm(null,person!=="alle"?{assignee:person}:{});return}
 if(el.closest("[data-ck-bnew]")){window.HD_BERATUNG&&window.HD_BERATUNG.startWith("");return}
 if(el.closest("[data-ck-labnew]")){go("labor");setTimeout(()=>window.HD_LABOR&&window.HD_LABOR.openForm(),60);return}
 const ckl=el.closest("[data-ck-lab]");if(ckl){window.HD_LABOR&&window.HD_LABOR.openDetail(ckl.dataset.ckLab);return}
 const p=el.closest("[data-person]");if(p){person=p.dataset.person;ls.set("person",person);render();return}
 const c=el.closest("[data-cat]");if(c){cat=c.dataset.cat;ls.set("cat",cat);render();return}
 const o=el.closest("[data-open]");if(o){const t=tasks.find(x=>x.id===o.dataset.open);if(t)openTask(t);return}
 const art=el.closest(".task");if(!art)return;
 const t=tasks.find(x=>x.id===art.dataset.id);if(!t)return;
 if(el.closest("[data-check]")){
  const before={...t},done=t.status!=="erledigt";
  const nt={...t,status:done?"erledigt":(t.prevStatus||"offen"),prevStatus:done?t.status:null,doneAt:done?Date.now():null};
  const T=iso(new Date()),wasToday=done&&t.due&&t.due<=T,s0=stats();
  const commit=()=>{arrived=t.id;clearTimeout(arrT);arrT=setTimeout(()=>{arrived=null},1200);
   save(nt,before).then(ok=>{if(!ok)return;toast(done?"Erledigt":"Wieder geöffnet",()=>save(before,nt));
    if(wasToday&&s0.od.length+s0.td.length>0){const s1=stats();if(s1.od.length+s1.td.length===0)confetti(()=>save(before,nt))}})};
  if(reduced()){commit();return}
  art.classList.add(done?"leaving":"leaving back");art.style.height=art.offsetHeight+"px";
  requestAnimationFrame(()=>art.classList.add("go"));setTimeout(commit,380);return}
 openTask(t);
});
/* Labor-Eingangsmeldung öffnet direkt den Auftrag in der Labormaske */
function openTask(t){
 const L=window.HD_LABOR;
 if(t.labOrderId&&L&&L.state.orders.some(o=>o.id===t.labOrderId)){go("labor");setTimeout(()=>L.openDetail(t.labOrderId),60);return}
 openForm(t);
}
document.addEventListener("change",e=>{if(e.target.id==="catSel"){cat=e.target.value;ls.set("cat",cat);render()}});
document.addEventListener("input",e=>{if(e.target.id==="q"){q=e.target.value.trim().toLowerCase();render()}});

/* ---------- Team ---------- */
function openTeam(){$("teamList").innerHTML=team.map(m=>`<li>${esc(m.name)}${m.id===me.id?" (ich)":""}</li>`).join("")||"<li>Noch niemand.</li>";$("t_name").value=nameOf(me.id);$("teamDlg").showModal()}
$("teamBtn").onclick=openTeam;$("mobTeam").onclick=openTeam;

/* ---------- Seitenleiste & globale Suche ---------- */
function sideUser(){
 const n=nameOf(me.id)||me.email||"";
 $("userName").textContent=n;$("avatar").textContent=n.split(/[\s@.]+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("");
 const z=window.HD_ZEIT&&window.HD_ZEIT.sideHtml?window.HD_ZEIT.sideHtml():"";
 if($("sideStamp").innerHTML!==z)$("sideStamp").innerHTML=z;
}
let gSel=0,gHits=[];
function gSearch(qs){
 const hits=[],P=window.HD_PREISE,L=window.HD_LABOR;
 tasks.forEach(t=>{const v=searchScore([t.title,t.customer,t.phone,t.akuwinId?"kd "+t.akuwinId:""],qs,[t.notes]);if(v)hits.push({v:v+(t.status==="erledigt"?0:2),t:"Aufgabe",l:t.title,sub:[t.customer,t.status==="erledigt"?"erledigt":""].filter(Boolean).join(" · "),go:()=>openTask(t)})});
 if(L)L.state.orders.forEach(o=>{const v=searchScore([o.customer,o.phone,o.akuwin_id?"kd "+o.akuwin_id:""],qs,[o.notes]);if(v)hits.push({v,t:"Labor",l:o.customer||"Laborauftrag",sub:((L.STEPS[o.stage]||{}).t||"Laborauftrag")+(o.delivered_at?" · abgeholt":""),go:()=>{go("labor");setTimeout(()=>L.openDetail(o.id),60)}})});
 if(P){
  P.state.devices.forEach(d=>{const v=searchScore([d.manufacturer,d.model,d.form],qs);if(v)hits.push({v:v+1,t:"Portfolio",l:[d.manufacturer,d.model].filter(Boolean).join(" "),sub:d.form||"",go:()=>{P.state.sub="geraete";P.state.q=d.model||"";go("preise")}})});
  P.state.catalog.forEach(c=>{const v=searchScore([c.manufacturer,c.model,c.category,c.form,c.article_no],qs,[c.note]);if(v)hits.push({v,t:"Gerät",l:[c.manufacturer,c.model].filter(Boolean).join(" "),sub:[c.category,c.article_no].filter(Boolean).join(" · "),go:()=>{P.state.sub="db";P.state.catQ=c.model||"";P.state.catCat="";P.state.catMan="";go("preise")}})});
 }
 return hits.sort((a,b)=>b.v-a.v).slice(0,9);
}
function gPaint(){
 const r=$("gres"),qs=$("gq").value.trim();
 if(!qs){r.hidden=true;return}
 gHits=gSearch(qs);gSel=Math.min(gSel,Math.max(0,gHits.length-1));
 r.innerHTML=gHits.length?gHits.map((h,i)=>`<button type="button" data-gi="${i}" aria-selected="${i===gSel}"><span class="gt">${esc(h.t)}</span><span><b>${esc(h.l)}</b>${h.sub?`<small>${esc(h.sub)}</small>`:""}</span></button>`).join(""):`<div class="gnone">Nichts gefunden.</div>`;
 r.hidden=false;
}
function gPick(i){const h=gHits[i];if(!h)return;$("gq").value="";$("gres").hidden=true;$("gq").blur();h.go()}
$("gq").addEventListener("input",()=>{gSel=0;gPaint()});
$("gq").addEventListener("focus",()=>{const P=window.HD_PREISE,L=window.HD_LABOR;try{if(P&&!P.state.loaded)P.load();if(L&&!L.state.loaded)L.load()}catch(e){}gPaint()});
$("gq").addEventListener("keydown",e=>{
 if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!gHits.length)return;gSel=(gSel+(e.key==="ArrowDown"?1:-1)+gHits.length)%gHits.length;gPaint()}
 else if(e.key==="Enter"){e.preventDefault();gPick(gSel)}
 else if(e.key==="Escape"){$("gres").hidden=true;$("gq").blur()}
});
$("gres").addEventListener("mousedown",e=>{const b=e.target.closest("[data-gi]");if(b){e.preventDefault();gPick(+b.dataset.gi)}});
$("gq").addEventListener("blur",()=>setTimeout(()=>{$("gres").hidden=true},120));
$("moreBtn").addEventListener("click",()=>{const o=$("moreSheet").hidden;$("moreSheet").hidden=!o;$("moreBtn").setAttribute("aria-expanded",String(o))});
document.addEventListener("click",e=>{if(!$("moreSheet").hidden&&!e.target.closest("#moreSheet,#moreBtn")){$("moreSheet").hidden=true;$("moreBtn").setAttribute("aria-expanded","false")}});
$("userBtn").addEventListener("click",()=>openTeam());

$("teamClose").onclick=()=>$("teamDlg").close();
$("teamForm").addEventListener("submit",async e=>{e.preventDefault();const n=$("t_name").value.trim();if(!n)return;
 const{error}=await sb.from("profiles").upsert({id:me.id,name:n});if(error){toast("Name nicht gespeichert");return}
 const m=team.find(x=>x.id===me.id);m?m.name=n:team.push({id:me.id,name:n});$("teamDlg").close();render();toast("Name gespeichert")});

/* ---------- Installieren & Service Worker ---------- */
let installEvt=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvt=e;$("installBtn").classList.remove("hidden")});
$("installBtn").onclick=async()=>{if(!installEvt)return;installEvt.prompt();await installEvt.userChoice;installEvt=null;$("installBtn").classList.add("hidden")};
if("serviceWorker" in navigator&&location.protocol.startsWith("http")){
 /* Updates: beim Öffnen und beim Zurückkehren in die App nach neuer Version schauen und automatisch neu laden */
 navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(reg=>{
  const check=()=>reg.update().catch(()=>{});setInterval(check,5*60000);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")check()});
 }).catch(()=>{});
 let reloading=false,hadCtrl=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener("controllerchange",()=>{if(!hadCtrl){hadCtrl=true;return}if(reloading)return;reloading=true;
  const busy=document.querySelector("dialog[open]")||(window.HD_BERATUNG&&page==="beratung");
  if(busy){toast("Neue Version verfügbar – App bitte einmal neu öffnen");return}location.reload()});
}

/* ---------- Anmeldung ---------- */
$("loginForm").addEventListener("submit",async e=>{
 e.preventDefault();$("loginErr").textContent="";$("loginBtn").disabled=true;
 const{error}=await sb.auth.signInWithPassword({email:$("l_mail").value.trim(),password:$("l_pw").value});
 $("loginBtn").disabled=false;
 if(error)$("loginErr").textContent=/invalid/i.test(error.message)?"E-Mail oder Passwort stimmt nicht.":"Anmeldung fehlgeschlagen: "+error.message;
});
$("forgotBtn").onclick=async()=>{
 const mail=$("l_mail").value.trim();$("loginErr").textContent="";$("loginOk").textContent="";
 if(!mail){$("loginErr").textContent="Bitte oben zuerst deine E-Mail-Adresse eintragen.";$("l_mail").focus();return}
 $("forgotBtn").disabled=true;
 const{error}=await sb.auth.resetPasswordForEmail(mail,{redirectTo:location.origin+location.pathname});
 $("forgotBtn").disabled=false;
 if(error){$("loginErr").textContent=/rate|seconds/i.test(error.message)?"Bitte kurz warten und es dann noch einmal versuchen.":"Konnte keinen Link senden: "+error.message;return}
 $("loginOk").textContent="Link ist unterwegs. Bitte die E-Mail auf diesem Gerät öffnen und auf den Link tippen.";
};
$("pwForm").addEventListener("submit",async e=>{
 e.preventDefault();const a=$("pw1").value,b=$("pw2").value;$("pwErr").textContent="";
 if(a.length<8){$("pwErr").textContent="Bitte mindestens 8 Zeichen.";return}
 if(a!==b){$("pwErr").textContent="Die beiden Passwörter stimmen nicht überein.";return}
 $("pwBtn").disabled=true;const{error}=await sb.auth.updateUser({password:a});$("pwBtn").disabled=false;
 if(error){$("pwErr").textContent=/different|same/i.test(error.message)?"Bitte ein anderes Passwort als bisher wählen.":"Nicht gespeichert: "+error.message;return}
 pwMode=null;$("pw1").value=$("pw2").value="";history.replaceState(null,"",location.pathname);
 const{data}=await sb.auth.getSession();me=null;await onSession(data.session);toast("Passwort gespeichert");
});
const logout=async()=>{$("teamDlg").close();await sb.auth.signOut();try{localStorage.removeItem("hd_cache")}catch{}};
$("logoutBtn").onclick=logout;$("logoutBtn2").onclick=logout;
$("nameForm").addEventListener("submit",async e=>{e.preventDefault();const n=$("n_name").value.trim();if(!n)return;
 const{error}=await sb.from("profiles").upsert({id:me.id,name:n});
 if(error){$("nameErr").textContent="Konnte nicht gespeichert werden: "+error.message;return}
 enterApp()});

async function onSession(session){
 if(!session){me=null;tasks=[];team=[];loaded=false;if(channel){sb.removeChannel(channel);channel=null}show("loginView");return}
 if(pwMode){me=null;$("pw_user").value=session.user.email||"";
  $("pwTitle").textContent=pwMode==="invite"?"Willkommen im Portal":"Neues Passwort";
  $("pwText").textContent=pwMode==="invite"?"Lege jetzt dein persönliches Passwort fest. Damit meldest du dich künftig in der App auf allen Geräten an.":"Lege ein neues Passwort fest. Danach bist du direkt angemeldet.";
  show("pwView");setTimeout(()=>$("pw1").focus(),50);return}
 if(me&&me.id===session.user.id)return;
 me={id:session.user.id,email:session.user.email};
 const c=ls.get("cache",null);if(c){tasks=c.tasks||[];team=c.team||[]}
 const{data,error}=await sb.from("profiles").select("id,name").eq("id",me.id).maybeSingle();
 if(!error&&!data){show("nameView");$("n_name").focus();return}
 enterApp();
}
function enterApp(){show("appView");render();loadAll();subscribe();window.HD_PREISE&&window.HD_PREISE.load();window.HD_LABOR&&window.HD_LABOR.load();window.HD_CHAT&&window.HD_CHAT.load();clearInterval(timer);timer=setInterval(render,60000)}

/* Einladungs- und Passwort-Links: Art des Links merken, bevor supabase-js die Adresse aufräumt */
const AUTH_HASH=new URLSearchParams((location.hash||"").replace(/^#/,""));
const AUTH_QUERY=new URLSearchParams(location.search);
let pwMode=["invite","recovery"].includes(AUTH_HASH.get("type"))?AUTH_HASH.get("type"):["invite","recovery"].includes(AUTH_QUERY.get("type"))?AUTH_QUERY.get("type"):null;
const AUTH_ERR=AUTH_HASH.get("error_code")||AUTH_HASH.get("error")||AUTH_QUERY.get("error_code");
function start(url,key){
 if(!window.supabase||!window.supabase.createClient){show("setupView");$("setupErr").textContent="Die Datenbank-Bibliothek konnte nicht geladen werden. Bitte Internetverbindung prüfen und neu laden.";return}
 sb=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true}});
 sb.auth.getSession().then(({data})=>onSession(data.session));
 sb.auth.onAuthStateChange((ev,session)=>{if(ev==="PASSWORD_RECOVERY")pwMode=pwMode||"recovery";if(ev==="SIGNED_IN"||ev==="SIGNED_OUT"||ev==="PASSWORD_RECOVERY")setTimeout(()=>onSession(session),0)});
 if(AUTH_ERR){history.replaceState(null,"",location.pathname);setTimeout(()=>{$("loginErr").textContent=/expired|otp/i.test(AUTH_ERR)?"Der Link ist abgelaufen oder wurde schon benutzt. Unten auf „Passwort vergessen?“ tippen – dann kommt ein neuer Link per E-Mail.":"Der Link hat nicht funktioniert ("+AUTH_ERR+"). Bitte „Passwort vergessen?“ nutzen."},50)}
}
$("setupForm").addEventListener("submit",e=>{e.preventDefault();const u=$("s_url").value.trim().replace(/\/+$/,""),k=$("s_key").value.trim();
 if(!/^https:\/\/.+/.test(u)){$("setupErr").textContent="Die URL muss mit https:// beginnen.";return}
 ls.set("cfg",{u,k});start(u,k)});
const C=window.HD_CONFIG||{},saved=ls.get("cfg",null);
// Kundenansicht (#kunde) startet ohne Anmeldung – sie bekommt ihre Daten live aus dem Beratungsfenster
if(location.hash!=="#kunde"){
 if(C.SUPABASE_URL&&C.SUPABASE_KEY)start(C.SUPABASE_URL,C.SUPABASE_KEY);
 else if(saved)start(saved.u,saved.k);
 else show("setupView");
}
})();
