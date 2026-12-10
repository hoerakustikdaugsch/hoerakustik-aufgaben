/* Hörakustik Daugsch · Portal – Website-Chat
   Nachrichten aus dem Chat auf www.hoerakustik-daugsch.de lesen und persönlich beantworten,
   Rückrufwünsche abarbeiten (auch direkt als Aufgabe anlegen).
   Daten: web_chat_conversations, web_chat_messages, web_chat_callbacks (siehe sql/007_website_chat.sql).
   Während der Öffnungszeiten wartet der Besucher 2 Minuten auf eine Antwort, danach hilft der KI-Assistent. */
(() => {
const H=()=>window.HD;
const esc=s=>H().esc(s);
const st={convs:[],msgs:{},callbacks:[],loaded:false,missing:false,sel:null,view:"chats",showDone:false,chan:null,draft:{},seen:{}};
try{st.seen=JSON.parse(localStorage.getItem("hd_chat_seen")||"{}")}catch{st.seen={}}
const saveSeen=()=>{try{localStorage.setItem("hd_chat_seen",JSON.stringify(st.seen))}catch{}};

const when=ts=>{const d=new Date(ts),t=new Date();const same=d.toDateString()===t.toDateString();
 return same?d.toLocaleTimeString("de-DE",{hour:"2-digit",minute:"2-digit"})+" Uhr":d.toLocaleString("de-DE",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})};
const lastMsg=c=>{const m=st.msgs[c.id]||[];return m[m.length-1]};
const waiting=c=>{const m=lastMsg(c);return !!m&&m.sender==="besucher"&&c.status!=="geschlossen"};
const unread=c=>{const m=lastMsg(c);return !!m&&m.sender==="besucher"&&(st.seen[c.id]||0)<m.id};
const openCallbacks=()=>st.callbacks.filter(c=>!c.erledigt);

/* ---------- Daten ---------- */
async function load(){
 const sb=H()&&H().sb;if(!sb||st.loading)return;st.loading=true;
 try{await loadNow(sb)}finally{st.loading=false}
}
async function loadNow(sb){
 const since=new Date(Date.now()-90*864e5).toISOString();
 const [c,m,cb]=await Promise.all([
  sb.from("web_chat_conversations").select("id,created_at,last_message_at,status,page,visitor_name,visitor_contact").gte("last_message_at",since).order("last_message_at",{ascending:false}).limit(200),
  sb.from("web_chat_messages").select("id,conversation_id,sender,body,created_at").gte("created_at",since).order("id",{ascending:true}).limit(3000),
  sb.from("web_chat_callbacks").select("*").order("created_at",{ascending:false}).limit(200)]);
 st.loaded=true;
 if(c.error||m.error||cb.error){st.missing=true;H().rerender();return}
 st.missing=false;st.convs=c.data;st.callbacks=cb.data;st.msgs={};
 m.data.forEach(x=>{(st.msgs[x.conversation_id]=st.msgs[x.conversation_id]||[]).push(x)});
 st.convs=st.convs.filter(x=>(st.msgs[x.id]||[]).length);
 badge();if(H().page()==="chat")H().rerender();
 catchUp();
 subscribe();
}
function subscribe(){
 if(st.chan)return;const sb=H().sb;
 st.chan=sb.channel("hd-webchat")
  .on("postgres_changes",{event:"INSERT",schema:"public",table:"web_chat_messages"},p=>{
   const x=p.new;if(!x)return;
   const list=st.msgs[x.conversation_id]=st.msgs[x.conversation_id]||[];
   if(!list.some(y=>y.id===x.id))list.push(x);
   if(!st.convs.some(c=>c.id===x.conversation_id)){if(x.sender==="besucher")notify("Neue Anfrage im Website-Chat",x.body,x);reloadSoon();return}
   const c=st.convs.find(c=>c.id===x.conversation_id);c.last_message_at=x.created_at;
   st.convs.sort((a,b)=>b.last_message_at.localeCompare(a.last_message_at));
   if(x.sender==="besucher")notify("Neue Nachricht im Website-Chat",x.body,x);
   if(st.sel===x.conversation_id&&H().page()==="chat")markSeen(x.conversation_id);
   badge();if(H().page()==="chat")paint();
  })
  .on("postgres_changes",{event:"*",schema:"public",table:"web_chat_conversations"},()=>reloadSoon())
  .on("postgres_changes",{event:"*",schema:"public",table:"web_chat_callbacks"},p=>{
   if(p.eventType==="INSERT"&&p.new)notify("Neuer Rückrufwunsch",(p.new.name||"")+" · "+(p.new.phone||""),{callback:p.new.id});
   reloadSoon()});
 st.chan.subscribe();
}
let rt;const reloadSoon=()=>{clearTimeout(rt);rt=setTimeout(load,300)};

/* Hinweis bei neuen Nachrichten: Desktop-Benachrichtigung (bleibt offen, bis man sie schließt),
   Zahl am App-Symbol in der Taskleiste, Toast + Ton in der App */
let lastBeep=0;
const NKEY="hd-wc-notified";
const notifiedMax=()=>Number(localStorage.getItem(NKEY)||0);
const setNotified=id=>{try{if(id>notifiedMax())localStorage.setItem(NKEY,String(id))}catch{}};
const canNotify=()=>"Notification" in window&&Notification.permission==="granted";
async function desktopNote(title,body,opt){
 if(!canNotify())return;
 const o={body:String(body||"").slice(0,180),tag:opt.tag||"webchat",renotify:true,requireInteraction:true,icon:"icons/app-192.png",badge:"icons/app-favicon-32.png",data:{page:opt.page||"chat",conv:opt.conv||null,view:opt.view||"chats"}};
 try{const reg=navigator.serviceWorker&&await navigator.serviceWorker.getRegistration();
  if(reg&&reg.showNotification){await reg.showNotification(title,o);return}}catch(e){}
 try{const n=new Notification(title,o);n.onclick=()=>{window.focus();openFromNote(o.data);n.close()}}catch(e){}
}
function notify(title,text,x){
 const away=document.hidden||!document.hasFocus()||H().page()!=="chat";
 if(x&&x.id){if(x.id<=notifiedMax())return;setNotified(x.id)}
 if(away)desktopNote(title,text,x&&x.callback?{tag:"webchat-cb",view:"cb"}:{tag:"webchat-"+(x&&x.conversation_id||"neu"),conv:x&&x.conversation_id});
 if(H().page()!=="chat")H().toast(title+": "+String(text||"").slice(0,60));
 if(Date.now()-lastBeep<4000)return;lastBeep=Date.now();
 try{const a=new (window.AudioContext||window.webkitAudioContext)(),o=a.createOscillator(),g=a.createGain();
  o.frequency.value=880;g.gain.setValueAtTime(.0001,a.currentTime);g.gain.exponentialRampToValueAtTime(.15,a.currentTime+.02);g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.35);
  o.connect(g).connect(a.destination);o.start();o.stop(a.currentTime+.4)}catch{}
}
// Beim Start: Nachrichten, die ankamen, während die App zu war → eine Sammel-Benachrichtigung
let firstLoadDone=false;
function catchUp(){
 if(firstLoadDone)return;firstLoadDone=true;
 const max=notifiedMax(),fresh=[];
 st.convs.filter(unread).forEach(c=>{const m=lastMsg(c);if(m&&m.id>max)fresh.push(m)});
 if(!max){const all=Object.values(st.msgs).flat().map(m=>m.id);if(all.length)setNotified(Math.max(...all));return} // erster Start: nichts Altes melden
 if(!fresh.length)return;
 fresh.forEach(m=>setNotified(m.id));
 desktopNote(fresh.length===1?"Neue Nachricht im Website-Chat":`${fresh.length} neue Nachrichten im Website-Chat`,fresh.length===1?fresh[0].body:"Während das Portal geschlossen war, kamen neue Nachrichten an.",fresh.length===1?{tag:"webchat-"+fresh[0].conversation_id,conv:fresh[0].conversation_id}:{tag:"webchat-sammel"});
}
function openFromNote(d){
 d=d||{};if(d.view)st.view=d.view;if(d.conv&&st.convs.some(c=>c.id===d.conv)){st.sel=d.conv;markSeen(d.conv)}
 H().go(d.page||"chat");
}
// Klick auf die Benachrichtigung: der Service Worker holt das Portal nach vorn und meldet sich hier
if(navigator.serviceWorker)navigator.serviceWorker.addEventListener("message",e=>{if(e.data&&e.data.type==="hd-open")openFromNote(e.data)});
function badge(){
 const n=st.convs.filter(unread).length+openCallbacks().length;
 document.querySelectorAll(".chatcnt").forEach(x=>{x.textContent=n||"";x.hidden=!n});
 try{if(navigator.setAppBadge){n?navigator.setAppBadge(n):navigator.clearAppBadge()}}catch{}
 document.title=(n?`(${n}) `:"")+"Hörakustik Daugsch · Portal";
}
async function askPermission(){
 if(!("Notification" in window)){H().toast("Dieser Browser kann keine Benachrichtigungen anzeigen");return}
 const r=await Notification.requestPermission();
 if(r==="granted"){desktopNote("Benachrichtigungen sind aktiv","So sieht ein Hinweis aus, wenn jemand über die Website schreibt. Er bleibt offen, bis du ihn schließt.",{tag:"webchat-test"});H().toast("Benachrichtigungen aktiviert")}
 else H().toast("Benachrichtigungen wurden nicht erlaubt");
 H().rerender();
}
function permBar(){
 if(!("Notification" in window))return "";
 const p=Notification.permission;
 if(p==="granted")return `<div class="wcperm ok"><span>Desktop-Benachrichtigungen sind aktiv – neue Website-Nachrichten erscheinen auch, wenn das Portal im Hintergrund ist.</span><button type="button" class="linkbtn" data-wc-testnote>Test senden</button></div>`;
 if(p==="denied")return `<div class="wcperm"><span><b>Benachrichtigungen sind blockiert.</b> Zum Aktivieren in der Adresszeile auf das Schloss-Symbol klicken → Benachrichtigungen „Zulassen“, dann neu laden.</span></div>`;
 return `<div class="wcperm"><span><b>Nichts mehr verpassen:</b> Bei neuen Website-Nachrichten einen Hinweis am Bildschirmrand zeigen, auch wenn das Portal im Hintergrund ist.</span><button type="button" class="btn primary" data-wc-perm>Benachrichtigungen aktivieren</button></div>`;
}
function markSeen(id){const m=lastMsg({id});if(m){st.seen[id]=m.id;saveSeen();badge()}}

