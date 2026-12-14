import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
export function requireReloadAdapter(p){
  const f=path.join(p.rootPath,'.godot','kokora-layout-ready.json');
  if(!fs.existsSync(f))throw Error('请启用此工程的场景重载插件并重新打开 Godot');
  const ready=JSON.parse(fs.readFileSync(f,'utf8'));
  if(ready.version!=='0.1.0'||path.resolve(ready.projectRoot).toLowerCase()!==path.resolve(p.rootPath).toLowerCase()||Math.abs(Date.now()/1000-ready.at)>5)throw Error('场景重载插件未就绪，未写入 Godot');
}
export async function reloadAppliedScene(p,sceneRef,sourceHash){
  requireReloadAdapter(p);const root=path.join(p.rootPath,'.godot'),requestId=crypto.randomUUID(),file=path.join(root,'kokora-layout-reload.json');
  fs.writeFileSync(file+'.tmp',JSON.stringify({requestId,projectRoot:p.rootPath,sceneRef,sourceHash}));fs.renameSync(file+'.tmp',file);
  const response=path.join(root,'kokora-layout-reloaded.json');
  for(let i=0;i<80;i++){await new Promise(r=>setTimeout(r,100));if(!fs.existsSync(response))continue;let result;try{result=JSON.parse(fs.readFileSync(response,'utf8'));}catch{continue;}if(result.requestId!==requestId)continue;if(!result.ok)throw Error(result.error||'编辑器拒绝重新加载');return result;}
  throw Error('文件已应用，编辑器重载尚未确认；请核对，不自动重试');
}
