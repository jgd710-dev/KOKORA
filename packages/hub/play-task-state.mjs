// Read-only concurrency evidence. This never grants/denies AI tools or changes permissions.
export function turnMayChangeProject(messages){
 if(!Array.isArray(messages))throw Error('HUB_TASK_STATE_UNKNOWN');
 const last=messages.findLastIndex(m=>m.info?.role==='user');if(last<0)return true;
 const parts=messages.slice(last+1).flatMap(m=>m.parts||[]);
 return parts.some(p=>p.type==='patch'||p.type==='tool'&&p.state?.status!=='error'&&!(p.state?.metadata?.readOnly===true||p.state?.metadata?.annotations?.readOnlyHint===true||['read','glob','grep','list'].includes(p.tool)));
}
export async function assertPlayTaskCompatible({executorPort,rootPath,isolated,fetcher=fetch}){
 const origin='http://127.0.0.1:'+executorPort,q='?directory='+encodeURIComponent(rootPath);
 const get=async url=>{const r=await fetcher(url,{signal:AbortSignal.timeout(5000)}).catch(()=>{throw Error('HUB_TASK_STATE_UNKNOWN');});if(!r.ok)throw Error('HUB_TASK_STATE_UNKNOWN');try{return await r.json();}catch{throw Error('HUB_TASK_STATE_UNKNOWN');}};
 const status=await get(origin+'/session/status'+q);if(!status||Array.isArray(status)||typeof status!=='object')throw Error('HUB_TASK_STATE_UNKNOWN');
 const active=Object.entries(status).filter(([,s])=>!s||s.type!=='idle');if(!active.length)return;
 if(!isolated)throw Error('HUB_TASK_ACTIVE');
 for(const [id]of active){if(!/^[\w-]+$/.test(id))throw Error('HUB_TASK_STATE_UNKNOWN');const messages=await get(origin+'/session/'+encodeURIComponent(id)+'/message'+q+'&limit=100');if(turnMayChangeProject(messages))throw Error('HUB_TASK_ACTIVE');}
 // Existing pre/post-copy content fingerprints still reject any later source writes.
}
