// A failed AI session whose id no longer exists (the agent backend answers HTTP 404 for it - for example a session left over from another profile) is rebuilt by itself, the same way the "新对话" button does it
// (POST /agent/codex/threads/reset). Only that one case; any other failure keeps the existing "请点击新对话" prompt and the button works as before. Pure helpers + one function with an injectable fetch, so it can be tested.
// The panel starts its own session first and a stale one only turns 'failed' a little later (measured: more than 12 s after load), so look every 5 s for a minute - and stop as soon as the session is ready.
export const SETTLE_MS=Array.from({length:12},(_,i)=>4000+i*5000);
// workspace response of GET /agent/codex/threads -> true when the conversation failed because its session does not exist
export function needsRebuild(response){
  const c=response&&response.conversation;
  return !!c&&c.status==='failed'&&/\b404\b/.test(String(c.error||''));
}
// Returns {status}: NOT_NEEDED | REBUILT | REBUILD_FAILED | UNREACHABLE. Never throws.
export async function rebuildFailedSession({agentUrl,token,fetchImpl=fetch,clientId='hub-session-recovery',permissionMode='request'}){
  const base=String(agentUrl||'').replace(/\/+$/,''),q='?token='+encodeURIComponent(token||'');
  let state;
  try{const r=await fetchImpl(base+'/agent/codex/threads'+q);if(!r.ok)return {status:'UNREACHABLE'};state=await r.json();}catch{return {status:'UNREACHABLE'};}
  if(!needsRebuild(state))return {status:'NOT_NEEDED',conversationStatus:state&&state.conversation?state.conversation.status:null};
  try{
    const r=await fetchImpl(base+'/agent/codex/threads/reset'+q,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId,permissionMode})});
    const body=r.ok?await r.json():null;
    return body&&body.ok!==false&&body.conversation&&body.conversation.status==='ready'?{status:'REBUILT',conversation:body.conversation}:{status:'REBUILD_FAILED'};
  }catch{return {status:'REBUILD_FAILED'};}
}
// Runs the check at the settle times (a bounded series, not an endless poll); stops after the first rebuild attempt or as soon as the session is ready. A failed rebuild is not retried (the prompt and the button stay).
export function watchFailedSession({agentUrl,token,fetchImpl=fetch,setTimer=setTimeout,onResult=()=>{}}){
  if(!agentUrl||!token)return ()=>{};
  let done=false;const timers=[];
  SETTLE_MS.forEach(ms=>timers.push(setTimer(async()=>{if(done)return;const r=await rebuildFailedSession({agentUrl,token,fetchImpl});onResult(r);if(r.status==='REBUILT'||r.status==='REBUILD_FAILED'||(r.status==='NOT_NEEDED'&&r.conversationStatus==='ready'))done=true;},ms)));
  return ()=>{done=true;};
}
