import {pending,same} from '../../../../packages/hub/creator/draft.mjs';

export const workspaceDefaults={left:'RAIL',right:'RAIL',composer:'COMPACT',immersive:false,snap:0};
export function workspaceState(value={}){
 const result={...workspaceDefaults};
 for(const side of ['left','right'])if(['HIDDEN','RAIL','OPEN'].includes(value[side]))result[side]=value[side];
 if(['COMPACT','EXPANDED'].includes(value.composer))result.composer=value.composer;
 result.immersive=value.immersive===true;result.snap=[0,16,32].includes(value.snap)?value.snap:0;
 if(value.normalView)result.normalView=structuredClone(value.normalView);
 return result;
}
export function changeSummary(draft){
 const before=new Map(draft.applied.map(m=>[m.instance_id,m])),after=new Map(draft.modules.map(m=>[m.instance_id,m]));
 return pending(draft).map(id=>{const a=before.get(id),b=after.get(id);return {id,type:(b||a).module_type,room:(b||a).room_id,
  added:!a,removed:!b,moved:!!a&&!!b&&!same(a.position,b.position),properties:!!a&&!!b&&!same(a.properties,b.properties),before:a||null,after:b||null};});
}
export function applyFeedback(draft){
 const result=draft.application.result,readback=result?.readback;
 if(['UNKNOWN','APPLYING'].includes(draft.application.state))return {title:'修改可能已经写入游戏，需要核对结果',unknown:true,
  detail:'为避免重复创建，不会自动再次应用。草稿和执行证据已保留。',confirmed:null,total:null};
 if(result?.status==='APPLIED')return {title:'已同步到 Godot',confirmed:readback?.confirmed,total:readback?.total,unknown:false};
 return {title:'未完成应用，草稿已保留',unknown:false,detail:'请查看失败范围；修正后可以再次显式应用。',confirmed:0,total:null};
}

