'use strict';
// 数据、秘钥和界面分开。只由 Node 进程读本机配置。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const HOME = path.resolve(__dirname, '..');
if(process.platform==='win32'&&/^c:/i.test(HOME))throw Error('请先把会议工具解压到非 C 盘的普通目录');
for(let p=HOME;path.dirname(p)!==p;p=path.dirname(p)){
  if(fs.lstatSync(p).isSymbolicLink())throw Error('会议工具请使用非链接目录');
}
const RUN = path.join(HOME, '运行');
const TEMP = path.join(HOME, '临时');
for (const p of [HOME, RUN, TEMP]) {
  if (p !== HOME && !fs.existsSync(p)) fs.mkdirSync(p, {recursive:true});
  if (fs.lstatSync(p).isSymbolicLink() || !fs.statSync(p).isDirectory()) throw Error('目录不是普通文件夹 ' + path.basename(p));
}
Object.assign(process.env, {TEMP, TMP:TEMP, TMPDIR:TEMP, NODE_DISABLE_COMPILE_CACHE:'1'});
const instance = crypto.createHash('sha256').update(fs.realpathSync(HOME).toLowerCase()).digest('hex').slice(0,20);
const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\bx-room-' + instance : path.join(RUN, 'live.sock');
function json(file, missing) {
  try {
    if (!fs.lstatSync(file).isFile()) throw Error('配置文件不合规');
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/,''));
  } catch(e) { if (e.code === 'ENOENT' && missing !== undefined) return missing; throw e; }
}
function write(file, data) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
  fs.renameSync(temp,file);
}
const configFile = path.join(RUN, 'settings.json');
const sessionFile = path.join(RUN, 'session.json');
const settings = () => json(configFile, {});
const session = () => json(sessionFile, null);
const validUrl = url => /^http:\/\/127\.0\.0\.1:[1-9][0-9]{1,4}\/$/.test(url) && Number(new URL(url).port) < 65536;
async function existing(ms=850) {
  try {
    const info = session();
    if (!info || info.instance !== instance || !validUrl(info.url)) return null;
    const res = await fetch(info.url+'api/ping', {redirect:'error',signal:AbortSignal.timeout(ms)});
    if (!res.ok) return null;
    const r = await res.json();
    return r.app === 'bx-table' && r.instance === instance && r.boot === info.boot ? info : null;
  } catch { return null; }
}
module.exports = {HOME, RUN, TEMP, instance, pipe, json, write, configFile, sessionFile, session, settings, existing};
