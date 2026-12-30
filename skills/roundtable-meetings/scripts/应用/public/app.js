'use strict';
const $=k=>document.getElementById(k);
const esc=t=>String(t??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const pad=n=>String(n).padStart(2,'0');
const label=r=>r.kind==='custom'||!r.no?(r.kind==='congress'?'临时大会':'临时会议'):(r.kind==='congress'?'项目大会 ':'讨论会 ')+pad(r.no);
const clean=s=>String(s??'').toLowerCase().replace(/[\s·第期场]/g,'');
const fullTime=t=>new Date(t).toLocaleString('zh-CN',{hour12:false});
const hm=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
const unique=()=>crypto.randomUUID();
const setWhere=id=>history.replaceState(null,'','#'+id);
const describe=e=>e instanceof TypeError?'连接中断，请确认本机服务仍在运行':e.message;
let page='',mode='seats',who='',current=null,minutes=null,catalog=[],filter='all';
let opening='',dirty=false;
let busy=false,onAir=false,rev=0,drawTimer=0,toastTimer=0,changeTimer=0,notification='',reply=0,newPosts=0;
let sid=unique(),channel,shared,activeDialog='',focused='',scrollPins={},lastSeen={},retry=null;
const guest=id=>sessionStorage.getItem('bx-guest/'+id)||'';
const draftKey=()=>['bx-draft',page,who].join('/');
const titleOf=(r)=>r&&r.title||'会议';
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3600);}
function note(x){$('notice').textContent=x;$('notice').hidden=!x;}
function connected(v){onAir=v;$('led').classList.toggle('on',v);$('network').textContent=v?'本机实时连接':'连接中断 · 正在重连';}
async function api(part,body,room=page,forceOwner=false){
  const headers={'X-BX-UI':'1'};
  if(body)headers['Content-Type']='application/json';
  if(room&&!forceOwner&&guest(room))headers['X-BX-Guest']=guest(room);
  const r=await fetch('/api/'+part,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    cache:'no-store',signal:AbortSignal.timeout(20000)});
  const v=await r.json();if(!r.ok){const e=Error(v.error||'操作未确认');e.status=r.status;throw e;}return v;
}
const active=()=>catalog.find(r=>r.live&&!r.id.startsWith('u'))||catalog.find(r=>r.live);
const cur=()=>catalog.find(r=>r.id===page);
const person=id=>current?.roster?.find(s=>s.id===id)||{name:'未识别席位',group:'',icon:'visitor'};
const getPost=n=>current?.posts?.[n-1];
const short=(p,n=58)=>p?p.text.replace(/\s+/g,' ').slice(0,n)+(p.text.length>n?'…':''):'';
const online=id=>current?.online?.includes(id);
function menu(open){$('layout').classList.toggle('side-open',!!open);}
function updateLive(){
  const live=active();
  $('goLive').hidden=!live||live.id===page;
  $('goTitle').textContent=live&&lastSeen[live.id]!=null&&live.last>lastSeen[live.id]?'新发言 '+(live.last-lastSeen[live.id]):'回到进行中';
}
function nav(){
  const text=clean($('finder').value);
  const shown=catalog.filter(c=>{
    if(filter!=='all'&&c.kind!==filter)return false;
    const query=clean([c.title,label(c),c.id,c.date,c.batch?'第'+c.batch+'批':'',c.no?String(c.no):''].join(' '));
    return query.includes(text);
  });
  let group='',html='';
  for(const r of shown){
    const date=String(r.date||'').split('-'),g=r.live?'进行中':date.length===3?Number(date[1])+' 月 '+Number(date[2])+' 日':'往届会议';
    if(group!==g){html+='<div class="group-label">'+esc(g)+'</div>';group=g;}
    const unread=lastSeen[r.id]!=null&&r.last>lastSeen[r.id]?r.last-lastSeen[r.id]:0;
    html+='<button class="room-link" data-room="'+esc(r.id)+'" aria-current="'+(r.id===page)+'" title="'+esc(r.title)+'"><span class="room-label">'+
      (r.live?'<i class="dot"></i>':'')+'<span class="'+(r.live?'is-live':r.kind==='congress'?'special':'')+'">'+esc(label(r))+'</span>'+
      (r.batch?'<span>· 第 '+r.batch+' 批</span>':'')+(unread?'<b>'+unread+'</b>':'')+'</span><span class="room-title">'+esc(r.title)+'</span></button>';
  }
  $('rooms').innerHTML=html||'<p class="side-note">'+(catalog.length?'没有匹配的会议':'还没有会议')+'</p>';
  for(const el of $('filters').children)el.setAttribute('aria-pressed',el.dataset.filter===filter);
  updateLive();
}
function positionNav(){const target=$('rooms').querySelector('[aria-current=true]');target?.scrollIntoView({block:'nearest'});}
let listReq=0;
async function list(force=false){
  const n=++listReq;const data=await api('rooms'+(force?'?check=1':''),null,'');
  if(n!==listReq)return false;
  catalog=data.items;
  for(const c of catalog)if(c.last!=null&&lastSeen[c.id]==null)lastSeen[c.id]=c.last;
  notification=data.issues.join(' · ');nav();return true;
}
function saveDraft(){
  if(!page||!who||$('composer').hidden)return;
  const k=draftKey(),text=$('message').value;
  if(text||reply)sessionStorage.setItem(k,JSON.stringify({text,reply,retry}));else sessionStorage.removeItem(k);
}
function restoreDraft(){
  let d;try{d=JSON.parse(sessionStorage.getItem(draftKey())||'{}');}catch{d={};}
  retry=d.retry||null;$('message').value=d.text||'';reply=getPost(d.reply)?d.reply:0;drawQuote();resize();
}
function showHead(){
  const r=cur()||current||minutes;if(!r)return;
  document.title=titleOf(r)+' · AI圆桌会议';
  $('title').textContent=r.title;
  const b=r.batch||minutes?.batch;
  $('stamp').innerHTML='<strong>'+esc(label(r))+'</strong>'+(b?'<span class="divider"></span><span>第 '+b+' 批</span>':'')+'<span class="date-long">'+esc(r.date?.replaceAll('-',' / '))+'</span>';
  $('phase').className=r.live?'live':'';
  $('phase').innerHTML=r.live?'<span class="dot"></span>进行中':r.hasPosts?'已结束':'往届纪要';
  $('phase').hidden=false;
  $('tabs').innerHTML=[...(r.hasPosts&&r.kind==='congress'?[['canvas','画布']]:[]),...(r.hasPosts?[['seats','座位'],['feed','发言流']]:[]),...(r.hasMinutes?[['minutes','纪要']]:[])].map(([m,n])=>
    '<button aria-pressed="'+(mode===m)+'" data-mode="'+m+'">'+icon(m==='minutes'?'sheet':m)+n+'</button>').join('');
  $('source').hidden=mode!=='minutes'||!minutes;
  $('subject').hidden=!current?.topic;
  $('count').textContent=mode==='minutes'?(minutes?minutes.sections.length+' 段 · 原始纪要':''):current?(new Set(current.posts.map(p=>p.seat)).size+' 席发言 · '+current.posts.length+' 条'):'';
  Motions.setRoom();
  $('composer').hidden=!r.live||!current||mode==='minutes';
  if(!$('composer').hidden){
    const s=person(who);
    $('identity').innerHTML=pic(s.icon)+'<span class="name-text">'+esc(s.name)+'</span>'+icon('down');
    $('identity').setAttribute('aria-label','当前座位 '+s.name+'，切换身份');
    resize();
  }
  updateLive();
}
function badge(s){
  return pic(s.icon)+'<div class="by"><div class="by-name"><strong>'+esc(s.name)+'</strong>'+
    (s.id===who?'<span class="marker">我</span>':'')+(online(s.id)?'<i class="dot" title="此席的本机会话已连接" aria-label="已连接"></i>':'')+'</div>'+
    '<small>'+esc(s.group)+(s.id==='pro'?' · 会话同步':'')+'</small></div>';
}
function quoteText(p){
  const ref=getPost(p.reply);if(!ref)return '';
  return '<button class="quote-link" data-jump="'+ref.seq+'" title="'+esc(short(ref,100))+'">'+icon('reply')+'<span>'+esc(person(ref.seat).name)+' · '+esc(short(ref,54))+'</span></button>';
}
function readNote(p){
  const names=current.roster.filter(s=>s.id!==p.seat&&(current.seen[s.id]||0)>=p.seq).map(s=>s.name);
  return names.length?'<span class="marker" title="'+esc('确认读至本帖或其后　'+names.join('、'))+'">'+icon('read')+names.length+'</span>':'';
}
function action(p){
  return current.live?'<button data-reply="'+p.seq+'" title="引用这条原帖">'+icon('reply')+'回复</button>':'';
}
function timeTag(p,withSec=false){return '<time class="time" title="'+esc(fullTime(p.at))+'" datetime="'+esc(p.at)+'">'+(withSec?'#'+p.seq+' · '+esc(fullTime(p.at)):esc(hm(p.at)))+'</time>';}
function drawSeat(s,i){
  const ps=current.posts.filter(p=>p.seat===s.id),p=ps.at(-1);
  const top='<div class="seat-top">'+badge(s)+'<span class="seat-id">'+pad(i+1)+' 席</span></div>';
  if(!p)return '<article class="seat blank" data-person="'+s.id+'">'+top+'<div class="no-post">'+icon(s.id===who?'feed':'broadcast')+
    (s.id===who&&current.live?'<button data-cmd="write">在这里加入讨论 '+icon('arrow')+'</button>':current.live?'尚未发言':'本场未发言')+'</div></article>';
  const shown=p.origin==='original'||p.origin==='mirror'?p.text.replace(new RegExp('^'+s.name+'｜'),''):p.text;
  return '<article class="seat has" data-person="'+s.id+'" data-latest="'+p.seq+'">'+top+quoteText(p)+
    '<button type="button" class="said" data-person-open="'+s.id+'" aria-label="阅读'+esc(s.name)+'的全部发言"><span class="words">'+esc(shown)+'</span></button>'+
    '<div class="seat-bottom">'+timeTag(p)+'<span class="flex"></span><button class="all-posts" data-person-open="'+s.id+'">'+(ps.length>1?'全部 '+ps.length+' 条':'看全文')+icon('arrow')+'</button>'+action(p)+'</div></article>';
}
function postCard(p){
  const s=person(p.seat);
  return '<article class="post" data-seq="'+p.seq+'"><div class="seat-top">'+badge(s)+'<span class="flex"></span>'+timeTag(p,true)+'</div>'+quoteText(p)+
    '<p class="post-text">'+esc(p.text)+'</p><div class="post-actions">'+
    (p.origin==='mirror'?'外部原帖':p.origin==='original'?'会场原帖':p.origin==='seat'?'直接发言':'本机发言')+
    readNote(p)+'<span class="flex"></span><button data-copy="'+p.seq+'">'+icon('copy')+'复制</button>'+action(p)+'</div></article>';
}
function drawSeen(){
  const at=current?.seen?.[who]||0;
  return current?.live&&current.posts.length?'<button class="dialog-action" data-cmd="seen" '+(at>=current.posts.length?'disabled':'')+'>'+icon('read')+(at>=current.posts.length?'已确认读至 #'+at:'确认已读至 #'+current.posts.length)+'</button>':'';
}
function updateBar(){
  $('updatebar').hidden=!newPosts||mode!=='feed';
  $('updatebar').firstElementChild.textContent='查看 '+newPosts+' 条新发言 ↓';
}
function drawContent(opts={}){
  const {reset=false,stick=false}=opts;
  const pane=$('pane'),prev=pane.scrollTop,b=$('board');b.className=mode;
  const ctx=[page,who,mode,current?.live].join('/');
  if(b.dataset.ctx!==ctx){Tabletop.undock();b.replaceChildren();b.dataset.ctx=ctx;}
  pane.classList.toggle('drawing',mode==='canvas');
  if(mode==='canvas'&&current){Tabletop.mount();return;}
  if(mode==='minutes'&&minutes){b.innerHTML=renderMinutes(minutes);}
  else if(current){
    if(mode==='seats'){
      const old=[...b.children];const same=old.length===current.roster.length&&old.every((n,i)=>n.dataset.person===current.roster[i].id);
      if(!same)b.innerHTML=current.roster.map(drawSeat).join('');
      else current.roster.forEach((s,i)=>{
        const html=drawSeat(s,i),el=old[i],now=current.posts.filter(p=>p.seat===s.id).at(-1);
        if(Number(el.dataset.latest||0)!==(now?.seq||0)){
          el.outerHTML=html;
          const replacement=b.children[i];replacement.classList.add('fresh');setTimeout(()=>replacement.classList.remove('fresh'),3500);
        }else{
          const header=el.querySelector('.seat-top');
          if(!!header.querySelector('.dot')!==!!online(s.id))header.innerHTML=badge(s)+'<span class="seat-id">'+pad(i+1)+' 席</span>';
        }
      });
    }else{
      b.innerHTML=current.posts.map(postCard).join('')||'<div class="empty">'+icon('feed')+'还没有发言</div>';
      if(current.posts.length&&current.live)b.insertAdjacentHTML('beforeend',drawSeen());
    }
  }
  if(stick){pane.scrollTop=pane.scrollHeight;newPosts=0;}
  else pane.scrollTop=reset?0:prev;
  updateBar();
  if(activeDialog==='person'&&focused&&$('sheet').open)personSheet(focused,true);
}
function renderMinutes(m){
  function inline(x){
    const y=x.replace(/\[([^\]]+)\]\((?:<([^>]+)>|([^)]*))\)/g,(_,label,url,plain)=>{
      const dest=url||plain;const target=catalog.find(r=>r.source===dest);
      if(!target)return label;
      return '\u0001'+target.id+'\u0002'+label+'\u0003';
    });
    return esc(y).replace(/\*\*([^*]+?)\*\*/g,'<strong>$1</strong>').replace(/\x60([^\x60]+?)\x60/g,'<code>$1</code>').replace(/\u0001([cg]\d+)\u0002([^\u0003]+)\u0003/g,'<a href="#$1" data-room="$1">$2</a>');
  }
  const t=m.text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n');
  let html='<article class="record"><div class="original">'+icon('sheet')+esc(m.source)+' · '+(m.generated?'来自本场原始汇总与计票':current?'会后整理':'按原档呈现，非逐字发言')+'</div>';
  let section=0,hadTitle=false;
  for(let i=0;i<t.length;i++){
    const line=t[i].trim();if(!line)continue;
    if(/^#\s+/.test(line)&&!hadTitle){hadTitle=true;continue;}
    if(/^#{1,6}\s/.test(line)){const tag=line.startsWith('###')?'h3':'h2';html+='<'+tag+' id="sec'+(++section)+'">'+inline(line.replace(/^#+\s+/,''))+'</'+tag+'>';continue;}
    if(line.startsWith('|')&&/^\|?[\s|:-]+\|/.test((t[i+1]||'').trim())){
      const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|');
      html+='<div class="table-wrap"><table><thead><tr>'+cells(line).map(x=>'<th>'+inline(x)+'</th>').join('')+'</tr></thead><tbody>';
      i++;while(i+1<t.length&&t[i+1].trim().startsWith('|'))html+='<tr>'+cells(t[++i]).map(x=>'<td>'+inline(x)+'</td>').join('')+'</tr>';
      html+='</tbody></table></div>';continue;
    }
    if(/^[-*]\s/.test(line)){html+='<ul><li>'+inline(line.slice(2))+'</li>';while(i+1<t.length&&/^[-*]\s/.test(t[i+1].trim()))html+='<li>'+inline(t[++i].trim().slice(2))+'</li>';html+='</ul>';continue;}
    if(line.startsWith('>')){html+='<blockquote>'+inline(line.slice(1))+'</blockquote>';continue;}
    if(/^\x60{3}/.test(line)){let code=[];while(++i<t.length&&!/^\x60{3}/.test(t[i].trim()))code.push(t[i]);html+='<pre>'+esc(code.join('\n'))+'</pre>';continue;}
    if(/^[-*_]{3,}$/.test(line)){html+='<hr>';continue;}
    html+='<p>'+inline(line)+'</p>';
  }
  return html+'</article>';
}
function resize(){
  const f=$('message');f.style.height='auto';f.style.height=Math.min(145,Math.max(36,f.scrollHeight))+'px';$('send').disabled=busy||!f.value.trim()||!current?.live;
}
function drawQuote(){
  $('quote').hidden=!reply;const ref=getPost(reply);
  $('quote').innerHTML=ref?'<span>回复 #'+ref.seq+'　'+esc(person(ref.seat).name)+'　'+esc(short(ref,90))+'</span><button data-cmd="unquote" class="icon" aria-label="取消引用">'+icon('close')+'</button>':'';
}
function statusClear(){newPosts=0;updateBar();}
async function loadRoom(id){
  try{return await api('room?id='+encodeURIComponent(id),null,id);}
  catch(e){
    if(e.status!==403||!guest(id))throw e;
    sessionStorage.removeItem('bx-guest/'+id);
    toast('原来宾席位已失效，当前身份为发起人');
    return api('room?id='+encodeURIComponent(id),null,id);
  }
}
function leave(){
  if(!page||!current?.live)return;
  const headers={'X-BX-UI':'1','Content-Type':'application/json'};
  if(guest(page))headers['X-BX-Guest']=guest(page);
  fetch('/api/online',{method:'POST',headers,body:JSON.stringify({room:page,sid,leave:true}),keepalive:true}).catch(()=>{});
}
async function pulse(){
  if(!page||!current?.live)return;
  try{await api('online',{room:page,sid});}catch(e){if(e.status===403)toast(e.message);}
}
async function openRoom(id,which,keep=false){
  if(!catalog.some(v=>v.id===id)){if(!catalog.length)empty();return;}
  const it=catalog.find(v=>v.id===id);
  const n=++rev;
  const w=it.hasPosts?(which||(page===id?mode:it.kind==='congress'?'canvas':'seats')):'minutes';
  const m=w==='minutes'&&!it.hasMinutes?'seats':w;
  const old=page;
  if(page)scrollPins[page+'/'+mode]=$('pane').scrollTop;
  if(busy){toast('正在确认刚才的发言');rev--;return;}
  opening=id;dirty=false;
  try{
    const [r,doc]=await Promise.all([
      it.hasPosts?loadRoom(id):null,
      m==='minutes'?api('minutes?id='+encodeURIComponent(id),null,id):null
    ]);
    if(n!==rev)return;
    saveDraft();if(old!==id)leave();dismiss();
    page=id;who=r?.me||'';current=r;minutes=doc;mode=m;
    if(r){it.live=r.live;it.closed=r.closed;}
    opening='';
    if(r){lastSeen[id]=r.posts.length;it.last=r.posts.length;}
    setWhere(id);menu(false);statusClear();nav();positionNav();note(notification);
    showHead();drawContent({reset:true});$('pane').scrollTop=scrollPins[id+'/'+m]||0;
    if(old!==page||!keep)restoreDraft();pulse();if(dirty)queueSync();
  }catch(e){if(n===rev){opening='';note(describe(e));if(!page)$('title').textContent='暂时无法打开会议';}}
}
function empty(){
  $('title').textContent='新建第一场会议';$('phase').hidden=true;$('tabs').replaceChildren();$('count').textContent='';
  $('composer').hidden=true;$('board').className='';$('board').innerHTML='<div class="empty">'+icon('people')+'这里还没有会议。<button data-cmd="new" class="primary">新建会议</button></div>';note(notification);
}
let syncId=0;
async function sync(){
  if(!page||!current)return;
  const id=page,n=++syncId,ver=rev;
  try{
    const r=await loadRoom(id);
    if(n!==syncId||ver!==rev||page!==id)return;
    if(r.posts.length<current.posts.length)return;
    const diff=r.posts.length-current.posts.length,wasLive=current.live;
    if(!diff&&wasLive===r.live&&current.hasMinutes===r.hasMinutes&&current.roster.length===r.roster.length&&who===r.me&&JSON.stringify([r.online,r.seen])===JSON.stringify([current.online,current.seen]))return;
    const pane=$('pane'),isEnd=pane.scrollHeight-pane.clientHeight-pane.scrollTop<75;
    current=r;who=r.me;
    if(wasLive!==r.live){const c=cur();if(c){c.live=r.live;c.closed=r.closed;}}
    if(diff>0){
      lastSeen[id]=r.posts.length;if(cur())cur().last=r.posts.length;
      nav();
      if(mode==='feed'&&!isEnd)newPosts+=diff;
    }
    showHead();
    if(mode!=='minutes')drawContent({stick:diff>0&&mode==='feed'&&isEnd});
  }catch(e){if(n===syncId&&ver===rev){note(describe(e));setTimeout(()=>{if(page===id)queueSync();},2000);}}
}
function queueSync(){
  clearTimeout(drawTimer);drawTimer=setTimeout(sync,70);
}
async function refresh(){
  await list(true);
  if(!page||!cur())await openRoom(active()?.id||catalog[0]?.id);
  else if(current){await sync();note(notification);}
  else await openRoom(page);
}
function signal(msg){
  if(msg.type==='round'&&msg.room!==page){
    const room=catalog.find(r=>r.id===msg.room);
    if(room){
      const state=msg.phase==='round'?'第 '+msg.round+' 轮':({summary:'等待汇总',vote:'表决开始',result:'已出表决结果'})[msg.phase];
      if(state&&room.stage!==state){room.stage=state;toast(room.title+' · '+state);}
    }
  }
  if(opening&&msg.room===opening)dirty=true;
  Tabletop.receive(msg);Motions.receive(msg);
  if(msg.type==='preview'||msg.type==='ink'||msg.type==='round')return;
  if(msg.type==='offline'){connected(false);return;}
  if(msg.type==='hello'){
    const reconnect=!onAir;connected(true);
    if(reconnect&&page){list().then(sync).catch(e=>note(describe(e)));}
    return;
  }
  if(msg.type==='catalog'){
    clearTimeout(changeTimer);
    changeTimer=setTimeout(()=>list().then(()=>{if(!page)openRoom(catalog[0]?.id);else {queueSync();updateLive();}}).catch(e=>note(describe(e))),120);
  }
  if(msg.type==='post'){
    const c=catalog.find(x=>x.id===msg.room);if(c)c.last=Math.max(c.last||0,msg.seq);else list().catch(()=>{});
    if(msg.room!==page)nav();
  }
  if(msg.room!==page||!current)return;
  if(msg.type==='online'){
    current.online=msg.online;
    if(mode==='seats'||mode==='canvas')drawContent();return;
  }
  if(msg.type==='seen'&&current){
    current.seen[msg.seat]=Math.max(current.seen[msg.seat]||0,msg.seq);
    if(mode==='feed'||activeDialog==='person')drawContent();
    return;
  }
  if(msg.type==='post'||msg.type==='roster')queueSync();
}
function listen(){
  const standard=()=>{
    if(channel)return;
    channel=new EventSource('/api/signal');
    channel.onmessage=e=>signal(JSON.parse(e.data));channel.onerror=()=>connected(false);
  };
  if('SharedWorker' in window){
    try{
      shared=new SharedWorker('/listen.js','bx-hall');shared.port.onmessage=e=>signal(e.data);
      shared.onerror=()=>{shared.port.close();shared=null;standard();};
    }catch{standard();}
  }else standard();
}
function openDialog(kind,title,html){
  activeDialog=kind;$('dialog-title').textContent=title;$('dialog-body').innerHTML=html;
  $('dialog-body').scrollTop=0;
  if(!$('sheet').open)$('sheet').showModal();
}
function dismiss(){if($('sheet').open)$('sheet').close();activeDialog='';focused='';}
function personSheet(id,keep){
  const s=person(id),ps=current.posts.filter(p=>p.seat===id);
  const pos=$('dialog-body').scrollTop;
  if(keep&&$('dialog-body').dataset.total===String(ps.length))return;
  focused=id;
  openDialog('person',s.name+' · '+ps.length+' 条发言',ps.map(postCard).join('')||'<p>尚未发言</p>');
  $('dialog-body').dataset.total=ps.length;
  if(keep)$('dialog-body').scrollTop=pos;
}
function newRoom(){
  openDialog('new','新建会议','<label class="field">会议名称<input id="newTitle" maxlength="96" placeholder="这次想讨论什么？" autocomplete="off"></label>'+
    '<label class="field">会议类型<select id="newKind"><option value="custom">小会 · 自由讨论</option><option value="congress">大会 · 画布、三轮与表决</option></select></label><label class="field">议题与资料索引<textarea id="newTopic" placeholder="可选，参会者可自行查阅" maxlength="8000"></textarea></label>'+
    '<p class="assist">新建本机会场，已接入的会话可按编号进入。不会自动调用模型或发送资料。</p><p class="form-err" role="alert"></p>'+
    '<div class="dialog-foot"><button data-cmd="dismiss" class="dialog-action">取消</button><button data-cmd="create" class="primary">创建会议</button></div>');
  $('newTitle').focus();
}
function switchIdentity(){
  const s=person(who);
  const known=JSON.parse(localStorage.getItem('bx-members/'+page)||'[]').filter(v=>current.roster.some(p=>p.id===v.seat)&&v.seat!==who);
  openDialog('identity','本窗口座位','<div class="seat-top">'+badge(s)+'</div>'+
    '<p class="assist">默认以发起人身份发言。可在不同窗口使用不同来宾席位。研究席由各自的会话直接接入。</p>'+
    known.map(v=>'<button class="dialog-action" data-restore="'+v.seat+'">切换至 '+esc(person(v.seat).name)+'</button>').join('')+
    '<label class="field">加入本场的来宾名称<input id="guestName" autocomplete="off" maxlength="16" placeholder="输入你的显示名称"></label>'+
    '<p class="form-err" role="alert"></p><div class="dialog-foot">'+(who!=='float'?'<button data-cmd="float" class="dialog-action">回到发起人座位</button>':'<button data-cmd="dismiss" class="dialog-action">取消</button>')+
    '<button data-cmd="join" class="primary">加入来宾席</button></div>');
}
async function identify(token){
  saveDraft();leave();
  const k='bx-guest/'+page;
  if(token)sessionStorage.setItem(k,token);else sessionStorage.removeItem(k);
  $('composer').hidden=true;retry=null;
  await openRoom(page,mode);
}
async function send(){
  if(busy||!current?.live)return;
  const text=$('message').value.trim();if(!text)return;
  const r=page,receiver=who;
  const key=draftKey();
  const body=retry&&retry.room===r&&retry.text===text&&retry.reply===reply&&retry.actor===who?retry:{room:r,text,reply,id:unique(),actor:who};
  busy=true;retry=body;saveDraft();resize();
  try{
    const response=await api('post',body);
    if(response.post.seat!==receiver||response.post.id!==body.id)throw Error('未确认发言所属座位，请检查原帖');
    retry=null;
    if(page===r&&who===receiver){
      if($('message').value.trim()===text){$('message').value='';sessionStorage.removeItem(key);}
      if(reply===body.reply)reply=0;
      drawQuote();saveDraft();await sync();
      if(mode==='feed')bottom();else if(mode==='seats')$('board').querySelector('[data-person="'+who+'"]')?.scrollIntoView({block:'nearest',behavior:'smooth'});
      $('message').focus();
    }
  }catch(e){note(describe(e)+'。已保留文字，可在本窗口重试。');}
  finally{busy=false;resize();}
}
function bottom(){$('pane').scrollTop=$('pane').scrollHeight;statusClear();}
function jump(seq){
  if(!getPost(seq))return;
  dismiss();mode='feed';statusClear();showHead();drawContent();
  const x=$('board').querySelector('[data-seq="'+Number(seq)+'"]');x?.scrollIntoView({block:'center'});
  x?.classList.add('highlight');setTimeout(()=>x?.classList.remove('highlight'),2600);
}
async function act(el){
  const d=el.dataset;
  if(d.restore){
    const record=JSON.parse(localStorage.getItem('bx-members/'+page)||'[]').find(v=>v.seat===d.restore);
    if(record)await identify(record.token);return;
  }
  if(d.room){await openRoom(d.room);return;}
  if(d.filter){filter=d.filter;nav();return;}
  if(d.mode){
    if(d.mode!==mode)await openRoom(page,d.mode,true);
    return;
  }
  if(d.personOpen){personSheet(d.personOpen);return;}
  if(d.jump){jump(Number(d.jump));return;}
  if(d.reply){dismiss();reply=Number(d.reply);drawQuote();saveDraft();$('message').focus();return;}
  if(d.copy){
    const txt=getPost(Number(d.copy))?.text;
    try{await navigator.clipboard.writeText(txt);toast('已复制原帖');}
    catch{toast('浏览器未允许剪贴板，请选中原文复制');}
    return;
  }
  switch(d.cmd){
    case 'menu':menu(!$('layout').classList.contains('side-open'));break;
    case 'expand':{
      const min=$('layout').classList.toggle('min');
      el.title=min?'展开侧栏':'收起侧栏';el.setAttribute('aria-label',el.title);break;
    }
    case 'refresh':await refresh();toast('已刷新会议列表');break;
    case 'newposts':bottom();break;
    case 'new':newRoom();break;
    case 'create':{
      const t=$('newTitle').value.trim();if(!t)throw Error('请填写会议名称');
      el.disabled=true;try{
        const v=await api('create',{kind:$('newKind').value,title:t,topic:$('newTopic').value},'');
        filter='all';$('finder').value='';
        await list();if(!catalog.some(c=>c.id===v.id))await list();
        await openRoom(v.id);
      }finally{el.disabled=false;}break;
    }
    case 'live':if(active())await openRoom(active().id);break;
    case 'source':openDialog('source','纪要原文','<p class="assist">'+esc(minutes.source)+'</p><pre class="source-text">'+esc(minutes.text)+'</pre>');break;
    case 'topic':openDialog('topic',current.title,'<div class="assist">'+esc(label(current))+'　·　'+esc(current.id)+'</div><div class="source-text">'+esc(current.topic)+'</div><div class="dialog-foot"><button class="dialog-action" data-cmd="dismiss">回到会场</button></div>');break;
    case 'identity':switchIdentity();break;
    case 'float':await identify('');break;
    case 'join':{
      const name=$('guestName').value.trim();
      if(!name)throw Error('请输入来宾名称');
      el.disabled=true;
      try{
        const r=await api('join',{room:page,name});
        const prev=JSON.parse(localStorage.getItem('bx-members/'+page)||'[]');
        localStorage.setItem('bx-members/'+page,JSON.stringify([...prev,r]));
        await identify(r.token);
      }finally{el.disabled=false;}break;
    }
    case 'dismiss':dismiss();break;
    case 'write':$('message').focus();break;
    case 'send':await send();break;
    case 'unquote':reply=0;drawQuote();saveDraft();$('message').focus();break;
    case 'seen':{
      const n=current.posts.length;
      if(n){const id=page,a=who;await api('seen',{room:id,through:n});if(page===id&&a===who){current.seen[a]=n;drawContent();}}
      break;
    }
  }
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button,[data-cmd],a[data-room]');
  if(el){e.preventDefault();act(el).catch(err=>{
    const msg=$('sheet').open&&$('dialog-body').querySelector('.form-err');
    if(msg)msg.textContent=describe(err);else toast(describe(err));
  });}
});
$('finder').addEventListener('input',nav);
$('finder').addEventListener('keydown',e=>{
  if(e.key==='Enter')$('rooms').querySelector('button')?.click();
  if(e.key==='Escape'){$('finder').value='';nav();$('finder').blur();}
});
$('sheet').addEventListener('close',()=>{if(!$('sheet').open){focused='';activeDialog='';}});
$('sheet').addEventListener('click',e=>{
  if(e.target!==$('sheet'))return;
  const r=$('sheet').getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
});
$('message').addEventListener('input',()=>{resize();saveDraft();});
$('message').addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send();}
  if(e.key==='Escape'&&reply){reply=0;drawQuote();saveDraft();}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('sheet').open)menu(false);
  if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.isComposing&&!$('sheet').open&&!['INPUT','TEXTAREA'].includes(e.target.tagName)){
    e.preventDefault();if(window.innerWidth<=820)menu(true);else $('layout').classList.remove('min');
    $('finder').focus();
  }
});
$('pane').addEventListener('scroll',()=>{if(newPosts&&$('pane').scrollHeight-$('pane').clientHeight-$('pane').scrollTop<40)statusClear();});
window.addEventListener('beforeunload',e=>{if(Tabletop.hasUnsent()){e.preventDefault();e.returnValue='';}});
window.addEventListener('pagehide',()=>{Tabletop.undock();saveDraft();leave();shared?.port.postMessage('bye');channel?.close();channel=shared=null;});
window.addEventListener('pageshow',e=>{if(e.persisted){listen();if(mode==='canvas')Tabletop.mount();refresh().catch(()=>{});}});
window.addEventListener('online',()=>refresh().catch(()=>{}));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&current){pulse();queueSync();}});
window.addEventListener('hashchange',()=>{const id=location.hash.slice(1);if(catalog.some(x=>x.id===id))openRoom(id);});
async function init(){
  try{
    await list();
    const id=location.hash.slice(1);
    if(catalog.length)await openRoom(catalog.some(c=>c.id===id)?id:catalog[0].id);else empty();
  }catch(e){connected(false);note(describe(e));}
  listen();
  setInterval(()=>{if(page&&current?.live)pulse();if((!page&&!catalog.length)||!onAir)refresh().catch(()=>{});},11000);
  setInterval(()=>{if(!document.hidden&&current?.live){sync();Motions.check();}},25000);
}
init();