// View presentation only. The native Canvas, Composer and family Draft stay owners.
export function mountCreatorWorkspace({root,left,right,bar,menu=bar,getNative,getView,saveView,onLayout,inspectorDock=true}){
 let state=workspaceState(),dead=false,saveTimer;
 const controls=document.createElement('div');controls.id='wb-creator-docks';controls.dataset.canvasShortcutsIgnore='true';
 const make=(label,action,attrs={})=>{const b=document.createElement('button');b.type='button';b.textContent=label;for(const[k,v]of Object.entries(attrs))b.setAttribute(k,v);b.onclick=action;return b;};
 const dock=(side,label)=>{const section=document.createElement('div');section.className='creator-dock-rail';section.dataset.side=side;
  section.append(make(label,()=>setDock(side,state[side]==='OPEN'?'RAIL':'OPEN'),{'data-creator-dock':side,'aria-label':'展开或收起'+label}));
  const more=document.createElement('details'),summary=document.createElement('summary');summary.textContent='⋯';summary.setAttribute('aria-label',label+'布局');more.append(summary);
  for(const[value,text]of [['HIDDEN','隐藏'],['RAIL','收成边栏'],['OPEN','展开']])more.append(make(text,()=>{setDock(side,value);more.open=false;},{'data-creator-dock-mode':side+':'+value}));section.append(more);return section;};
 controls.append(dock('left','创作库'));if(inspectorDock)controls.append(dock('right','对象属性'));root.append(controls);
 const layout=document.createElement('details'),layoutLabel=document.createElement('summary');layout.dataset.creatorLayout='true';layoutLabel.textContent='面板布局';layout.append(layoutLabel);
 for(const[side,label]of [['left','创作库'],...(inspectorDock?[['right','对象属性']]:[])])for(const[value,text]of [['HIDDEN','隐藏'],['RAIL','边栏'],['OPEN','展开']])layout.append(make(label+' · '+text,()=>{setDock(side,value);layout.open=false;},{'data-creator-layout-mode':side+':'+value}));menu.append(layout);
 const immersive=make('沉浸搭建',()=>void toggleImmersive(),{'data-creator-immersive':'true'});bar.append(immersive);
 const snap=document.createElement('select');snap.setAttribute('aria-label','网格吸附');snap.dataset.creatorSnap='true';
 for(const[v,text]of [[0,'自由放置'],[16,'吸附 16 px'],[32,'吸附 32 px']]){const o=document.createElement('option');o.value=v;o.textContent=text;snap.append(o);}snap.onchange=()=>{state.snap=Number(snap.value);persist();};menu.append(snap);
 const expand=make('展开',()=>{state.composer=state.composer==='COMPACT'?'EXPANDED':'COMPACT';render();persist();},{'data-creator-composer-toggle':'true','aria-label':'展开或收起 AI 输入'});
 const persist=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(!dead)void saveView(structuredClone(state));},180);};
 function render(){
  if(dead)return;document.body.classList.add('wb-creator');document.body.classList.toggle('wb-immersive',state.immersive);
  if(!inspectorDock)state.right='HIDDEN';root.dataset.leftDock=state.left;root.dataset.rightDock=state.right;
  left.hidden=state.left!=='OPEN';right.hidden=state.right!=='OPEN';left.dataset.creatorPanel='left';right.dataset.creatorPanel='right';
  const top=bar.getBoundingClientRect().bottom+8;
  document.body.style.setProperty('--creator-top',top+'px');document.body.style.setProperty('--creator-left',state.immersive? '0px':(state.left==='OPEN'?250:state.left==='RAIL'?36:0)+'px');
  document.body.style.setProperty('--creator-right',state.immersive?'0px':(state.right==='HIDDEN'?0:36)+'px');
  const wrapper=document.querySelector('[data-wb-composer]');if(wrapper){wrapper.dataset.creatorComposer=state.composer;const inner=wrapper.firstElementChild;if(inner&&!inner.contains(expand))inner.append(expand);}
  immersive.textContent=state.immersive?'退出沉浸':'沉浸搭建';immersive.setAttribute('aria-pressed',String(state.immersive));snap.value=String(state.snap);
  expand.textContent=state.composer==='COMPACT'?'展开':'收起';expand.setAttribute('aria-expanded',String(state.composer==='EXPANDED'));
  for(const side of (inspectorDock?['left','right']:['left'])){controls.querySelector('[data-side="'+side+'"]').hidden=state[side]==='HIDDEN';controls.querySelector('[data-creator-dock="'+side+'"]').setAttribute('aria-expanded',String(state[side]==='OPEN'));}
  onLayout?.();
 }
 function setDock(side,mode){state[side]=mode;render();persist();}
 async function toggleImmersive(){const c=await getNative();if(!state.immersive){state.normalView={viewport:structuredClone(c.snapshot.viewport),selectedNodeIds:[...c.snapshot.selectedNodeIds],left:state.left,right:state.right,composer:state.composer};state={...state,left:'RAIL',right:'RAIL',composer:'COMPACT',immersive:true};}
  else {const old=state.normalView;state={...state,immersive:false,left:old?.left||'RAIL',right:old?.right||'RAIL',composer:old?.composer||'COMPACT'};render();if(old)c.applyOps([{type:'set_viewport',viewport:old.viewport},{type:'select_nodes',ids:old.selectedNodeIds}]);delete state.normalView;}render();persist();}
 const temporary='[data-creator-more],[data-creator-layout],.creator-dock-rail details,[data-creator-card-menu],[data-creator-play-choices],[data-creator-add-container]';
 const menuClick=e=>{const active=e.target.closest(temporary);queueMicrotask(()=>{for(const d of document.querySelectorAll(temporary))if(d!==active&&!d.contains(active))d.open=false;});};const menuKey=e=>{if(e.key==='Escape')for(const d of document.querySelectorAll(temporary))d.open=false;};document.addEventListener('click',menuClick);document.addEventListener('keydown',menuKey,true);
 const refresh=()=>render();window.addEventListener('resize',refresh);const timer=setInterval(render,700);
 const input=()=>{const e=document.querySelector('[data-wb-composer] [contenteditable]');if(e&&e.innerText.trim()&&state.composer==='COMPACT'&&(e.innerText.includes('\n')||e.innerText.length>100)){state.composer='EXPANDED';render();persist();}};
 document.addEventListener('input',input);
 return {restore:()=>{state=workspaceState(getView());render();},update:render,setDock,openInspector:()=>setDock('right','OPEN'),
  state:()=>structuredClone(state),close:()=>{dead=true;document.removeEventListener('click',menuClick);document.removeEventListener('keydown',menuKey,true);clearTimeout(saveTimer);clearInterval(timer);window.removeEventListener('resize',refresh);document.removeEventListener('input',input);controls.remove();layout.remove();immersive.remove();snap.remove();expand.remove();left.removeAttribute('data-creator-panel');right.removeAttribute('data-creator-panel');document.body.classList.remove('wb-creator','wb-immersive');for(const p of ['--creator-top','--creator-left','--creator-right'])document.body.style.removeProperty(p);document.querySelector('[data-wb-composer]')?.removeAttribute('data-creator-composer');}};
}
