import {requestSignal} from './request-scope.mjs';
import {Worker} from 'node:worker_threads';
import path from 'node:path';import architecture from '../diagnostics/trace.cjs';
const queue=[],held=new Map();let active=0;
const reads=new Set(['core-check','index','version','snapshot','cache-state','cache-valid']);
// 'scene-last-save' also writes (it settles an interrupted save), so it is deliberately not in this set.
const blocked=job=>job.keys.some(k=>{const h=held.get(k);return h&&(h.writer||!job.readonly&&h.readers>0)});
function acquire(job){for(const k of job.keys){const h=held.get(k)||{readers:0,writer:false};if(job.readonly)h.readers++;else h.writer=true;held.set(k,h)}}
function release(job){for(const k of job.keys){const h=held.get(k);if(!h)continue;if(job.readonly)h.readers--;else h.writer=false;if(!h.readers&&!h.writer)held.delete(k)}}
// At most two disk workers, concurrent readers or one writer per project/path. Not an AI tool budget.
function keys(args){return [...new Set([args.project?.rootPath||args.root,args.source,args.target,...(args.record?.creationDependencies||[]).map(r=>r.folder)].filter(v=>typeof v==='string').map(p=>path.resolve(p).toLowerCase()))]}
function pump(){while(active<2){const index=queue.findIndex(j=>!blocked(j));if(index<0)return;const job=queue.splice(index,1)[0];if(job.settled)continue;job.running=true;active++;acquire(job);architecture.event('queue-start',{traceId:job.traceId,operation:'file-worker.'+job.operation,queueMs:performance.now()-job.enqueued,active,queued:queue.length});
 let worker;const finish=(error,value)=>{if(job.settled)return;job.settled=true;clearTimeout(job.timer);clearTimeout(job.cancelTimer);job.signal?.removeEventListener('abort',job.abort);error?job.reject(Object.assign(error,{phase:error.phase||'FILE_WORKER',...(job.args.project?.projectId?{projectId:job.args.project.projectId}:{})})):job.resolve(value)};
 let result,workerError;
 try{worker=new Worker(new URL('./project-work-thread.mjs',import.meta.url),{workerData:{operation:job.operation,args:job.args,traceId:job.traceId}});job.worker=worker;
 worker.once('message',value=>{if(!value||typeof value.ok!=='boolean'){workerError=Error('HUB_PROJECT_WORKER_PROTOCOL');void worker.terminate();return}if(value.ok)result=value.result;else workerError=Object.assign(Error(value.error),{code:value.code,detail:value.detail,phase:value.phase,rolledBack:value.rolledBack});job.received=true});
 worker.once('error',error=>{workerError=error});worker.once('exit',code=>{active--;release(job);finish((job.operation==='package-assets-import'&&result?.complete?null:job.abortReason)||workerError||(code!==0||!job.received?Error('HUB_PROJECT_WORKER_FAILED'):null),result);architecture.event('worker-released',{traceId:job.traceId,operation:job.operation,durationMs:performance.now()-job.enqueued,active,queued:queue.length});pump()});
 }catch(error){active--;release(job);finish(error);pump()}
}}
export function projectWork(operation,args,{signal=requestSignal(),timeout=240000}={}){return architecture.span('file-worker.'+operation,()=>new Promise((resolve,reject)=>{
 const job={operation,readonly:reads.has(operation),args,resolve,reject,signal,keys:keys(args),enqueued:performance.now(),traceId:architecture.current(),settled:false,running:false};
 job.abort=()=>{if(job.settled)return;job.abortReason=signal?.aborted?signal.reason||Error('HUB_PROJECT_WORK_CANCELLED'):Error('HUB_PROJECT_WORKER_TIMEOUT');if(job.running){if(operation==='package-assets-import'){job.worker?.postMessage({type:'cancel'});job.cancelTimer=setTimeout(()=>void job.worker?.terminate(),5000);}else void job.worker?.terminate();return}job.settled=true;const index=queue.indexOf(job);if(index>=0)queue.splice(index,1);clearTimeout(job.timer);signal?.removeEventListener('abort',job.abort);reject(job.abortReason);pump()};
 if(signal?.aborted){job.abort();return}job.timer=setTimeout(job.abort,timeout);signal?.addEventListener('abort',job.abort,{once:true});queue.push(job);architecture.event('queue-enter',{operation:'file-worker.'+operation,active,queued:queue.length});pump();
}))}


// Read-only view of the existing queue, for destructive package prechecks.
export function projectWritePending(root){const k=path.resolve(root).toLowerCase();return !!held.get(k)?.writer||queue.some(j=>!j.settled&&!j.readonly&&j.keys.includes(k));}