async function reply(id){
 const ta=document.getElementById("wcReply");const text=(ta&&ta.value||"").trim();if(!text)return;
 const btn=document.getElementById("wcSend");if(btn)btn.disabled=true;
 const{data,error}=await H().sb.from("web_chat_messages").insert({conversation_id:id,sender:"guido",body:text}).select().single();
 if(btn)btn.disabled=false;
 if(error){H().toast("Nicht gesendet: "+error.message);return}
 st.draft[id]="";const list=st.msgs[id]=st.msgs[id]||[];if(!list.some(y=>y.id===data.id))list.push(data);
 await H().sb.from("web_chat_conversations").update({status:"beantwortet",last_message_at:data.created_at}).eq("id",id);
 const c=st.convs.find(c=>c.id===id);if(c){c.status="beantwortet";c.last_message_at=data.created_at}
 markSeen(id);paint();
}
async function setStatus(id,status){
 const{error}=await H().sb.from("web_chat_conversations").update({status}).eq("id",id);
 if(error){H().toast("Nicht gespeichert: "+error.message);return}
 const c=st.convs.find(c=>c.id===id);if(c)c.status=status;paint();
 H().toast(status==="geschlossen"?"Unterhaltung abgeschlossen":"Wieder geöffnet");
}
async function toggleCallback(id){
 const c=st.callbacks.find(x=>x.id===Number(id));if(!c)return;
 const v=!c.erledigt;c.erledigt=v;paint();badge();
 const{error}=await H().sb.from("web_chat_callbacks").update({erledigt:v}).eq("id",c.id);
 if(error){c.erledigt=!v;paint();badge();H().toast("Nicht gespeichert: "+error.message);return}
 H().toast(v?"Rückruf erledigt":"Wieder offen");
}
function callbackToTask(id){
 const c=st.callbacks.find(x=>x.id===Number(id));if(!c||!H().newTask)return;
 H().newTask({title:"Rückruf Website-Chat"+(c.note?": "+c.note:""),customer:c.name,phone:c.phone,priority:"hoch"});
}

