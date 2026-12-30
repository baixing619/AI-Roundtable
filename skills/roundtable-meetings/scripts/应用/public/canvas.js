'use strict';
// 世界用固定单位存储。缩放和平移各窗口独立，只有主动跟看才同步视角。
const Tabletop=(()=>{
 const NS='http://www.w3.org/2000/svg', range=(v,a,b)=>Math.max(a,Math.min(v,b));
 const colors=['#173c46','#087b6b','#416fd6','#9a5fc6','#d44950','#cb7b19'];
 const fills=['#edf3f2','#d6f4e9','#e2edff','#efe6fc','#fee3df','#fff1bd'];
 const tips={
   select:['选择并移动自己的图形 · V','M6 3l14 9-7 1.6L10 20Z'],
   hand:['平移画布 · H 或空格拖动','M7 12V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v6c0 10-10 10-13 4l-3-5c-1-2 1-3 2-2l2 2'],
   pen:['画笔 · P','M4 16 16.5 3.5q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1ZM14 6l4 4'],
   arrow:['箭头 · A','M4 20 20 4H8M20 4v12'],
   line:['直线 · L','M4 20 20 4'],
   rect:['矩形 · R','M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3Z'],
   ellipse:['椭圆 · O','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0'],
   text:['文字 · T','M5 8V4h14v4M12 4v16M8 20h8'],
   note:['便签 · N','M4 4h16v11l-5 5H4ZM20 14h-6v6M8 9h7'],
   erase:['橡皮 · E','M4 14 14 4q1-1 2 0l4 4q1 1 0 2L10 20H8l-4-4q-1-1 0-2ZM9 9l6 6M10 20h11'],
   undo:['撤销自己的操作 · Ctrl + Z','M4 10h10q6 0 6 5t-6 5H8M4 10l5-5M4 10l5 5'],
   redo:['重做 · Ctrl + Shift + Z','M20 10H10q-6 0-6 5t6 5h6M20 10l-5-5M20 10l-5 5'],
   home:['回到共用画区 · 0','M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0'],
   fit:['查看全部图形 · 1','M4 4h6M4 4v6m16-6h-6m6 0v6M4 20h6m-6 0v-6m16 6h-6m6 0v-6M8 8l8 8m-8 0 8-8'],
   plus:['放大','M5 12h14M12 5v14'],minus:['缩小','M5 12h14'],
   center:['我的画区','M3 10 12 3l9 7v10H3ZM9 20v-7h6v7'],
   present:['开始或停止演示','M3 4h18v12H3zM12 16v5m-5 0 5-5 5 5M10 8v5l4-2.5Z'],
   help:['画布说明','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 3v.1']
 };
 const btn=(name,label='')=>'<button type="button" data-tool="'+name+'" title="'+tips[name][0]+'" aria-label="'+tips[name][0]+'"><svg class="glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+tips[name][1]+'"/></svg>'+label+'</button>';
 const setup='<div class="art" id="art" tabindex="0" aria-label="共享无限画布">'+
 '<svg id="world" width="100%" height="100%" aria-label="绘图区域"><g id="lens"><g id="places"></g><g id="artwork"></g><g id="tempShapes"></g><g id="draftShape"></g><g id="remoteInk"></g></g></svg>'+
 '<div class="seat-rail" id="rail" aria-label="会议席位"></div>'+
 '<div id="drawTools" class="box-tools" role="toolbar" aria-label="画图工具">'+
 ['select','hand'].map(n=>btn(n)).join('')+'<i></i>'+['pen','arrow','line','rect','ellipse','text','note','erase'].map(n=>btn(n)).join('')+
 '<i></i><button id="chooseColor" aria-label="颜色和粗细" title="颜色和粗细"><span></span></button><i></i>'+btn('undo')+btn('redo')+'</div>'+
 '<div id="palette" class="swatch-menu" hidden><strong>笔迹颜色</strong><div class="swatches">'+colors.map((c,i)=>'<button data-color="'+i+'" aria-label="'+['墨色','青绿','蓝色','紫色','红色','橙色'][i]+'"><span></span></button>').join('')+'</div><div class="swatches widths">'+[2,4,8].map(w=>'<button data-width="'+w+'" aria-label="'+w+' 像素"><span></span></button>').join('')+'</div></div>'+
 '<div class="box-tools present-tools" id="ptools">'+btn('present','<span>演示</span>')+btn('help')+'</div>'+
 '<div class="box-tools pan-tools">'+btn('home')+btn('fit')+'<i></i>'+btn('minus')+'<button id="level" title="还原到 100%">100%</button>'+btn('plus')+'</div>'+
 '<div id="liveFollow" hidden></div><div id="penState" role="status"></div>'+
 '<div id="blankTips" hidden>在这里画下第一个想法</div>'+
 '<div id="canvasComment" hidden></div></div>';
 let id='',tool='select',col=1,width=4,data=null,move=null,space=false,touch=new Map(),pinch=null;
 let view={x:0,y:0,k:1},world,lens,box,canvas,drawHistory=false,owned=null,joinSeq=0,queue=Promise.resolve();
 let pending=new Map(),failed=new Map(),watch='',sharing=false,visibleFrom=[],aim=new Map(),cursors=new Map(),seenTime=0,presentTime=0;
 let obs=null,clock=null,seqPoll=null,remoteTick=null,generation=0,lastMouse={x:550,y:308};
 const canvasFont='"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif';
 const hasRoom=()=>!!id&&page===id&&mode==='canvas'&&$('world')&&current;
 const homeBounds={x:0,y:0,w:1160,h:640};
 const full=(target)=>{const r=box.getBoundingClientRect();return {x:target.clientX-r.left,y:target.clientY-r.top};};
 const worldAt=p=>({x:(p.x-view.x)/view.k,y:(p.y-view.y)/view.k});
 const center=()=>({x:box.clientWidth/2,y:box.clientHeight/2});
 function setView(v,keepFollow=false){
   if(!hasRoom())return;
   view={x:v.x,y:v.y,k:range(v.k,.025,8)};
   if(!keepFollow&&watch){watch='';followBanner();}
   lens.setAttribute('transform','translate('+view.x+' '+view.y+') scale('+view.k+')');
   let step=24*view.k;while(step<13)step*=4;while(step>54)step/=2;
   box.style.backgroundSize=step+'px '+step+'px';box.style.backgroundPosition=(view.x-step*.5)+'px '+(view.y-step*.5)+'px';
   $('level').textContent=Math.round(view.k*100)+'%';
   if(sharing&&!keepFollow)preview(lastMouse);
 }
 function fit(b,follow=false){
   if(!hasRoom())return;
   const w=box.clientWidth,h=box.clientHeight;
   const left=follow?8:w<=650?20:76,right=follow?8:20,top=follow?8:65,bot=follow?8:w<=650?116:62;
   const k=range(Math.min((w-left-right)/Math.max(1,b.w),(h-top-bot)/Math.max(1,b.h)),.025,5);
   setView({x:left+(w-left-right)/2-(b.x+b.w/2)*k,y:top+(h-top-bot)/2-(b.y+b.h/2)*k,k},follow);
 }
 function zoom(p,k){
   const old=worldAt(p);k=range(k,.025,8);setView({x:p.x-old.x*k,y:p.y-old.y*k,k});
 }
 function area(i){return {x:1660+Math.floor(i/3)*1680,y:-790+(i%3)*1120,w:1450,h:960};}
 function undock(){
   if(!box||!id)return;
   try{
     if(sharing)preview(null,true);
     sessionStorage.setItem('bx-pan/'+id,JSON.stringify(view));
   }catch{}
   obs?.disconnect();clearInterval(clock);clearInterval(seqPoll);clearTimeout(remoteTick);
   clock=null;obs=null;id='';box=null;lens=null;world=null;sharing=false;watch='';touch.clear();pinch=move=null;
   cursors.clear();aim.clear();document.removeEventListener('keydown',key);document.removeEventListener('keyup',keyup);window.removeEventListener('blur',blur);
 }
 function marker(color,size){
   return '<circle r="'+size+'" fill="'+color+'"/>';
 }
 function wrap(txt,max,size){
   const lines=[];const c=canvas.getContext('2d');c.font=size+'px '+canvasFont;
   for(const raw of txt.split('\n')){
     let chunk='',len=0;
     for(const letter of raw){
       const step=c.measureText(letter).width;
       if(len+step>max&&chunk){lines.push(chunk);chunk='';len=0;}
       chunk+=letter;len+=step;
     }
     lines.push(chunk);
   }
   return lines;
 }
 function words(t,x,y,w,h,size,color,bold,align,limit=0,padding=0){
   let parts=wrap(t,w-2*padding,size);
   if(limit&&parts.length>limit){parts=parts.slice(0,limit);parts[limit-1]=parts[limit-1].slice(0,-1)+'…';}
   const mid=align==='center',lh=size*1.46;
   const pos=mid?x+w/2:x+padding,top=mid?y+h/2-((parts.length-1)*lh)/2+size*.35:y+padding+size;
   return '<text fill="'+color+'" font-size="'+size+'" font-weight="'+(bold?650:400)+'" text-anchor="'+(mid?'middle':'start')+'">'+parts.map((s,i)=>'<tspan x="'+pos+'" y="'+(top+lh*i)+'">'+esc(s)+'</tspan>').join('')+'</text>';
 }
 function paint(s,interactive=true){
   const {kind,w,h}=s,t=s.thick,c=s.color;
   const style=' fill="'+(s.fill||'none')+'" stroke="'+c+'" stroke-width="'+t+'" stroke-linecap="round" stroke-linejoin="round"';
   let html='';
   if(kind==='pen'){
     const pts=s.points;
     html=pts.length<2?marker(c,t/2):'<path d="M'+pts.map(a=>a[0]+' '+a[1]).join(' L')+'" '+style+'/>';
   }else if(kind==='arrow'||kind==='line'){
     if(interactive)html+='<path d="M0 0L'+w+' '+h+'" stroke="transparent" stroke-width="'+Math.max(t+8,12)+'"/>';
     html+='<path d="M0 0L'+w+' '+h+'" '+style+'/>';
     if(kind==='arrow'){
       const r=Math.min(Math.max(12,4*t),.45*Math.hypot(w,h));
       html+='<path transform="translate('+w+' '+h+') rotate('+(Math.atan2(h,w)*180/Math.PI)+')" d="M-'+r+' -'+r*.55+' L0 0L-'+r+' '+r*.55+'" '+style+'/>';
     }
   }else{
     if(kind==='ellipse'||kind==='dot'){
       html+='<ellipse cx="'+w*.5+'" cy="'+h*.5+'" rx="'+w*.5+'" ry="'+h*.5+'" '+style+'/>';
     }else if(kind==='rect'||kind==='note'){
       html+='<rect width="'+w+'" height="'+h+'" rx="'+(s.r??10)+'" '+style+'/>';
       if(kind==='note')html+='<path d="M'+(w-26)+' 1h15q10 0 10 11v14z" fill="'+s.color+'" opacity=".16"/>';
     }
     if(s.text){
       html+=words(s.text,0,0,w,h,s.size||20,s.ink||c,s.bold,s.align,0,kind==='text'?0:Math.min(14,w*.08));
     }
   }
   const author=interactive?' data-shape="'+esc(s.id)+'" data-author="'+esc(s.seat)+'" class="draw-object '+(s.seat===who?'mine':'')+'"':'';
   return '<g'+author+' transform="translate('+s.x+' '+s.y+')">'+(interactive?'<title>'+esc(person(s.seat).name)+'</title>':'')+html+'</g>';
 }
 function placeRows(){
   const areaTags=current.roster.map((s,i)=>{
     const a=area(i),ps=current.posts.filter(v=>v.seat===s.id),p=ps.at(-1);
     return '<g transform="translate('+a.x+' '+a.y+')"><rect x="0" y="0" width="'+a.w+'" height="'+a.h+'" fill="#fcfdfd" fill-opacity=".7" stroke="#bbd2ce" stroke-dasharray="8 10" stroke-width="2" rx="32"/>'+
       words(pad(i+1)+'   '+s.name+'  /  '+s.group,34,24,1000,50,27,'#1b524e',true,'left')+
       '<g data-posts-of="'+s.id+'" class="pin-card"><rect x="32" y="95" width="332" height="520" rx="20" fill="white" stroke="#d0dfda" stroke-width="2"/>'+
       words(p?'最新发言   #'+p.seq:'留给你的画区',55,119,300,40,19,'#0a786b',true,'left')+
       words(p?p.text:'在这里写下或画出想法。',55,170,284,360,18,'#294550',false,'left',14)+
       words('查看本席  '+ps.length+'  条发言   →',55,555,280,50,18,'#08786e',true,'left')+'</g></g>';
   }).join('');
   $('places').innerHTML=areaTags;
   const rail=$('rail');const pos=rail.scrollLeft;
   rail.innerHTML=current.roster.map((s,i)=>{
     const total=current.posts.filter(p=>p.seat===s.id).length;
     return '<button data-land="'+i+'" title="'+esc(s.name)+' · '+total+' 条发言 · 前往该席画区" aria-label="'+esc(s.name)+'的画区" class="'+(s.id===who?'me ':'')+(online(s.id)?'present':'')+'">'+pic(s.icon)+'<span>'+esc(s.name)+'</span></button>';
   }).join('');
   rail.scrollLeft=pos;
 }
 function bounds(items){
   let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
   const add=(x,y)=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);};
   for(const s of items){
     add(s.x,s.y);if(s.points){for(const p of s.points)add(s.x+p[0],s.y+p[1]);}
     else add(s.x+s.w,s.y+s.h);
   }
   return items.length?{x:x0-36,y:y0-36,w:Math.max(200,x1-x0+72),h:Math.max(160,y1-y0+72)}:homeBounds;
 }
 function redraw(){
   if(!hasRoom()||!data)return;
   $('artwork').innerHTML=data.shapes.map(s=>paint(s)).join('');
   const set=new Set(data.shapes.map(z=>z.id));
   $('tempShapes').innerHTML=[...pending.values()].filter(v=>v.room===id&&v.shapes&&!set.has(v.id+'_0')).flatMap(v=>v.shapes.map(s=>paint(s,false))).join('');
   $('blankTips').hidden=data.shapes.length>0||[...pending.values()].some(p=>p.room===id)||view.k>1.4;
   $('drawTools').querySelector('[data-tool=undo]').disabled=!data.undo;
   $('drawTools').querySelector('[data-tool=redo]').disabled=!data.redo;
   $('penState').innerHTML=[...failed.values()].some(v=>v.room===id&&v.actor===who)?'<button id="resendShapes">笔迹未确认，点此重试</button>':
     [...pending.values()].some(v=>v.room===id)?'正在保存…':'';
 }
 async function pull(){
   if(!hasRoom())return;
   const here=id,gen=generation,turn=++joinSeq;
   try{
     const b=await api('canvas?id='+encodeURIComponent(here),null,here);
     if(!hasRoom()||gen!==generation||here!==id||turn!==joinSeq||b.me!==who)return;
     if(data&&data.seq>b.seq)return;
     if(!data||data.seq!==b.seq||data.me!==b.me||$('penState').textContent.includes('中断')){data=b;redraw();}
   }catch(e){if(hasRoom()&&gen===generation)$('penState').textContent='画布连接中断，正在重连';}
 }
 function commit(change){
   const act={room:id,actor:who,id:unique(),...change};
   pending.set(act.id,act);redraw();return submit(act);
 }
 function submit(act){
   const go=async()=>{
     try{
       if((guest(act.room)||'')!==act.token)throw Error('请切回原座位后重试');
       const a=await api('draw',act,act.room);
       if(a.id!==act.id)throw Error('没有收到本笔回执');
       failed.delete(act.id);
       if(hasRoom()&&id===act.room)await pull();
     }catch(e){
       if(!e.status||e.status>=500)failed.set(act.id,act);
       else{failed.delete(act.id);pending.delete(act.id);}
       toast(describe(e));
     }finally{
       if(!failed.has(act.id))pending.delete(act.id);redraw();
     }
   };
   if(act.token===undefined)act.token=guest(act.room);
   queue=queue.then(go,go);return queue;
 }
 function followBanner(){
   if(!hasRoom())return;
   const avail=[...aim.entries()].filter(([,v])=>Date.now()-v.time<4300);
   const slot=$('liveFollow');
   if(watch&&!avail.some(([k])=>k===watch))watch='';
   slot.hidden=!avail.length;
   const html=avail.map(([k,v])=>'<button data-follow="'+esc(k)+'">'+esc(person(v.seat).name)+(watch===k?' · 退出跟看':' 正在演示 · 跟看')+'</button>').join('');
   if(html!==slot.innerHTML)slot.innerHTML=html;
 }
 function preview(p,end=false,stroke=null){
   if(!hasRoom()||!current.live)return;
   const now=Date.now();
   if(!end&&now-seenTime<56)return;
   seenTime=now;
   const msg={room:id,sid,end};
   if(!end){
     msg.x=p.x;msg.y=p.y;
     if(stroke)msg.stroke=stroke;
     if(sharing){
       msg.present={x:(-view.x)/view.k,y:(-view.y)/view.k,w:box.clientWidth/view.k,h:box.clientHeight/view.k};
       presentTime=now;
     }
   }
   api('preview',msg).catch(()=>{});
 }
 function showOthers(){
   if(!hasRoom())return;
   let html='';
   for(const [k,r] of cursors){
     if(Date.now()-r.time>2400){cursors.delete(k);continue;}
     const color=colors[(current.roster.findIndex(s=>s.id===r.seat)+2)%colors.length];
     const name=person(r.seat).name;
     html+=(r.stroke?paint(r.stroke,false):'')+'<g transform="translate('+r.x+' '+r.y+') scale('+(1/view.k)+')">'+
      '<path d="M0 0 19 9 10 11 8 19Z" stroke="white" stroke-width="1.5" fill="'+color+'"/>'+
      '<rect x="13" y="13" width="'+Math.max(52,14*name.length+14)+'" height="23" rx="6" fill="'+color+'"/>'+
      '<text x="21" y="29" font-size="12" fill="white">'+esc(name)+'</text></g>';
   }
   $('remoteInk').innerHTML=html;
 }
 function receive(v){
   if(!hasRoom()||v.room&&v.room!==id)return;
   if(v.type==='ink'||v.type==='hello'){
     clearTimeout(remoteTick);remoteTick=setTimeout(pull,36);
   }else if(v.type==='preview'&&v.sid!==sid){
     const k=v.seat+'_'+v.sid;
     if(v.end){cursors.delete(k);aim.delete(k);}
     else{
       cursors.set(k,{...v,time:Date.now()});
       if(v.present){aim.set(k,{...v,time:Date.now()});if(watch===k)fit(v.present,true);}
     }
     followBanner();showOthers();
   }
 }
 function colorize(){
   $('chooseColor').firstElementChild.style.backgroundColor=colors[col];
   for(const b of $('palette').querySelectorAll('[data-color]')){
     b.firstElementChild.style.backgroundColor=colors[Number(b.dataset.color)];
     b.setAttribute('aria-pressed',Number(b.dataset.color)===col);
   }
   for(const b of $('palette').querySelectorAll('[data-width]')){
     b.setAttribute('aria-pressed',Number(b.dataset.width)===width);b.firstElementChild.style.height=b.dataset.width+'px';
   }
 }
 function choose(k){
   if(!hasRoom()||!k)return;
   $('palette').hidden=true;
   if(k==='plus'||k==='minus')return zoom(center(),view.k*(k==='plus'?1.25:.8));
   if(k==='fit')return fit(bounds(data?.shapes||[]));
   if(k==='home')return fit(homeBounds);
   if(k==='center')return fit(area(Math.max(0,current.roster.findIndex(s=>s.id===who))));
   if(k==='help')return openDialog('help','共享无限画布',
     '<p>滚轮缩放，按住空格拖动画布。用手掌工具或双指也能移动视野。点上方姓名到达个人画区，点左下方的圆心回到共用区。</p>'+
     '<p>选择箭头能拖动自己的图形，双击文字可修改。画图时按住 Shift 可画正圆、正方形，或将箭头、直线吸附到常用角度。橡皮和撤销只操作自己的内容。</p>'+
     '<p>点「演示」分享当前视野，其他打开画布的窗口可以自行跟看。平移或缩放即可独立浏览。只有已加入的窗口会收到实时笔迹。</p>'+
     '<p class="assist">V 选择　H 平移　P 画笔　A 箭头　L 直线　R 方框　O 椭圆　T 文字　N 便签　E 橡皮　0 共用区　1 查看全部</p>');
   if(k==='present'){
     if(!current.live)return;
     sharing=!sharing;watch='';
     const b=box.querySelector('[data-tool=present]');b.setAttribute('aria-pressed',sharing);b.lastElementChild.textContent=sharing?'停止演示':'演示';
     preview(lastMouse,!sharing);
     toast(sharing?'正在分享画布视野，其他窗口可跟看':'已结束演示');return;
   }
   if(k==='undo'||k==='redo'){
     if(data?.[k]&&current.live)commit({op:k});
     return;
   }
   if(!current.live&&k!=='hand')return;
   owned=null;tool=k;box.dataset.mode=tool;
   for(const b of $('drawTools').querySelectorAll('[data-tool]'))b.setAttribute('aria-pressed',b.dataset.tool===k);
 }
 function textTool(p,kind,existing){
   const room=id,owner=who;
   const value=existing?existing.text:'';
   openDialog('texttool',existing?'编辑文字':kind==='note'?'放一张便签':'在画布写字',
    '<label class="field"><textarea id="artText" placeholder="写下你的想法…" rows="5" maxlength="3000">'+esc(value)+'</textarea></label>'+
    '<div class="dialog-foot"><button class="dialog-action" data-cmd="dismiss">取消</button><button id="placeText" class="primary">'+(existing?'保存':'放到画布')+'</button></div>');
   $('artText').focus();
   $('artText').onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'&&(e.ctrlKey||e.metaKey))$('placeText').click();};
   $('placeText').onclick=()=>{
     const text=$('artText').value.trim();
     if(!text||!hasRoom()||room!==id||who!==owner)return;
     const size=existing?.size||(kind==='note'?19:width===2?18:width===4?25:38);
     const w=existing?.w||(kind==='note'?260:Math.min(550,Math.max(size*1.5,Math.max(...text.split('\n').map(v=>v.length+1))*size)));
     const h=wrap(text,w-(kind==='note'?28:0),size).length*size*1.46;
     const shape=existing?{...existing,text,h:kind==='text'||kind==='note'?h+(kind==='note'?32:4):existing.h}:
       {kind,text,x:p.x,y:p.y,w,h:kind==='note'?Math.max(150,h+36):h+5,thick:1.4,
         size,fill:kind==='note'?fills[col]:'none',ink:kind==='note'?'#213E47':colors[col],color:colors[col],r:9};
     commit(existing?{op:'edit',target:existing.id,shape}:{shapes:[shape]});
     dismiss();choose('select');
   };
 }
 function key(e){
   if(!hasRoom()||e.isComposing||$('sheet').open||['INPUT','TEXTAREA'].includes(e.target.tagName))return;
   const k=e.key.toLowerCase();
   if(e.ctrlKey||e.metaKey){if(k==='z'||k==='y'){e.preventDefault();choose(e.shiftKey||k==='y'?'redo':'undo');}return;}
   if(e.altKey)return;
   if(k===' '){space=true;e.preventDefault();box.classList.add('grabbing');return;}
   if(k==='escape'){
     if(move)cancelMove();else if(watch){watch='';followBanner();}else choose('select');
     return;
   }
   if(k==='delete'&&owned&&current.live){commit({op:'erase',target:owned});owned=null;return;}
   const choice=({v:'select',h:'hand',p:'pen',a:'arrow',r:'rect',t:'text',n:'note',o:'ellipse',l:'line',e:'erase','0':'home','1':'fit'})[k];
   if(choice)choose(choice);
 }
 function keyup(e){if(e.key===' '){space=false;box?.classList.remove('grabbing');}}
 function blur(){space=false;box?.classList.remove('grabbing');if(move)cancelMove();touch.clear();pinch=null;}
 function cancelMove(){
   if(move?.el)move.el.style.opacity='';
   move=null;
   if($('draftShape'))$('draftShape').innerHTML='';
   if(box)box.classList.remove('grabbing');
 }
 function down(e){
   if(e.button!==0&&e.button!==1)return;
   if(!hasRoom()||!data)return;
   if(!e.target.closest('#world'))return;
   e.preventDefault();$('palette').hidden=true;box.focus({preventScroll:true});
   const loc=full(e),p=worldAt(loc);
   touch.set(e.pointerId,loc);
   world.setPointerCapture(e.pointerId);
   if(touch.size>=2){
     cancelMove();const [a,b]=[...touch.values()];
     pinch={pt:worldAt({x:(a.x+b.x)/2,y:(a.y+b.y)/2}),start:Math.hypot(a.x-b.x,a.y-b.y)||1,k:view.k};
     return;
   }
   let k=space||e.button===1||!current.live?'hand':tool;
   const seat=e.target.closest('[data-posts-of]');
   const hit=e.target.closest('[data-shape]'),s=hit&&data.shapes.find(v=>v.id===hit.dataset.shape);
   if(seat&&['hand','select'].includes(k)&&!space&&e.button===0){
     const actor=seat.dataset.postsOf;
     if(current.posts.some(v=>v.seat===actor))personSheet(actor,false);
     else if(actor===who&&current.live)$('message').focus();
     return;
   }
   if(k==='erase'&&s){
     if(s.seat!==who){toast('只能擦除自己的笔迹');return;}
     commit({op:'erase',target:s.id});return;
   }
   if(k==='select'&&s){
     if(s.seat!==who){toast('来自 '+person(s.seat).name+' 的画笔');return;}
     owned=s.id;
     if(s.text&&Date.now()-Number(hit.dataset.clickAt||0)<480){textTool(p,s.kind,s);return;}
     hit.dataset.clickAt=Date.now();
     move={k:'move',loc,p,orig:s,el:hit,pointer:e.pointerId};return;
   }
   if(k==='select'||k==='erase'){k='hand';owned=null;}
   if(['text','note'].includes(k)){textTool(p,k);return;}
   move={k,loc,p,view:{...view},pointer:e.pointerId};
   if(k==='hand'){box.classList.add('grabbing');return;}
   move.s={kind:k,color:colors[col],thick:width,x:p.x,y:p.y};
   if(k==='pen')move.s.points=[[0,0]];else Object.assign(move.s,{w:.05,h:.05,fill:'none',r:6});
   $('draftShape').innerHTML=paint(move.s,false);
 }
 function drag(e){
   if(!hasRoom())return;
   const loc=full(e);lastMouse=worldAt(loc);
   if(touch.has(e.pointerId))touch.set(e.pointerId,loc);
   if(pinch&&touch.size>=2){
     const [a,b]=[...touch.values()],k=range(pinch.k*Math.hypot(a.x-b.x,a.y-b.y)/pinch.start,.025,8);
     setView({x:(a.x+b.x)/2-k*pinch.pt.x,y:(a.y+b.y)/2-k*pinch.pt.y,k});return;
   }
   if(!move||move.pointer!==e.pointerId){if(current.live)preview(lastMouse);return;}
   if(move.k==='hand'){
     setView({...move.view,x:move.view.x+loc.x-move.loc.x,y:move.view.y+loc.y-move.loc.y});return;
   }
   const k=move.k;
   let dx=lastMouse.x-move.p.x,dy=lastMouse.y-move.p.y;
   if(k==='move'){move.s={...move.orig,x:move.orig.x+dx,y:move.orig.y+dy};move.el.style.opacity='.18';}
   else if(k==='pen'){
     const pts=move.s.points,prev=pts.at(-1);
     if(Math.hypot(dx-prev[0],dy-prev[1])*view.k>1.3){
       if(pts.length>=3900)move.s.points=pts.filter((_,i)=>i%2===0);
       move.s.points.push([Math.round(dx*100)/100,Math.round(dy*100)/100]);
     }
   }else if(['line','arrow'].includes(k)){
     if(e.shiftKey){const a=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4,l=Math.hypot(dx,dy);dx=l*Math.cos(a);dy=l*Math.sin(a);}
     Object.assign(move.s,{w:dx,h:dy});
   }else{
     if(e.shiftKey){const l=Math.max(Math.abs(dx),Math.abs(dy));dx=Math.sign(dx||1)*l;dy=Math.sign(dy||1)*l;}
     Object.assign(move.s,{x:move.p.x+Math.min(0,dx),y:move.p.y+Math.min(0,dy),w:Math.max(.1,Math.abs(dx)),h:Math.max(.1,Math.abs(dy))});
   }
   $('draftShape').innerHTML=paint(move.s,false);
   preview(lastMouse,false,move.s);
 }
 function up(e){
   touch.delete(e.pointerId);if(touch.size<2)pinch=null;
   if(!move||move.pointer!==e.pointerId)return;
   if(e.type==='pointercancel'){cancelMove();return;}
   const {k,s,orig}=move;
   const loc=full(e),travel=Math.hypot(loc.x-move.loc.x,loc.y-move.loc.y);
   cancelMove();
   if(k==='move'&&s&&travel>2)commit({op:'move',target:orig.id,dx:s.x-orig.x,dy:s.y-orig.y});
   if(s&&k!=='move'&&(k==='pen'||travel>3))commit({shapes:[s]});
   if(k!=='hand')preview(null,true);
 }
 function mount(){
   if(hasRoom()&&id===page){
     placeRows();
     if(current.live!==drawHistory){drawHistory=current.live;$('drawTools').hidden=!current.live;$('ptools').querySelector('[data-tool=present]').hidden=!current.live;}
     return;
   }
   undock();id=page;data=null;generation++;canvas=document.createElement('canvas');
   $('board').innerHTML=setup;
   world=$('world');lens=$('lens');box=$('art');
   $('drawTools').hidden=!current.live;drawHistory=current.live;
   $('ptools').querySelector('[data-tool=present]').hidden=!current.live;
   box.addEventListener('click',e=>{
     const b=e.target.closest('button');if(!b)return;
     if(b.dataset.tool){choose(b.dataset.tool);return;}
     if(b.dataset.land!==undefined){fit(area(Number(b.dataset.land)));return;}
     if(b.id==='level'){zoom(center(),1);return;}
     if(b.id==='chooseColor'){$('palette').hidden=!$('palette').hidden;return;}
     if(b.dataset.color!==undefined){col=Number(b.dataset.color);colorize();$('palette').hidden=true;return;}
     if(b.dataset.width){width=Number(b.dataset.width);colorize();$('palette').hidden=true;return;}
     if(b.dataset.follow){
       watch=watch===b.dataset.follow?'':b.dataset.follow;
       if(watch&&aim.has(watch))fit(aim.get(watch).present,true);
       followBanner();return;
     }
     if(b.id==='resendShapes'){
       const items=[...failed.values()].filter(v=>v.room===id&&v.actor===who);
       for(const v of items)submit(v);
     }
   });
   world.addEventListener('pointerdown',down);
   world.addEventListener('pointermove',drag);
   world.addEventListener('pointercancel',up);
   world.addEventListener('pointerup',up);
   world.addEventListener('pointerleave',()=>{if(!move&&!sharing)preview(null,true);});
   world.addEventListener('wheel',e=>{
     e.preventDefault();const loc=full(e);
     if(e.shiftKey)setView({...view,x:view.x-e.deltaY});
     else zoom(loc,view.k*Math.exp(-range(e.deltaY,-340,340)*(e.ctrlKey?.007:.00165)));
   },{passive:false});
   box.addEventListener('contextmenu',e=>{if(e.target.closest('#world'))e.preventDefault();});
   document.addEventListener('keydown',key);document.addEventListener('keyup',keyup);window.addEventListener('blur',blur);
   colorize();placeRows();choose(current.live?'select':'hand');pull();
   let saved=null;try{saved=JSON.parse(sessionStorage.getItem('bx-pan/'+id));}catch{}
   if(saved&&[saved.x,saved.y,saved.k].every(Number.isFinite))setView(saved);else fit(homeBounds);
   let size={w:box.clientWidth,h:box.clientHeight};
   obs=new ResizeObserver(()=>{
     if(!hasRoom()||box.clientWidth<1||box.clientHeight<1)return;
     const w=box.clientWidth,h=box.clientHeight;
     if(w!==size.w||h!==size.h)setView({...view,x:view.x+(w-size.w)/2,y:view.y+(h-size.h)/2},true);
     size={w,h};
   });obs.observe(box);
   clock=setInterval(()=>{
     if(!hasRoom())return;
     if(sharing&&Date.now()-presentTime>1000)preview(lastMouse);
     if(cursors.size)showOthers();if(aim.size)followBanner();
   },600);
   seqPoll=setInterval(()=>{if(hasRoom()&&current.live&&!document.hidden)pull();},32000);
 }
 return {mount,undock,receive,pull,hasUnsent:()=>pending.size>0};
})();
