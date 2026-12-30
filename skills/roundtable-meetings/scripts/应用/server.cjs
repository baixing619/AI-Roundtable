'use strict';
const http=require('node:http'),net=require('node:net');
const fs=require('node:fs'), path=require('node:path'),crypto=require('node:crypto');
const {pipe, RUN, instance, settings, session, sessionFile, write}=require('./paths.cjs');
const {Rooms,Fault,check,FIXED}=require('./rooms.cjs');
const {Rounds}=require('./rounds.cjs');
const {probe}=require('./optional.cjs');
const key=()=>crypto.randomBytes(32).toString('hex');
const boot=crypto.randomUUID(), operator=key();
const secrets=Object.fromEntries(FIXED.filter(a=>a.id!=='float').map(x=>[x.id,key()]));
let url,serving=false;
const listeners=new Set();
const signal=msg=>{const data='data: '+JSON.stringify(msg)+'\n\n';for(const r of listeners){if(r.writableLength>524288)r.destroy();else r.write(data);}};
const rooms=new Rooms(signal);
const canvas=new (require('./canvas.cjs').Canvas)(rooms);
const lock=net.createServer(s=>s.end());
const rounds=new Rounds(rooms);
function attendance(r,s){
  r.enrolled=s.members.length;
  r.outcome=s.phase==='result'&&!!s.summary;
}
async function minutes(id){
  const r=rooms.live.get(id);
  if(!r||r.m.kind!=='congress'||rooms.history.some(h=>h.id===id))return rooms.minutes(id);
  const s=await rounds.state(id,'float');
  check(s.phase==='result'&&s.summary,'汇总和表决尚未完成',404);
  const parts=[{label:'讨论汇总',body:s.summary,roles:[]},
    {label:'逐项票数',body:s.options.map((text,i)=>'• '+text+'　'+s.totals[i]+' 票').join('\n')+'\n\n弃权 '+s.abstain+' 席。'+(s.winners.length>1?'最高票并列。':s.winners.length?'':'全体弃权。'),roles:[]},
    {label:'三轮提交',body:s.history.map(h=>'第 '+h.round+' 轮提交 '+h.members.length+' 人 · '+h.at).join('\n\n'),roles:[]}];
  const text='# '+r.m.title+'\n\n'+parts.map(p=>'## '+p.label+'\n\n'+p.body).join('\n\n');
  return {id,title:r.m.title,kind:'congress',source:'本场汇总与表决 · 自动排版',text,sections:parts,generated:true};
}
const verifyCongress=id=>check(rooms.room(id).m.kind==='congress','普通讨论不使用大会画布和投票',409);
async function seats(id){
  verifyCongress(id);
  const r=rooms.room(id),cfg=settings(),active=new Set(Object.values(cfg.seats||{}));
  const gm=await probe(cfg);
  if(gm.available)active.add('gemini');else active.delete('gemini');
  if(!cfg.pro?.target)active.delete('pro');else active.add('pro');
  const allowed=r.m.roster.filter(s=>s.id!=='float'&&active.has(s.id)).map(s=>s.id);
  return {enabled:allowed,gemini:gm};
}
const assets={
  '/':['index.html','text/html'], '/ui.css':['ui.css','text/css'], '/app.js':['app.js','text/javascript'],
  '/icons.js':['icons.js','text/javascript'],'/listen.js':['listen.js','text/javascript'],
  '/process.js':['process.js','text/javascript'],
  '/logo.svg':['logo.svg','image/svg+xml'],'/canvas.js':['canvas.js','text/javascript'],'/canvas.css':['canvas.css','text/css']
};
function cleanError(e) {
  if(e instanceof Fault)return {status:e.status,message:e.message};
  if(e.code==='HISTORY_NOT_FOUND')return {status:404,message:'暂时无法读取这份纪要'};
  if(e.code==='EEXIST')return {status:409,message:'已有记录，未覆盖。请刷新核对'};
  console.error(iso(),e.code||e.name,String(e.message).slice(0,200));
  return {status:503,message:'资料目录暂时无法读写，原稿未被替换。请检查资料盘连接并重试'};
}
function iso(){return new Date().toISOString();}
async function body(req){
  check(req.headers['content-type']?.split(';')[0]==='application/json','仅接受 JSON',415);
  let bytes=0,parts=[];
  for await(const part of req){bytes+=part.length;check(bytes<=96000,'内容过长',413);parts.push(part);}
  try{
    const v=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!v||typeof v!=='object'||Array.isArray(v))throw Error();
    return v;
  }catch{throw new Fault(400,'请求格式错误');}
}
function json(res,status,data){
  if(res.destroyed||res.writableEnded)return;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));
}
async function handle(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  check(serving,'正在打开会场',503);
  check(req.headers.host===url.slice(7,-1),'请用本机链接访问',403);
  const origin=req.headers.origin;
  check((!origin||origin+'/'===url)&&(!req.headers['sec-fetch-site']||['same-origin','none'].includes(req.headers['sec-fetch-site'])),'仅同源本机访问',403);
  const u=new URL(req.url,url);check(u.origin+'/'===url,'请求源异常',403);
  const p=u.pathname;
  const h=req.headers['x-bx-key'];
  const admin=!!h&&h===operator;
  const actor=Object.keys(secrets).find(k=>secrets[k]===h);
  check(!h||actor||admin,'会场连接已刷新',403);
  const who=id=>rooms.seat(id,actor,req.headers['x-bx-guest']);
  if(req.method==='GET'){
    if(Object.hasOwn(assets,p)){
      const [f,type]=assets[p];
      const bytes=await fs.promises.readFile(path.join(__dirname,'public',f));
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(bytes);return;
    }
    if(p==='/api/ping')return json(res,200,{app:'bx-table',instance,boot});
    if(p==='/api/signal'){
      res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8',Connection:'keep-alive','X-Accel-Buffering':'no'});
      res.write('retry: 1200\ndata: '+JSON.stringify({type:'hello',boot})+'\n\n');
      listeners.add(res);res.once('close',()=>listeners.delete(res));return;
    }
    const id=u.searchParams.get('id');
    if(p==='/api/rooms'){
      if((u.searchParams.get('check')==='1'||Date.now()-rooms.lastIndex>45000)&&!rooms.scanning){
        rooms.scanning=rooms.refresh().finally(()=>{rooms.scanning=null;});
        await rooms.scanning;
      }
      return json(res,200,rooms.catalog());
    }
    if(p==='/api/room'){
      const v=rooms.view(id);v.me=who(id);return json(res,200,v);
    }
    if(p==='/api/canvas'){verifyCongress(id);return json(res,200,await canvas.snapshot(id,who(id)));}
    if(p==='/api/seats')return json(res,200,await seats(id));
    if(p==='/api/round'){
      verifyCongress(id);return json(res,200,await rounds.state(id,who(id)));
    }
    if(p==='/api/delta'){
      const r=rooms.room(id),after=Number(u.searchParams.get('after')||0);
      check(Number.isInteger(after)&&after>=0&&after<=r.posts.length,'请用有效游标');
      return json(res,200,{room:id,me:who(id),through:r.posts.length,closed:!!r.m.closed,posts:r.posts.slice(after).map(p=>[p.seq,p.seat,p.reply,p.text])});
    }
    if(p==='/api/minutes')return json(res,200,await minutes(id));
    if(p==='/api/wait'){
      check(actor||req.headers['x-bx-guest']||req.headers['x-bx-ui']==='1','需要席位',403);
      const a=who(id),after=Number(u.searchParams.get('after')),ms=Math.min(27000,Math.max(300,Number(u.searchParams.get('ms'))||24000));
      await rooms.wait(id,a,after,ms,res);
      const r=rooms.room(id);
      return json(res,200,{room:id,me:a,closed:r.m.closed,through:r.posts.length,posts:r.posts.slice(after)});
    }
    throw new Fault(404,'入口不存在');
  }
  check(req.method==='POST','方法不支持',405);
  check(admin||actor||(origin+'/'===url&&req.headers['x-bx-ui']==='1'),'仅接受本机页面或已接入的席位',403);
  const v=await body(req),id=v.room;
  if(p==='/api/stop'&&admin){json(res,200,{ok:true});return setTimeout(stop,80);}
  if(p==='/api/preview'&&!admin){verifyCongress(id);canvas.preview(id,who(id),v);return json(res,200,{ok:true});}
  if(p==='/api/online'){
    const a=who(id);
    if(v.leave===true)rooms.depart(id+'/'+a+'/'+v.sid);
    else if(!rooms.room(id).m.closed)rooms.arrive(id,a,v.sid);
    return json(res,200,{ok:true});
  }
  const result=await rooms.serial(async()=>{
    if(p==='/api/create'&&!actor)return rooms.create(v,admin);
    if(p==='/api/join'&&!actor&&!admin)return rooms.join(id,v.name);
    if(p==='/api/draw'&&!admin){verifyCongress(id);return canvas.commit(id,who(id),v);}
    if(p==='/api/round'&&!admin){
      verifyCongress(id);
      if(v.op==='start'){
        const candidates=await seats(id);
        const skipped=[];
        let m=v.members===undefined?candidates.enabled:v.members;
        check(Array.isArray(m),'请勾选参加席位');
        if(m.includes('gemini')&&!candidates.gemini.available){
          m=m.filter(s=>s!=='gemini');skipped.push({seat:'gemini',reason:candidates.gemini.reason});
        }
        if(m.includes('pro')&&!settings().pro?.target){
          m=m.filter(s=>s!=='pro');skipped.push({seat:'pro',reason:'没有绑定外审会话'});
        }
        check(m.length,'没有可用席位，请选择在场成员',409);
        const out=await rounds.perform(id,who(id),{...v,members:m});
        attendance(rooms.room(id),out);return {...out,skipped};
      }
      const res=await rounds.perform(id,who(id),v);
      attendance(rooms.room(id),res);
      if(res.phase==='result')signal({type:'catalog',room:id});
      return res;
    }
    if(p==='/api/post'&&!admin)return rooms.append(id,who(id),v);
    if(p==='/api/seen'&&!admin)return rooms.seen(id,who(id),v.through);
    if(p==='/api/close'&&(admin||(!actor&&who(id)==='float'&&id.startsWith('u')))){
      if(rooms.room(id).m.kind==='congress'){
        const s=await rounds.state(id,'float');
        check(['open','result'].includes(s.phase),'大会尚未完成，先核实在途成员与投票',409);
      }
      return rooms.close(id);
    }
    if(p==='/api/original'&&admin){
      check(FIXED.some(s=>s.id===v.seat&&s.id!=='float'),'原始席位无效');
      return rooms.append(id,v.seat,v,true);
    }
    throw new Fault(404,'未开放的操作');
  });
  json(res,200,result);
}
const app=http.createServer((req,res)=>{handle(req,res).catch(e=>{
  if(res.headersSent){res.destroy();return;}
  const err=cleanError(e);json(res,err.status,{error:err.message});
});});
app.headersTimeout=10000;app.requestTimeout=40000;
app.on('clientError',(_,s)=>s.destroy());
function listen(server,opts){
  return new Promise((resolve,reject)=>{
    const fail=err=>{server.off('listening',ok);reject(err);};
    const ok=()=>{server.off('error',fail);resolve();};
    server.once('error',fail);server.once('listening',ok);server.listen(opts);
  });
}
async function stop(){
  if(!serving)return;
  serving=false;
  for(const r of listeners)r.end();
  for(const w of rooms.waiters.values())w.finish();
  app.close();await rooms.writes;lock.close();process.exit(0);
}
async function main(){
  try{await listen(lock,pipe);}catch(e){if(e.code==='EADDRINUSE')return;throw e;}
  await rooms.start();
  for(const [id,r] of rooms.live)if(r.m.kind==='congress'){
    try{attendance(r,await rounds.state(id,'float'));}catch{rooms.issues.push('大会 '+id+' 的状态需要核对');}
  }
  let port=settings().port;
  if(!Number.isInteger(port)||port<1024||port>65535)port=41739;
  const preferred=port;
  try{
    const old=session();
    if(old&&old.instance===instance&&old.preferred===preferred&&/^http:\/\/127\.0\.0\.1:\d{4,5}\/$/.test(old.url)){
      const previous=Number(new URL(old.url).port);
      if(previous>=1024&&previous<=65535)port=previous;
    }
  }catch{}
  try{await listen(app,{host:'127.0.0.1',port,exclusive:true});}
  catch(e){if(!['EADDRINUSE','EACCES'].includes(e.code))throw e;await listen(app,{host:'127.0.0.1',port:0,exclusive:true});}
  url='http://127.0.0.1:'+app.address().port+'/';
  write(sessionFile,{url,instance,preferred,boot,pid:process.pid,operator,secrets});
  serving=true;
  setInterval(()=>{for(const r of listeners)r.write(': ping\n\n');},12000).unref();
  setInterval(()=>rooms.sweep(),4000).unref();
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
main().catch(err=>{console.error(iso(),err.code||'START',err.message);process.exit(1);});
