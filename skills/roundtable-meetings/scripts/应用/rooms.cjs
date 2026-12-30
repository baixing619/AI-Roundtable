'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {HOME, settings} = require('./paths.cjs');
const {listHistory, readHistory} = require('./history.cjs');

const FIXED = Object.freeze([
  ['host','主持','Codex','star'],
  ['memory','记忆','Codex','ring'],
  ['error','误差','Codex','cross'],
  ['inquiry','询问','Codex','spark'],
  ['compass','留史','主线审查','compass'],
  ['fresh','独立','无历史审查','prism'],
  ['gemini','实作','反重力 · 可选','gem'],
  ['pro','外审','外部席','petal'],
  ['float','发起人','用户','moon']
].map(([id,name,group,icon])=>({id,name,group,icon})));
const idOK = s => typeof s === 'string' && /^(?:[cg][1-9]\d{0,6}|u[0-9a-z]{8,22})$/.test(s);
const iso = x => new Date(x).toISOString();
const localDate = x => { const d = new Date(x);return iso(d.getTime()-d.getTimezoneOffset()*60000).slice(0,10); };
const digest = text => crypto.createHash('sha256').update(text).digest('hex');
class Fault extends Error { constructor(code,msg){super(msg);this.status=code;} }
function check(ok,msg,status=400){if(!ok)throw new Fault(status,msg);}
function content(raw,max,empty=false){
  check(typeof raw === 'string','内容格式错误');
  const v = raw.replace(/\r\n?/g,'\n').trim();
  check((empty||v.length) && v.length<=max && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v),'请检查内容，限制 '+max+' 字');
  return v;
}
const maxBytes=16*1024*1024;
const sameFile=(a,b)=>a.dev===b.dev&&a.ino===b.ino;
const sameValue=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function storagePath(p){
  const full=path.resolve(p);
  check(!/^(?:c:|[\\/]{2}[?.][\\/])/i.test(full),'资料目录请使用非 C 盘的普通路径',503);
  return full;
}
async function directory(d,create=false){
  const full=storagePath(d),root=path.parse(full).root;
  let part=root,st;
  // 先查父目录再创建末级目录，不通过联接创建文件。
  for(const segment of full.slice(root.length).split(path.sep)){
    part=path.join(part,segment);
    if(create&&part===full&&part!==root){
      storagePath(await fs.realpath(path.dirname(full)));
      try{await fs.mkdir(part);}catch(e){if(e.code!=='EEXIST')throw e;}
    }
    st=await fs.lstat(part,{bigint:true});
    check(st.isDirectory()&&!st.isSymbolicLink(),'资料目录不可用，未读写链接',503);
  }
  storagePath(await fs.realpath(full));
  return st;
}
async function fileInfo(file,optional=false){
  let st;
  try{st=await fs.lstat(file,{bigint:true});}
  catch(e){if(optional&&e.code==='ENOENT')return null;throw e;}
  check(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1n&&st.size<=maxBytes,'资料文件异常或指向链接',503);
  return st;
}
// 批量装入同一目录时，目录检查在该批开始处做一次。
async function readRecord(file){
  const before=await fileInfo(file);
  const h=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
  try{
    const opened=await h.stat({bigint:true});
    check(sameFile(before,opened)&&opened.isFile()&&opened.nlink===1n&&opened.size<=maxBytes,'读取期间资料已变动',503);
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await h.readFile()));
  }finally{await h.close();}
}
async function read(file){
  file=storagePath(file);
  await directory(path.dirname(file));
  return readRecord(file);
}
async function publishNew(tmp,file){
  // 同卷硬链接的创建不会替换已有文件。无硬链接支持的资料卷也必须排他创建。
  try{await fs.link(tmp,file);}
  catch(e){
    if(!['ENOTSUP','EOPNOTSUPP','ENOSYS','EPERM','EXDEV','EINVAL'].includes(e.code))throw e;
    await fs.copyFile(tmp,file,constants.COPYFILE_EXCL);
  }
}
async function save(file,value,create=false,expected){
  file=storagePath(file);
  const parent=path.dirname(file),folder=await directory(parent);
  const old=await fileInfo(file,true);
  check(!create||!old,'记录已存在，未覆盖',409);
  if(expected!==undefined){
    check(old?sameValue(await readRecord(file),expected):expected===null,'原记录已变化，未覆盖',409);
  }
  const payload=JSON.stringify(value);
  check(payload!==undefined&&Buffer.byteLength(payload)+1<=maxBytes,'资料内容无效或过大',413);
  const tmp=file+'.'+crypto.randomUUID()+'.part';
  const h=await fs.open(tmp,'wx',0o600);
  let tmpInfo,moved=false;
  try{
    try{
      tmpInfo=await h.stat({bigint:true});
      await h.writeFile(payload+'\n','utf8');await h.sync();
    }finally{await h.close();}
    check(sameFile(folder,await directory(parent))&&sameFile(tmpInfo,await fileInfo(tmp)),'保存时资料路径已变动',503);
    if(!old)await publishNew(tmp,file);
    else{
      const now=await fileInfo(file,true);
      check(now&&sameFile(old,now)&&old.mtimeNs===now.mtimeNs&&old.ctimeNs===now.ctimeNs&&old.size===now.size,
        '原记录已变化，未覆盖',409);
      await fs.rename(tmp,file);moved=true;
    }
  }catch(e){
    if(e.code==='EEXIST')throw new Fault(409,'记录已存在，未覆盖');
    throw e;
  }finally{
    if(!moved&&tmpInfo){
      // 只收尾本次独占建立的暂存名。重命名已完成但回执中断时，这个名字已不存在。
      try{
        const st=await fs.lstat(tmp,{bigint:true});
        if(st.isFile()&&sameFile(tmpInfo,st)&&sameFile(folder,await directory(parent)))await fs.unlink(tmp);
      }catch(e){if(e.code!=='ENOENT')throw e;}
    }
  }
  // 回读失败时仅重读，不重复写入。持续故障交由会场在下一次操作前对账。
  let actual;
  try{actual=await readRecord(file);}catch{actual=await read(file);}
  check(JSON.stringify(actual)===payload,'写入后核对失败，请核记录后再试',503);
}
function row(meta,extra={}){
  const {id,title,kind,no,batch,date,created,closed}=meta;
  return {id,title,kind,no,batch,date,created,closed,live:!closed,hasPosts:true,...extra};
}
function verify(post,i,roster){
  check(post.seq===i && roster.some(a=>a.id===post.seat) && typeof post.text==='string' &&
    post.text.trim() && post.text.length<=12000 && typeof post.id==='string' &&
    Number.isInteger(post.reply)&&post.reply>=0&&post.reply<i&&Number.isFinite(Date.parse(post.at)),'发言序号或来源不完整',503);
}
class Rooms {
  constructor(notify){
    this.notify=notify;this.live=new Map();this.history=[];this.issues=[];this.waiters=new Map();
    this.visitors=new Map();this.active='';this.writes=Promise.resolve();
    const cfg=settings();
    this.root=cfg.root?path.resolve(HOME,cfg.root):path.join(HOME,'会议资料');
    this.dir=path.join(this.root,'共享会场');this.local=!cfg.root;
  }
  async start(){
    if(this.local)await directory(this.root,true);
    await directory(this.root);
    await directory(this.dir,true);
    const index=await fs.readdir(this.dir,{withFileTypes:true});
    for(const ent of index){
      if(!idOK(ent.name) || !ent.isDirectory())continue;
      try{await this.load(ent.name);}catch(e){this.issues.push('会议 '+ent.name+' 资料不完整，保留原件，暂不接受发言');}
    }
    await this.refresh();
  }
  async refresh(){
    // 上一次写入后资料盘仍未恢复时，主动刷新列表也能触发对账，无需另发一帖。
    for(const [id,r] of this.live)if(r.dirty)await this.change(id,()=>{}).catch(()=>{});
    try{this.history=await listHistory(this.root);this.historyIssue='';}
    catch(e){this.historyIssue=e.code==='HISTORY_DUPLICATE_ID'?'发现同编号纪要，已暂停更新索引':'未能刷新往届纪要，保留上次索引';}
    this.lastIndex=Date.now();
  }
  async load(id,previous){
    check(idOK(id),'会议编号无效');
    const dir=path.join(this.dir,id);
    await directory(dir);
    const m=await readRecord(path.join(dir,'room.json'));
    check(m.id===id&&m.version===1&&Array.isArray(m.roster),'会议信息异常');
    const files=(await fs.readdir(dir)).filter(n=>/^\d{8}\.json$/.test(n)).sort();
    const posts=[],ids=new Set();
    for(let n=0;n<files.length;n+=24){
      const batch=await Promise.all(files.slice(n,n+24).map(f=>readRecord(path.join(dir,f))));
      for(const p of batch){
        verify(p,posts.length+1,m.roster);
        check(Number(files[posts.length].slice(0,8))===p.seq&&!ids.has(p.id),'发言文件编号异常',503);
        posts.push(p);ids.add(p.id);
      }
    }
    const state=await readRecord(path.join(dir,'seen.json')).catch(e=>{if(e.code==='ENOENT')return undefined;throw e;});
    const seen=state===undefined?{}:state;
    check(seen&&typeof seen==='object'&&!Array.isArray(seen),'阅毕记录异常',503);
    for(const [k,v] of Object.entries(seen))check(m.roster.some(s=>s.id===k)&&Number.isInteger(v)&&v>=0&&v<=posts.length,'阅毕记录异常');
    const data={m,dir,posts,seen,hasSeen:state!==undefined,dirty:false};
    if(!previous){this.live.set(id,data);return;}
    // 对账只接纳同一场会议的延续。已确认的历史、座位、阅毕进度和闭会状态均不得回退。
    const old=previous.m;
    check(m.created===old.created&&(!old.closed||old.closed===m.closed)&&
      old.roster.every((s,i)=>sameValue(s,m.roster[i]))&&
      Object.entries(old.keys).every(([k,v])=>m.keys[k]===v)&&
      previous.posts.every((p,i)=>sameValue(p,posts[i]))&&
      Object.entries(previous.seen).every(([k,v])=>seen[k]>=v),'资料与已确认记录不一致，未覆盖',409);
    const count=previous.posts.length,priorSeen=previous.seen;
    Object.assign(previous,data);
    if(old.roster.length!==m.roster.length)this.notify({type:'roster',room:id});
    for(const p of posts.slice(count))this.notify({type:'post',room:id,seq:p.seq,seat:p.seat});
    for(const [seat,seq] of Object.entries(seen))if(seq>(priorSeen[seat]||0))this.notify({type:'seen',room:id,seat,seq});
    if(old.closed!==m.closed)this.notify({type:'catalog',room:id});
    if(count!==posts.length||old.closed!==m.closed)this.release(id);
  }
  async change(id,fn){
    const r=this.room(id);
    // HTTP 层已有调度，模块直接调用也按房间排队，避免并发占用相同序号。
    const next=(r.pending||Promise.resolve()).then(async()=>{
      if(r.dirty)await this.load(id,r);
      return fn(r);
    });
    r.pending=next.then(()=>{},()=>{});
    return next;
  }
  async commit(r,name,value,create,expected){
    try{await save(path.join(r.dir,name),value,create,expected);}
    catch(e){
      r.dirty=true;
      // 磁盘可能已完成发布而进程未收到回执。能当场对账就返回成功，否则保留原编号等待重试。
      try{await this.load(r.m.id,r);}catch{}
      if(!r.dirty){
        const actual=name==='room.json'?r.m:name==='seen.json'?r.seen:r.posts[value.seq-1];
        if(sameValue(actual,value))return false;
        // 另一实例已确认同一原帖时，服务端时间戳可以不同，仍应返回原序号。
        if(value.seq&&actual&&['seq','id','seat','text','reply','origin','sha'].every(k=>actual[k]===value[k]))return false;
      }
      if(e instanceof Fault)throw e;
      throw new Fault(503,'未能确认写入，请核对记录并用原编号重试');
    }
    return true;
  }
  serial(fn){
    const next=this.writes.then(fn);
    this.writes=next.catch(()=>{});
    return next;
  }
  catalog(){
    const items=[...this.live.values()].map(r=>row(r.m,{last:r.posts.length,
      lastAt:r.posts.at(-1)?.at||r.m.created, reservedSeats:r.m.roster.length,participants:r.m.kind==='congress'?r.enrolled||0:new Set(r.posts.map(p=>p.seat)).size,hasMinutes:!!r.outcome||this.history.some(x=>x.id===r.m.id)}))
      .sort((a,b)=>Number(b.live)-Number(a.live)||b.created.localeCompare(a.created));
    for(const h of this.history){
      if(!this.live.has(h.id))items.push({...h,live:false,hasPosts:false,hasMinutes:true});
    }
    items.sort((a,b)=>Number(b.live)-Number(a.live)||b.date.localeCompare(a.date)||
      ((b.order||this.history.find(x=>x.id===b.id)?.order||99999)-(a.order||this.history.find(x=>x.id===a.id)?.order||99999))||
      (b.created||'').localeCompare(a.created||''));
    const pending=[...this.live].filter(([,r])=>r.dirty).map(([id])=>'会议 '+id+' 的写入结果待核对，请刷新');
    return {items,defaultId:items[0]?.id||'',issues:[...this.issues,...pending,this.historyIssue].filter(Boolean)};
  }
  room(id){
    check(idOK(id)&&this.live.has(id),'该会场不存在或只有往届纪要',404);
    return this.live.get(id);
  }
  view(id){
    const r=this.room(id);
    const {keys,...publicData}=r.m;
    return {...publicData,hasPosts:true,live:!r.m.closed,posts:r.posts,seen:r.seen,
      online:this.here(id),hasMinutes:!!r.outcome||this.history.some(x=>x.id===id)};
  }
  async minutes(id){
    check(idOK(id)&&this.history.some(x=>x.id===id),'没有这份纪要',404);
    return readHistory(this.root,id);
  }
  async create(input,internal){
    const id=internal&&input.id?input.id:'u'+Date.now().toString(36)+crypto.randomBytes(3).toString('hex');
    check(idOK(id)&&!this.live.has(id)&&!this.history.some(h=>h.id===id),'编号无效或已存在',409);
    const title=content(input.title,96);const topic=content(input.topic||'',8000,true);
    check(!/[\n\t]/.test(title),'请使用单行议题名');
    const created=iso(Date.now());
    const batch=internal&&Number.isInteger(input.batch)&&input.batch>0?input.batch:null;
    const names=settings().labels||{};
    const profiles=FIXED.map(r=>{
      const n=names[r.id]||{};
      return {...r,name:content(n.name||r.name,16),group:content(n.group||r.group,24)};
    });
    check(new Set(profiles.map(s=>s.name)).size===profiles.length,'各席名称需不同');
    const m={version:1,id,title,topic,kind:({c:'council',g:'congress',u:input.kind==='congress'?'congress':'custom'})[id[0]],
      no:id[0]==='u'?null:Number(id.slice(1)),batch,created,date:localDate(created),closed:null,roster:profiles,keys:{}};
    const dir=path.join(this.dir,id);
    await directory(this.dir);
    await fs.mkdir(dir);
    await save(path.join(dir,'room.json'),m,true);
    this.live.set(id,{m,dir,posts:[],seen:{}});
    this.notify({type:'catalog',room:id});
    return row(m);
  }
  async writable(r){
    check(!r.m.closed,'这场会议已结束，原帖保持只读',409);
    const disk=await read(path.join(r.dir,'room.json'));
    if(!sameValue(disk,r.m)){r.dirty=true;throw new Fault(409,'会场已变化，请重新连接');}
  }
  join(id,name){return this.change(id,r=>this.joinSeat(r,id,name));}
  async joinSeat(r,id,name){
    name=content(name,16);
    check(/^[\p{L}\p{N}\p{M} _-]+$/u.test(name),'昵称只支持文字、数字、横线或空格');
    const key=x=>x.normalize('NFKC').replace(/\s/g,'').toLowerCase();
    check(!r.m.roster.some(a=>[a.name,a.group,a.id].some(n=>key(n)===key(name))),'这个座位名已在使用',409);
    check(r.m.roster.length<80,'会场席位已满',409);
    await this.writable(r);
    const token=crypto.randomBytes(24).toString('hex');
    const seat={id:'v'+crypto.randomBytes(6).toString('hex'),name,group:'本机来宾',icon:'visitor'};
    const m={...r.m,roster:r.m.roster.concat(seat),keys:{...r.m.keys,[digest(token)]:seat.id}};
    if(await this.commit(r,'room.json',m,false,r.m)){
      r.m=m;this.notify({type:'roster',room:id});
    }
    return {seat:seat.id,token};
  }
  seat(id,agent,token){
    const r=this.room(id);
    const who=agent||(!token?'float':r.m.keys[digest(token)]);
    check(who&&r.m.roster.some(k=>k.id===who),'座位授权无效，请重新加入',403);
    return who;
  }
  append(id,who,body,allowImport=false){return this.change(id,r=>this.appendPost(r,id,who,body,allowImport));}
  async appendPost(r,id,who,body,allowImport){
    const text=content(body.text,12000);
    const reply=body.reply??0;
    check(Number.isInteger(reply)&&reply>=0&&reply<=r.posts.length,'引用的发言不存在');
    check(typeof body.id==='string'&&/^[a-zA-Z0-9_-]{12,96}$/.test(body.id),'需要有效发言编号');
    const old=r.posts.find(x=>x.id===body.id);
    if(old){
      check(old.seat===who&&old.text===text&&old.reply===reply,'不同发言不能共用编号',409);
      return {post:old,repeat:true};
    }
    await this.writable(r);
    const post={seq:r.posts.length+1,id:body.id,at:iso(Date.now()),seat:who,text,reply,origin:who==='float'||who.startsWith('v')?'browser':who==='pro'?'mirror':'seat'};
    if(allowImport){
      check(typeof body.sha==='string' && /^[a-f0-9]{64}$/.test(body.sha),'原件缺少摘要');
      post.origin=who==='pro'?'mirror':'original';post.sha=body.sha;post.at=iso(body.at);
    }
    verify(post,r.posts.length+1,r.m.roster);
    const file=String(post.seq).padStart(8,'0')+'.json';
    if(!await this.commit(r,file,post,true))return {post:r.posts[post.seq-1],repeat:true};
    r.posts.push(post);
    this.notify({type:'post',room:id,seq:post.seq,seat:who});
    this.release(id);
    return {post,repeat:false};
  }
  seen(id,who,u){return this.change(id,r=>this.confirmSeen(r,id,who,u));}
  async confirmSeen(r,id,who,u){
    check(r.m.roster.some(s=>s.id===who),'座位无效',403);
    check(Number.isInteger(u)&&u>=1&&u<=r.posts.length,'超出已发言范围');
    if((r.seen[who]||0)>=u)return {seen:r.seen[who]};
    await this.writable(r);
    const s={...r.seen,[who]:u};
    if(await this.commit(r,'seen.json',s,false,r.hasSeen?r.seen:null)){
      r.seen=s;r.hasSeen=true;this.notify({type:'seen',room:id,seat:who,seq:u});
    }
    return {seen:u};
  }
  close(id){return this.change(id,r=>this.closeRoom(r,id));}
  async closeRoom(r,id){
    if(r.m.closed)return row(r.m);
    await this.writable(r);
    const m={...r.m,closed:iso(Date.now())};
    if(await this.commit(r,'room.json',m,false,r.m)){
      r.m=m;this.notify({type:'catalog',room:id});this.release(id);
    }
    await this.refresh();return row(m);
  }
  here(id){return [...new Set([...this.visitors.values()].filter(x=>x.room===id&&x.until>Date.now()).map(x=>x.who))];}
  arrive(id,who,sid,ttl=28000){
    check(typeof sid==='string'&&/^[\w-]{8,96}$/.test(sid),'会话标识无效');
    const first=!this.here(id).includes(who);
    const token=id+'/'+who+'/'+sid;
    this.visitors.set(token,{room:id,who,until:Date.now()+ttl});
    if(first)this.notify({type:'online',room:id,online:this.here(id)});
    return token;
  }
  depart(token){
    const v=this.visitors.get(token);
    if(v){this.visitors.delete(token);if(!this.here(v.room).includes(v.who))this.notify({type:'online',room:v.room,online:this.here(v.room)});}
  }
  sweep(){for(const [k,v] of this.visitors)if(v.until<=Date.now())this.depart(k);}
  wait(id,who,after,ms,res){
    const r=this.room(id);
    check(Number.isInteger(after)&&after>=0&&after<=r.posts.length,'游标超出当前记录');
    if(after<r.posts.length||r.m.closed)return Promise.resolve();
    const token=this.arrive(id,who,crypto.randomUUID(),ms+1000);
    return new Promise(resolve=>{
      let done=false;
      const finish=()=>{
        if(done)return;done=true;
        clearTimeout(timer);res.off('close',finish);this.waiters.delete(token);this.depart(token);resolve();
      };
      const timer=setTimeout(finish,ms);
      this.waiters.set(token,{id,finish});res.once('close',finish);
    });
  }
  release(id){for(const x of this.waiters.values())if(x.id===id)x.finish();}
}
module.exports={Rooms,Fault,check,FIXED,directory,read,save};
