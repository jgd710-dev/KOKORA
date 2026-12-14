import{actions,eventDevice,labelEvent,browserKey}from './contract.mjs';
const base='http://127.0.0.1:19350/input/';
const el=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e;};
export async function mountControls(container,projectId){
 const style=el('style');style.textContent='.wb-controls fieldset{border:1px solid #344139;border-radius:8px;margin:16px 0;padding:12px;min-width:0}.wb-controls legend{color:#c3dfd0;padding:0 6px}';container.append(style);
 const root=el('section',undefined,{'data-input-controls':projectId||'',class:'wb-controls'});
 container.append(root);let state,busy=false,cancel=null;
 const status=el('p','正在读取当前项目控制…',{role:'status','aria-live':'polite'});root.append(status);
 const request=async(action,body)=>{const r=await fetch(base+encodeURIComponent(projectId)+'/'+action,body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}),v=await r.json();if(!r.ok)throw Error(v.error||'控制操作未完成');return v;};
 const say=text=>status.textContent=text;
 const button=(parent,text,fn,attrs={})=>{const b=el('button',text,{type:'button',...attrs});b.onclick=fn;parent.append(b);return b;};
 async function save(action,body){
  if(busy)return;busy=true;say('正在核验、保存并独立重读；请先关闭Godot。');
  try{state=await request(action,body);render();say(state.warnings?.length?'已保存。提醒：'+state.warnings.map(w=>w.message).join('；'):'已保存到当前项目Godot InputMap。下次启动生效。');}
  catch(e){say(e.message);}finally{busy=false;}
 }
 function capture(action,device){
  if(busy||cancel)return;
  const deadline=performance.now()+15000;let timer,raf;
  say('请按下新的'+{keyboard:'键盘按键',mouse:'鼠标按钮',gamepad:'手柄按钮或摇杆方向'}[device]+'；15秒未输入将取消。');
  const cancelButton=button(root,'取消捕获',()=>cleanup());
  const cleanup=()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('pointerdown',mouse,true);window.removeEventListener('contextmenu',context,true);clearInterval(timer);cancelAnimationFrame(raf);cancelButton.remove();cancel=null;};
  cancel=cleanup;
  const captured=event=>{cleanup();void save('set',{fingerprint:state.fingerprint,action,device,event});};
  const key=e=>{if(device!=='keyboard'||e.repeat)return;e.preventDefault();e.stopImmediatePropagation();const code=browserKey(e.code);if(code)captured({type:'key',physical_keycode:code});else say('此按键暂不支持，请选择字母、数字、方向键或功能键。');};
  const mouse=e=>{if(device!=='mouse'||e.target===cancelButton)return;e.preventDefault();e.stopImmediatePropagation();captured({type:'mouse',button_index:({0:1,1:3,2:2,3:8,4:9})[e.button]});};
  const context=e=>{if(device==='mouse')e.preventDefault();};
  window.addEventListener('keydown',key,true);window.addEventListener('pointerdown',mouse,true);window.addEventListener('contextmenu',context,true);
  timer=setInterval(()=>{if(!root.isConnected||performance.now()>deadline){cleanup();say('捕获已取消，配置未改变。');}},200);
  if(device==='gamepad'){
   const buttonMap={0:0,1:1,2:2,3:3,4:9,5:10,8:4,9:6,10:7,11:8,12:11,13:12,14:13,15:14,16:5};
   const held=new Set(),heldAxes=new Set(),initial=navigator.getGamepads?.()||[];
   for(const p of initial)if(p){for(let i=0;i<p.buttons.length;i++)if(p.buttons[i].pressed)held.add(p.index+':'+i);for(let i=0;i<p.axes.length;i++)if(Math.abs(p.axes[i])>.65)heldAxes.add(p.index+':'+i);}
   const poll=()=>{
    if(!cancel)return;
    for(const p of navigator.getGamepads?.()||[]){
     if(!p||p.mapping!=='standard')continue;
     for(const [i,index]of Object.entries(buttonMap)){if(!p.buttons[i]?.pressed)held.delete(p.index+':'+i);else if(!held.has(p.index+':'+i)){captured({type:'joy_button',button_index:index});return;}}
     for(let i=0;i<Math.min(p.axes.length,4);i++){if(Math.abs(p.axes[i])<.25)heldAxes.delete(p.index+':'+i);else if(Math.abs(p.axes[i])>.65&&!heldAxes.has(p.index+':'+i)){captured({type:'joy_axis',axis:i,axis_value:p.axes[i]>0?1:-1});return;}}
    }raf=requestAnimationFrame(poll);
   };raf=requestAnimationFrame(poll);
  }
 }
 function render(){
  cancel?.();root.replaceChildren(el('p','当前项目控制 · 仅声明的动作。设备绑定彼此独立，摇杆默认死区0.25。'),status);
  for(const action of state.required_actions){
   const row=el('fieldset'),legend=el('legend',actions[action].name);row.append(legend);
   for(const device of ['keyboard','mouse','gamepad']){
    const label=state.mapping[action].events.filter(e=>eventDevice(e)===device).map(labelEvent).join(' / ')||'未绑定';
    button(row,{keyboard:'键盘',mouse:'鼠标',gamepad:'手柄'}[device]+'：'+label,()=>capture(action,device),{'data-input-action':action,'data-input-device':device});
   }root.append(row);
  }
  button(root,'恢复默认',()=>{if(!busy&&confirm('恢复当前工具包必需动作的默认绑定？其他原生UI动作不变。'))void save('restore',{fingerprint:state.fingerprint});},{'data-input-restore':'true'});
  const details=el('details');details.append(el('summary','开发者详情'),el('pre',JSON.stringify({family:state.family,required_actions:state.required_actions,observed_from:state.observed_from,fingerprint:state.fingerprint,mapping:state.mapping},null,2)));root.append(details);
 }
 try{
  if(!projectId){say('请先打开一个已准备控制适配的项目。');return;}
  const info=await request('info');
  if(!info.supported){say('此项目尚未准备控制适配。旧Starter与Candidate保持原样；本轮仅在专用验收副本启用。');return;}
  if(!info.prepared){say('控制尚未初始化；不会在打开设置时改写游戏。');button(root,'初始化当前项目控制',()=>void save('attach',{}),{'data-input-initialize':'true'});}
  else{state=await request('state');render();say('已读取Godot原生输入映射；编辑仅影响当前项目。');}
 }catch(e){say(e.message);}
}
