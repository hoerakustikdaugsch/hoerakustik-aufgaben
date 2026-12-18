/* Arbeitszeiterfassung – Stempeln (Kommen, Pause, Gehen), Auswertung, PDF-Nachweis
   Datenbank: sql/011_zeiterfassung.sql. Die Uhrzeit beim Stempeln setzt der Server, Einträge werden nie gelöscht,
   Nachträge/Korrekturen brauchen einen Grund und werden protokolliert. */
(function(){
const H=()=>window.HD;
const esc=s=>H().esc(s);
const TZ="Europe/Berlin",MIN=60000,HOUR=3600000;
const KIND={in:"Kommen",out:"Gehen",pause_start:"Pause Beginn",pause_end:"Pause Ende"};
const SRC={stempel:"Stempel",nachtrag:"Nachtrag",korrektur:"Korrektur"};
const WD=["So","Mo","Di","Mi","Do","Fr","Sa"];

const st={uid:null,loaded:false,loading:false,missing:false,err:"",staff:[],punches:new Map(),covered:null,
 preset:"monat",from:null,to:null,who:null,openDay:null,busy:false,channel:null,timer:null};

/* ---------- Zeit-Helfer (immer deutsche Zeit) ---------- */
const PF=new Intl.DateTimeFormat("de-DE",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false,weekday:"short"});
function parts(t){const o={};PF.formatToParts(new Date(t)).forEach(p=>o[p.type]=p.value);if(o.hour==="24")o.hour="00";return o}
const dayKey=t=>{const p=parts(t);return `${p.year}-${p.month}-${p.day}`};
const hm=t=>{const p=parts(t);return `${p.hour}:${p.minute}`};
const pad=n=>String(n).padStart(2,"0");
const dur=ms=>{const m=Math.round(Math.max(0,ms)/MIN);return `${Math.floor(m/60)}:${pad(m%60)}`};
const durTxt=ms=>{const m=Math.round(Math.max(0,ms)/MIN);return m<60?`${m} Min.`:`${Math.floor(m/60)} Std. ${pad(m%60)} Min.`};
const kd=k=>new Date(k+"T12:00:00");
const keyOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const addK=(k,n)=>{const d=kd(k);d.setDate(d.getDate()+n);return keyOf(d)};
const deDate=k=>`${k.slice(8,10)}.${k.slice(5,7)}.${k.slice(0,4)}`;
const wd=k=>WD[kd(k).getDay()];
const today=()=>dayKey(Date.now());
function isoWeek(k){const d=kd(k);const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const n=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-n+3);const y=t.getUTCFullYear();const f=new Date(Date.UTC(y,0,4));return 1+Math.round(((t-f)/864e5-3+((f.getUTCDay()+6)%7))/7)}
/* Feiertage Rheinland-Pfalz */
const holCache={};
function holidays(y){
 if(holCache[y])return holCache[y];
 const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
 const mo=Math.floor((h+l-7*m+114)/31),da=((h+l-7*m+114)%31)+1,E=`${y}-${pad(mo)}-${pad(da)}`;
 const r={[`${y}-01-01`]:"Neujahr",[addK(E,-2)]:"Karfreitag",[addK(E,1)]:"Ostermontag",[`${y}-05-01`]:"Tag der Arbeit",[addK(E,39)]:"Christi Himmelfahrt",[addK(E,50)]:"Pfingstmontag",[addK(E,60)]:"Fronleichnam",[`${y}-10-03`]:"Tag der Deutschen Einheit",[`${y}-11-01`]:"Allerheiligen",[`${y}-12-25`]:"1. Weihnachtstag",[`${y}-12-26`]:"2. Weihnachtstag"};
 return holCache[y]=r;
}
const holiday=k=>holidays(+k.slice(0,4))[k]||"";

/* ---------- Personen ---------- */
const me=()=>H()&&H().me;
const staffRow=id=>st.staff.find(s=>s.user_id===id);
const isAdmin=()=>!!(me()&&staffRow(me().id)?.is_admin);
const isTracked=id=>{const s=staffRow(id);return s?!!s.tracked:true};
const trackedTeam=()=>H().team().filter(m=>isTracked(m.id)&&!staffRow(m.id)?.is_admin);
const nameOf=id=>(H().team().find(m=>m.id===id)||{}).name||"Unbekannt";

/* ---------- Laden ---------- */
const sb=()=>H()&&H().sb;
async function fetchRange(fromK,toK){
 const from=new Date(kd(addK(fromK,-1)).setHours(0,0,0,0)).toISOString(),to=new Date(kd(addK(toK,1)).setHours(23,59,59,999)).toISOString();
 let all=[],i=0;
 for(;;){
  const r=await sb().from("time_punches").select("*").gte("at",from).lte("at",to).order("at").range(i,i+999);
  if(r.error)throw r.error;
  all=all.concat(r.data||[]);if(!r.data||r.data.length<1000)break;i+=1000;
 }
 all.forEach(p=>st.punches.set(p.id,p));
 const c=st.covered;st.covered=c?[fromK<c[0]?fromK:c[0],toK>c[1]?toK:c[1]]:[fromK,toK];
}
async function load(force){
 const m=me();if(!m||!sb())return;
 if(st.uid!==m.id){Object.assign(st,{uid:m.id,loaded:false,missing:false,staff:[],punches:new Map(),covered:null,who:null,openDay:null})}
 if(st.loading||(st.loaded&&!force))return;
 st.loading=true;st.err="";
 try{
  const s=await sb().from("time_staff").select("*");
  if(s.error)throw s.error;
  st.staff=s.data||[];
  setRange(st.preset,true);
  const need=[addK(today(),-14)<st.from?addK(today(),-14):st.from,st.to>today()?st.to:today()];
  if(force)st.covered=null;
  await fetchRange(need[0],need[1]);
  st.loaded=true;subscribe();
 }catch(e){
  const msg=String(e.message||e);
  if(e.code==="42P01"||/time_staff|time_punches|does not exist|schema cache/i.test(msg))st.missing=true;else st.err=msg;
  st.loaded=true;
 }
 st.loading=false;H().rerender();
}
async function ensureRange(){
 if(!st.covered||st.from<st.covered[0]||st.to>st.covered[1]){
  try{await fetchRange(st.from,st.to)}catch(e){st.err=String(e.message||e)}
  H().rerender();
 }
}
function subscribe(){
 if(st.channel||!sb().channel)return;
 try{
  st.channel=sb().channel("zeit-live").on("postgres_changes",{event:"*",schema:"public",table:"time_punches"},p=>{
   const r=p.new&&p.new.id?p.new:null;if(r){st.punches.set(r.id,r);H().rerender()}
  }).subscribe();
 }catch(e){}
 if(!st.timer)st.timer=setInterval(()=>{
  if(document.visibilityState!=="visible")return;
  const pg=H().page();if(pg!=="zeit"&&pg!=="start")return;
  if(document.querySelector("dialog[open]"))return;
  const a=document.activeElement;if(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))return;
  H().rerender();
 },30000);
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&st.loaded&&!st.missing&&me())refreshRecent()});
async function refreshRecent(){try{await fetchRange(addK(today(),-14),today());H().rerender()}catch(e){}}

