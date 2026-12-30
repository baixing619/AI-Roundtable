'use strict';
// 本机研究会话端。JSON 发言走标准输入，正文不作为系统命令。
const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');
const {existing,settings,HOME}=require('./paths.cjs');
const {boot}=require('./boot.cjs');
const args=process.argv.slice(2);
const ext=['--gemini','--external'].includes(args[0])?args.shift():'';
const [cmd,room,param,limit]=args;
const output=x=>process.stdout.write(JSON.stringify(x)+'\n');
const abort=m=>{throw Error(m);};
function input(){return fs.readFileSync(0,'utf8').replace(/^\uFEFF/,'').trim();}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
async function main(){
  const cfg=settings();
  const mapping=cfg.seats||{};
  const bound=mapping[process.env.CODEX_THREAD_ID];
  if(ext==='--external'&&(!cfg.pro?.target||bound!=='host'))abort('请核对已授权外审的真实会话回执');
  if(ext==='--gemini'&&!cfg.gemini?.target)abort('没有绑定反重力席位');
  const role=ext==='--gemini'?'gemini':ext==='--external'?'pro':bound;
  const admin=['create','import','close','stop'].includes(cmd);
  if(admin&&role!=='host'&&!(cmd==='stop'&&!cfg.root))abort('只有本地主持入口可执行此操作');
  if(!role&&!['list','read','minutes','canvas'].includes(cmd)&&!admin)abort('此会话还没有分配座位，未代发');
  const session=cmd==='stop'?await existing():await boot();
  if(!session)return output({ok:true,running:false});
  const key=admin?session.operator:session.secrets[role];
  async function request(endpoint,data,ms=35000){
    const headers={'content-type':'application/json'};
    if(key)headers['x-bx-key']=key;
    const s=await fetch(session.url+'api/'+endpoint,{redirect:'error',method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(ms)});
    const r=await s.json();if(!s.ok)abort(r.error||'未收到会场确认');return r;
  }
  const uri='?id='+encodeURIComponent(room||'');
  switch(cmd){
    case 'list':return output(await request('rooms?check=1'));
    case 'new':return output(await request('delta'+uri+'&after='+Number(param||0)));
    case 'round':return output(await request('round'+uri));
    case 'available':return output(await request('seats'+uri));
    case 'action':return output(await request('round',{...JSON.parse(input()),room}));
    case 'submit':case 'retract':case 'vote':case 'join':case 'leave':case 'start':case 'ballot':{
      const st=await request('round'+uri);
      if(cmd==='submit'&&(!param||Number(param)!==st.round))abort('请核对并注明正在提交的轮号');
      if(cmd==='vote'&&(param===undefined||st.phase!=='vote'))abort('请在投票阶段指定选项号或 -1 弃权');
      const extra=cmd==='ballot'?JSON.parse(input()):cmd==='start'&&param?{members:param.split(',')}:cmd==='vote'?{choice:Number(param)}:{};
      const response=await request('round',{...extra,room,op:cmd,round:st.round,rev:st.rev});
      return output({phase:response.phase,round:response.round,rev:response.rev,submitted:response.submitted,voted:response.voted,skipped:response.skipped});
    }
    case 'listen':{
      const expected=Number(param),ms=Math.min(300,Math.max(1,Number(limit)||60))*1000;
      const pre=await request('round'+uri);
      if(pre.rev>expected||pre.closed)return output([pre.rev,pre.phase,pre.round,!!pre.closed]);
      const controller=new AbortController();const stop=setTimeout(()=>controller.abort(),ms);
      try{
        const resp=await fetch(session.url+'api/signal',{headers:{'x-bx-key':key},redirect:'error',signal:controller.signal});
        let part='';const dec=new TextDecoder();
        listenloop:for await(const line of resp.body){
          part+=dec.decode(line,{stream:true});const events=part.split('\n\n');part=events.pop();
          for(const evt of events){
            const raw=evt.split('\n').find(s=>s.startsWith('data: '));if(!raw)continue;
            const msg=JSON.parse(raw.slice(6));
            if((msg.type==='round'||msg.type==='catalog')&&msg.room===room)break listenloop;
            if(msg.type==='hello'&&(await request('round'+uri)).rev>expected)break listenloop;
          }
        }
      }catch(e){if(!controller.signal.aborted)throw e;}finally{clearTimeout(stop);controller.abort();}
      const r=await request('round'+uri);
      return output([r.rev,r.phase,r.round,!!r.closed]);
    }
    case 'canvas':return output(await request('canvas'+uri));
    case 'draw':{
      const d=JSON.parse(input()),id=d.id||crypto.randomUUID();
      try{return output(await request('draw',{...d,room,id}));}catch(e){abort('落笔编号 '+id+'　'+e.message+'，先按编号查看画布');}
    }
    case 'minutes':return output(await request('minutes'+uri));
    case 'read':{
      const r=await request('room'+uri);if(!role)r.me='observer';
      if(param!==undefined)r.posts=r.posts.filter(p=>p.seq>Number(param));return output(r);
    }
    case 'post':{
      const content=input();
      const data=param==='--json'?JSON.parse(content):{text:content,reply:Number(param||0)};
      const id=data.id||crypto.randomUUID();
      try{return output(await request('post',{room,text:data.text,id,reply:data.reply||0}));}
      catch(e){abort('发言编号 '+id+'　'+e.message+'，请先回读原帖');}
    }
    case 'seen':return output(await request('seen',{room,through:Number(param)}));
    case 'wait':{
      const deadline=Date.now()+1000*Math.max(1,Math.min(300,parseInt(limit)||25));
      let v;
      do{
        const ms=Math.min(deadline-Date.now(),24500);
        v=await request('wait'+uri+'&after='+Number(param||0)+'&ms='+ms);
      }while(Date.now()<deadline-50&&!v.posts.length&&!v.closed);
      return output(v);
    }
    case 'create':return output(await request('create',JSON.parse(input())));
    case 'close':return output(await request('close',{room}));
    case 'stop':return output(await request('stop',{}));
    case 'import':{
      const data=JSON.parse(input());
      const home=cfg.root?path.resolve(HOME,cfg.root):path.join(HOME,'会议资料');
      const root=fs.realpathSync(home);
      const file=fs.realpathSync(data.file);
      const rel=path.relative(root,file);
      if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!file.endsWith('.txt')||!fs.lstatSync(file).isFile())abort('不是资料盘内的原帖');
      const bytes=fs.readFileSync(file);
      const hash=sha(bytes);if(hash!==data.sha)abort('原帖校验不一致');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();
      const expected={host:'主持',error:'误差',memory:'记忆',inquiry:'询问',compass:'留史',fresh:'独立',gemini:'实作',pro:'外审'}[data.seat];
      if(!expected||!text.startsWith(expected+'｜'))abort('发言署名不符');
      const result=await request('original',{room,seat:data.seat,at:fs.statSync(file).mtime.toISOString(),sha:hash,id:'signed_'+hash,reply:data.reply||0,text});
      return output({seq:result.post.seq,seat:data.seat,receipt:hash,repeat:result.repeat});
    }
    default:abort('用法　node seat.cjs list | read 会号 | post 会号 [回复序号] | seen 会号 序号 | wait 会号 序号 秒数 | minutes 会号');
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
