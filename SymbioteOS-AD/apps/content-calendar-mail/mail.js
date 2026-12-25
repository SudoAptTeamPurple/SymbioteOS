{
/* Mail tab: reads and sends through Proton Mail Bridge on this computer,
   by way of bridge_helper.py (this artifact's own file), run with python3. */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RISKY=/\.(exe|msi|bat|cmd|com|scr|ps1|vbs|js|jse|wsf|jar|sh|bash|run|bin|appimage|deb|rpm|desktop|py|pl|rb|php|html?|svg|xhtml|iso|img|dmg|docm|xlsm|pptm|lnk|reg|hta)$/i;
const S={filt:'all',filters:[],q:'',dk:null,proc:null,pend:new Map(),seq:0,buf:'',conf:null,folder:'INBOX',items:[],more:false,cur:null,started:false};
const view=$('mailview');

view.innerHTML=`
<div class="mbar">
 <select id="mfold" aria-label="Folder"><option>INBOX</option></select>
 <button class="ghost" id="mref">Refresh</button>
 <button class="act" id="mnew">New email</button>
 <button class="ghost" id="mplan">Email me this week's plan</button>
 <span class="badge" id="msend">Read-only</span>
 <button class="ghost" id="mset" style="margin-left:auto">Settings</button>
</div>
<div id="mmsg"></div>
<div class="mfil" id="mfil" hidden>
 <div class="mfrow" id="mfchips" role="group" aria-label="Filters"></div>
 <div class="mfrow"><input id="mq" type="search" placeholder="Search sender or subject" aria-label="Search sender or subject"><button class="ghost" id="mnf">New filter</button></div>
 <div id="mfed"></div>
</div>
<div class="mgrid" id="mmain" hidden>
 <div><ul id="mlist"></ul><button class="ghost" id="mold" hidden style="margin-top:8px;width:100%">Older messages</button></div>
 <article id="mread"><p class="empty">Pick a message to read it.</p></article>
</div>
<div id="mdlg"></div>`;

/* ---------- views ---------- */
const tabs=$('tabs');
function show(v){
 document.body.classList.toggle('mail',v==='mail');
 $('calview').hidden=v==='mail';view.hidden=v!=='mail';$('ctitle').textContent=v==='mail'?'Mail':'Calendar';
 for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.v===v);
 if(v==='mail'&&!S.started)boot();
}
tabs.onclick=e=>{const b=e.target.closest('button');if(!b)return;const v=b.dataset.v;history.replaceState(null,'',v==='mail'?'#mail':location.pathname+location.search);show(v)};
const hv=()=>location.hash==='#mail'?'mail':'calendar';
addEventListener('hashchange',()=>show(hv()));
addEventListener('keydown',e=>{if(e.key==='Escape'&&$('mdlg').querySelector('#cX2,#sX2'))$('sX2')?.click()});
show(hv());
// In the installed app, Mail and Calendar are two menu entries for this one window.
claude.use('desktop').then(d=>d?.sos?.onEvent(m=>{if(m.kind==='open'&&(m.app==='mail'||m.app==='calendar'))show(m.app)})).catch(()=>{});

function note(html,warn){$('mmsg').innerHTML=html?`<p class="notice${warn?' warn':''}">${html}</p>`:''}
function busy(t){note(esc(t))}

/* ---------- helper process ---------- */
async function helperPath(){return (await S.dk.os.homedir())+'/.local/share/symbiote-mail/bridge_helper.py'}
async function installHelper(){
 if(S.dk.sos)return(await S.dk.sos.info()).mailHelper; // comes with the installed app
 const src=await fetch('bridge_helper.py',{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('helper file missing');return r.text()});
 const p=await helperPath();const dir=p.slice(0,p.lastIndexOf('/'));
 await S.dk.fs.mkdir(dir,{recursive:true});
 const cur=await S.dk.fs.readFile(p,'utf8').catch(()=>null);
 if(cur!==src)await S.dk.fs.writeFile(p,src,'utf8');
 return p;
}
function startProc(p){
 const pr=S.dk.childProcess.spawn('python3',['-I',p]);
 S.proc=pr;S.buf='';
 pr.stdout.on('data',ch=>{S.buf+=ch;let i;while((i=S.buf.indexOf('\n'))>=0){const line=S.buf.slice(0,i);S.buf=S.buf.slice(i+1);let r;try{r=JSON.parse(line)}catch{continue}
  const w=S.pend.get(r.id);if(w){S.pend.delete(r.id);r.ok?w.res(r.result):w.rej(new Error(r.error))}}});
 const dead=m=>{if(S.proc===pr)S.proc=null;for(const w of S.pend.values())w.rej(new Error(m));S.pend.clear()};
 pr.on('exit',()=>dead('The mail helper stopped. Press Refresh to start it again.'));
 pr.on('error',e=>dead(/ENOENT/.test(e.message)?'python3 isn\'t installed on this computer.':'The mail helper couldn\'t start: '+e.message));
}
let helperFile=null;
async function call(cmd,args){
 if(!S.proc){helperFile=helperFile||await installHelper();startProc(helperFile)}
 const id=++S.seq;
 return new Promise((res,rej)=>{S.pend.set(id,{res,rej});S.proc.stdin.write(JSON.stringify({id,cmd,args})+'\n').catch(e=>{S.pend.delete(id);rej(e)})});
}

