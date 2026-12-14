// OPEN-ISSUES 119 / 132: the first Godot import of a new project (or of imported package resources) sometimes ends abnormally (seen once: exit code 0xC0000005 after 17 s, no crash stack;
// continuing the same command on the same project and cache finished in 5.5 s). So an ABNORMAL ending is continued once; the second ending is final.
//
// Abnormal = the engine process ended with a non-zero numeric exit code and was neither killed by the timeout nor cancelled. NOT resumed: a timeout, a cancellation, an engine that cannot start
// (string error codes such as ENOENT) and content errors (exit 0 with ERROR / SCRIPT ERROR output - that is the game's problem, not a crash).
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import fs from 'node:fs';

const real=promisify(execFile);
// The test-only fault injection: KOKORA_FAULT_IMPORT_CRASH = path of a JSON counter file {crashes:N,calls:M}. While crashes>0 an `--import` run fails like a crashed engine (exit code 0xC0000005)
// instead of starting Godot. Needed because the package import runs in a worker thread that a test cannot hook. The Hub never sets it.
function fault(args){
  const file=process.env.KOKORA_FAULT_IMPORT_CRASH;if(!file||!args.includes('--import'))return null;
  try{const s=JSON.parse(fs.readFileSync(file,'utf8'));s.calls=(s.calls||0)+1;const crash=(s.crashes||0)>0;if(crash)s.crashes--;fs.writeFileSync(file,JSON.stringify(s));if(crash)return Object.assign(Error('Command failed (injected crash)'),{code:3221225477,stdout:'[ 95% ] reimport | injected',stderr:''});}catch{}
  return null;
}
// The engine runner of the package import (same signature as promisify(execFile)).
export const godotRunner={exec:async(exe,args,opts)=>{const f=fault(args);if(f)throw f;return real(exe,args,opts);}};

export const isAbnormalExit=e=>!!e&&typeof e.code==='number'&&e.code!==0&&!e.killed&&!e.signal;

// attempt(n) starts the import (n = 1, then 2). -> {result,attempts,resumed?}. On the final failure the error carries `attempts` (a note per run: n, ok, code, signal, killed, ms).
// onResume({attempt,code,signal,stdout,stderr,ms}) is called once, after an abnormal first ending and before the second run (log the first run, tell the user).
export async function runImportWithResume(attempt,{signal,onResume}={}){
  const attempts=[],note=(n,e,ms)=>({n,ok:!e,code:e?(typeof e.code==='number'?e.code:null):0,signal:e?.signal??null,killed:!!e?.killed,ms});
  const t0=Date.now();
  try{const result=await attempt(1);attempts.push(note(1,null,Date.now()-t0));return {result,attempts};}
  catch(e){
    attempts.push(note(1,e,Date.now()-t0));
    if(!isAbnormalExit(e)||signal?.aborted){e.attempts=attempts;throw e;}
    try{onResume?.({attempt:2,code:e.code,signal:e.signal??null,stdout:String(e.stdout||''),stderr:String(e.stderr||''),ms:attempts[0].ms});}catch{}
    const t1=Date.now();
    try{const result=await attempt(2);attempts.push(note(2,null,Date.now()-t1));return {result,attempts,resumed:true};}
    catch(e2){attempts.push(note(2,e2,Date.now()-t1));e2.attempts=attempts;throw e2;}
  }
}
