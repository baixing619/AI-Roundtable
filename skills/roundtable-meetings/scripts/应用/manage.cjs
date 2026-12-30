'use strict';
const {configFile,settings,write,existing}=require('./paths.cjs');
const {FIXED}=require('./rooms.cjs');
const {probe}=require('./optional.cjs');
const fs=require('node:fs');
const path=require('node:path');
const idRE=/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const fail=m=>{throw Error(m);};
async function main(){
  const [op,arg,user]=process.argv.slice(2);
  const me=process.env.CODEX_THREAD_ID||'';
  const config=settings(),map=config.seats||{},my=map[me],roles=FIXED.map(s=>s.id);
  if(op==='show'){
    const probeStatus=await probe(config);
    console.log(JSON.stringify({role:my||null,registered:[...new Set(Object.values(map))],pro:!!config.pro?.target,gemini:probeStatus,configuredData:!!config.root}));return;
  }
  if(!idRE.test(me))fail('请从主持人的 Codex 会话运行管理命令。网页本身可以直接打开。');
  if(op==='init'){
    if(Object.keys(map).some(k=>map[k]==='host'&&k!==me))fail('已有主持，保持原绑定。');
    map[me]='host';
  }else{
    if(my!=='host')fail('需要已登记的主持会话');
    if(op==='bind'){
      if(!roles.includes(arg)||['host','float','gemini','pro'].includes(arg)||!idRE.test(user||''))fail('请用本地席位名与实际会话标识');
      if(map[user]&&map[user]!==arg)fail('目标已经担任别的席位');
      for(const [k,v] of Object.entries(map))if(v===arg)delete map[k];
      map[user]=arg;
    }else if(op==='release'){
      if(['host','float'].includes(arg))fail('保留主持和用户');
      for(const [k,v] of Object.entries(map))if(v===arg)delete map[k];
      if(arg==='pro'||arg==='gemini')delete config[arg];
    }else if(op==='external'){
      if(!['pro','gemini'].includes(arg)||!idRE.test(user||''))fail('需要已授权的外席类型和目标标识');
      config[arg]={target:user};
    }else if(op==='data'){
      if(await existing())fail('请先核实没有在途会议，正常结束本工具后再修改数据位置');
      if(!arg||!path.isAbsolute(arg)||/^c:/i.test(arg)||!fs.lstatSync(arg).isDirectory()||fs.lstatSync(arg).isSymbolicLink())fail('请选择非 C 盘上现有的普通资料目录');
      config.root=path.resolve(arg);
    }else if(op==='label'){
      if(!roles.includes(arg)||!user||user.length>16||/[\x00-\x1f]/.test(user))fail('请给出席位及 1 到 16 个字符的显示名');
      config.labels={...config.labels,[arg]:{name:user}};
    }else fail('支持 init、show、bind、release、external、label 和 data');
  }
  config.seats=map;
  write(configFile,config);
  console.log(JSON.stringify({ok:true,role:settings().seats[me],op,seat:roles.includes(arg)?arg:undefined}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