/* ---------- Ansicht ---------- */
const SENDER={besucher:"Besucher",guido:"Du",ki:"KI-Assistent"};
/* **fett** aus KI-Antworten darstellen (Text wird vorher sicher maskiert) */
const fmtBody=s=>esc(s).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");
function convItem(c){
 const m=lastMsg(c);const w=waiting(c),u=unread(c);
 return `<button type="button" class="wcitem${st.sel===c.id?" on":""}${u?" unread":""}" data-wc-open="${esc(c.id)}">
  <span class="wcdot ${w?"wait":c.status==="geschlossen"?"done":"ok"}"></span>
  <span class="wcmeta"><b>${esc(c.visitor_name||"Website-Besucher")}</b><small>${esc(when(c.last_message_at))}${c.page?" · "+esc(c.page):""}</small>
  <span class="wcprev">${m?esc((SENDER[m.sender]||"")+": "+m.body.slice(0,90)):""}</span></span>
  ${w?'<span class="wctag">wartet</span>':""}</button>`;
}
function thread(c){
 const msgs=st.msgs[c.id]||[];
 return `<div class="wchead"><button type="button" class="wcback" data-wc-back aria-label="Zurück zur Übersicht"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><div class="wcwho2"><b>${esc(c.visitor_name||"Website-Besucher")}</b><small>seit ${esc(when(c.created_at))}${c.page?" · Seite "+esc(c.page):""}</small></div>
   <div class="wcact">${c.status==="geschlossen"?`<button type="button" class="btn" data-wc-status="offen">Wieder öffnen</button>`:`<button type="button" class="btn" data-wc-status="geschlossen">Abschließen</button>`}</div></div>
  <div class="wclog" id="wcLog">${msgs.map(m=>`<div class="wcmsg ${m.sender}"><span class="wcwho">${esc(SENDER[m.sender]||m.sender)} · ${esc(when(m.created_at))}</span><p>${fmtBody(m.body)}</p></div>`).join("")}</div>
  <form class="wcform" id="wcForm"><textarea id="wcReply" rows="3" placeholder="Persönlich antworten …" title="Enter = senden, Umschalt+Enter = neue Zeile">${esc(st.draft[c.id]||"")}</textarea>
   <button type="submit" class="btn primary" id="wcSend">Senden</button></form>
  <p class="wcnote">Deine Antwort erscheint sofort im Chat-Fenster des Besuchers. Besucher sehen nur ihre eigene Unterhaltung.</p>`;
}
function callbacksHtml(){
 const list=st.showDone?st.callbacks:openCallbacks();
 if(!list.length)return `<div class="hint">${st.callbacks.length?"Alle Rückrufe erledigt.":"Noch keine Rückrufwünsche."}</div>`;
 return list.map(c=>`<article class="wccb${c.erledigt?" done":""}">
   <div><b>${esc(c.name)}</b><a href="tel:${esc(c.phone.replace(/[^\d+]/g,""))}">${esc(c.phone)}</a><small>${esc(when(c.created_at))}</small>${c.note?`<p>${esc(c.note)}</p>`:""}</div>
   <div class="wccbact"><button type="button" class="btn" data-wc-task="${c.id}">Als Aufgabe</button><button type="button" class="btn${c.erledigt?"":" primary"}" data-wc-cb="${c.id}">${c.erledigt?"Wieder öffnen":"Erledigt"}</button></div>
  </article>`).join("")+(st.callbacks.length>openCallbacks().length?`<button type="button" class="linkbtn" data-wc-showdone>${st.showDone?"Erledigte ausblenden":"Erledigte anzeigen"}</button>`:"");
}
function render(){
 if(!st.loaded){load();return `<div class="hint">Website-Chat wird geladen …</div>`}
 if(st.missing)return `<div class="hint">Der Website-Chat ist noch nicht eingerichtet (Tabellen fehlen). Bitte <b>sql/007_website_chat.sql</b> in Supabase ausführen.</div>`;
 const sel=st.convs.find(c=>c.id===st.sel);
 const nOpen=openCallbacks().length,nWait=st.convs.filter(waiting).length;
 return `<div class="bar"><h2>Website-Chat</h2>
   <div class="tabs" role="group" aria-label="Ansicht"><button data-wc-view="chats" aria-pressed="${st.view==="chats"}">Unterhaltungen${nWait?` <span class="cnt">${nWait}</span>`:""}</button><button data-wc-view="cb" aria-pressed="${st.view==="cb"}">Rückrufe${nOpen?` <span class="cnt">${nOpen}</span>`:""}</button></div></div>
  ${permBar()}
  ${st.view==="cb"?`<div class="wccbs">${callbacksHtml()}</div>`:
   `<div class="wcgrid${sel?" has-sel":""}"><div class="wclist">${st.convs.length?st.convs.map(convItem).join(""):`<div class="hint">Noch keine Nachrichten über die Website.</div>`}</div>
    <div class="wcthread">${sel?thread(sel):`<div class="hint">Wähle links eine Unterhaltung aus.</div>`}</div></div>`}`;
}
function paint(){if(H().page()!=="chat")return;const ta=document.getElementById("wcReply");if(ta&&st.sel)st.draft[st.sel]=ta.value;H().rerender();afterPaint()}
function afterPaint(){const log=document.getElementById("wcLog");if(log)log.scrollTop=log.scrollHeight}