/* ---------- Auswertung ---------- */
function punchesOf(uid){
 return [...st.punches.values()].filter(p=>p.user_id===uid&&!p.voided_at)
  .sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:(a.created_at||"")<(b.created_at||"")?-1:1);
}
function sessionsOf(uid){
 const ps=punchesOf(uid),out=[],orphans=[];let cur=null;
 for(const p of ps){
  const t=Date.parse(p.at);
  if(p.kind==="in"){if(cur){cur.missingEnd=true;out.push(cur)}cur={start:t,end:null,ps:null,pauses:[],punches:[p]};continue}
  if(!cur){orphans.push(p);continue}
  cur.punches.push(p);
  if(p.kind==="pause_start"){if(cur.ps==null)cur.ps=t}
  else if(p.kind==="pause_end"){if(cur.ps!=null){cur.pauses.push([cur.ps,t]);cur.ps=null}else orphans.push(p)}
  else if(p.kind==="out"){if(cur.ps!=null){cur.pauses.push([cur.ps,t]);cur.ps=null}cur.end=t;out.push(cur);cur=null}
 }
 if(cur){if(dayKey(cur.start)===today())cur.running=true;else cur.missingEnd=true;out.push(cur)}
 return {sessions:out,orphans,punches:ps};
}
function status(uid){
 const ps=punchesOf(uid).filter(p=>Date.parse(p.at)<=Date.now()+MIN);
 const last=ps[ps.length-1];
 if(!last||last.kind==="out")return {state:"off",since:last?Date.parse(last.at):null};
 const {sessions}=sessionsOf(uid);const s=sessions[sessions.length-1];
 return {state:last.kind==="pause_start"?"pause":"work",since:Date.parse(last.at),start:s?s.start:Date.parse(last.at),stale:s&&dayKey(s.start)!==today()};
}
/* Tage eines Zeitraums mit allen Prüfungen nach ArbZG */
function report(uid,fromK,toK){
 const {sessions,orphans,punches}=sessionsOf(uid),now=Date.now(),byDay={};
 sessions.forEach(s=>{(byDay[dayKey(s.start)]=byDay[dayKey(s.start)]||[]).push(s)});
 const days=[];let prevEnd=null;
 // letzte Arbeitszeit vor dem Zeitraum für die Ruhezeit
 Object.keys(byDay).filter(k=>k<fromK).sort().forEach(k=>{byDay[k].forEach(s=>{if(s.end)prevEnd=Math.max(prevEnd||0,s.end)})});
 for(let k=fromK;k<=toK;k=addK(k,1)){
  const ss=(byDay[k]||[]).slice().sort((a,b)=>a.start-b.start);
  const d={key:k,sessions:ss,hol:holiday(k),sun:kd(k).getDay()===0,notes:[],warn:[],marks:[],punches:[],net:0,pause:0,begin:null,end:null,running:false,missingEnd:false};
  d.punches=punches.filter(p=>dayKey(p.at)===k);
  orphans.filter(p=>dayKey(p.at)===k).forEach(p=>d.warn.push(`${KIND[p.kind]} ${hm(p.at)} ohne passenden Eintrag`));
  if(ss.length){
   d.begin=ss[0].start;
   const breaks=[];let stretches=[];
   ss.forEach((s,i)=>{
    const end=s.end||(s.running?now:null);
    if(s.running)d.running=true;
    if(s.missingEnd)d.missingEnd=true;
    if(end){
     let pz=0;s.pauses.forEach(([a,b])=>{pz+=b-a;breaks.push([a,b])});
     if(s.ps!=null&&s.running){pz+=now-s.ps;breaks.push([s.ps,now])}
     d.net+=end-s.start-pz;d.pause+=pz;d.end=end;
     // Arbeitsblöcke: Pausen unter 15 Min. unterbrechen nicht
     let segStart=s.start;s.pauses.slice().sort((a,b)=>a[0]-b[0]).forEach(([a,b])=>{if(b-a>=15*MIN){stretches.push(a-segStart);segStart=b}});
     stretches.push((s.ps!=null&&s.running?s.ps:end)-segStart);
    }
    const nx=ss[i+1];
    if(nx&&s.end){breaks.push([s.end,nx.start]);d.pause+=nx.start-s.end}
   });
   // Stretches über Sitzungen hinweg zusammenfassen, wenn die Lücke < 15 Min.
   if(ss.length>1){
    stretches=[];let segStart=null,lastEnd=null;
    const ivs=[];ss.forEach(s=>{const end=s.end||(s.running?now:null);if(!end)return;let a=s.start;s.pauses.slice().sort((x,y)=>x[0]-y[0]).forEach(([p,q])=>{ivs.push([a,p]);a=q});ivs.push([a,s.ps!=null&&s.running?s.ps:end])});
    ivs.forEach(([a,b])=>{if(segStart==null){segStart=a;lastEnd=b;return}if(a-lastEnd>=15*MIN){stretches.push(lastEnd-segStart);segStart=a}lastEnd=b});
    if(segStart!=null)stretches.push(lastEnd-segStart);
   }
   d.breaks=breaks.sort((a,b)=>a[0]-b[0]);
   const valid=breaks.filter(([a,b])=>b-a>=15*MIN).reduce((x,[a,b])=>x+b-a,0);
   d.validBreak=valid;
   const need=d.net>9*HOUR?45*MIN:d.net>6*HOUR?30*MIN:0;
   d.needBreak=need;
   if(breaks.length)d.notes.push("Pausen "+breaks.map(([a,b])=>`${hm(a)}–${hm(b)}`).join(", "));
   if(need&&valid<need-30000)d.warn.push(`Pause zu kurz: ${Math.round(valid/MIN)} von ${need/MIN} Min. (§ 4 ArbZG)`);
   if(stretches.some(x=>x>6*HOUR+30000))d.warn.push("Länger als 6 Std. ohne Pause (§ 4 ArbZG)");
   if(d.net>10*HOUR)d.warn.push("Über 10 Std. Arbeitszeit (§ 3 ArbZG)");
   else if(d.net>8*HOUR)d.notes.push("Über 8 Std. – Ausgleich im Durchschnitt nötig (§ 3 ArbZG)");
   if(prevEnd&&d.begin-prevEnd<11*HOUR&&d.begin>prevEnd)d.warn.push(`Ruhezeit nur ${durTxt(d.begin-prevEnd)} (11 Std. nötig, § 5 ArbZG)`);
   if(d.missingEnd)d.warn.push("Gehen fehlt – bitte nachtragen");
   if(d.sun||d.hol)d.notes.push(d.hol?`Feiertagsarbeit (${d.hol})`:"Sonntagsarbeit");
   ss.forEach(s=>{if(s.end)prevEnd=s.end});
  }
  d.punches.filter(p=>p.source!=="stempel").forEach(p=>{
   d.marks.push(`${SRC[p.source]}: ${KIND[p.kind]} ${hm(p.at)} – ${p.reason||""}`);
   if(p.created_at&&dayKey(p.created_at)>addK(k,7))d.warn.push(`${KIND[p.kind]} erst am ${deDate(dayKey(p.created_at))} erfasst (später als 7 Tage)`);
  });
  const star=t=>ss.some(s=>s.punches.some(p=>p.source!=="stempel"&&Date.parse(p.at)===t));
  d.beginMark=d.begin!=null&&star(d.begin);d.endMark=d.end!=null&&!d.running&&star(d.end);
  days.push(d);
 }
 const worked=days.filter(d=>d.sessions.length);
 return {uid,from:fromK,to:toK,days,total:worked.reduce((a,d)=>a+d.net,0),workDays:worked.length,warnings:days.reduce((a,d)=>a+d.warn.length,0)};
}
/* Änderungen (Nachträge, Korrekturen, Stornos) eines Zeitraums */
function changes(uid,fromK,toK){
 return [...st.punches.values()].filter(p=>p.user_id===uid&&(p.source!=="stempel"||p.voided_at)&&dayKey(p.at)>=fromK&&dayKey(p.at)<=toK)
  .sort((a,b)=>a.at<b.at?-1:1);
}

