// Observe existing task records; no model requests, file watcher or polling.
export function subscribeSceneUpdates(store,onChange,delay=350){
 let dirty=false,timer;
 const busy=s=>s.sending||s.waiting;
 const off=store.subscribe((state,previous)=>{
  if(state.activeThreadId!==previous.activeThreadId){dirty=false;clearTimeout(timer);return;}
  if(state.messages!==previous.messages){
   const before=new Map(previous.messages.map(m=>[m.id,m]));
   for(const m of state.messages){
    if(before.get(m.id)===m||m.role!=='tool')continue;
    // Classify native read events only; this never changes tool permissions.
    if(/^(?:read|glob|grep|list)(?:\s|$)/i.test(m.text||''))continue;
    const detail=JSON.stringify(m);
    if(/\.(?:tscn|gd|md|json)\b/i.test(detail)&&(m.detail?.kind==='file'||/(?:write|edit|patch|apply|create|delete|remove|写入|修改|创建|删除)/i.test(detail)))dirty=true;
   }
  }
  if(dirty&&!busy(state)){
   clearTimeout(timer);timer=setTimeout(()=>{if(!busy(store.getState())){dirty=false;onChange();}},delay);
  }
 });
 return()=>{off();clearTimeout(timer);};
}