/* ---------- start ---------- */
async function boot(){
 S.started=true;
 S.dk=await claude.use('desktop').catch(()=>null);
 if(!S.dk?.childProcess){
  const st=await S.dk?.install?.state().catch(()=>'unavailable');
  note('Mail works only in the installed desktop app on your computer, because it talks to Proton Mail Bridge there.'+(st==='available'?' Use <b>Install as app</b> at the top.':st==='installed'?' Open the app from your apps.':' Install it from the Claude desktop app.'));
  S.started=false;return;
 }
 const ps=await S.dk.permissions.state('full-access').catch(()=>'unavailable');
 if(ps==='granted')return connect();
 if(ps==='denied'){note('Mail needs the app\'s "full access" permission to run its local helper. <button class="ghost" id="mperm">Open permissions</button>',true);$('mperm').onclick=()=>S.dk.permissions.manage().then(()=>{S.started=false;boot()});return}
 if(ps==='unavailable'){note('This app can\'t get full access on this computer right now, so Mail can\'t reach Bridge. Try again after reopening the app.',true);S.started=false;return}
 note('To read mail, the app runs a small helper that talks to Proton Mail Bridge on this computer only. <button class="act" id="mgo">Connect to Bridge</button>');
 $('mgo').onclick=async()=>{const r=await S.dk.permissions.request(['full-access']).catch(()=>({}));if(r['full-access']==='granted')connect();else note('Full access wasn\'t allowed, so Mail stays off.',true)};
}
async function connect(){
 busy('Connecting to Bridge…');
 let st;
 try{st=await call('status')}catch(e){note(esc(e.message),true);return}
 S.conf=st.conf;badge();
 if(st.bridge){note('');$('mmain').hidden=false;$('mfil').hidden=false;await loadFolders();return loadList()}
 $('mmain').hidden=true;$('mfil').hidden=true;
 if(!st.keyring)return note('Your system keyring tool isn\'t installed. In a terminal, run <code>sudo dnf install libsecret</code> (Debian, Ubuntu: <code>sudo apt install libsecret-tools</code>), then press Refresh.',true);
 if(!S.conf.user||!st.password)return settings('Add your Bridge address and mailbox password to start.');
 const e=st.error.replace(/^[A-Z]+: /,'');
 note(esc(e)+(/CERTCHANGED/.test(st.error)?' <button class="ghost" id="mset2">Settings</button>':''),true);
 if($('mset2'))$('mset2').onclick=()=>settings();
}
function badge(){const on=!!S.conf?.send_enabled;const b=$('msend');b.textContent=on?'Sending on':'Read-only';b.classList.toggle('on',on)}

/* ---------- list ---------- */
async function loadFolders(){
 try{const f=await call('folders');const sel=$('mfold');sel.innerHTML='';
  for(const n of f){const o=document.createElement('option');o.value=n;o.textContent=n;sel.appendChild(o)}
  sel.value=f.includes(S.folder)?S.folder:'INBOX'}catch{}
}
function when(iso){if(!iso)return'';const d=new Date(iso);const n=new Date();
 return d.toDateString()===n.toDateString()?d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):d.toLocaleDateString([], {month:'short',day:'numeric',year:d.getFullYear()===n.getFullYear()?undefined:'numeric'})}