/* ---------- Zeitraum ---------- */
function setRange(p,silent){
 const t=today(),d=kd(t);
 if(p==="woche"){const m=addK(t,-((d.getDay()+6)%7));st.from=m;st.to=addK(m,6)}
 else if(p==="vorwoche"){const m=addK(t,-((d.getDay()+6)%7)-7);st.from=m;st.to=addK(m,6)}
 else if(p==="monat"){st.from=t.slice(0,8)+"01";st.to=addK(keyOf(new Date(d.getFullYear(),d.getMonth()+1,1,12)),-1)}
 else if(p==="vormonat"){st.from=keyOf(new Date(d.getFullYear(),d.getMonth()-1,1,12));st.to=addK(t.slice(0,8)+"01",-1)}
 else if(p==="jahr"){st.from=t.slice(0,4)+"-01-01";st.to=t.slice(0,4)+"-12-31"}
 st.preset=p;
 if(!silent)ensureRange();
}

/* ---------- Stempeln ---------- */
async function stamp(kind){
 const m=me();if(!m||st.busy)return;
 if(kind==="out"){
  const r=report(m.id,today(),today()).days[0];
  if(r&&r.needBreak&&r.validBreak<r.needBreak-30000){
   const ok=await H().ask("Pausen prüfen",`Heute ${durTxt(r.net)} gearbeitet, aber nur ${Math.round(r.validBreak/MIN)} Min. Pause erfasst. Gesetzlich nötig sind ${r.needBreak/MIN} Min. (Pausen ab 15 Min.). Hast du Pause gemacht, trage sie bitte über „Nachtrag“ ein.`,"Trotzdem ausstempeln",false);
   if(!ok)return;
  }
 }
 st.busy=true;H().rerender();
 const r=await sb().from("time_punches").insert({user_id:m.id,kind,source:"stempel"});
 st.busy=false;
 if(r.error){H().toast(cleanErr(r.error));H().rerender();return}
 H().toast(kind==="in"?"Eingestempelt – guten Start!":kind==="out"?"Ausgestempelt – schönen Feierabend!":kind==="pause_start"?"Pause gestartet":"Weiter geht's");
 await refreshRecent();
}
const cleanErr=e=>String(e.message||e).replace(/^.*?ERROR:\s*/,"");

