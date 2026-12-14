import fs from 'node:fs';import path from 'node:path';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {assertProjectIdentity} from './access.mjs';
const run=promisify(execFile);
export async function idleProject({hub,bindings,locations},body,action){
 await hub.authorize(action,body);const p=bindings.get(body.projectId);assertProjectIdentity(p,body);
 const l=locations(p.projectId);if(!fs.existsSync(path.join(l.dir,'hub/opencode.process.json')))throw Error('HUB_PROJECT_NOT_OPTED_IN');
 const status=await fetch('http://127.0.0.1:'+l.executorPort+'/session/status',{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('HUB_EXECUTOR_UNAVAILABLE');return r.json();});
 if(Object.values(status).some(s=>s.type!=='idle'))throw Error('HUB_TASK_ACTIVE');return p;
}
export async function assertEngineClosed(source){
 const {stdout}=await run('powershell.exe',['-NoProfile','-Command',"Get-CimInstance Win32_Process | Where-Object {$_.Name -like 'Godot*'} | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"],{windowsHide:true,timeout:10000});
 const found=stdout.trim()?JSON.parse(stdout):[];
 if([found].flat().some(p=>p.CommandLine?.replaceAll('\\','/').toLowerCase().includes(source.replaceAll('\\','/').toLowerCase())))throw Error('HUB_ENGINE_ALREADY_OPEN');
}

// P0: is the process recorded for a runtime still that runtime? null when the PID is gone, reused by another program (other exe or other
// arguments), or belongs to another user / the system (cannot be opened). Throws only on other inspection failures (fail closed).
// Throwing for reused PIDs made every API-key save fail and left the saved key's status UNKNOWN (measured: 3 of 20 real records).
export async function ownedRuntime(r,inspect){
 let live;
 try{live=await inspect(r.pid);}catch(e){if(/PROCESS_ACCESS_DENIED/.test(String(e.message)))return null;throw e;}
 if(!live)return null;
 if(String(live.exe).toLowerCase()!==String(r.exe).toLowerCase()||!r.args.every(a=>String(live.commandLine||'').includes(a)))return null;
 return live;
}
// Destructive metadata/package actions reuse native activity and exact process identity.
export async function projectActive(locations,p,deps={}){
 const slot=locations(p.projectId),nativeFile=path.join(slot.dir,'hub/opencode.process.json');
 if(!fs.existsSync(nativeFile))return false;
 const inspect=deps.inspect||(await import('./delivery/process.mjs')).inspect;
 async function owned(file){
  if(!fs.existsSync(file))return null;
  const r=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Number.isInteger(r.pid)||!r.exe||!Array.isArray(r.args))throw Error('HUB_TASK_STATE_UNKNOWN');
  return await ownedRuntime(r,inspect)?r:null;
 }
 const native=await owned(nativeFile),agent=await owned(path.join(slot.dir,'hub/agent.process.json'));
 if(native){
  const response=await fetch('http://127.0.0.1:'+slot.executorPort+'/session/status?directory='+encodeURIComponent(p.rootPath),{signal:AbortSignal.timeout(5000)}).catch(()=>{throw Error('HUB_TASK_STATE_UNKNOWN');});
  if(!response.ok)throw Error('HUB_TASK_STATE_UNKNOWN');
  const status=await response.json();if(!status||Array.isArray(status)||typeof status!=='object')throw Error('HUB_TASK_STATE_UNKNOWN');
  if(Object.values(status).some(s=>!s||s.type!=='idle'))return true;
 }
 if(agent){
  const response=await fetch('http://127.0.0.1:'+slot.agentPort+'/health',{signal:AbortSignal.timeout(5000)}).catch(()=>{throw Error('HUB_TASK_STATE_UNKNOWN');});
  if(!response.ok)throw Error('HUB_TASK_STATE_UNKNOWN');const health=await response.json();
  if(typeof health.codexBusy!=='boolean')throw Error('HUB_TASK_STATE_UNKNOWN');
  if(health.codexBusy)return true;
 }
 // Neither an old receipt nor a dead/reused PID proves current execution.
 return false;
}
