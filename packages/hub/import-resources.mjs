import fs from 'node:fs';import path from 'node:path';
import architecture from '../diagnostics/trace.cjs';
import {runImportWithResume} from './import-resume.mjs';
// One process-local import lane. Only callers' disposable/new copies are allowed.
let lane=Promise.resolve();
export const SINGLE_THREADED_IMPORT=false;
export function importResources({executable,project,run,log,timeout=240000,signal,onResume}){
 let started=false,cancelQueued,queueTimer,queuedFailure;const queuedCancellation=new Promise((_,reject)=>{cancelQueued=()=>{if(!started){queuedFailure=signal?.reason||Error('HUB_IMPORT_QUEUE_TIMEOUT');reject(queuedFailure)}};signal?.addEventListener('abort',cancelQueued,{once:true});queueTimer=setTimeout(cancelQueued,timeout)});
 const enqueued=performance.now();architecture.event('queue-enter',{operation:'godot-import'});
 const work=async()=>{if(queuedFailure)throw queuedFailure;signal?.throwIfAborted();started=true;clearTimeout(queueTimer);signal?.removeEventListener('abort',cancelQueued);architecture.event('queue-start',{operation:'godot-import',queueMs:performance.now()-enqueued});
  const f=path.join(project,'project.godot'),original=fs.readFileSync(f,'utf8');
  // P0: Godot's default (multi-threaded) import. Forcing single-threaded import (no recorded reason) made the creation import 2-3x slower
  // (10-28: 48-63 s single vs 23 s multi on the same project, byte-identical outputs) and pushed slow machines past the timeout.
  // Set SINGLE_THREADED_IMPORT to true to go back to the previous behaviour.
  const header=SINGLE_THREADED_IMPORT?/^\[editor\][ \t]*\r?$/m.exec(original):null;let patched;
  if(header){const begin=header.index+header[0].length,next=/^\[/m.exec(original.slice(begin)),end=next?begin+next.index:original.length;patched=original.slice(0,begin)+'\nimport/use_multiple_threads=false\n'+original.slice(begin,end).replace(/^import\/use_multiple_threads=.*\r?\n?/gm,'')+original.slice(end);}
  else patched=SINGLE_THREADED_IMPORT?original+'\n[editor]\nimport/use_multiple_threads=false\n':original;
  const at=Date.now();fs.writeFileSync(f,patched);let result;
  try{
   // an abnormal ending of the engine is continued ONCE on the same project and cache (import-resume.mjs); the first run is kept as .1 (its output and its exit code), the second is the main record
   const ran=await architecture.span('godot-import',()=>runImportWithResume(()=>run(executable,['--headless','--editor','--path',project,'--import','--quit'],{windowsHide:true,timeout,signal,maxBuffer:2*1024*1024}),{signal,onResume:i=>{
    try{fs.writeFileSync(log+'.1',i.stdout+'\n'+i.stderr+'\n[exit code '+i.code+']');fs.writeFileSync(log+'.status.1.json',JSON.stringify({phase:'GODOT_RESOURCE_IMPORT',code:i.code,signal:i.signal,killed:false,ms:i.ms,attempt:1}));}catch{}
    onResume?.(i);}}));
   result=ran.result;const attempts=ran.attempts;
   fs.writeFileSync(log,result.stdout+'\n'+result.stderr);
   fs.writeFileSync(log+'.status.json',JSON.stringify({phase:'GODOT_RESOURCE_IMPORT',code:0,killed:false,ms:Date.now()-at,compatibility:SINGLE_THREADED_IMPORT?'SINGLE_THREADED_IMPORT':'ENGINE_DEFAULT_IMPORT_THREADS',attempt:attempts.length,...(attempts.length>1?{resumedAfter:{code:attempts[0].code,signal:attempts[0].signal,ms:attempts[0].ms}}:{})}));
   if(/SCRIPT ERROR|Parse Error|ERROR:/i.test(result.stdout+'\n'+result.stderr))throw Error('HUB_GAME_VALIDATION_FAILED');
   return Object.assign(result,{attempts});
  }catch(e){
   if(!result)fs.writeFileSync(log,String(e.stdout||'')+'\n'+String(e.stderr||e.message));
   fs.writeFileSync(log+'.status.json',JSON.stringify({phase:'GODOT_RESOURCE_IMPORT',code:e.code??null,signal:e.signal??null,killed:!!e.killed,ms:Date.now()-at,compatibility:SINGLE_THREADED_IMPORT?'SINGLE_THREADED_IMPORT':'ENGINE_DEFAULT_IMPORT_THREADS',attempt:e.attempts?.length||1}));
   if(signal?.aborted)throw Object.assign(Error(signal.reason?.message||'HUB_REQUEST_CANCELLED'),{phase:'GODOT_RESOURCE_IMPORT',cause:e});
   const failure=Error(e.killed?'HUB_GAME_IMPORT_TIMEOUT':'HUB_GAME_VALIDATION_FAILED');failure.killed=!!e.killed;failure.code=e.code;failure.signal=e.signal;failure.attempts=e.attempts;throw failure;
  }finally{
   // Do not overwrite an unexpected concurrent edit, even in a test/new copy.
   if(fs.readFileSync(f,'utf8')===patched)fs.writeFileSync(f,original);
  }
 };
 if(signal?.aborted)cancelQueued();const pending=lane.then(work,work);lane=pending.then(()=>{},()=>{});return Promise.race([pending,queuedCancellation]).finally(()=>{clearTimeout(queueTimer);signal?.removeEventListener('abort',cancelQueued)});
}
