// The native EventSource owns normal updates. While it reconnects, query the
// same Canvas Agent's existing health endpoint; never submit/retry a task.
export function syncNativeTaskState(store, read=async url=>{
  const r=await fetch(url+'/health',{signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('STATUS_UNAVAILABLE');return r.json();
}, interval=1500, readActivity){
  let disposed=false,checking=false,applying=false,observedKey=null,recovering=false;
  const key=s=>s.url+'\0'+s.activeThreadId;
  const off=store.subscribe((s,previous)=>{
    if(applying||s.connected||(!s.enabled&&!s.connectError)||key(s)!==key(previous))return;
    if((previous.waiting||previous.sending)&&!s.waiting&&!s.sending){
      applying=true;s.setAgentState({waiting:true});applying=false;
    }
  });
  const check=async()=>{
    const s=store.getState();
    if(checking||(!s.enabled&&!s.connectError)||!s.url||!s.activeThreadId)return;
    const liveRecovery=!!readActivity&&(observedKey!==key(s)||recovering);
    if(s.connected&&!liveRecovery)return;
    checking=true;
    try{
      let health=await read(s.url);
      if(liveRecovery){
        const activity=await readActivity(s);
        const current=store.getState();
        if(disposed||key(current)!==key(s))return;
        if(typeof activity!=='boolean')return;
        const wasRecovering=recovering;observedKey=key(s);recovering=activity;
        if(activity){applying=true;current.setAgentState({waiting:true,sending:false});applying=false;return;}
        // An initial idle probe cannot cancel a newer local submit or pre-dispatch phase.
        if(s.connected){if(!activity&&!health.codexBusy&&!current.sending&&s.activeTurnId===current.activeTurnId){applying=true;current.setAgentState({waiting:false});applying=false;}return;}
      }
      const now=store.getState();
      if(disposed||now.connected||key(now)!==key(s)||health.conversation?.threadId!==now.activeThreadId)return;
      if(typeof health.codexBusy!=='boolean')return;
      // The pinned panel disables EventSource after a second connection error.
      // A healthy SAME session can reopen that original connection, not a task.
      applying=true;now.setAgentState({waiting:health.codexBusy,sending:false,...(!now.enabled&&now.connectError?{enabled:true}:{})});applying=false;
    }catch{/* A failed status read cannot establish task completion. */}
    finally{checking=false;}
  };
  const timer=setInterval(check,interval);void check();
  return()=>{disposed=true;clearInterval(timer);off();};
}
