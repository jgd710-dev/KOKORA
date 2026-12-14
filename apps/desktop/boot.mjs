import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {root,bindings,settings,locations} from '../../packages/hub/runtime.mjs';
import {initializeHubProject} from '../../packages/hub/project-entry.mjs';
import {createCanonicalCanvases,fingerprint} from '../web/src/canvas-context/canonical.mjs';
import {lastHubProject} from '../../packages/hub/project-selection.mjs';
import {recordDesktopProcess} from './owned.mjs';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {initializeBundledModules} from '../../packages/hub/bundled-modules.mjs';
for(const folder of ['projects','work/foundation-r4','work/basic-package-r1/installed-packages'])fs.mkdirSync(path.join(root,folder),{recursive:true});
console.log(JSON.stringify({bundledModules:await initializeBundledModules({root,state:path.join(root,'work/foundation-r4'),bindings})}));
let p=lastHubProject(bindings)||bindings.items.find(p=>(p.status||'ACTIVE')==='ACTIVE'&&fs.existsSync(p.rootPath));
if(!p){
 const projectId='hub-'+crypto.randomUUID(),canvasId=crypto.randomUUID(),rootPath=path.join(root,'projects','KOKORA-Welcome'),now=new Date().toISOString();
 // Refuse an unrelated existing folder rather than replacing it.
 fs.mkdirSync(rootPath);
 bindings.save({projectId,canvasId,rootPath,name:'欢迎来到 KOKORA',executor:'opencode',executorSessionId:null,enabledToolkits:[],status:'ACTIVE',createdAt:now,updatedAt:now,lastOpenedAt:now});
 const payload={id:canvasId,title:'欢迎来到 KOKORA',nodes:[],connections:[],chatSessions:[],activeChatId:null,viewport:{x:0,y:0,k:1}};
 createCanonicalCanvases({bindings}).preserve(projectId,payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:fingerprint(payload)});
 await initializeHubProject({root,bindings,settings,locations,projectId,startNative:false});p=bindings.get(projectId);
}
if(p&&!fs.existsSync(path.join(locations(p.projectId).dir,'opencode.json'))){
 const payload={id:p.canvasId,title:p.name,nodes:[],connections:[],chatSessions:[],activeChatId:null,viewport:{x:0,y:0,k:1}};
 createCanonicalCanvases({bindings}).preserve(p.projectId,payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:fingerprint(payload)});
 await initializeHubProject({root,bindings,settings,locations,projectId:p.projectId,startNative:false});
}
const start=fileURLToPath(new URL('../../packages/hub/start.mjs',import.meta.url));
async function startPart(args){
 const child=spawn(settings.node,[start,'--project',p.projectId,...args],{cwd:root,windowsHide:true,stdio:'inherit'});
 recordDesktopProcess(child.pid,settings.node,[start,'--project',p.projectId,...args]);
 const result=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});if(result!==0)throw Error('DESKTOP_NATIVE_START_FAILED');
}
await startPart(['--local-only']);
process.stdout.write(JSON.stringify({localReady:true,projectId:p.projectId})+'\n');
try{await startPart(p.executorSessionId?[]:['--initialize']);process.stdout.write(JSON.stringify({nativeReady:true,projectId:p.projectId})+'\n');}
catch(e){console.error('AI_BACKGROUND_START_FAILED '+e.message);}
