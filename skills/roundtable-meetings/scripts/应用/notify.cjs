'use strict';
// 只负责一次获准的入场/阶段提示，不转述他席发言，不自动绑定，不因超时重发。
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process');
const {promisify}=require('node:util'),run=promisify(execFile);
const {RUN,settings,existing,write}=require('./paths.cjs');
const {probe}=require('./optional.cjs');
const [op,id,confirmed]=process.argv.slice(2);
const result=v=>console.log(JSON.stringify(v));
async function main(){
  const cfg=settings(),gate=await probe(cfg);
  if(op==='check'){return result(gate);}
  if(!['notify','receipt'].includes(op)||!/^(?:[cg][1-9]\d{0,6}|u[0-9a-z]{8,22})$/.test(id||''))throw Error('用法　node notify.cjs check | notify 会号 --approved | receipt 会号');
  if(cfg.seats?.[process.env.CODEX_THREAD_ID]!=='host')throw Error('仅主持会话可联络已授权目标');
  if(!cfg.gemini?.target)return result({skipped:true,reason:'无已配置的反重力目标'});
  if(op==='notify'&&confirmed!=='--approved')throw Error('请先核对用户本任务的实际发送授权');
  if(op==='notify'&&!gate.available)return result({skipped:true,reason:gate.reason});
  const current=await existing();if(!current)throw Error('请先打开会场');
  const target=cfg.gemini.target;
  const bridge=path.join(process.env.CODEX_HOME,'skills','antigravity-message-bridge','scripts','bridge.ps1');
  const execute=async(file,args)=>JSON.parse((await run('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-File',file,...args],{
    shell:false,windowsHide:true,timeout:20000,encoding:'utf8',maxBuffer:2*1024*1024,env:process.env
  })).stdout.trim().replace(/^\uFEFF/,''));
  const file=path.join(RUN,'notice-'+id+'.json');
  if(op==='receipt'){
    if(!fs.existsSync(file))return result({sent:false});
    const record=JSON.parse(fs.readFileSync(file,'utf8'));
    if(record.target!==target)throw Error('通知发送时的目标与当前配置不同');
    const checked=record.id?await execute(bridge,['receipt',record.id]):null;
    const res=await run('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-Command',
      '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$OutputEncoding=[Console]::OutputEncoding;& (Join-Path (Split-Path -Parent $env:BX_MEETING_BRIDGE) "verify-delivery.ps1") -Target $env:BX_TARGET -After ([int]$env:BX_CURSOR) -BodyFile $env:BX_BODY | ConvertTo-Json -Compress'],{
      timeout:20000,shell:false,windowsHide:true,encoding:'utf8',env:{...process.env,BX_MEETING_BRIDGE:bridge,BX_TARGET:target,BX_CURSOR:String(record.before),BX_BODY:record.message}});
    const mark=JSON.parse(res.stdout);
    return result({transport:checked?.status||'unknown',readback:mark.match,step:mark.step});
  }
  const request=async k=>{
    const res=await fetch(current.url+'api/'+k+'?id='+id,{signal:AbortSignal.timeout(6500),redirect:'error'});
    if(!res.ok)throw Error('会号无效或会场不可用');return res.json();
  };
  const m=await request('room');
  if(!m.live)throw Error('已结束，不向外部发信');
  const st=m.kind==='congress'?await request('round'):null;
  const stage=st?st.phase+'-'+st.round:'open';
  const ticket=path.join(RUN,'notice-'+id+'-'+stage+'.txt');
  if(fs.existsSync(ticket))return result({duplicateBlocked:true,stage,check:'receipt'});
  const before=Number((await execute(bridge,['read','--target',target,'--limit','1'])).cursor);
  if(!Number.isSafeInteger(before)||before<0)throw Error('取不到投递前游标');
  const msg='共享会议 '+id+'，当前阶段 '+stage+'。你的职责为实作与可行性。请自行从同一会场取阅资料和他席原帖，表达方式、内容与是否发言自行决定。'+
    '本机 Node 入口为 '+path.join(__dirname,'seat.cjs')+'，在入口后加 --gemini，再用 read '+id+' 或 new '+id+' 已读序号，发言用 UTF-8 标准输入配合 post '+id+'，可在后面带引用序号。'+
    (st?'大会可用 round '+id+'、canvas '+id+'、draw '+id+'、submit '+id+' 当前轮号、vote '+id+' 选项下标，-1 为弃权。':'')+
    '只在本次已授权的会场与资料范围内交流。不外发、不操作用户界面、不开新任务。未获准的信息不进入公开讨论。';
  fs.writeFileSync(ticket,msg+'\n',{flag:'wx',mode:0o600});
  const rec={stage,room:id,target,before,at:new Date().toISOString(),message:ticket};
  write(file,rec);
  const ack=await execute(bridge,['send','--target',target,'--file',ticket]);
  if(ack.target!==target)throw Error('回执目标不符');
  write(file,{...rec,id:ack.id,status:ack.status});
  result({stage,status:ack.status,confirmed:false,check:'receipt'});
}
main().catch(e=>{console.error(e.code||e.killed?'桥未确认，请查原回执，不重复提交':String(e.message).split('\n')[0].slice(0,130));process.exitCode=1;});
