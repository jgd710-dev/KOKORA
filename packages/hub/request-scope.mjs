import {AsyncLocalStorage} from 'node:async_hooks';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import architecture from '../diagnostics/trace.cjs';import {publicFailure} from './errors.mjs';
const context=new AsyncLocalStorage();
export const requestSignal=()=>context.getStore()?.signal;
export const requestDiagnostic=()=>context.getStore()?.row?.id;
const failureStatus=code=>/_CANCELLED$/.test(code||'')?'CANCELLED':code==='HUB_SCENE_CAPTURE_DEFERRED'?'DEFERRED':'FAILED';
const uuid=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const disposable=new Set(['/hub/live-preview/authorize','/hub/scene/capture','/hub/scene/reference','/hub/world-story']);
// This is a bounded HTTP receipt, not a second scheduler. Existing package/project/
// capture services still own task state, commit and recovery.
export function createRequestScope(state){
 const file=path.join(state,'request-receipts.json'),rows=new Map();let writes=Promise.resolve(),writing=false,latest=null;
 try{if(fs.statSync(file).size>2*1024*1024)throw Error('DIAGNOSTIC_RECORD_TOO_LARGE');const loaded=JSON.parse(fs.readFileSync(file,'utf8'));for(const row of Array.isArray(loaded)?loaded.slice(-80):[]){if(row&&uuid(row.id))rows.set(row.id,{...row,...(['RUNNING','DETACHED'].includes(row.status)?{status:'INTERRUPTED',error:'HUB_TASK_INTERRUPTED'}:{})});}}catch(e){architecture.event('receipt-read-unavailable',{code:e.code||'DIAGNOSTIC_RECORD_INVALID'});}
 const persist=()=>{latest=JSON.stringify([...rows.values()].slice(-80));if(writing)return writes;writing=true;let failed=false;writes=(async()=>{await fs.promises.mkdir(state,{recursive:true});const temp=file+'.'+process.pid+'.tmp';while(latest!==null){const snapshot=latest;latest=null;await fs.promises.writeFile(temp,snapshot);await fs.promises.rename(temp,file);}})().catch(error=>{failed=true;latest=null;throw error;}).finally(()=>{writing=false;if(!failed&&latest!==null)void persist().catch(()=>{});});return writes;};
 return {failure(e,route){const row=context.getStore()?.row;if(row&&!row.failure){row.failure=publicFailure(e,route,row.id);row.status=failureStatus(row.failure.error);}},status(id){if(!uuid(id))throw Error('HUB_DIAGNOSTIC_ID_INVALID');return rows.get(id)||{id,status:'NOT_FOUND'};},flush:()=>writes,
 async run(req,res,fn){const route=String(req.url||'/').split('?')[0],id=crypto.randomUUID(),controller=new AbortController(),cancelOnDisconnect=disposable.has(route)||req.method==='GET';
  const tracked=req.method==='POST'&&!/\/(status|cancel)$/.test(route)||route==='/hub/world-story';const start=performance.now();let finished=false;
  const row={id,traceId:architecture.current(),route,status:'RUNNING',startedAt:new Date().toISOString(),pid:process.pid};
  const save=()=>{if(!tracked)return;rows.delete(id);rows.set(id,{...row});while(rows.size>80)rows.delete(rows.keys().next().value);void persist().catch(()=>architecture.event('receipt-write-failed',{code:'HUB_FILE_PERMISSION'}));};
  const disconnect=()=>{if(finished||res.writableEnded)return;architecture.event('http-disconnected',{route,code:cancelOnDisconnect?'HUB_REQUEST_CANCELLED':'HUB_REQUEST_DETACHED'});if(cancelOnDisconnect)controller.abort(Error('HUB_REQUEST_CANCELLED'));else{row.status='DETACHED';save();}};
  res.setHeader('X-KOKORA-Trace',id);req.once('aborted',disconnect);res.once('close',disconnect);
  save();try{return await context.run({signal:cancelOnDisconnect?controller.signal:undefined,row},async()=>{try{const result=await fn();row.status=controller.signal.aborted?'CANCELLED':['FAILED','CANCELLED','DEFERRED'].includes(row.status)?row.status:'SUCCEEDED';return result;}catch(e){const failure=publicFailure(e,route,id);row.status=controller.signal.aborted?'CANCELLED':failureStatus(failure.error);row.failure=failure;throw e;}});}
  finally{finished=true;req.off('aborted',disconnect);res.off('close',disconnect);row.durationMs=performance.now()-start;row.finishedAt=new Date().toISOString();save();await writes.catch(()=>{});}
 }};
}