async function loadList(older){
 if(!older){S.items=[];$('mlist').innerHTML='<li class="empty" style="padding:12px">Loading…</li>'}
 try{
  const before=older&&S.items.length?S.items[S.items.length-1].uid:undefined;
  const tok=S.tok=(S.tok||0)+1;const r=await call('list',{folder:S.folder,limit:50,before,filter:curFilter()});
  if(tok!==S.tok)return;
  S.items=S.items.concat(r.items);S.more=r.more;drawList();
 }catch(e){note(esc(e.message.replace(/^[A-Z]+: /,'')),true);$('mlist').innerHTML=''}
}
function drawList(){
 $('mlist').innerHTML=S.items.length?S.items.map(m=>`<li class="${m.seen?'':'u'}"><button data-u="${m.uid}" aria-current="${S.cur?.uid===m.uid}"><span class="f">${esc(m.from||m.addr||'(no sender)')}</span><span class="t">${esc(when(m.date))}</span><span class="s">${esc(m.subject||'(no subject)')}</span></button></li>`).join(''):`<li class="empty" style="padding:12px">${S.filt!=='all'||S.q?'No messages match this filter.':'No messages here.'}</li>`;
 $('mold').hidden=!S.more;
}
$('mlist').onclick=e=>{const b=e.target.closest('[data-u]');if(b)open(+b.dataset.u)};
$('mold').onclick=()=>loadList(true);
$('mfold').onchange=e=>{S.folder=e.target.value;S.cur=null;$('mread').innerHTML='<p class="empty">Pick a message to read it.</p>';loadList()};
$('mref').onclick=()=>{if(!S.dk?.childProcess){S.started=false;return boot()}$('mmain').hidden?connect():loadList()};

/* ---------- filters (read-only: they only choose which mail is listed) ---------- */
const BUILTIN=[{id:'all',name:'All'},{id:'unread',name:'Unread',unread:true},{id:'flagged',name:'Starred',flagged:true},{id:'week',name:'Last 7 days',days:7}];
let fdb=null;
function curFilter(){const f=BUILTIN.concat(S.filters).find(x=>x.id===S.filt)||BUILTIN[0];
 const o={unread:!!f.unread,flagged:!!f.flagged,from:f.from||'',subject:f.subject||'',days:f.days||0};if(S.q)o.any=S.q;return o}
function drawChips(){
 $('mfchips').innerHTML=BUILTIN.concat(S.filters).map(f=>`<button class="mfc" aria-pressed="${f.id===S.filt}" data-f="${esc(f.id)}">${esc(f.name)}</button>`).join('')+
  (S.filters.some(f=>f.id===S.filt)?`<button class="ghost" id="mfedit">Edit filter</button>`:'');
 if($('mfedit'))$('mfedit').onclick=()=>filterForm(S.filters.find(f=>f.id===S.filt));
}
$('mfchips').onclick=e=>{const b=e.target.closest('[data-f]');if(!b)return;S.filt=b.dataset.f;$('mfed').innerHTML='';drawChips();loadList()};
let qt;$('mq').oninput=e=>{clearTimeout(qt);qt=setTimeout(()=>{S.q=e.target.value.trim();loadList()},400)};
$('mnf').onclick=()=>filterForm({id:'',name:'',from:'',subject:'',unread:false,days:0});
function filterForm(f){
 $('mfed').innerHTML=`<form class="mff" id="mff"><label>Name<input id="ffN" required maxlength="40" value="${esc(f.name)}" placeholder="e.g. Substack"></label>
 <label>From contains<input id="ffF" maxlength="200" value="${esc(f.from)}" placeholder="name or address"></label>
 <label>Subject contains<input id="ffS" maxlength="200" value="${esc(f.subject)}"></label>
 <label>Received in<select id="ffD">${[[0,'Any time'],[7,'Last 7 days'],[30,'Last 30 days'],[90,'Last 3 months']].map(([v,t])=>`<option value="${v}" ${+f.days===v?'selected':''}>${t}</option>`).join('')}</select></label>
 <label class="mfck"><input type="checkbox" id="ffU" ${f.unread?'checked':''}> Unread only</label>
 <div class="mfrow"><button class="act" type="submit">Save filter</button><button class="ghost" type="button" id="ffX">Cancel</button>${f.id?'<button class="ghost" type="button" id="ffDel">Delete</button>':''}</div>
 <p class="mfnote">Filters only choose which mail you see here. They never move, label or delete anything.</p></form>`;
 $('ffN').focus();
 $('mff').onsubmit=async ev=>{ev.preventDefault();
  const n={id:f.id||'f'+Date.now().toString(36),name:$('ffN').value.trim(),from:$('ffF').value.trim(),subject:$('ffS').value.trim(),days:+$('ffD').value,unread:$('ffU').checked};
  if(!n.from&&!n.subject&&!n.days&&!n.unread){$('ffN').setCustomValidity('Add at least one condition.');$('ffN').reportValidity();$('ffN').setCustomValidity('');return}
  const i=S.filters.findIndex(x=>x.id===n.id);i<0?S.filters.push(n):S.filters[i]=n;S.filt=n.id;$('mfed').innerHTML='';drawChips();loadList();
  if(fdb)fdb.doc('mail_filters/'+n.id).set(n).catch(()=>note('Couldn\'t save the filter; it will last until you close the app.',true))};
 $('ffX').onclick=()=>{$('mfed').innerHTML=''};
 if(f.id)$('ffDel').onclick=()=>{S.filters=S.filters.filter(x=>x.id!==f.id);S.filt='all';$('mfed').innerHTML='';drawChips();loadList();
  if(fdb)fdb.doc('mail_filters/'+f.id).delete().catch(()=>{})};
}
drawChips();
(async()=>{fdb=await claude.use('db').catch(()=>null);if(!fdb)return;
 try{fdb.collection('mail_filters').onSnapshot(snap=>{S.filters=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>a.name.localeCompare(b.name));
  if(S.filt!=='all'&&!BUILTIN.concat(S.filters).some(f=>f.id===S.filt))S.filt='all';drawChips()},()=>{})}catch{}
})();

