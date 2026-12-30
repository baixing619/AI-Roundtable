'use strict';
// 同源多个窗口共用一条更新通知通道。正文只从各自选中的房间读取。
let es;
const ports=new Set();
function emit(e){
  for(const p of ports){try{p.postMessage(e);}catch{ports.delete(p);}}
}
onconnect=e=>{
  const p=e.ports[0];ports.add(p);
  p.onmessage=ev=>{if(ev.data==='bye'){ports.delete(p);p.close();if(!ports.size){es?.close();es=null;}}};
  if(!es){
    es=new EventSource('/api/signal');
    es.onmessage=e=>emit(JSON.parse(e.data));
    es.onerror=()=>emit({type:'offline'});
  }else if(es.readyState===1)p.postMessage({type:'hello'});
};
