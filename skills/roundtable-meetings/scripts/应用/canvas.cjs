'use strict';
// 画布坐标与视窗分离。落笔按人提交，移动光标、未完成的笔触不计入历史。
const fs=require('node:fs/promises'),path=require('node:path');
const {check,directory,read,save}=require('./rooms.cjs');
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,80}$/.test(v);
const types=new Set(['pen','arrow','line','rect','ellipse','text','note','dot']);
function number(x,min=-1e8,max=1e8){
  check(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max,'坐标或尺寸超出范围');
  return Math.round(x*100)/100;
}
function color(v,empty=false){
  if(empty&&v==='none')return v;
  check(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v),'颜色使用六位色值');return v.toLowerCase();
}
function shape(s){
  check(s&&types.has(s.kind),'没有这种图元');
  const o={kind:s.kind,x:number(s.x),y:number(s.y),color:color(s.color||'#1e4755'),thick:number(s.thick??3,.2,160)};
  if(s.kind==='pen'){
    check(Array.isArray(s.points)&&s.points.length>0&&s.points.length<=4096,'每笔最多 4096 个采样点');
    o.points=s.points.map(v=>{check(Array.isArray(v)&&v.length===2,'笔迹点缺少坐标');return [number(v[0]),number(v[1])];});
  }else{
    o.w=number(s.w??160);o.h=number(s.h??80);
    if(!['arrow','line'].includes(o.kind))check(o.w>0&&o.h>0,'图元需要正宽高');
    o.fill=color(s.fill??(s.kind==='note'?'#fff0ad':'none'),true);
    o.r=number(s.r??12,0,8000);
    if(s.text!==undefined||['note','text'].includes(s.kind)){
      check(typeof s.text==='string'&&s.text.trim()&&s.text.length<=3000,'每个文字对象需 1 到 3000 字');
      o.text=s.text;
      o.size=number(s.size??20,3,480);
      o.align=s.align==='center'?'center':'left';
      o.bold=!!s.bold;
      o.ink=color(s.ink||o.color);
    }
  }
  return o;
}
function change(body){
  const cmd=body.op||'draw';
  if(cmd==='draw'){
    const drawings=body.shapes;
    check(Array.isArray(drawings)&&drawings.length>=1&&drawings.length<=120,'一次可绘制 1 到 120 个图元');
    return {cmd,shapes:drawings.map(shape)};
  }
  if(cmd==='undo'||cmd==='redo')return {cmd};
  check(['move','edit','erase'].includes(cmd)&&token(body.target),'操作或对象编号有误');
  if(cmd==='edit')return {cmd,target:body.target,shape:shape(body.shape)};
  if(cmd==='move')return {cmd,target:body.target,dx:number(body.dx),dy:number(body.dy)};
  return {cmd,target:body.target};
}
function empty(){return {objects:new Map(),receipts:new Map(),history:new Map(),seq:0};}
function stack(b,seat){
  if(!b.history.has(seat))b.history.set(seat,{undo:[],redo:[]});
  return b.history.get(seat);
}
function differences(b,who,id,c){
  const st=stack(b,who);
  if(c.cmd==='undo'||c.cmd==='redo'){
    const prev=st[c.cmd].at(-1);
    check(prev,c.cmd==='undo'?'没有自己的笔画可撤销':'没有可恢复的笔画',409);
    return c.cmd==='undo'?prev.map(([a,z])=>[z,a]):prev;
  }
  if(c.cmd==='draw')return c.shapes.map((item,i)=>[null,{...item,id:id+'_'+i,seat:who,z:b.seq*128+i}]);
  const obj=b.objects.get(c.target);
  check(obj&&obj.seat===who,'只能改动自己还在画布上的内容',409);
  if(c.cmd==='erase')return [[obj,null]];
  if(c.cmd==='edit')return [[obj,{...c.shape,id:obj.id,seat:who,z:obj.z}]];
  return [[obj,{...obj,x:number(obj.x+c.dx),y:number(obj.y+c.dy)}]];
}
function apply(b,ev,d){
  check(ev.seq===b.seq+1&&!b.receipts.has(ev.id),'画布记录序号冲突',503);
  const st=stack(b,ev.seat);
  if(ev.c.cmd==='undo')st.redo.push(st.undo.pop());
  else if(ev.c.cmd==='redo')st.undo.push(st.redo.pop());
  else{st.undo.push(d);if(st.undo.length>200)st.undo.shift();st.redo=[];}
  for(const [prev,next] of d){
    if(next)b.objects.set(next.id,next);
    else b.objects.delete(prev.id);
  }
  b.seq=ev.seq;b.receipts.set(ev.id,ev);
}
function view(b,who){
  const st=stack(b,who);
  return {version:1,seq:b.seq,me:who,undo:st.undo.length,redo:st.redo.length,
    shapes:[...b.objects.values()].sort((a,z)=>a.z-z.z)};
}
class Canvas {
  constructor(rooms){this.rooms=rooms;this.loaded=new Map();this.last=new Map();}
  async open(id){
    if(!this.loaded.has(id)){
      const loading=this.restore(id).catch(e=>{this.loaded.delete(id);throw e;});
      this.loaded.set(id,loading);
    }
    return this.loaded.get(id);
  }
  async restore(id){
    const r=this.rooms.room(id),b=empty(),loc=path.join(r.dir,'canvas');
    await directory(r.dir);
    try{await directory(loc);}catch(e){if(e.code==='ENOENT')return b;throw e;}
    const files=(await fs.readdir(loc)).filter(n=>/^[0-9]{8}\.json$/.test(n)).sort();
    for(let i=0;i<files.length;i+=20){
      const bundle=await Promise.all(files.slice(i,i+20).map(k=>read(path.join(loc,k))));
      for(const ev of bundle){
        check(token(ev.id)&&r.m.roster.some(k=>k.id===ev.seat),'画布作者或记录无效',503);
        apply(b,ev,differences(b,ev.seat,ev.id,ev.c));
      }
    }
    return b;
  }
  async snapshot(id,who){return view(await this.open(id),who);}
  async commit(id,who,v){
    const r=this.rooms.room(id),b=await this.open(id);
    check(token(v.id)&&v.id.length<=70,'每次落笔需要独立编号');
    const c=change(v);
    const old=b.receipts.get(v.id);
    if(old){
      check(old.seat===who&&JSON.stringify(old.c)===JSON.stringify(c),'图元编号已被使用',409);
      return {seq:old.seq,id:old.id,repeat:true,now:b.seq};
    }
    const diff=differences(b,who,v.id,c);
    const ev={id:v.id,seq:b.seq+1,seat:who,at:new Date().toISOString(),c};
    await this.rooms.writable(r);
    const folder=path.join(r.dir,'canvas');await directory(folder,true);
    const file=path.join(folder,String(ev.seq).padStart(8,'0')+'.json');
    try{
      await save(file,ev,true);
      const stored=await read(file);
      check(JSON.stringify(stored)===JSON.stringify(ev),'画布回读未确认',503);
    }catch(e){this.loaded.delete(id);throw e;}
    apply(b,ev,diff);
    this.rooms.notify({type:'ink',room:id,seq:ev.seq,seat:who,id:ev.id});
    return {seq:ev.seq,id:ev.id,repeat:false,objects:diff.map(([a,z])=>(z||a).id)};
  }
  preview(id,who,v){
    const r=this.rooms.room(id);check(!r.m.closed,'会议已结束',409);
    check(token(v.sid),'会话无效');
    const key=id+'/'+who+'/'+v.sid,ts=Date.now();
    if(!v.end&&ts-(this.last.get(key)||0)<35)return;
    this.last.set(key,ts);
    if(this.last.size>128)for(const [k,t] of this.last)if(t<ts-15000)this.last.delete(k);
    const msg={type:'preview',room:id,seat:who,sid:v.sid,end:!!v.end};
    if(!msg.end){
      msg.x=number(v.x);msg.y=number(v.y);
      if(v.stroke)msg.stroke=shape(v.stroke);
      if(v.present)msg.present={x:number(v.present.x),y:number(v.present.y),w:number(v.present.w,1,1e8),h:number(v.present.h,1,1e8)};
    }
    this.rooms.notify(msg);
  }
}
module.exports={Canvas,shape};
