'use strict';
const path=require('node:path'), fs=require('node:fs'), {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const {RUN,existing,settings}=require('./paths.cjs');
async function boot(){
  const running=await existing();
  if(running)return running;
  const log=path.join(RUN,'启动.log');
  const fd=fs.openSync(log,'a');
  const p=spawn(process.execPath,[path.join(__dirname,'server.cjs')],{
    cwd:__dirname,detached:true,windowsHide:true,stdio:['ignore',fd,fd],env:process.env
  });
  fs.closeSync(fd);
  let error;
  p.once('error',e=>error=e);p.unref();
  const until=Date.now()+40000;
  for(let i=0;Date.now()<until;i++){
    await wait(i<8?160:450);
    if(error)throw error;
    const h=await existing(1600);
    if(h)return h;
    if(p.exitCode&&i>5)break;
  }
  const root=settings().root;
  throw Error('未能连接开会板。请检查'+(root?'资料文件夹 '+root+' 是否连通及有写入权限':'应用目录写入权限')+'，详情见 运行\\启动.log');
}
if(require.main===module)boot().then(r=>console.log(r.url)).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={boot};