/* ---------- reading ---------- */
const who=l=>(l||[]).map(a=>a.name?`${a.name} <${a.addr}>`:a.addr).join(', ');
async function open(uid){
 const r=$('mread');r.innerHTML='<p class="empty">Opening…</p>';document.body.classList.add('reading');
 let m;try{m=await call('get',{folder:S.folder,uid})}catch(e){r.innerHTML=`<p class="notice warn">${esc(e.message.replace(/^[A-Z]+: /,''))}</p>`;return}
 S.cur=m;drawList();
 r.innerHTML=`<div class="mbar"><button class="ghost" id="mback">Back</button><button class="act" id="mrep">Reply</button><button class="ghost" id="mall">Reply all</button></div>
 <h2>${esc(m.subject||'(no subject)')}</h2>
 <div class="meta"><b>${esc(who(m.from))}</b><br>To ${esc(who(m.to))}${m.cc.length?'<br>Cc '+esc(who(m.cc)):''}<br>${esc(m.date?new Date(m.date).toLocaleString():'')}</div>
 <div id="mlink"></div><div id="mblk"></div>
 <div class="mwrap"><div class="mhost" id="mhost"></div></div>
 ${m.attachments.length?`<ul class="atts">${m.attachments.map(a=>`<li><span>📎 ${esc(a.name)} · ${esc(size(a.size))}</span>${RISKY.test(a.name)?'<span class="risk">Can run code: only open it if you expected it</span>':''}<button class="ghost" data-a="${a.idx}">Save to Downloads</button></li>`).join('')}</ul>`:''}`;
 $('mback').onclick=()=>{document.body.classList.remove('reading')};
 $('mrep').onclick=()=>compose(replyTo(m,false));
 $('mall').onclick=()=>compose(replyTo(m,true));
 render(m);
 r.querySelectorAll('[data-a]').forEach(b=>b.onclick=async()=>{b.disabled=true;
  try{const s=await call('save_attachment',{folder:S.folder,uid:m.uid,idx:+b.dataset.a});
   const sp=document.createElement('span');sp.textContent='Saved to '+s.path;b.replaceWith(sp);
   const f=document.createElement('button');f.className='ghost';f.textContent='Show in folder';f.onclick=()=>S.dk.shell.showItemInFolder(s.path).catch(()=>{});sp.after(f)}
  catch(e){b.disabled=false;b.textContent='Couldn\'t save: '+e.message}});
}
const size=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';

