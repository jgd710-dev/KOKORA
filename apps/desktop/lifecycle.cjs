'use strict';
const fs=require('node:fs'),path=require('node:path');
// One exit transaction. OS close/quit requests remain blocked until draining finishes.
function createExitController({waitForStartup,activeTasks,drain,quit,busy,failed,state=()=>{}}){
 let pending,committed=false;
 return {get committed(){return committed;},request(){
  if(committed)return Promise.resolve(true);
  if(pending)return pending;
  pending=Promise.resolve().then(async()=>{
   try{
    state('checking');await waitForStartup();
    if((await activeTasks()).length){await busy();state('open');return false;}
    state('draining');await drain();committed=true;state('committed');quit();return true;
   }catch(error){state('failed');await failed(error);return false;}
  }).finally(()=>{pending=undefined;});
  return pending;
 }};
}
function nativeBusy(status){
 if(!status||typeof status!=='object'||Array.isArray(status))throw Error('无法确认原生任务状态，进程已保留。');
 return Object.values(status).some(s=>!s||s.type!=='idle');
}
function taskScopes(record,workspace,projects){
 const port=record.token.split(' ')[1],same=(a,b)=>typeof a==='string'&&typeof b==='string'&&path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();
 const owned=projects.filter(p=>{
  if(!/^[\w-]+$/.test(p.projectId||''))return false;
  try{const r=JSON.parse(fs.readFileSync(path.join(workspace,'work/foundation-r4',p.projectId,'hub/opencode.process.json'),'utf8'));return r.pid===record.pid&&same(r.exe,record.exe)&&same(r.cwd,p.rootPath)&&r.args?.[0]==='serve'&&r.args.includes(String(port));}catch{return false;}
 });
 // An unproven legacy mapping keeps the old conservative cross-directory check.
 return ['',...(owned.length?owned:projects).map(p=>p.rootPath)];
}
module.exports={createExitController,nativeBusy,taskScopes};