/* ---------- Bedienung ---------- */
document.addEventListener("click",e=>{
 const el=e.target;if(!H()||H().page()!=="chat")return;
 const o=el.closest("[data-wc-open]");if(o){st.sel=o.dataset.wcOpen;markSeen(st.sel);paint();setTimeout(()=>document.getElementById("wcReply")?.focus(),30);return}
 const v=el.closest("[data-wc-view]");if(v){st.view=v.dataset.wcView;paint();return}
 const s=el.closest("[data-wc-status]");if(s&&st.sel){setStatus(st.sel,s.dataset.wcStatus);return}
 if(el.closest("[data-wc-perm]")){askPermission();return}
 if(el.closest("[data-wc-testnote]")){desktopNote("Test: Neue Nachricht im Website-Chat","Guten Tag, ich hätte eine Frage zu Hörgeräten …",{tag:"webchat-test"});return}
 const cb=el.closest("[data-wc-cb]");if(cb){toggleCallback(cb.dataset.wcCb);return}
 const tk=el.closest("[data-wc-task]");if(tk){callbackToTask(tk.dataset.wcTask);return}
 if(el.closest("[data-wc-showdone]")){st.showDone=!st.showDone;paint();return}
 if(el.closest("[data-wc-back]")){st.sel=null;paint();return}
});
document.addEventListener("submit",e=>{if(e.target.id==="wcForm"){e.preventDefault();if(st.sel)reply(st.sel)}});
document.addEventListener("keydown",e=>{if(e.target.id==="wcReply"&&e.key==="Enter"&&!e.shiftKey){e.preventDefault();if(st.sel)reply(st.sel)}});
document.addEventListener("input",e=>{if(e.target.id==="wcReply"&&st.sel)st.draft[st.sel]=e.target.value});

