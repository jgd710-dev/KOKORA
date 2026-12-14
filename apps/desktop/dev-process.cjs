const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const fs=require('node:fs'),path=require('node:path'),api=require('../../packages/hub/delivery/windows-process.cjs');
const real=p=>{try{return fs.realpathSync(p).toLowerCase();}catch{return path.resolve(p).toLowerCase();}};
let controllerOwner='';
module.exports={...api,setController:owner=>{controllerOwner=owner;},instances:async(directory)=>{
 if(real(directory)!==real(path.join(process.env.KOKORA_PREVIEW_R3_WORKSPACE,'work/desktop')))throw Error('DEV_WORKSPACE_MISMATCH');
 const allowed=new Set(['runtime/node/node.exe','runtime/opencode/opencode.exe'].map(p=>real(path.resolve(__dirname,'../..',p))));
 const result=[];if(!fs.existsSync(directory))return result;const snapshot=await promisify(execFile)(path.resolve(__dirname,'../../runtime/python/python.exe'),['-I',path.resolve(__dirname,'../delivery/windows-process.py'),'snapshot'],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:8*1024*1024});const all=JSON.parse(snapshot.stdout);if(!Array.isArray(all))throw Error('无法确认后台进程快照。');const byPid=new Map(all.map(p=>[p.pid,p]));
 for(const name of fs.readdirSync(directory)){
  if(!/^processes-[0-9a-f-]{36}\.jsonl$/i.test(name))continue;const ledger=path.join(directory,name),owner=name.slice(10,-6),records=[];
  for(const r of fs.readFileSync(ledger,'utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s))){
   if(r.owner!==owner||!allowed.has(real(r.exe))||!r.token)continue;
   const p=byPid.get(r.pid);if(p?.error)throw Error('已登记进程状态无法确认，后台进程已保留。');if(p&&p.pid===r.pid&&real(p.exe)===real(r.exe)&&p.startedAt===r.startedAt&&p.commandLine.includes(r.token))records.push({...r,exe:p.exe});
  }if(records.length)result.push({owner,ledger,controllerAlive:owner!==controllerOwner,records});
 }return result;
}};
