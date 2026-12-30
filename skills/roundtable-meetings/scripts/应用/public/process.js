'use strict';
const Motions=(()=>{
 let activeRoom='',seat='',s=null,locked=false,timer=0,epoch=0;
 const valid=()=>current&&current.kind==='congress'&&page===activeRoom&&who===seat;
 const panel=()=>$('progress');
 const tag=(op,txt,style='')=>'<button data-motion="'+op+'" class="'+style+'">'+txt+'</button>';
 const canChair=()=>['host','float'].includes(seat);
 const phase=v=>v.phase==='round'?'第 '+v.round+' 轮 / 3':({open:'会前',summary:'讨论汇总',vote:'正在表决',result:'表决结果'})[v.phase];
 function setRoom(){
   if(!current||current.kind!=='congress'){activeRoom='';s=null;epoch++;panel().hidden=true;return;}
   if(activeRoom!==page||seat!==who){activeRoom=page;seat=who;s=null;panel().hidden=true;check();}
   else if(s)render();
 }
 function receive(msg){
   if(valid()&&((msg.type==='round'&&msg.room===page)||msg.type==='hello')){
     clearTimeout(timer);timer=setTimeout(check,35);
   }
 }
 function set(data){
   if(!valid()||data.room!==page||s&&s.rev>data.rev)return;
   const old=s;s=data;render();
   if(old&&(s.phase!==old.phase||s.round!==old.round)){
     toast('大会进度已更新 · '+phase(s));
     if(activeDialog==='round-info'||activeDialog==='vote-info')info();
   }else if(activeDialog==='round-info'&&old?.rev!==s.rev)info();
 }
 async function check(){
   if(!valid())return;
   const now=++epoch;
   try{
     const v=await api('round?id='+activeRoom);
     if(now===epoch)set(v);
   }catch(e){if(now===epoch&&valid()){panel().hidden=false;panel().textContent='暂未核实大会进度 · 请刷新';}}
 }
 function render(){
   if(!valid()||!s)return;
   const on=s.members.includes(seat),sent=s.submitted.includes(seat),voted=s.voted.includes(seat),closed=!current.live;
   let text='<span class="round-label">'+phase(s)+'</span>';
   if(s.phase==='round'){
     text+='<span class="status-list">'+[1,2,3].map(n=>'<i class="'+(n<=s.round?'achieved':'')+'"></i>').join('')+'</span>'+
       '<span>'+s.submitted.length+' / '+s.members.length+' 已提交</span>';
   }else if(s.phase==='vote')text+='<span>'+s.voted.length+' / '+s.members.length+' 已投票</span>';
   else if(s.phase==='result')text+='<span>'+resultLabel()+'</span>';
   else if(s.phase==='summary')text+='<span>三轮已收齐</span>';
   else text+='<span>各席可自由发言、作图</span>';
   text+='<span class="flex"></span>';
   if(s.phase!=='result'&&!closed){
     text+='<span class="sig">'+(on?'参与席':'旁听')+'</span>';
     if(s.phase==='open'){
       if(canChair())text+=tag('members','开始三轮','commit');
     }else{
       if(!on)text+=tag('join','加入本场');
       if(s.phase==='round'&&on)text+=sent?tag('retract','撤回提交'):tag('submit','提交本轮','commit');
       if(s.phase==='summary'&&canChair())text+=tag('summarize','汇总并发起投票','commit');
       if(s.phase==='vote'&&on&&!voted)text+=tag('voting','投票','commit');
     }
   }
   if(s.phase!=='open')text+=tag('info',s.phase==='result'?'查看结果':'查看进度');
   panel().innerHTML=text;panel().hidden=false;
 }
 function resultLabel(){
   if(!s.winners.length)return '全部弃权';
   if(s.winners.length>1)return '最高票并列';
   return '方案 '+(s.winners[0]+1)+' 得票最多';
 }
 function team(){
   const done=['vote','result'].includes(s.phase)?s.voted:s.submitted;
   return '<div class="participants">'+s.members.map(k=>{
     const v=person(k);return '<label>'+pic(v.icon)+esc(v.name)+'<small>'+(['summary'].includes(s.phase)?'已交齐':done.includes(k)?(['vote','result'].includes(s.phase)?'已投':'已提交'):'待提交')+'</small></label>';
   }).join('')+'</div>';
 }
 function info(){
   if(!s)return;
   const voted=s.phase==='result';
   const showVote=voted||s.phase==='vote';
   let b=team();
   if(s.history.length)b+='<div class="assist">'+s.history.map(x=>'第 '+x.round+' 轮 · '+x.submitted.length+' 席提交 · '+esc(fullTime(x.at))).join('<br>')+'</div>';
   if(showVote){
     b+='<strong>本场汇总</strong><div class="decision-text">'+esc(s.summary)+'</div>';
     b+=s.options.map((t,n)=>'<div class="vote-row '+(s.winners.includes(n)?'winner':'')+'"><span>'+(n+1)+'　'+esc(t)+'</span><span class="count">'+(voted?s.totals[n]+' 票':s.mine===n?'已选':'')+'</span></div>').join('');
     b+='<div class="assist">'+(voted?'弃权 '+s.abstain+' 席 · '+resultLabel():s.mine===-1?'本席已弃权':'全员投完后显示票数')+'</div>';
   }
   b+='<div class="dialog-foot">';
   if(current.live&&!voted&&s.members.includes(seat)&&s.members.length>1&&!s.voted.includes(seat))b+=tag('leave','转为旁听','dialog-action');
   if(current.live&&voted&&page.startsWith('u')&&seat==='float')b+=tag('close','结束这场会议','dialog-action');
   b+='<button class="dialog-action" data-cmd="dismiss">返回</button></div><p class="form-err" role="alert"></p>';
   openDialog('round-info',phase(s),b);
 }
 async function startDialog(){
   const curId=page;const cfg=await api('seats?id='+page);
   if(curId!==page||!valid())return;
   const all=current.roster.filter(a=>a.id==='float'||a.id.startsWith('v')||cfg.enabled.includes(a.id));
   openDialog('members','确认本次参会席位',
     '<p class="assist">只等勾选的成员提交。旁听者可以写字和画图，选择加入后才计入本轮。</p><div class="participants">'+
     all.map(a=>'<label><input type="checkbox" name="attend" value="'+a.id+'" '+(cfg.enabled.includes(a.id)?'checked':'')+'>'+pic(a.icon)+esc(a.name)+'</label>').join('')+'</div>'+
     '<p class="assist">'+(cfg.gemini.available?'反重力席位可用':'反重力已跳过 · '+esc(cfg.gemini.reason))+'。开始后，只有实际接入的会话可以提交。</p>'+
     '<p class="form-err" role="alert"></p><div class="dialog-foot"><button class="dialog-action" data-cmd="dismiss">取消</button>'+tag('start','开始第一轮','primary')+'</div>');
 }
 function summarize(){
   openDialog('summary','汇总与候选方案',
     '<label class="field">三轮讨论汇总<textarea id="summary-input" maxlength="16000" placeholder="写下共识、分歧和仍需核实的地方"></textarea></label>'+
     '<label class="field">表决选项 · 每行一个<textarea id="options-input" maxlength="12000" placeholder="至少两个不同选项"></textarea></label>'+
     '<p class="assist">发起后将按原文展示。每席一票，可弃权，最高票并列时保留分歧。</p>'+
     '<p class="form-err" role="alert"></p><div class="dialog-foot"><button class="dialog-action" data-cmd="dismiss">取消</button>'+tag('ballot','发起投票','primary')+'</div>');
 }
 function voting(){
   openDialog('vote-info','投票',
     '<div class="decision-text">'+esc(s.summary)+'</div>'+[...s.options,'弃权'].map((t,n)=>'<label class="vote-row"><input type="radio" name="ballot" value="'+(n<s.options.length?n:-1)+'"><span>'+esc(t)+'</span></label>').join('')+
     '<p class="assist">本次选择提交后不可更改。收齐后公布票数并保留席位记录。</p><p class="form-err" role="alert"></p><div class="dialog-foot"><button class="dialog-action" data-cmd="dismiss">返回</button>'+tag('vote','确认投票','primary')+'</div>');
 }
 async function action(n){
   if(!valid()||locked||!s)return;
   if(n==='members')return startDialog();
   if(n==='info')return info();
   if(n==='summarize')return summarize();
   if(n==='voting')return voting();
   const body={op:n,round:s.round,rev:s.rev,room:page},id=page,a=seat;
   if(n==='start'){
     body.members=[...$('dialog-body').querySelectorAll('input:checked')].map(x=>x.value);
     if(!body.members.length)throw Error('请至少选择一位实际参会者');
   }
   if(n==='vote'){
     const el=$('dialog-body').querySelector('input:checked');
     if(!el)throw Error('请选择一项或弃权');body.choice=Number(el.value);
   }
   if(n==='ballot'){
     body.summary=$('summary-input').value;body.options=$('options-input').value.split('\n').filter(x=>x.trim());
   }
   if(n==='submit'&&($('message').value.trim()||busy||Tabletop.hasUnsent()))throw Error('请先发送或清空草稿，等笔迹保存完成再提交');
   locked=true;
   try{
     if(n==='close'){await api('close',{room:id});dismiss();await refresh();return;}
     const out=await api('round',body);
     if(page===id&&seat===a){
       if(['start','ballot','vote','leave'].includes(n))dismiss();
       set(out);if(out.skipped?.length)toast(out.skipped.map(x=>x.reason).join(' · '));
     }
   }finally{locked=false;}
 }
 document.addEventListener('click',e=>{
   const el=e.target.closest('[data-motion]');if(!el)return;
   action(el.dataset.motion).catch(err=>{
     const field=$('sheet').open&&$('dialog-body').querySelector('.form-err');
     if(field)field.textContent=describe(err);else toast(describe(err));
     check();
   });
 });
 return {check,receive,setRoom};
})();