/* ---------- Styles (passend zum Portal) ---------- */
document.head.insertAdjacentHTML("beforeend",`<style>
.wcgrid{display:grid;grid-template-columns:minmax(260px,360px) 1fr;gap:16px;margin-top:14px;align-items:start}
.wclist{display:flex;flex-direction:column;gap:8px}
.wcitem{display:flex;gap:10px;align-items:flex-start;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px 14px;color:var(--ink);width:100%}
.wcitem.on{border-color:var(--forest);box-shadow:0 0 0 2px var(--pale)}
.wcperm{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:#FFF7EC;border-radius:16px;padding:12px 16px;margin-bottom:14px;font-size:15px}
.wcperm.ok{background:#fff;font-size:14px}.wcperm .btn{flex:none}
.wcitem.unread b{color:var(--deep)}.wcitem.unread{background:#fff}
.wcdot{width:10px;height:10px;border-radius:50%;margin-top:6px;flex:none;background:var(--pale)}.wcdot.wait{background:var(--hot)}.wcdot.ok{background:var(--forest)}
.wcmeta{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}.wcmeta small{color:var(--muted);font-size:13px}
.wcprev{font-size:14px;color:#3C5A50;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wctag{font-size:12px;font-weight:700;color:var(--hot);background:var(--hotbg);border-radius:99px;padding:2px 8px;flex:none}
.wcthread{background:var(--card);border-radius:20px;padding:18px;min-height:360px;display:flex;flex-direction:column;gap:12px}
.wchead{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.wchead .wcwho2{flex:1;min-width:0}
.wcback{display:none;width:42px;height:42px;border-radius:50%;border:1px solid var(--line);background:#fff;color:var(--deep);place-items:center;padding:0;flex:none;cursor:pointer}.wcback .i{width:20px;height:20px}.wchead small{display:block;color:var(--muted);font-size:13px}
.wclog{display:flex;flex-direction:column;gap:10px;max-height:52vh;overflow-y:auto;padding:4px 2px}
.wcmsg{max-width:80%}.wcmsg p{margin:0;padding:10px 14px;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px;line-height:1.45}
.wcmsg.besucher{align-self:flex-start}.wcmsg.besucher p{background:var(--soft);border-radius:4px 14px 14px 14px}
.wcmsg.guido{align-self:flex-end}.wcmsg.guido p{background:var(--deep);color:#fff;border-radius:14px 4px 14px 14px}
.wcmsg.ki{align-self:flex-end}.wcmsg.ki p{background:var(--bluebg);color:#1E3A57;border-radius:14px 4px 14px 14px}
.wcwho{display:block;font-size:12px;color:var(--muted);margin:0 4px 3px}.wcmsg.guido .wcwho,.wcmsg.ki .wcwho{text-align:right}
.wcform{display:flex;gap:10px;align-items:flex-end}.wcform textarea{flex:1;border:1px solid var(--line);border-radius:14px;padding:10px 12px;font:inherit;font-size:16px;resize:vertical;min-height:70px}
.wcnote{margin:0;font-size:13px;color:var(--muted)}
.wccbs{display:flex;flex-direction:column;gap:10px;margin-top:14px}
.wccb{display:flex;justify-content:space-between;gap:14px;align-items:center;flex-wrap:wrap;background:var(--card);border-radius:16px;padding:14px 18px}
.wccb.done{opacity:.6}.wccb b{display:block}.wccb a{font-weight:600;color:var(--forest)}.wccb small{display:block;color:var(--muted);font-size:13px}.wccb p{margin:6px 0 0;color:#3C5A50}
.wccbact{display:flex;gap:8px;flex-wrap:wrap}
@media(max-width:760px){.wcback{display:grid}.wchead{flex-wrap:nowrap;gap:10px}.wchead .wcwho2 b{font-size:16px}.wchead small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wcact .btn{padding:8px 12px;font-size:14px}.wcthread{padding:14px}.wcform{flex-direction:column;align-items:stretch}.wcform .btn{width:100%;justify-content:center}.wcgrid{grid-template-columns:1fr}.wcgrid.has-sel .wclist{display:none}.wcgrid:not(.has-sel) .wcthread{display:none}.wcmsg{max-width:92%}}
</style>`);

window.HD_CHAT={askPermission,permBar,render,load,afterPaint,state:st,openCount:()=>st.convs.filter(unread).length+openCallbacks().length};
/* Falls die Anmeldung schon vor dem Laden dieses Moduls fertig war */
if(H()&&H().me)load();

})();