/* ---------- Dialog (Nachtrag / Korrektur / Storno) ---------- */
function dlg(){
 let d=document.getElementById("zDlg");
 if(!d){d=document.createElement("dialog");d.id="zDlg";d.className="zdlg";document.body.appendChild(d);
  d.addEventListener("click",e=>{if(e.target===d)d.close()});
  d.addEventListener("submit",onSubmit);
 }
 return d;
}
function openAdd(pre={}){
 const admin=isAdmin(),m=me(),d=dlg();
 const people=admin?trackedTeam():[{id:m.id,name:nameOf(m.id)}];
 const uid=pre.uid||(admin?(st.who&&st.who!=="alle"?st.who:people[0]&&people[0].id):m.id);
 const minDay=admin?"":addK(today(),-7);
 d.innerHTML=`<form method="dialog" class="form zform" data-z-form="add">
  <h3>${admin?"Korrektur eintragen":"Nachtrag"}</h3>
  <p class="zhint">${admin?"Fehlende oder falsche Zeiten ergänzen. Falsche Einträge stornierst du in der Tagesansicht.":"Stempel vergessen? Trage die Zeit hier nach – bis zu 7 Tage zurück. Der Nachtrag wird mit Grund protokolliert."}</p>
  ${admin?`<label>Mitarbeiter<select name="uid">${people.map(p=>`<option value="${esc(p.id)}" ${p.id===uid?"selected":""}>${esc(p.name)}</option>`).join("")}</select></label>`:""}
  <label>Art<select name="kind">${Object.entries(KIND).map(([k,v])=>`<option value="${k}" ${pre.kind===k?"selected":""}>${v}</option>`).join("")}</select></label>
  <div class="zrow"><label>Datum<input type="date" name="day" required value="${esc(pre.day||today())}" max="${today()}" ${minDay?`min="${minDay}"`:""}></label>
  <label>Uhrzeit<input type="time" name="time" required value="${esc(pre.time||"")}"></label></div>
  <label>Grund<input name="reason" required minlength="3" maxlength="200" placeholder="z. B. Stempeln vergessen, Handy leer"></label>
  <p class="zerr" hidden></p>
  <div class="actions"><button type="button" class="btn" data-z-close>Abbrechen</button><button type="submit" class="btn primary">Speichern</button></div>
 </form>`;
 d.showModal();(d.querySelector('[name=time]').value?d.querySelector('[name=reason]'):d.querySelector('[name=time]')).focus();
}
function openVoid(p){
 const d=dlg();
 d.innerHTML=`<form method="dialog" class="form zform" data-z-form="void" data-id="${esc(p.id)}">
  <h3>Eintrag stornieren</h3>
  <p class="zhint"><b>${esc(KIND[p.kind])} ${deDate(dayKey(p.at))}, ${hm(p.at)} Uhr</b> (${esc(SRC[p.source])}) von ${esc(nameOf(p.user_id))}.<br>Der Eintrag bleibt im Protokoll sichtbar, zählt aber nicht mehr zur Arbeitszeit.</p>
  <label>Grund<input name="reason" required minlength="3" maxlength="200" placeholder="z. B. doppelt gestempelt"></label>
  <p class="zerr" hidden></p>
  <div class="actions"><button type="button" class="btn" data-z-close>Abbrechen</button><button type="submit" class="btn danger">Stornieren</button></div>
 </form>`;
 d.showModal();d.querySelector("[name=reason]").focus();
}
async function onSubmit(e){
 e.preventDefault();
 const f=e.target,d=dlg(),err=f.querySelector(".zerr"),fd=new FormData(f),show=m=>{err.textContent=m;err.hidden=false};
 const reason=String(fd.get("reason")||"").trim();if(reason.length<3)return show("Bitte einen Grund angeben.");
 const btn=f.querySelector("[type=submit]");btn.disabled=true;
 let r;
 if(f.dataset.zForm==="void"){
  r=await sb().from("time_punches").update({void_reason:reason}).eq("id",f.dataset.id);
 }else{
  const day=fd.get("day"),time=fd.get("time");if(!day||!time){btn.disabled=false;return show("Bitte Datum und Uhrzeit angeben.")}
  const at=new Date(`${day}T${time}:00`);
  if(at.getTime()>Date.now()+MIN){btn.disabled=false;return show("Die Zeit liegt in der Zukunft.")}
  const admin=isAdmin();
  if(!admin&&day<addK(today(),-7)){btn.disabled=false;return show("Nachträge gehen nur 7 Tage zurück. Bitte sprich Guido an.")}
  r=await sb().from("time_punches").insert({user_id:admin?fd.get("uid"):me().id,kind:fd.get("kind"),at:at.toISOString(),source:admin?"korrektur":"nachtrag",reason});
 }
 btn.disabled=false;
 if(r.error)return show(cleanErr(r.error));
 d.close();H().toast(f.dataset.zForm==="void"?"Eintrag storniert":"Gespeichert");
 st.covered=null;await fetchRange(st.from<addK(today(),-14)?st.from:addK(today(),-14),st.to>today()?st.to:today()).catch(()=>{});H().rerender();
}

