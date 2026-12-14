'use strict';
// P4a: the desktop side of the build tray. The Hub owns the tray; the game gets it as parts (tray-set). Placing: the game asks (a tour event),
// the Hub imports (batched), the game gets the answer. Pure logic over two injected calls so it can be tested without Electron or Godot:
//   sceneApi(op, body)            -> the Hub's token-protected scene-edit endpoint
//   controlRequest(s, action, extra, timeoutMs) -> one request/answer round trip to the running game
const PLACED_PATH=/^KokoraPlaced_[0-9a-f]{8}$/;
function createTrayLink({sceneApi,controlRequest,batchMs=150,setTimer=setTimeout,prefs={get:()=>undefined,set:()=>{}},onWiringBadge=()=>{}}){
 const err=e=>String(e?.message||e).slice(0,160);
 const parts=m=>{const {action:_a,...rest}=m;return rest;};
 async function sync(s){
  if(!s||s.stopping||!s.state.controlAvailable)return{ok:false};
  try{
   const r=await sceneApi('tray-sync',{...s.project});if(!r.ok||!Array.isArray(r.messages))return{ok:false,message:r.message};
   for(const m of r.messages)await controlRequest(s,'tray-set',parts(m),6000);
   await controlRequest(s,'tray-prefs',{firstUseSeen:prefs.get('trayFirstUseSeen')===true},4000);
   return{ok:true,parts:r.messages.length,used:r.used};
  }catch(e){return{ok:false,message:err(e)};}
 }
 async function flush(s){
  if(s.placeFlushing){s.placeTimer=s.placeTimer||setTimer(()=>{s.placeTimer=null;return flush(s);},200);return;}
  const batch=s.placeQueue||[];s.placeQueue=[];if(!batch.length)return;
  s.placeFlushing=true;
  try{
   let answer;
   try{answer=await sceneApi('tray-place',{...s.project,slots:[...new Set(batch.map(b=>b.slot))]});}catch(e){answer={ok:false,message:'导入没有完成：'+err(e)};}
   const bySlot=new Map((answer.results||[]).map(r=>[r.slot,r]));
   for(const b of batch){
    const r=bySlot.get(b.slot),ok=answer.ok!==false&&r?.status==='ready';
    if(!ok){s.placed?.delete(b.path);s.placedBlock?.delete(b.path);}
    try{await controlRequest(s,'tray-placed',ok?{path:b.path,ok:true,res:r.res,textureUid:r.textureUid||'',size:r.size,kind:r.kind==='prefab'?'prefab':'texture',...(r.kind==='prefab'?{prefab:String(r.prefab||''),anchor:String(r.anchor||'')}:{})}:{path:b.path,ok:false,reason:r?.reason||answer.message||'导入没有完成。'},6000);}catch{}
   }
  }finally{s.placeFlushing=false;}
 }
 async function onEvent(s,e){
  if(!s||s.stopping||!e||typeof e!=='object')return;
  if(e.type==='pref'&&e.key==='firstUseSeen'&&e.value===true){try{prefs.set('trayFirstUseSeen',true);}catch{}}
  else if(e.type==='wiring-badge'&&typeof e.name==='string'&&PLACED_PATH.test(e.name)){try{onWiringBadge(s,e.name);}catch{}}
  else if(e.type==='preview'&&Number.isInteger(e.slot)){
   try{const r=await sceneApi('tray-preview',{...s.project,slot:e.slot});if(r.ok)await controlRequest(s,'tray-preview',{slot:e.slot,png:r.png},6000);}catch{}
  }else if(e.type==='clear'&&Number.isInteger(e.slot)){
   try{const r=await sceneApi('tray-clear',{...s.project,slot:e.slot});if(r.ok)for(const m of r.messages)await controlRequest(s,'tray-set',parts(m),6000);}catch{}
  }else if(e.type==='place'&&Number.isInteger(e.slot)&&typeof e.path==='string'&&PLACED_PATH.test(e.path)){
   (s.placed||(s.placed=new Set())).add(e.path);
   if(e.block===true)(s.placedBlock||(s.placedBlock=new Set())).add(e.path);   // M4a: an official block (saved as an instance, cannot be flipped)
   (s.placeQueue||(s.placeQueue=[])).push({slot:e.slot,path:e.path});
   // placements that arrive within a moment of each other share one import run
   if(!s.placeTimer)s.placeTimer=setTimer(()=>{s.placeTimer=null;return flush(s);},batchMs);
  }
 }
 return{sync,onEvent,flush};
}
module.exports={createTrayLink};
