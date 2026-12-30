'use strict';
// 大会三轮进度在会场自己的目录中保存。这里不生成汇总，也不限制发言或绘图。
const path=require('node:path');
const {FIXED,Fault,check,read,save}=require('./rooms.cjs');

const owns=(obj,key)=>Object.hasOwn(obj,key);
const mapping=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const counter=n=>Number.isSafeInteger(n)&&n>=0;
const chair=id=>id==='host'||id==='float';
const defaults=FIXED.map(s=>s.id).filter(id=>id!=='float');
const hasSeat=(r,id)=>typeof id==='string'&&r.m.roster.some(s=>s.id===id);
const validList=(r,v)=>Array.isArray(v)&&v.length>0&&new Set(v).size===v.length&&v.every(id=>hasSeat(r,id));
const file=r=>path.join(r.dir,'rounds.json');
const selected=(s,map)=>s.members.filter(id=>owns(map,id));
const stamp=()=>new Date().toISOString();
const conflict=(ok,text)=>check(ok,text,409);
const textOK=x=>typeof x==='string'&&x.trim().length>0&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(x);
const choiceOK=(s,n)=>Number.isInteger(n)&&n>=-1&&n<s.options.length;
function initial(r){
  return {version:1,room:r.m.id,created:r.m.created,rev:0,phaseRev:0,last:{},phase:'open',round:0,
    members:[],through:{},submittedAt:{},history:[],summary:'',options:[],choices:{}};
}
function optionsOf(raw){
  check(Array.isArray(raw)&&raw.every(textOK),'请提供有效的投票选项');
  const labels=new Set(),options=[];
  for(const text of raw){
    const key=text.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
    if(!labels.has(key)){labels.add(key);options.push(text.trim());}
  }
  check(options.length>=2,'请提供至少两项不同的候选方案');
  return options;
}
function validate(r,s){
  const valid=ok=>check(ok,'大会进度档案不完整，未改写原件',503);
  valid(mapping(s)&&s.version===1&&s.room===r.m.id&&s.created===r.m.created&&
    ['round','summary','vote','result'].includes(s.phase)&&[1,2,3].includes(s.round)&&
    (s.phase==='round'||s.round===3)&&counter(s.rev)&&counter(s.phaseRev)&&s.phaseRev>0&&s.phaseRev<=s.rev);
  valid(validList(r,s.members)&&mapping(s.last)&&Object.entries(s.last).every(([id,n])=>hasSeat(r,id)&&counter(n)&&n<=s.rev));
  const watermarks=x=>mapping(x.through)&&mapping(x.submittedAt)&&
    Object.entries(x.through).every(([id,n])=>x.members.includes(id)&&counter(n)&&n<=r.posts.length&&
      Number.isFinite(Date.parse(x.submittedAt[id])));
  valid(watermarks(s)&&Object.keys(s.through).length<(s.phase==='round'?s.members.length:1));
  valid(Array.isArray(s.history)&&s.history.length===(s.phase==='round'?s.round-1:3));
  for(const [i,h] of s.history.entries()){
    valid(mapping(h)&&h.round===i+1&&validList(r,h.members)&&watermarks(h)&&
      Array.isArray(h.submitted)&&h.submitted.length===h.members.length&&
      h.members.every((id,j)=>h.submitted[j]===id&&owns(h.through,id)));
  }
  const hasBallot=s.phase==='vote'||s.phase==='result';
  valid(Array.isArray(s.options)&&mapping(s.choices)&&
    (hasBallot?textOK(s.summary)&&s.options.length>=2&&s.options.every(textOK):s.summary===''&&!s.options.length));
  valid(Object.entries(s.choices).every(([id,n])=>hasBallot&&s.members.includes(id)&&choiceOK(s,n))&&
    (Object.keys(s.choices).length===s.members.length)===(s.phase==='result'));
}
async function load(r){
  let s;
  try{s=await read(file(r));}
  catch(e){
    if(e.code!=='ENOENT')throw new Fault(503,'无法读取大会进度，原件保持不变');
    // 先核实会议本身仍在。不把资料卷离线解读成尚未启动。
    const m=await read(path.join(r.dir,'room.json'));
    check(m.id===r.m.id&&m.created===r.m.created,'会场资料已变化，请刷新',409);
    return initial(r);
  }
  validate(r,s);
  return s;
}
function publish(r,s,who){
  const {phase,round,rev,members,through,submittedAt,history,summary,options}=s;
  const out={room:r.m.id,closed:r.m.closed,phase,round,rev,members,submitted:selected(s,through),through,
    submittedAt,history,summary,options,mine:owns(s.choices,who)?s.choices[who]:null,
    voted:selected(s,s.choices),totals:[],abstain:0,winners:[],startedBy:s.startedBy||null,
    summaryBy:s.summaryBy||null,finishedAt:s.finishedAt||null};
  if(phase==='result'){
    out.choices=s.choices;
    out.totals=options.map(()=>0);
    for(const n of Object.values(s.choices))if(n===-1)out.abstain++;else out.totals[n]++;
    const best=Math.max(...out.totals);
    if(best>0)out.totals.forEach((n,i)=>{if(n===best)out.winners.push(i);});
  }
  return out;
}
function enter(s,phase){
  s.phase=phase;s.phaseRev=s.rev;s.last={};
}
function advance(s,at){
  if(s.phase==='round'&&s.members.every(id=>owns(s.through,id))){
    s.history.push({round:s.round,members:s.members.slice(),submitted:selected(s,s.through),
      through:s.through,submittedAt:s.submittedAt,at});
    s.through={};s.submittedAt={};
    if(s.round===3)enter(s,'summary');
    else{s.round++;enter(s,'round');}
  }else if(s.phase==='vote'&&s.members.every(id=>owns(s.choices,id))){
    s.finishedAt=at;enter(s,'result');
  }
}
function apply(r,s,who,body){
  check(hasSeat(r,who),'当前席位无法参加大会',403);
  check(mapping(body)&&counter(body.rev)&&counter(body.round),'请提供本次操作的轮次与版本');
  check(['seat','who','actor','target'].every(k=>!owns(body,k)||body[k]===who),'只能操作自己的席位',403);
  const op=body.op;
  check(['start','join','leave','submit','retract','ballot','vote'].includes(op),'大会操作无效');
  if(op==='start'||op==='ballot')check(chair(who),'仅主持或发起人 可执行此操作',403);
  check(op==='start'||!owns(body,'members'),'仅在发起大会时设置成员');
  // 同一阶段其他人先提交，仍接受本人的旧快照；本人已有更新或发生换轮则拒收。
  conflict(body.round===s.round&&body.rev>=s.phaseRev&&body.rev<=s.rev&&body.rev>=(s.last[who]||0),
    '轮次、阶段或本席状态已变化，请刷新后重试');
  conflict(s.phase!=='result'&&(s.phase==='open')===(op==='start'),'当前阶段不能执行此操作');
  const at=stamp(),member=s.members.includes(who);
  s.rev++;s.last[who]=s.rev;
  if(op==='start'){
    const list=owns(body,'members')?body.members:defaults;
    check(validList(r,list),'请提供非空、无重复的会场成员名单');
    s.members=list.slice();s.round=1;s.startedBy=who;s.startedAt=at;enter(s,'round');
  }else if(op==='join'){
    conflict(!member,'本席已经参加');
    s.members.push(who);
  }else if(op==='leave'){
    conflict(member,'本席尚未参加');
    conflict(s.members.length>1,'须保留至少一个参加席位');
    conflict(!owns(s.choices,who),'本席已经投票，收票前不能离席重投');
    s.members=s.members.filter(id=>id!==who);
    delete s.through[who];delete s.submittedAt[who];
  }else if(op==='submit'||op==='retract'){
    conflict(s.phase==='round'&&member,'请在讨论轮中以参加席位操作');
    if(op==='submit'){
      conflict(!owns(s.through,who),'本席本轮已提交');
      s.through[who]=r.posts.length;s.submittedAt[who]=at;
    }else{
      conflict(owns(s.through,who),'本席本轮尚未提交');
      delete s.through[who];delete s.submittedAt[who];
    }
  }else if(op==='ballot'){
    conflict(s.phase==='summary','三轮全部提交后才能发起投票');
    check(textOK(body.summary),'请提供本次讨论汇总原文');
    s.options=optionsOf(body.options);s.summary=body.summary;s.summaryBy=who;s.summaryAt=at;enter(s,'vote');
  }else{
    conflict(s.phase==='vote'&&member,'当前不能以本席投票');
    conflict(!owns(s.choices,who),'本席已投票');
    check(choiceOK(s,body.choice),'请选择有效选项或弃权');
    s.choices[who]=body.choice;
  }
  advance(s,at);
}
class Rounds{
  constructor(rooms){this.rooms=rooms;}
  state(id,who){
    return this.rooms.change(id,async r=>publish(r,await load(r),who));
  }
  perform(id,who,body){
    return this.rooms.change(id,async r=>{
      await this.rooms.writable(r);
      const old=await load(r),s=structuredClone(old);
      apply(r,s,who,body);
      validate(r,s);
      const first=old.phase==='open';
      try{await save(file(r),s,first,first?null:old);}
      catch(e){
        // 文件已替换但确认失败时只读回对账，不重复操作，也不覆盖其他版本。
        const disk=await load(r);
        if(JSON.stringify(disk)!==JSON.stringify(s))throw e;
      }
      this.rooms.notify({type:'round',room:id,rev:s.rev,phase:s.phase,round:s.round});
      return publish(r,s,who);
    });
  }
}
module.exports={Rounds};
