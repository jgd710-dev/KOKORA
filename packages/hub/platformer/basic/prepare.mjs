import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {fileURLToPath} from 'node:url';
import {verifyConfig,hash} from '../../godot/config.mjs';import {atomicJson} from '../../../settings/ownership.mjs';import {readLevel} from '../adapter/service.mjs';import {profiles} from '../../input/contract.mjs';import {levels,levelModules} from './levels.mjs';import {packageKey} from './scope.mjs';import {reviewedBasic,basicStarterId} from './identity.mjs';
const execute=promisify(execFile);
const importDiagnostic=text=>{const known=/ERROR: Condition "res != \(\(HRESULT\)0x00000000\)" is true\. Returning: String\(\)\r?\n\s+at: get_system_dir \(platform\/windows\/os_windows\.cpp:2502\)/g;const warnings=(text.match(known)||[]).length;if(/SCRIPT ERROR|Parse Error|ERROR:/.test(text.replace(known,'')))throw Error('初始导入未确认；保留新副本');return warnings;};
export function basicPlatformerPreparation({root,state}){return async record=>{
 if(record.packageKey!==packageKey)return null;
 const target=fs.realpathSync(record.rootPath),review=reviewedBasic();if(target!==record.rootPath||basicStarterId({rootPath:target})!==packageKey)throw Error('Platformer 初始化目标无效');
 const stateDir=path.join(target,'.kokora'),receiptFile=path.join(stateDir,'project-preparation.json');
 const output=path.join(state,'project-preparation',record.operationId);let resumeImport=false;
 if(fs.existsSync(receiptFile)){const r=JSON.parse(fs.readFileSync(receiptFile));if(r.projectId!==record.projectId)throw Error('初始化工程不符');if(r.status==='PREPARED')return r;
  // Explicit same-creation resume is limited to a proven import-only failure.
  const log=path.join(output,'import.log');if(r.status!=='PREPARING'||!fs.existsSync(log)||levels.some(v=>fs.existsSync(path.join(output,v.id+'.json'))))throw Error('初始化写入状态待核实；不自动重写');
  importDiagnostic(fs.readFileSync(log,'utf8'));resumeImport=true;
 }
 for(const[f,h]of Object.entries(review.initialResources))if(hash(path.join(target,f))!==h)throw Error('创建副本的关卡内容已变化');
 const c=verifyConfig();if((await execute(c.consoleExecutable,['--version'],{windowsHide:true,timeout:10000})).stdout.trim()!==c.expectedVersion)throw Error('Godot锁定版本不符');
 fs.mkdirSync(stateDir,{recursive:true});atomicJson(receiptFile,{projectId:record.projectId,status:'PREPARING'});
 const adapter=JSON.parse(fs.readFileSync(path.join(target,'platformer-adapter.json')));adapter.project_id=record.projectId;adapter.project_root=target;atomicJson(path.join(target,'platformer-adapter.json'),adapter);
 atomicJson(path.join(stateDir,'input-profile.json'),{version:1,project_id:record.projectId,root_path:target,family:'PLATFORMER',...profiles.PLATFORMER,installed:true,source_pins:Object.fromEntries(Object.entries(review.immutableFiles).filter(([f])=>f.startsWith('kokora/controls/')||f.startsWith('scripts/')))});
 fs.mkdirSync(output,{recursive:true});const observations=[];let importEnvironmentWarnings;
 if(resumeImport)importEnvironmentWarnings=importDiagnostic(fs.readFileSync(path.join(output,'import.log'),'utf8'));
 else {const imported=await execute(c.consoleExecutable,['--headless','--editor','--import','--quit','--path',target],{windowsHide:true,timeout:45000,maxBuffer:1024*1024});fs.writeFileSync(path.join(output,'import.log'),imported.stdout+'\n'+imported.stderr);importEnvironmentWarnings=importDiagnostic(imported.stdout+'\n'+imported.stderr);}
 atomicJson(receiptFile,{projectId:record.projectId,status:'PREPARING',phase:'IMPORTED',operationId:record.operationId,importEnvironmentWarnings});
 for(const v of levels){
  atomicJson(path.join(stateDir,'platformer-active-level.json'),{projectId:record.projectId,levelId:v.id});
  const job=path.join(output,v.id+'.json');atomicJson(job,{mode:'write',project_root:target,project_id:record.projectId,scene_identity:v.sceneIdentity,coordinate_space_id:v.coordinateSpaceId,resource_ref:v.resource,scene_ref:v.scene,expected_fingerprint:hash(path.join(target,v.resource)),modules:levelModules(v.id),revision:0,receipts:{}});
  const r=await execute(c.consoleExecutable,['--headless','--path',target,'--script',fileURLToPath(new URL('../adapter/engine.gd',import.meta.url)),'--',job],{windowsHide:true,timeout:30000,maxBuffer:1024*1024});
  fs.writeFileSync(path.join(output,v.id+'.log'),r.stdout+'\n'+r.stderr);if(/SCRIPT ERROR|ERROR:/.test(r.stdout+'\n'+r.stderr))throw Error('原生项目绑定未确认；保留副本，不自动重试');
  const n=await readLevel({projectId:record.projectId,rootPath:target});if(n.observations.some(o=>o.result!=='APPLIED'))throw Error('独立关卡重读不一致');observations.push({level:v.id,count:n.observations.length,fingerprint:n.fingerprint});
 }
 atomicJson(path.join(stateDir,'platformer-active-level.json'),{projectId:record.projectId,levelId:'level-01'});
 const result={status:'PREPARED',projectId:record.projectId,packageKey,rootPath:target,engineVersion:c.expectedVersion,observations,modelCalls:0,importEnvironmentWarnings};atomicJson(receiptFile,result);return result;
};}
