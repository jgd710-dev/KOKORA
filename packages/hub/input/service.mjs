import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {execFile}from'node:child_process';import{promisify}from'node:util';import{fileURLToPath}from'node:url';
import {isDeepStrictEqual}from'node:util';
import{config,hash}from'../godot/config.mjs';import{atomicJson,readJson}from'../settings/ownership.mjs';
import{assertIdle}from'../platformer/adapter/service.mjs';
import{defaults,profiles,actions,rebind}from'./contract.mjs';
const execute=promisify(execFile),here=fileURLToPath(new URL('./',import.meta.url));
const work=fileURLToPath(new URL('../../../work/input-actions-r1/',import.meta.url));
export function createInput({bindings,isBusy=async()=>false}){
 function target(id,unbound=false){
  const p=bindings.get(id),root=fs.realpathSync(p.rootPath),file=path.join(root,'.kokora/input-profile.json');
  if((p.status||'ACTIVE')!=='ACTIVE'||!p.enabledToolkits?.some(k=>k.startsWith('godot-2d@'))||!fs.existsSync(file))throw Error('当前工程尚未准备控制适配；已验证旧工程保持原样');
  for(const f of [file,path.join(root,'project.godot')])if(!fs.realpathSync(f).startsWith(root+path.sep))throw Error('控制文件路径越界');
  const profile=readJson(file);
  if(profile.root_path!==root||profile.project_id!==id&&!(unbound&&profile.project_id===null)||!profiles[profile.family]||JSON.stringify(profile.required_actions)!==JSON.stringify(profiles[profile.family].required_actions))throw Error('控制工程身份不一致');
  for(const [name,pin]of Object.entries(profile.source_pins)){
   const f=path.resolve(root,name);
   if(!f.startsWith(root+path.sep)||!fs.realpathSync(f).startsWith(root+path.sep)||hash(f)!==pin)throw Error('已审计的控制源码发生变化；未写入');
  }
  return {p,root,profile,file};
 }
 async function idle(p){
  if(await isBusy(p))throw Error('请先等待当前任务结束，再修改控制');
  const {stdout}=await execute('powershell.exe',['-NoProfile','-Command',"[Console]::Write((ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Godot*' } | Select-Object ProcessId,Name) -Compress))"],{windowsHide:true,timeout:10000});
  let processes;try{processes=JSON.parse(stdout.trim());}catch{throw Error('Godot占用状态未知；未写入');}
  try{assertIdle(processes);}catch{throw Error('请关闭全部Godot窗口后重试；当前输入配置未写入');}
 }
 async function engine(t,mode,mapping,fingerprint){
  const c=config();
  if((await execute(c.consoleExecutable,['--version'],{windowsHide:true,timeout:10000})).stdout.trim()!==c.expectedVersion)throw Error('已锁Godot版本不一致');
  fs.mkdirSync(work,{recursive:true});const job=path.join(work,crypto.randomUUID()+'.job.json');
  atomicJson(job,{project_root:t.root,project_id:t.p.projectId,required_actions:t.profile.required_actions,mode,mapping,source_fingerprint:fingerprint});
  const r=await execute(c.consoleExecutable,['--headless','--path',t.root,'--script',path.join(here,'engine.gd'),'--',job],{windowsHide:true,timeout:20000,maxBuffer:512*1024});
  fs.writeFileSync(job+'.log',r.stdout+'\n'+r.stderr);
  if(/SCRIPT ERROR|ERROR:/.test(r.stdout+'\n'+r.stderr))throw Error('Godot输入读写未确认；请查看日志，不自动重试');
  const line=r.stdout.split(/\r?\n/).find(l=>l.startsWith('KOKORA_INPUT_JSON:'));if(!line)throw Error('原生输入结果未知；不会自动重写');
  const v=JSON.parse(line.slice(18));if(v.error)throw Error('原生控制操作拒绝：'+v.error);return v;
 }
 async function write(id,mapping,fingerprint){
  const t=target(id);await idle(t.p);
  if(hash(path.join(t.root,'project.godot'))!==fingerprint)throw Error('输入配置已经变化，请重新打开控制');
  await engine(t,'write',mapping,fingerprint);
  const after=await engine(t,'read'); // Fresh independent process, never writer cache.
  if(!isDeepStrictEqual(after.mapping,mapping))throw Error('输入写入后重读不一致；请重新核对，不自动重写');
  return {...after,family:t.profile.family,required_actions:t.profile.required_actions};
 }
 return {
  info(id){try{const t=target(id,true);return {supported:true,family:t.profile.family,required_actions:t.profile.required_actions,prepared:t.profile.project_id!==null};}catch{return {supported:false};}},
  async attach(id){
   const t=target(id,true);await idle(t.p);
   if(t.profile.project_id===null)atomicJson(t.file,{...t.profile,project_id:id});
   // Explicit first installation only; later openings never restore defaults.
   if(readJson(t.file).installed)return this.snapshot(id);
   const after=await write(id,defaults(t.profile.family),hash(path.join(t.root,'project.godot')));
   atomicJson(t.file,{...readJson(t.file),installed:true});return after;
  },
  async snapshot(id){
   const t=target(id),v=await engine(t,'read');
   return {...v,family:t.profile.family,required_actions:t.profile.required_actions};
  },
  async set(id,body){
   const current=await this.snapshot(id);
   if(current.fingerprint!==body.fingerprint)throw Error('输入配置已变化，请重新读取');
   const {mapping,warnings}=rebind(current.mapping,current.family,body.action,body.device,body.event);
   return {...await write(id,mapping,body.fingerprint),warnings};
  },
  async restore(id,body){
   const t=target(id);
   return {...await write(id,defaults(t.profile.family),body.fingerprint),warnings:[]};
  }
 };
}
