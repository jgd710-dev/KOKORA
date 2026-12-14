'use strict';
// Shared adapter for the desktop and existing game process manager.
// Windows API work runs in the Python runtime already bundled with KOKORA.
const fs=require('node:fs'),path=require('node:path');
const {execFile,spawnSync}=require('node:child_process');
const base=path.resolve(__dirname,'../..'),helper=path.join(__dirname,'windows-process.py');
function python(){
 const candidates=[path.join(base,'runtime/python/python.exe'),path.join(base,'work/p5-desktop/stage/application/runtime/python/python.exe')];
 const found=candidates.find(p=>fs.existsSync(p));
 if(!found)throw Error('内置进程检查运行时缺失，后台进程已保留。');
 return found;
}
function failure(stderr,code){
 const raw=String(stderr||'').trim(),reason=/^[A-Z0-9_]{1,80}$/.test(raw)?raw:String(code||'WINDOWS_PROCESS_CHECK_FAILED');
 return Error('Windows 进程检查未完成（'+reason+'）；后台进程已保留。');
}
function callSync(action,args=[],input){
 const r=spawnSync(python(),['-I',helper,action,...args],{input:input?JSON.stringify(input):undefined,encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:8*1024*1024});
 if(r.error||r.status!==0)throw failure(r.stderr,r.error?.code||r.status);
 return JSON.parse(r.stdout);
}
function call(action,args=[],input){
 return new Promise((resolve,reject)=>{
  let child;
  try{child=execFile(python(),['-I',helper,action,...args],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:8*1024*1024},(error,stdout,stderr)=>{
   if(error)return reject(failure(stderr,error.code));
   try{resolve(JSON.parse(stdout));}catch{reject(failure('', 'PROCESS_OUTPUT_INVALID'));}
  });child.stdin.on('error',()=>{});child.stdin.end(input?JSON.stringify(input):'');}
  catch(error){reject(error);}
 });
}
const canonical=p=>path.resolve(p).toLowerCase();
const matches=(record,live)=>!!live&&!live.error&&live.pid===record.pid&&canonical(live.exe)===canonical(record.exe)&&live.startedAt===record.startedAt&&!!record.token&&live.commandLine.includes(record.token);
async function instances(directory,controllerPid){
 if(!fs.existsSync(directory))return [];
 const all=await call('snapshot'),byPid=new Map(all.map(p=>[p.pid,p])),result=[];
 for(const file of fs.readdirSync(directory,{withFileTypes:true})){
  if(!file.isFile()||!/^processes-([0-9a-f-]{36})\.jsonl$/i.test(file.name))continue;
  const owner=file.name.slice(10,-6),ledger=path.join(directory,file.name);
  let rows;try{rows=fs.readFileSync(ledger,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s)).filter(r=>r.owner===owner);}catch{continue;}
  const seed=rows.find(r=>/[\\/]resources[\\/]application[\\/]runtime[\\/](node[\\/]node|opencode[\\/]opencode)\.exe$/i.test(r.exe||''));
  if(!seed)continue;
  const applicationRoot=path.resolve(path.dirname(seed.exe),'../..'),install=path.resolve(applicationRoot,'../..');
  if(!fs.existsSync(path.join(install,'kokora-application.marker')))continue;
  const desktop=canonical(path.join(install,'KOKORA.exe'));
  const allowed=new Set(['runtime/node/node.exe','runtime/opencode/opencode.exe'].map(p=>canonical(path.join(applicationRoot,p))));
  const known=new Map(),records=[];
  for(const r of rows){
   if(!allowed.has(canonical(r.exe))||!r.token)continue;
   const p=byPid.get(r.pid);
   if(p?.error)throw failure('',p.error);
   if(matches(r,p)&&!known.has(p.pid)){known.set(p.pid,p.startedAt);records.push(r);}
  }
  if(!records.length)continue;
  let added;
  do{added=false;for(const p of all){
   if(known.has(p.pid)||!known.has(p.parentPid))continue;
   if(p.error)throw failure('',p.error);
   if(!allowed.has(canonical(p.exe))||p.startedAt<known.get(p.parentPid))continue;
   known.set(p.pid,p.startedAt);added=true;records.push({owner,pid:p.pid,exe:p.exe,startedAt:p.startedAt,token:p.commandLine});
  }}while(added);
  const controllerAlive=all.some(p=>p.pid!==controllerPid&&!p.error&&canonical(p.exe)===desktop&&!p.commandLine.includes('--type='));
  result.push({owner,ledger,applicationRoot,controllerAlive,records});
 }
 return result;
}
module.exports={inspect:pid=>call('inspect',[String(pid)]),inspectSync:pid=>callSync('inspect',[String(pid)]),stopOwned:record=>call('stop',[],record),instances,matches};