/* ---------- Ansicht ---------- */
function stampCard(compact){
 const m=me(),s=status(m.id),r=report(m.id,today(),today()).days[0];
 const live=r.sessions.length?durTxt(r.net):"–";
 const dis=st.busy?" disabled":"";
 let line,btns;
 if(s.state==="off"){line=`<b>Nicht eingestempelt</b>${r.sessions.length?`<span>Heute bisher ${live}</span>`:""}`;btns=`<button type="button" class="btn primary zbig" data-z-stamp="in"${dis}>Einstempeln</button>`}
 else if(s.stale){line=`<b class="zwarn">Seit ${wd(dayKey(s.start))} ${deDate(dayKey(s.start)).slice(0,6)} ${hm(s.start)} Uhr eingestempelt</b><span>Ausstempeln vergessen? Bitte das Ende nachtragen.</span>`;btns=`<button type="button" class="btn primary" data-z-add='${JSON.stringify({kind:"out",day:dayKey(s.start)})}'>Ende nachtragen</button>`}
 else if(s.state==="pause"){line=`<b>In Pause seit ${hm(s.since)} Uhr</b><span>Heute ${live}</span>`;btns=`<button type="button" class="btn primary zbig" data-z-stamp="pause_end"${dis}>Pause beenden</button><button type="button" class="btn" data-z-stamp="out"${dis}>Ausstempeln</button>`}
 else{line=`<b>Eingestempelt seit ${hm(s.start)} Uhr</b><span>Heute ${live}${r.pause?` · Pause ${Math.round(r.pause/MIN)} Min.`:""}</span>`;btns=`<button type="button" class="btn light" data-z-stamp="pause_start"${dis}>Pause</button><button type="button" class="btn primary zbig" data-z-stamp="out"${dis}>Ausstempeln</button>`}
 return `<section class="zstamp ${s.state}${compact?" compact":""}" aria-label="Arbeitszeit"><span class="zdot" aria-hidden="true"></span><div class="zline">${line}</div><div class="zbtns">${btns}${compact?`<button type="button" class="cklink" data-go="zeit">Meine Zeiten →</button>`:""}</div></section>`;
}
function presence(compact){
 const ppl=trackedTeam();if(!ppl.length)return compact?"":`<p class="zhint">Noch keine Mitarbeiter mit Zeiterfassung.</p>`;
 const items=ppl.map(p=>{const s=status(p.id),r=report(p.id,today(),today()).days[0];
  const txt=s.state==="off"?(r.sessions.length?`gegangen · ${dur(r.net)} Std.`:"nicht da"):s.stale?"Gehen fehlt":s.state==="pause"?`Pause seit ${hm(s.since)}`:`seit ${hm(s.start)} · ${dur(r.net)} Std.`;
  return `<span class="zp ${s.stale?"stale":s.state}"><i></i><b>${esc(nameOf(p.id).split(" ")[0])}</b> ${esc(txt)}</span>`}).join("");
 return compact?`<section class="zpres compact" aria-label="Wer ist da"><span class="zlbl">Arbeitszeit heute</span>${items}<button type="button" class="cklink" data-go="zeit">Zeiterfassung →</button></section>`:`<div class="zpres">${items}</div>`;
}
function sideHtml(){
 const m=me();if(!m||!st.loaded||st.missing||st.err)return "";
 if(isAdmin()){
  const ppl=trackedTeam();if(!ppl.length)return "";
  return `<div class="sstamp"><span class="sst">Im Betrieb</span><div class="spl">${ppl.map(p=>{const s=status(p.id);const c=s.stale?"stale":s.state;return `<span class="${c}"><i></i>${esc(nameOf(p.id).split(" ")[0])} · ${s.state==="off"?"nicht da":s.stale?"Gehen fehlt":s.state==="pause"?"Pause":"seit "+hm(s.start)}</span>`}).join("")}</div><button type="button" class="slink" data-go="zeit">Zeiterfassung öffnen</button></div>`;
 }
 if(!isTracked(m.id))return "";
 const s=status(m.id),r=report(m.id,today(),today()).days[0],dis=st.busy?" disabled":"";
 if(s.state==="off")return `<div class="sstamp off"><span class="sst"><i></i>Nicht eingestempelt${r.sessions.length?` · ${dur(r.net)} Std.`:""}</span><button type="button" data-z-stamp="in"${dis}>Einstempeln</button></div>`;
 if(s.stale)return `<div class="sstamp stale"><span class="sst"><i></i>Ausstempeln vergessen?</span><button type="button" data-z-add='${JSON.stringify({kind:"out",day:dayKey(s.start)})}'>Ende nachtragen</button></div>`;
 if(s.state==="pause")return `<div class="sstamp pause"><span class="sst"><i></i>Pause seit ${hm(s.since)}</span><div class="sbtns"><button type="button" data-z-stamp="pause_end"${dis}>Weiter</button><button type="button" class="ghost" data-z-stamp="out"${dis}>Gehen</button></div></div>`;
 return `<div class="sstamp work"><span class="sst"><i></i>Eingestempelt · ${dur(r.net)} Std.</span><div class="sbtns"><button type="button" class="ghost" data-z-stamp="pause_start"${dis}>Pause</button><button type="button" data-z-stamp="out"${dis}>Ausstempeln</button></div></div>`;
}
function cockpitHtml(){
 const m=me();if(!m)return "";
 if(!st.loaded){load();return ""}
 if(st.missing||st.err)return "";
 if(isAdmin())return presence(true);
 return isTracked(m.id)?stampCard(true):"";
}
function dayRows(rep){
 const admin=isAdmin();let html="",week=null,wsum=0;
 const flush=()=>{if(week!=null&&wsum)html+=`<tr class="zweek"><td colspan="4">KW ${week}</td><td>${dur(wsum)}</td><td></td></tr>`;wsum=0};
 rep.days.forEach(d=>{
  const w=isoWeek(d.key);if(week!==null&&w!==week)flush();week=w;wsum+=d.net;
  const has=d.sessions.length||d.punches.length,open=st.openDay===rep.uid+d.key;
  const hints=[...d.warn.map(t=>`<span class="zw">${esc(t)}</span>`),...d.notes.map(t=>`<span>${esc(t)}</span>`),...d.marks.map(t=>`<span class="zm">${esc(t)}</span>`)].join("");
  html+=`<tr class="${has?"zhas":"zempty"}${d.sun||d.hol?" zsun":""}${open?" zopen":""}"${has?` data-z-day="${esc(rep.uid+d.key)}" tabindex="0"`:""}>
   <td><b>${wd(d.key)}</b> ${deDate(d.key).slice(0,6)}${d.hol?` <small>${esc(d.hol)}</small>`:""}</td>
   <td>${d.begin!=null?hm(d.begin)+(d.beginMark?"*":""):"–"}</td>
   <td>${d.running?"läuft":d.end!=null?hm(d.end)+(d.endMark?"*":""):d.sessions.length?"?":"–"}</td>
   <td>${d.sessions.length?Math.round(d.pause/MIN)+" Min.":""}</td>
   <td><b>${d.sessions.length?dur(d.net):""}</b></td>
   <td class="zh">${hints}</td></tr>`;
  if(open){
   const all=[...st.punches.values()].filter(p=>p.user_id===rep.uid&&dayKey(p.at)===d.key).sort((a,b)=>a.at<b.at?-1:1);
   html+=`<tr class="zdet"><td colspan="6"><ul>${all.map(p=>`<li class="${p.voided_at?"void":""}"><b>${hm(p.at)}</b> ${esc(KIND[p.kind])} <small>${esc(SRC[p.source])}${p.reason?" – "+esc(p.reason):""}${p.voided_at?` · storniert: ${esc(p.void_reason||"")}`:""}</small>${admin&&!p.voided_at?`<button type="button" class="btn zsmall" data-z-void="${esc(p.id)}">Stornieren</button>`:""}</li>`).join("")}</ul>
    <button type="button" class="btn zsmall" data-z-add='${JSON.stringify({day:d.key,uid:rep.uid})}'>${admin?"Korrektur für diesen Tag":"Nachtrag für diesen Tag"}</button></td></tr>`;
  }
 });
 flush();
 return html;
}
function reportBlock(uid){
 const rep=report(uid,st.from,st.to);
 return `<div class="zrep"><div class="zsum"><span><small>Arbeitszeit</small><b>${dur(rep.total)} Std.</b></span><span><small>Arbeitstage</small><b>${rep.workDays}</b></span><span><small>Ø je Tag</small><b>${rep.workDays?dur(rep.total/rep.workDays):"–"}</b></span><span class="${rep.warnings?"warn":""}"><small>Hinweise</small><b>${rep.warnings}</b></span></div>
  <div class="ztablewrap"><table class="ztable"><thead><tr><th>Tag</th><th>Beginn</th><th>Ende</th><th>Pausen</th><th>Arbeitszeit</th><th>Hinweise</th></tr></thead><tbody>${dayRows(rep)}</tbody></table></div>
  <p class="zfoot">* nachgetragen oder korrigiert · Tag antippen für alle Einträge</p></div>`;
}
function render(){
 const m=me();if(!m)return "";
 if(!st.loaded){load();return `<div class="zpage"><p class="zhint">Zeiterfassung wird geladen …</p></div>`}
 if(st.missing)return `<div class="zpage"><h1>Zeiterfassung</h1><div class="zbox"><b>Die Datenbank für die Zeiterfassung ist noch nicht eingerichtet.</b><p>Einmal in Supabase unter <i>SQL Editor</i> die Datei <code>sql/011_zeiterfassung.sql</code> ausführen. Danach diese Seite neu laden.</p></div></div>`;
 const admin=isAdmin(),tracked=isTracked(m.id)&&!admin;
 if(!admin&&!tracked)return `<div class="zpage"><h1>Zeiterfassung</h1><p class="zhint">Für dich ist keine Zeiterfassung eingerichtet.</p></div>`;
 const ppl=admin?trackedTeam():[];
 if(admin&&(!st.who||(st.who!=="alle"&&!ppl.some(p=>p.id===st.who))))st.who=ppl[0]?ppl[0].id:"alle";
 const who=admin?st.who:m.id;
 const P=[["woche","Diese Woche"],["vorwoche","Letzte Woche"],["monat","Dieser Monat"],["vormonat","Letzter Monat"],["jahr","Dieses Jahr"],["frei","Frei"]];
 let body="";
 if(admin&&who==="alle")body=ppl.map(p=>`<h2 class="zname">${esc(p.name)}</h2>${reportBlock(p.id)}`).join("")||`<p class="zhint">Keine Mitarbeiter mit Zeiterfassung.</p>`;
 else if(who)body=reportBlock(who);
 return `<div class="zpage">
  <div class="zhead"><h1>Zeiterfassung</h1>${st.err?`<span class="zerr">${esc(st.err)}</span>`:""}</div>
  ${tracked?stampCard(false):""}
  ${admin?`<h2 class="zsub">Heute im Betrieb</h2>${presence(false)}`:""}
  <h2 class="zsub">${admin?"Auswertung":"Meine Zeiten"}</h2>
  <div class="zctl">
   ${admin?`<select id="z_who" aria-label="Mitarbeiter">${ppl.map(p=>`<option value="${esc(p.id)}" ${who===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}${ppl.length>1?`<option value="alle" ${who==="alle"?"selected":""}>Alle Mitarbeiter</option>`:""}</select>`:""}
   <div class="zpre" role="group" aria-label="Zeitraum">${P.map(([k,t])=>`<button type="button" data-z-pre="${k}" aria-pressed="${st.preset===k}">${t}</button>`).join("")}</div>
   <label class="zdate">von<input type="date" id="z_from" value="${st.from}"></label><label class="zdate">bis<input type="date" id="z_to" value="${st.to}"></label>
   <span class="zgrow"></span>
   <button type="button" class="btn" data-z-add='{}'>${admin?"Korrektur":"Nachtrag"}</button>
   <button type="button" class="btn primary" data-z-pdf${who?"":" disabled"}>PDF exportieren</button>
  </div>
  ${body}
  ${admin?settingsBlock():""}
  <details class="zinfo"><summary>So funktioniert die Erfassung</summary><ul>
   <li>Kommen, Pausen und Gehen werden per Knopfdruck mit der Uhrzeit des Servers gespeichert – die Uhr am Gerät spielt keine Rolle.</li>
   <li>Einträge können nicht gelöscht oder verändert werden. Vergessene Stempel trägt man mit Grund nach (bis 7 Tage zurück), danach nur der Chef. Falsche Einträge storniert der Chef mit Grund; alles steht im Änderungsprotokoll.</li>
   <li>Geprüft wird: Pausen (30 Min. ab 6 Std., 45 Min. ab 9 Std., nur Abschnitte ab 15 Min.), höchstens 10 Std. am Tag, 11 Std. Ruhezeit, Sonn- und Feiertagsarbeit (Rheinland-Pfalz).</li>
   <li>Aufzeichnungen bitte mindestens 2 Jahre aufbewahren (§ 16 ArbZG, § 17 MiLoG) – sie werden nicht automatisch gelöscht.</li></ul></details>
 </div>`;
}
function settingsBlock(){
 const m=me(),list=H().team().filter(p=>p.id!==m.id);
 return `<h2 class="zsub">Mitarbeiter</h2><div class="zset">${list.map(p=>{const s=staffRow(p.id)||{};const tr=s.tracked!==false,mj=!!s.minijob;
  return `<div class="zsetrow"><b>${esc(p.name)}</b><label><input type="checkbox" data-z-set="tracked" data-uid="${esc(p.id)}" ${tr?"checked":""}> Zeiterfassung</label><label><input type="checkbox" data-z-set="minijob" data-uid="${esc(p.id)}" ${mj?"checked":""}> Minijob (§ 17 MiLoG)</label></div>`}).join("")||`<p class="zhint">Noch keine weiteren Mitarbeiter.</p>`}</div>`;
}

/* ---------- PDF ---------- */
const W1=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,556,222,556,333,1000,556,556,333,1000,667,333,1000,556,611,556,556,222,222,333,333,350,556,1000,333,1000,500,333,944,556,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],W2=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,611,278,556,500,1000,556,556,333,1000,667,333,1000,611,611,611,611,278,278,500,500,350,556,1000,333,1000,556,333,944,611,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
const K=72/25.4,PW=595.28,PHt=841.89;
const MAP={"€":128,"‚":130,"„":132,"…":133,"‘":145,"’":146,"“":147,"”":148,"•":149,"–":150,"—":151};
function enc(s){let o="";for(const ch of String(s)){const c=ch.codePointAt(0);let b=MAP[ch]||(c>=32&&c<=126||c>=160&&c<=255?c:63);const x=String.fromCharCode(b);o+=x==="("||x===")"||x==="\\"?"\\"+x:x}return o}
function tw(s,size,bold){const W=bold?W2:W1;let w=0;for(const ch of String(s)){const c=ch.codePointAt(0);const b=MAP[ch]||(c>=32&&c<=126||c>=160&&c<=255?c:63);w+=W[b-32]||556}return w*size/1000/K}
function wrap(s,size,bold,max){const words=String(s).split(" "),lines=[];let cur="";words.forEach(w=>{const t=cur?cur+" "+w:w;if(tw(t,size,bold)<=max||!cur)cur=t;else{lines.push(cur);cur=w}});if(cur)lines.push(cur);return lines}
function Pdf(){
 const pages=[];let ops=null;
 const col=c=>c.map(v=>(v/255).toFixed(3)).join(" ");
 const api={
  page(){ops=[];pages.push(ops);return api},
  text(x,y,s,o={}){const size=o.size||9,b=!!o.bold;let xx=x;if(o.align==="right")xx=x-tw(s,size,b);else if(o.align==="center")xx=x-tw(s,size,b)/2;
   ops.push(`BT /${b?"F2":"F1"} ${size} Tf ${col(o.color||[20,51,42])} rg ${(xx*K).toFixed(2)} ${(PHt-y*K).toFixed(2)} Td (${enc(s)}) Tj ET`);return api},
  line(x1,y1,x2,y2,o={}){ops.push(`${col(o.color||[200,214,209])} RG ${(o.w||0.5).toFixed(2)} w ${(x1*K).toFixed(2)} ${(PHt-y1*K).toFixed(2)} m ${(x2*K).toFixed(2)} ${(PHt-y2*K).toFixed(2)} l S`);return api},
  rect(x,y,w,h,c){ops.push(`${col(c)} rg ${(x*K).toFixed(2)} ${(PHt-(y+h)*K).toFixed(2)} ${(w*K).toFixed(2)} ${(h*K).toFixed(2)} re f`);return api},
  count:()=>pages.length,
  onPage(i){ops=pages[i];return api},
  build(title){
   const objs=[];const add=s=>{objs.push(s);return objs.length};
   const now=new Date(),dd=`D:${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
   add("<< /Type /Catalog /Pages 2 0 R >>");add("");
   add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
   add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
   const info=add(`<< /Title (${enc(title)}) /Producer (Hörakustik Daugsch Portal) /CreationDate (${dd}) >>`);
   const kids=[];
   pages.forEach(p=>{const s=p.join("\n");const c=add(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PHt}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`))});
   objs[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+" 0 R").join(" ")}] /Count ${kids.length} >>`;
   let out="%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";const off=[];
   objs.forEach((o,i)=>{off.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`});
   const x=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+off.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("");
   out+=`trailer\n<< /Size ${objs.length+1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${x}\n%%EOF`;
   const u=new Uint8Array(out.length);for(let i=0;i<out.length;i++)u[i]=out.charCodeAt(i)&255;
   return new Blob([u],{type:"application/pdf"});
  }
 };
 return api;
}
const GREEN=[27,73,59],MUTED=[88,113,104],RED=[176,58,46],SOFT=[238,243,241];
function pdfFor(uids){
 const pdf=Pdf(),L=15,R=195,created=new Date(),by=nameOf(me().id)||me().email;
 const C=[[L,"Tag",27],[L+27,"Beginn",13],[L+40,"Ende",13],[L+53,"Pausen",15],[L+68,"Arbeitszeit",18],[L+88,"Hinweise",R-L-88]];
 const rowSize=8;
 uids.forEach(uid=>{
  const rep=report(uid,st.from,st.to),name=nameOf(uid),mini=!!staffRow(uid)?.minijob;
  let y,inTable=true;
  const head=first=>{
   pdf.page();
   pdf.text(L,18,"Arbeitszeitnachweis",{size:16,bold:true,color:GREEN});
   pdf.text(R,14,"Hörakustik Daugsch",{size:9,bold:true,align:"right",color:GREEN});pdf.text(R,18.5,"Osthofen",{size:8,align:"right",color:MUTED});
   pdf.line(L,22,R,22,{color:GREEN,w:1});
   y=28;
   if(first){
    [["Mitarbeiter",name],["Zeitraum",`${deDate(rep.from)} – ${deDate(rep.to)}`],["Erfassungsgrundlage",mini?"§ 16 ArbZG, BAG 1 ABR 22/21, § 17 MiLoG (geringfügige Beschäftigung)":"§ 16 ArbZG, BAG-Beschluss 1 ABR 22/21 (Beginn, Ende und Dauer der Arbeitszeit)"],["Erstellt",`${deDate(keyOf(created))}, ${pad(created.getHours())}:${pad(created.getMinutes())} Uhr von ${by}`]]
     .forEach(([k,v])=>{pdf.text(L,y,k,{size:8,color:MUTED});pdf.text(L+34,y,v,{size:9,bold:k==="Mitarbeiter"});y+=5});
    y+=2;
   }else{pdf.text(L,y,`${name} · ${deDate(rep.from)} – ${deDate(rep.to)} (Fortsetzung)`,{size:9,color:MUTED});y+=6}
   if(inTable){pdf.rect(L,y-4,R-L,6,SOFT);C.forEach(([x,t])=>pdf.text(x+1,y,t,{size:8,bold:true,color:GREEN}));y+=5}
  };
  head(true);
  const need=h=>{if(y+h>278){head(false)}};
  let week=null,wsum=0;
  const flush=()=>{if(week!=null&&wsum){need(5);pdf.text(L+1,y,`Summe KW ${week}`,{size:rowSize,bold:true,color:GREEN});pdf.text(C[4][0]+C[4][2]-2,y,dur(wsum),{size:rowSize,bold:true,align:"right",color:GREEN});pdf.line(L,y+1.6,R,y+1.6,{color:GREEN,w:.4});y+=5}wsum=0};
  rep.days.forEach(d=>{
   const w=isoWeek(d.key);if(week!==null&&w!==week)flush();week=w;wsum+=d.net;
   const hints=[...d.warn.map(t=>({t:"Achtung: "+t,c:RED,b:true})),...d.notes.map(t=>({t,c:[20,51,42]})),...d.marks.map(t=>({t,c:MUTED}))];
   const lines=[];hints.forEach(h=>wrap(h.t,7.2,h.b,C[5][2]-2).forEach(l=>lines.push({...h,t:l})));
   const h=Math.max(4.4,lines.length*3.4+1);
   need(h+1);
   const grey=!d.sessions.length,c=grey?[150,165,160]:[20,51,42];
   pdf.text(C[0][0]+1,y,`${wd(d.key)} ${deDate(d.key)}`,{size:rowSize,color:c,bold:!grey});
   pdf.text(C[1][0]+1,y,d.begin!=null?hm(d.begin)+(d.beginMark?"*":""):"–",{size:rowSize,color:c});
   pdf.text(C[2][0]+1,y,d.running?"läuft":d.end!=null?hm(d.end)+(d.endMark?"*":""):d.sessions.length?"fehlt":"–",{size:rowSize,color:d.missingEnd?RED:c});
   if(d.sessions.length){pdf.text(C[3][0]+C[3][2]-2,y,`${Math.round(d.pause/MIN)} Min.`,{size:rowSize,align:"right"});pdf.text(C[4][0]+C[4][2]-2,y,dur(d.net),{size:rowSize,bold:true,align:"right"})}
   else if(d.hol||d.sun)lines.length||lines.push({t:d.hol||"Sonntag",c:[150,165,160]});
   lines.forEach((l,i)=>pdf.text(C[5][0]+1,y+i*3.4,l.t,{size:7.2,color:l.c,bold:l.b}));
   y+=h;pdf.line(L,y-3.2,R,y-3.2,{color:[225,232,229],w:.3});
  });
  flush();inTable=false;
  // Zusammenfassung
  need(24);y+=3;
  pdf.rect(L,y-4,R-L,16,SOFT);
  [["Gesamtarbeitszeit",`${dur(rep.total)} Std.`],["Arbeitstage",String(rep.workDays)],["Ø je Arbeitstag",rep.workDays?`${dur(rep.total/rep.workDays)} Std.`:"–"],["Hinweise",String(rep.warnings)]]
   .forEach(([k,v],i)=>{const x=L+3+i*45;pdf.text(x,y+1,k,{size:7.5,color:MUTED});pdf.text(x,y+7,v,{size:12,bold:true,color:i===3&&rep.warnings?RED:GREEN})});
  y+=20;
  // Änderungsprotokoll
  const ch=changes(uid,rep.from,rep.to);
  need(14);pdf.text(L,y,"Nachträge, Korrekturen und Stornierungen",{size:10,bold:true,color:GREEN});y+=5;
  if(!ch.length){pdf.text(L,y,"Keine – alle Zeiten wurden direkt per Stempel erfasst.",{size:8,color:MUTED});y+=6}
  else ch.forEach(p=>{
   const t=`${deDate(dayKey(p.at))} ${hm(p.at)} ${KIND[p.kind]} · ${SRC[p.source]}${p.source!=="stempel"?` am ${deDate(dayKey(p.created_at||p.at))} ${hm(p.created_at||p.at)} von ${nameOf(p.created_by)} – Grund: ${p.reason||""}`:""}${p.voided_at?` · STORNIERT am ${deDate(dayKey(p.voided_at))} von ${nameOf(p.voided_by)} – Grund: ${p.void_reason||""}`:""}`;
   const ls=wrap(t,7.5,false,R-L-2);need(ls.length*3.6+1);ls.forEach(l=>{pdf.text(L+1,y,l,{size:7.5,color:p.voided_at?MUTED:[20,51,42]});y+=3.6});y+=1;
  });
  // Erläuterung
  y+=2;const ex=["Erfassung: Kommen, Pausen und Gehen werden per Stempel im Hörakustik-Daugsch-Portal mit der Uhrzeit des Servers gespeichert. Einträge können weder gelöscht noch verändert werden; Nachträge und Korrekturen sind mit Zeitpunkt, Person und Grund protokolliert und in der Tabelle mit * markiert.",
   "Geprüft: Ruhepausen nach § 4 ArbZG (30 Min. bei mehr als 6 Std., 45 Min. bei mehr als 9 Std.; nur Abschnitte ab 15 Min.; höchstens 6 Std. ohne Pause), werktägliche Höchstarbeitszeit nach § 3 ArbZG (10 Std.), Ruhezeit nach § 5 ArbZG (11 Std.), Sonn- und Feiertagsarbeit (Feiertage Rheinland-Pfalz). Pausen = erfasste Pausen und Unterbrechungen zwischen zwei Arbeitsblöcken.",
   "Aufbewahrung: mindestens zwei Jahre (§ 16 Abs. 2 ArbZG, § 17 Abs. 1 MiLoG)."];
  ex.forEach(t=>{const ls=wrap(t,7,false,R-L);need(ls.length*3.3+1);ls.forEach(l=>{pdf.text(L,y,l,{size:7,color:MUTED});y+=3.3});y+=1.2});
  // Unterschriften
  need(22);y+=12;
  pdf.line(L,y,L+75,y,{color:[120,140,134],w:.5});pdf.line(R-75,y,R,y,{color:[120,140,134],w:.5});
  pdf.text(L,y+4,`Datum, Unterschrift ${name}`,{size:7.5,color:MUTED});pdf.text(R-75,y+4,"Datum, Unterschrift Arbeitgeber",{size:7.5,color:MUTED});
 });
 // Fußzeilen
 const n=pdf.count(),title=`Arbeitszeitnachweis ${uids.length===1?nameOf(uids[0]):"Mitarbeiter"} ${deDate(st.from)} – ${deDate(st.to)}`;
 for(let i=0;i<n;i++){pdf.onPage(i);pdf.line(15,287,195,287,{color:[200,214,209],w:.4});pdf.text(15,291,title,{size:7,color:MUTED});pdf.text(195,291,`Seite ${i+1} von ${n}`,{size:7,color:MUTED,align:"right"})}
 return {blob:pdf.build(title),title};
}
async function exportPdf(){
 const admin=isAdmin(),who=admin?st.who:me().id;
 const uids=who==="alle"?trackedTeam().map(p=>p.id):[who];
 if(!uids.length)return;
 await ensureRange();
 const {blob}=pdfFor(uids);
 const nm=who==="alle"?"Alle":nameOf(who).replace(/\s+/g,"-").replace(/[^\wÄÖÜäöüß-]/g,"");
 const file=`Arbeitszeit_${nm}_${st.from}_bis_${st.to}.pdf`;
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=file;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
 H().toast("PDF erstellt: "+file);
}

/* ---------- Ereignisse ---------- */
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-z-stamp],[data-z-add],[data-z-void],[data-z-pre],[data-z-pdf],[data-z-close],[data-z-day]");if(!b)return;
 const d=b.dataset;
 if(d.zClose!==undefined){b.closest("dialog").close();return}
 if(d.zStamp){stamp(d.zStamp);return}
 if(d.zAdd!==undefined){let o={};try{o=JSON.parse(d.zAdd||"{}")}catch(x){}openAdd(o);return}
 if(d.zVoid){const p=st.punches.get(d.zVoid);if(p)openVoid(p);return}
 if(d.zPre){if(d.zPre!=="frei")setRange(d.zPre);else st.preset="frei";H().rerender();return}
 if(d.zPdf!==undefined){exportPdf();return}
 if(d.zDay){if(e.target.closest("button"))return;st.openDay=st.openDay===d.zDay?null:d.zDay;H().rerender()}
});
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.dataset&&e.target.dataset.zDay){st.openDay=st.openDay===e.target.dataset.zDay?null:e.target.dataset.zDay;H().rerender()}});
document.addEventListener("change",async e=>{
 const t=e.target;
 if(t.id==="z_who"){st.who=t.value;st.openDay=null;H().rerender();return}
 if(t.id==="z_from"||t.id==="z_to"){
  if(!t.value)return;
  if(t.id==="z_from")st.from=t.value;else st.to=t.value;
  if(st.from>st.to){if(t.id==="z_from")st.to=st.from;else st.from=st.to}
  st.preset="frei";await ensureRange();H().rerender();return;
 }
 if(t.dataset&&t.dataset.zSet){
  const uid=t.dataset.uid,cur=staffRow(uid)||{user_id:uid,is_admin:false,tracked:true,minijob:false};
  const row={user_id:uid,is_admin:!!cur.is_admin,tracked:t.dataset.zSet==="tracked"?t.checked:cur.tracked!==false,minijob:t.dataset.zSet==="minijob"?t.checked:!!cur.minijob,updated_at:new Date().toISOString()};
  const r=await sb().from("time_staff").upsert(row,{onConflict:"user_id"});
  if(r.error){H().toast(cleanErr(r.error));t.checked=!t.checked;return}
  const i=st.staff.findIndex(s=>s.user_id===uid);if(i<0)st.staff.push(row);else st.staff[i]=row;
  H().toast("Gespeichert");H().rerender();
 }
});

window.HD_ZEIT={render,cockpitHtml,sideHtml,load,state:st,report,pdfFor,_status:status};
if(me())load();
})();
