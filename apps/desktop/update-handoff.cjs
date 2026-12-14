// Detached, one-shot installer handoff. No server, no arbitrary commands.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {authenticateManifest,verifyInstaller,hashFile}=require('./update-core.cjs');
async function handoff(ticketFile,{parentAlive,launch,authenticate=authenticateManifest,verify=verifyInstaller,wait=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const t=JSON.parse(fs.readFileSync(ticketFile,'utf8'));if(t.schema!==1||!Number.isInteger(t.parentPid)||!path.isAbsolute(t.file)||path.dirname(t.file)!==path.dirname(ticketFile))throw Error('升级交接数据无效');await authenticate(t.manifest,{signal:AbortSignal.timeout(20000)});
 const alive=parentAlive||(()=>{try{process.kill(t.parentPid,0);return true;}catch(e){if(e.code==='ESRCH')return false;throw e;}});
 // Installer must only run after the parent has exited normally.
 let exited=false;for(let i=0;i<180;i++){if(!await alive()){exited=true;break;}await wait(500);}if(!exited)throw Error('KOKORA未正常退出，未启动安装');
 await verify(t.file,t.manifest);
 const start=launch||((f)=>new Promise((resolve,reject)=>{const p=spawn(f,[],{detached:true,stdio:'ignore',windowsHide:false,shell:false});p.once('error',reject);p.once('spawn',()=>{p.unref();resolve();});}));await start(t.file);fs.writeFileSync(ticketFile+'.result.json',JSON.stringify({status:'INSTALLER_STARTED',time:new Date().toISOString()}));
}
if(require.main===module)handoff(process.argv[2]).catch(async e=>{
 try{fs.writeFileSync(process.argv[2]+'.result.json',JSON.stringify({status:'FAILED',message:e.message}));}catch{}
 try{const ticket=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),python=ticket.notifyPython;
  if(typeof python==='string'&&path.isAbsolute(python)&&/[/\\]runtime[/\\]python[/\\]python\.exe$/i.test(python)&&await hashFile(python)==='4d6f5f81a4bca11191c4c7c6b43632694d0a4ce74e068619d8fdc161d469859a'){
   const p=spawn(python,['-I','-c',"import ctypes,sys;ctypes.windll.user32.MessageBoxW(None,sys.argv[1],'KOKORA 更新未完成',16)",e.message+'。未执行安装。请从 https://kokorahub.com/zh/download/ 手动下载。'],{windowsHide:true,stdio:'ignore',shell:false});p.on('error',()=>{});
  }
 }catch{}process.exitCode=1;
});
module.exports={handoff};