function render(m){
 const host=$('mhost');const root=host.shadowRoot||host.attachShadow({mode:'open'});root.innerHTML='';host.classList.toggle('plain',!m.html);
 let blocked=0;
 if(m.html&&window.DOMPurify){
  let html=m.html.replace(/cid:([^"'\s)>]+)/gi,(x,id)=>m.cid[id]||m.cid[decodeURIComponent(id)]||'about:blank');
  const P=window.DOMPurify;P.removeAllHooks();
  const strip=s=>s.replace(/url\s*\(\s*(['"]?)(?!data:image\/)[^)]*\)/gi,()=>{blocked++;return'none'}).replace(/@import[^;]*;?/gi,'');
  P.addHook('uponSanitizeElement',n=>{if(n.nodeName==='STYLE')n.textContent=strip(n.textContent||'')});
  P.addHook('afterSanitizeAttributes',n=>{
   if(n.hasAttribute('src')&&!/^data:image\/(png|jpe?g|gif|webp);/i.test(n.getAttribute('src'))){n.removeAttribute('src');blocked++;
    if(n.nodeName==='IMG'){n.setAttribute('alt',n.getAttribute('alt')||'');n.style.display='none'}}
   if(n.hasAttribute('style'))n.setAttribute('style',strip(n.getAttribute('style')));
   if(n.nodeName==='A'){n.removeAttribute('target');n.setAttribute('rel','noopener noreferrer')}});
  const dom=P.sanitize(html,{WHOLE_DOCUMENT:true,RETURN_DOM:true,
   FORBID_TAGS:['form','input','button','select','textarea','option','meta','link','base','iframe','frame','object','embed','video','audio','source','track','picture'],
   FORBID_ATTR:['srcset','ping','action','formaction','background','poster','dynsrc','lowsrc']});
  P.removeAllHooks();
  root.appendChild(dom);
 }else{
  const pre=document.createElement('pre');pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:0;font:inherit';
  pre.textContent=m.text??(m.html?new DOMParser().parseFromString(m.html,'text/html').body.textContent:'(This message has no text.)');
  root.appendChild(pre);
 }
 $('mblk').innerHTML=blocked?`<p class="notice">Blocked ${blocked} remote image${blocked>1?'s':''} or tracker${blocked>1?'s':''}. Nothing in this email can contact the sender.</p>`:'';
 root.addEventListener('click',e=>{
  const a=e.composedPath().find(n=>n.nodeName==='A');if(!a)return;e.preventDefault();
  const href=a.getAttribute('href')||'';
  if(/^mailto:/i.test(href)){const to=decodeURIComponent(href.slice(7).split('?')[0]);return compose({to,cc:'',subject:'',body:''})}
  if(!/^https?:\/\//i.test(href)){$('mlink').innerHTML='<p class="notice">That link isn\'t a web address, so it won\'t open.</p>';return}
  let u;try{u=new URL(href)}catch{return}
  const shown=(a.textContent||'').trim();const sh=shown.match(/^(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i);
  const mism=sh&&!u.hostname.toLowerCase().endsWith(sh[1].toLowerCase().replace(/^www\./,''));
  const box=$('mlink');box.innerHTML='';const p=document.createElement('p');p.className='notice'+(mism||u.protocol==='http:'?' warn':'');
  p.append((mism?`Careful: the link says ${sh[1]} but goes to `:'This link goes to '));
  const b=document.createElement('b');b.textContent=u.hostname;p.append(b,'. ');
  const go=document.createElement('a');go.href=u.href;go.target='_blank';go.rel='noopener noreferrer';go.textContent='Open in browser';
  const x=document.createElement('button');x.className='ghost';x.textContent='Cancel';x.style.marginLeft='8px';x.onclick=()=>box.innerHTML='';
  const full=document.createElement('div');full.style.cssText='font-size:13px;margin-top:4px;overflow-wrap:anywhere';full.textContent=u.href;
  p.append(go,x,full);box.appendChild(p);box.scrollIntoView({block:'nearest'});
 });
}

/* ---------- compose and send ---------- */
function replyTo(m,all){
 const mine=(S.conf?.user||'').toLowerCase();
 const to=(m.reply_to.length?m.reply_to:m.from).map(a=>a.addr);
 const cc=all?[...m.to,...m.cc].map(a=>a.addr).filter(a=>a.toLowerCase()!==mine&&!to.includes(a)):[];
 const q=(m.text||'').split('\n').map(l=>'> '+l).join('\n');
 return {to:to.join(', '),cc:cc.join(', '),subject:/^re:/i.test(m.subject)?m.subject:'Re: '+m.subject,
  body:`\n\nOn ${m.date?new Date(m.date).toLocaleString():'an earlier date'}, ${who(m.from)} wrote:\n${q}`,in_reply_to:m.message_id,references:m.references};
}
const split=s=>s.split(/[,;\s]+/).map(x=>x.trim()).filter(Boolean);
function compose(d){
 const D=$('mdlg');const off=!S.conf?.send_enabled;
 D.innerHTML=`<div class="dlg" role="dialog" aria-modal="true" aria-label="New email"><div><h3>${d.in_reply_to?'Reply':'New email'}</h3>
 ${off?'<p class="notice">Sending is off, so this can\'t be sent yet. Turn it on in Settings when you\'re ready. Copy keeps your text.</p>':''}
 <form id="cf"><label>To<input id="cT" autocomplete="off" value="${esc(d.to)}"></label><label>Cc<input id="cC" autocomplete="off" value="${esc(d.cc)}"></label>
 <label>Subject<input id="cS" value="${esc(d.subject)}"></label><label>Message (plain text)<textarea id="cB">${esc(d.body)}</textarea></label>
 <div class="btns"><button class="act" type="submit" ${off?'disabled':''}>Review before sending</button><button class="ghost" type="button" id="cCopy">Copy text</button><button class="ghost" type="button" id="cX">Discard</button></div></form></div></div>`;
 $('cT').focus();if(d.in_reply_to){const b=$('cB');b.setSelectionRange(0,0);b.focus()}
 $('cX').onclick=()=>{D.innerHTML=''};
 $('cCopy').onclick=()=>navigator.clipboard.writeText($('cB').value).then(()=>{$('cCopy').textContent='Copied'},()=>{});
 $('cf').onsubmit=e=>{e.preventDefault();review({...d,to:split($('cT').value),cc:split($('cC').value),subject:$('cS').value.replace(/[\r\n]+/g,' '),body:$('cB').value})};
}
function review(d){
 const D=$('mdlg');
 const n=d.to.length+d.cc.length;
 D.innerHTML=`<div class="dlg" role="dialog" aria-modal="true" aria-label="Confirm send"><div class="review gate"><b class="glabel">Membrane</b><h3>Send this email?</h3>
 <p>It goes out through Bridge from <strong>${esc(S.conf.user)}</strong> to ${n} ${n===1?'person':'people'}. Sent mail can't be taken back.</p>
 <dl><dt>To</dt><dd>${esc(d.to.join(', ')||'(nobody)')}</dd>${d.cc.length?`<dt>Cc</dt><dd>${esc(d.cc.join(', '))}</dd>`:''}<dt>Subject</dt><dd>${esc(d.subject||'(no subject)')}</dd></dl>
 <pre>${esc(d.body)}</pre><p id="rErr"></p>
 <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap"><button class="act" id="rGo" ${d.to.length?'':'disabled'}>Send now</button><button class="ghost" id="rBack">Back to editing</button></div></div></div>`;
 $('rBack').onclick=()=>compose({...d,to:d.to.join(', '),cc:d.cc.join(', ')});
 $('rGo').onclick=async()=>{const b=$('rGo');b.disabled=true;b.textContent='Sending…';
  try{await call('send',{...d,confirmed:true});D.innerHTML='';note('Sent to '+esc(d.to.concat(d.cc).join(', '))+'.')}
  catch(e){b.disabled=false;b.textContent='Send now';$('rErr').className='notice warn';$('rErr').textContent=e.message.replace(/^[A-Z]+: /,'')}};
}
$('mnew').onclick=()=>compose({to:'',cc:'',subject:'',body:''});

/* ---------- this week's plan ---------- */
function plan(){
 const all=window.CAL?window.CAL.items():[];
 const k=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const s=new Date();s.setHours(0,0,0,0);const e=new Date(s);e.setDate(e.getDate()+6);
 const t12=window.CAL?.when||(x=>x);
 const f=d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric'});
 let body=`SymbioteOS plan, ${f(s)} to ${f(e)}\n`;
 for(let d=new Date(s);d<=e;d.setDate(d.getDate()+1)){
  const its=all.filter(i=>i.d===k(d)).sort((a,b)=>a.tm<b.tm?-1:1);if(!its.length)continue;
  body+=`\n${d.toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})}\n`;
  for(const i of its)body+=`  ${i.done?'[done] ':''}${t12(i.tm)}  ${window.CAL.CH[i.ch]?.[0]||'Event'}: ${i.title}\n${i.notes?'      '+i.notes+'\n':''}`;
 }
 if(!/\n\n/.test(body))body+='\nNothing scheduled this week.\n';
 return {to:S.conf?.user||'',cc:'',subject:`SymbioteOS plan: ${f(s)} to ${f(e)}`,body};
}
$('mplan').onclick=()=>{if(!S.conf)return note('Connect to Bridge first.',true);compose(plan())};

/* ---------- settings ---------- */
function settings(msg){
 const c=S.conf||{};const D=$('mdlg');
 D.innerHTML=`<div class="dlg" role="dialog" aria-modal="true" aria-label="Mail settings"><div><h3>Mail settings</h3>${msg?`<p class="notice">${esc(msg)}</p>`:''}
 <form class="set" id="sf">
 <fieldset><legend>Bridge account</legend>
  <label class="wide">Your Proton address (as shown in Bridge)<input id="sU" type="email" autocomplete="off" value="${esc(c.user||'')}"></label>
  <label class="wide">Bridge mailbox password<input id="sP" type="password" autocomplete="off" placeholder="${S.conf?.user?'Leave empty to keep the saved one':''}"></label>
  <p class="wide note" style="margin:0">Use the password Bridge shows for this mailbox, not your Proton login. It goes straight into your system keyring and is never written to a file.</p>
 </fieldset>
 <fieldset><legend>Connection (this computer only: 127.0.0.1)</legend>
  <label>IMAP port<input id="sI" type="number" min="1" max="65535" value="${esc(c.imap_port??1143)}"></label>
  <label>SMTP port<input id="sS" type="number" min="1" max="65535" value="${esc(c.smtp_port??1025)}"></label>
  <label>Security<select id="sX"><option value="starttls">STARTTLS (Bridge default)</option><option value="ssl" ${c.security==='ssl'?'selected':''}>SSL</option></select></label>
  <p class="wide note" style="margin:0">Bridge's certificate is pinned the first time the app connects. IMAP: <code>${esc(c.pin_imap||'not yet pinned')}</code><br>SMTP: <code>${esc(c.pin_smtp||'not yet pinned')}</code></p>
  <label class="chk wide"><input type="checkbox" id="sR"> Reset pinned certificates (only after reinstalling or resetting Bridge)</label>
 </fieldset>
 <fieldset><legend>Sending</legend>
  <label class="chk wide"><input type="checkbox" id="sE" ${c.send_enabled?'checked':''}> Allow this app to send email (you still confirm every message)</label>
 </fieldset>
 <p id="sErr"></p>
 <div class="btns"><button class="act" type="submit">Save</button><button class="ghost" type="button" id="sX2">Close</button></div></form></div></div>`;
 $('sX2').onclick=()=>{D.innerHTML=''};
 $('sf').onsubmit=async e=>{e.preventDefault();const err=$('sErr');err.className='';err.textContent='Saving…';
  const pw=$('sP').value;$('sP').value='';
  try{
   const conf=await call('set_config',{user:$('sU').value.trim(),imap_port:+$('sI').value,smtp_port:+$('sS').value,security:$('sX').value,send_enabled:$('sE').checked,reset_pins:$('sR').checked});
   S.conf=conf;badge();
   if(pw){await keyring(conf.user,pw);await call('forget')}
   D.innerHTML='';connect();
  }catch(x){err.className='notice warn';err.textContent=x.message.replace(/^[A-Z]+: /,'')}};
}
function keyring(user,pw){
 return new Promise((res,rej)=>{
  const p=S.dk.childProcess.spawn('secret-tool',['store','--label=Proton Mail Bridge (Symbiote Synapse)','service','symbiote-mail','account',user]);
  let err='';p.stderr.on('data',d=>err+=d);
  p.on('error',e=>rej(new Error(/ENOENT/.test(e.message)?'secret-tool isn\'t installed. Run: sudo dnf install libsecret (Debian, Ubuntu: sudo apt install libsecret-tools)':e.message)));
  p.on('exit',code=>code===0?res():rej(new Error('The keyring didn\'t save the password'+(err?': '+err.trim():'.'))));
  p.stdin.write(pw).then(()=>p.stdin.end()).catch(rej);
 });
}
$('mset').onclick=async()=>{if(!S.dk?.childProcess)return note('Settings are available in the installed desktop app.',true);if(!S.conf){try{S.conf=(await call('status')).conf}catch{}}settings()};
}
