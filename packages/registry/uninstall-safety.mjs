// Fail-closed, on-demand dependency evidence; no user project writes or package-type guesses.
import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';
import {projectWritePending} from '../hub/project-work.mjs';
import {uninstallPolicy,removalPermitted} from './uninstall-policy.mjs';
import {projectPackageRelation} from './project-package-relation.mjs';
import {validateProjectAssets} from './tools/validate-manifest.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=(code,message)=>{throw Object.assign(Error(code+'：'+message),{code})};
async function exists(f){try{await fs.lstat(f);return true}catch(e){if(e.code==='ENOENT')return false;throw e}}
async function canonical(f){if((await fs.realpath(f)).toLowerCase()!==path.resolve(f).toLowerCase())fail('PATH_ESCAPE','路径包含链接，已停止');}
const skip=new Set(['.git','.godot','.opencode','.kokora','node_modules']);
export function versionSatisfies(actual,range){
 const parse=v=>{const m=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v);if(!m||m[4]?.split('.').some(n=>/^0\d+$/.test(n)))throw Error('UNSUPPORTED_VERSION');return [...m.slice(1,4).map(BigInt),m[4]?.split('.')||[]]};
 const minimum=range.startsWith('>=');const a=parse(actual),b=parse(minimum?range.slice(2):range);let n=0;
 for(let i=0;i<3&&!n;i++)n=a[i]>b[i]?1:a[i]<b[i]?-1:0;
 if(!n){const x=a[3],y=b[3];if(!x.length&&y.length)n=1;else if(x.length&&!y.length)n=-1;else for(let i=0;i<Math.max(x.length,y.length)&&!n;i++){if(x[i]===undefined)n=-1;else if(y[i]===undefined)n=1;else if(x[i]!==y[i]){const xn=/^\d+$/.test(x[i]),yn=/^\d+$/.test(y[i]);n=xn&&yn?(BigInt(x[i])>BigInt(y[i])?1:-1):xn!==yn?(xn?-1:1):x[i]>y[i]?1:-1;}}}
 return minimum?n>=0:n===0;
}
async function projectProof(p,target,activity){
 const proof={projectId:p.projectId,record:'unknown',files:'unknown',criticalDependencies:'unknown',installationReferences:null,independent:false};
 const result={projectId:p.projectId,name:p.name||p.projectId,status:p.status||'ACTIVE',canDetach:false,...proof};
 try{
  const relation=await projectPackageRelation(p,target);Object.assign(result,{relation:relation.relation,relationFingerprint:relation.fingerprint});
  if(relation.relation==='UNKNOWN')throw Error(relation.reason);
  if(relation.relation==='CONFIRMED_UNRELATED'){return {...result,independent:true,reason:relation.reason,fingerprint:relation.fingerprint};}
  await canonical(p.rootPath);const refs=relation.references;result.installationReferences=refs;
  if(refs.length)throw Error('仍直接引用目标安装目录');
  const meta=path.join(p.rootPath,'.kokora/assets.json');await canonical(meta);const raw=await fs.readFile(meta);let data=JSON.parse(raw);
  if(!validateProjectAssets(data).ok)throw Error('素材来源记录缺失或不完整，需要按需补全记录后再检查');
  result.record='known';if(data.imports.some(a=>!a.source||!a.complete))throw Error('存在来源不明或未完成的导入收据');
  const imports=data.imports.filter(a=>a.source.packageId===target.manifest.packageId&&a.source.packageVersion===target.manifest.packageVersion);
  if(!imports.length)throw Error('没有该包的可靠工程记录，不能证明工程独立');
  let changed=false;const pins=[['.kokora/assets.json',sha(raw)]];const known=new Set();
  for(const a of imports)for(const f of a.files){const absolute=path.resolve(p.rootPath,f.path),rel=path.relative(p.rootPath,absolute);if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('素材路径越界');await canonical(absolute);const b=await fs.readFile(absolute);if(sha(b)!==f.sha256){changed=true;if(!/\.(png|wav|ogg|mp3|flac)$/i.test(f.path))throw Error('已修改的脚本/场景依赖尚不能静态证明独立');}known.add(f.path.replaceAll('\\','/'));}
  let count=0,total=0;const localReferences=[];
  async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){if(skip.has(e.name)||/auth|credential|provider|secret|opencode\.json|\.env/i.test(e.name))continue;const file=path.join(dir,e.name),rel=path.relative(p.rootPath,file).replaceAll('\\','/');if(e.isSymbolicLink())throw Error('存在未确认的工程链接');if(e.isDirectory()){await walk(file);continue;}if(++count>30000)throw Error('工程扫描超过安全范围');const stat=await fs.stat(file);total+=stat.size;if(stat.size>8*1024*1024||total>128*1024*1024)throw Error('工程扫描字节量超过安全范围');
   const bytes=await fs.readFile(file);pins.push([rel,sha(bytes)]);
   if(/\.(res|scn|pck)$/i.test(rel))throw Error('存在无法确认依赖的二进制Godot资源');
   if(/\.(gd|tscn|tres|godot|cfg|json)$/i.test(rel)){const text=bytes.toString('utf8');if(/uid:\/\/|(?:load|preload)\s*\(\s*[^\s"']|FileAccess|DirAccess|[A-Za-z]:[\\/]/.test(text))throw Error('存在动态或外部文件引用，需要人工核对');for(const m of text.matchAll(/res:\/\/([^"'\s\)\],;]+)/g))localReferences.push(m[1]);}
  }}await walk(p.rootPath);
  for(const rel of localReferences){const file=path.resolve(p.rootPath,rel),r=path.relative(p.rootPath,file);if(r.startsWith('..')||path.isAbsolute(r))throw Error('工程资源引用越界');await canonical(file);}
  result.files=changed?'changed':'match';result.criticalDependencies='present';result.independent=true;result.independenceRevalidated=changed;result.reason='已核对工程内文件及静态依赖，未发现安装目录引用；不依据工具包启用记录。';
  result.canDetach=true;result.fingerprint=sha(JSON.stringify(pins.sort((a,b)=>a[0].localeCompare(b[0]))));
 }catch(e){result.independent=false;result.canDetach=false;const reason=e.code==='ENOENT'?'资源或记录缺失':['EACCES','EPERM','EBUSY'].includes(e.code)?'文件无权读取或正在占用，请核对权限与占用后重试':/^HUB_TASK_ACTIVE|HUB_ENGINE_ALREADY_OPEN/.test(e.message)?'工程仍有运行任务或Godot窗口，请结束后重试':/^HUB_TASK_STATE_UNKNOWN/.test(e.message)?'无法确认工程任务状态，请恢复连接后重试':e.code?'文件检查失败，请保留诊断信息后重试':e.message;result.reason='工程《'+result.name+'》：'+reason;}
 return result;
}
export function createUninstallSafety({home,state,bindings,record,verifyMetadata,verify,activity}){
 const tickets=new Map(),running=new Map();const journalRoot=path.join(state,'package-uninstall');
 async function pendingRemovals(){
  const warning=id=>({inspectionId:id,packageId:null,version:null,recoveryUnknown:true,decision:'unknown',message:'卸载恢复记录缺失、损坏或路径异常。请保留诊断记录人工核对；不会自动清理或继续卸载。'});
  const rows=[];if(!await exists(journalRoot))return rows;let entries;
  try{await canonical(journalRoot);entries=await fs.readdir(journalRoot,{withFileTypes:true});}catch{return [warning('recovery-root')];}
  for(const e of entries){if(!e.isDirectory()||e.isSymbolicLink()||!/^[a-f0-9-]{36}$/.test(e.name))continue;
   try{const file=path.join(journalRoot,e.name,'operation.json');await canonical(file);const j=JSON.parse(await fs.readFile(file,'utf8'));
    if(j.inspectionId!==e.name||j.folder!==path.resolve(home,j.packageId,j.version)||j.payload!==path.resolve(journalRoot,e.name,'payload'))throw Error('invalid recovery identity');if(j.phase==='COMPLETE')continue;if(j.phase==='ABORTED'){if(!await exists(j.payload))continue;throw Error('inconsistent aborted removal');}
    const retired=!await exists(j.folder);rows.push({packageId:j.packageId,version:j.version,packageVersion:j.version,inspectionId:j.inspectionId,operationId:j.inspectionId,installIntegritySha256:j.installIntegritySha256,decision:retired?'allow':'unknown',cleanupPending:true,projects:[],projectChecks:[],requiredBy:[],projectFilesRemoved:false,message:retired?'此版本已移出可用安装库，仍有待确认清理；继续仅处理本次已登记暂存。':'卸载曾中断且安装位置有内容，原文件保留；请核对诊断记录后处理。'});
   }catch{rows.push(warning(e.name));}
  }return rows;
 }
 async function inspect(id,version){
  const pendingRows=await pendingRemovals();if(pendingRows.some(r=>r.recoveryUnknown))fail('PACKAGE_REMOVAL_RECOVERY','存在无法确认的卸载恢复记录，未删除');
  const interrupted=pendingRows.find(r=>r.packageId===id&&r.version===version);if(interrupted)return interrupted;
  const target=await verifyMetadata(record(id,version));if(target.manifest.packageId!==id||target.manifest.packageVersion!==version)fail('INSTALL_IDENTITY_INVALID','清单身份不一致');
  if(path.resolve(target.folder)!==path.resolve(home,id,version))fail('INSTALL_IDENTITY_INVALID','安装位置不属于目标身份');
  await canonical(home);await assertManaged(target.folder);
  const allProjects=[],requiredBy=[];let reason=null;
  // Enumerate all installed directories, including ones hidden by a broken listing.
  for(const d of await fs.readdir(home,{withFileTypes:true})){if(!d.isDirectory()||d.isSymbolicLink()){reason='安装库存在未确认条目';continue;}for(const v of await fs.readdir(path.join(home,d.name),{withFileTypes:true})){if(d.name===id&&v.name===version)continue;try{const other=await verifyMetadata(record(d.name,v.name));for(const dep of [...(other.manifest.requires||[]),...(other.manifest.dependencies||[])]){if(!dep||typeof dep!=='object'||typeof(dep.packageId||dep.id)!=='string'){reason='其他安装包的依赖声明不完整';continue;}if((dep.packageId||dep.id)!==id)continue;let match=true;try{match=!dep.version||versionSatisfies(version,dep.version)}catch{reason='依赖版本范围无法判断';}if(match)requiredBy.push({packageId:d.name,packageVersion:v.name});}}catch{reason='其他安装条目的清单或完整性无法确认';}}}
  bindings.reload();const projects=structuredClone(bindings.items);
  for(const p of projects){const result=await projectProof(p,target,activity);
   if(projectWritePending(p.rootPath)){result.hardBlock=true;result.independent=false;result.reason='工程《'+result.name+'》：资源文件任务正在提交或排队，请等待完成后重新检查';}
   if(result.relation!=='CONFIRMED_UNRELATED'){try{if(!activity)throw Error('HUB_TASK_STATE_UNKNOWN');await activity(p);}catch(e){result.hardBlock=true;result.independent=false;result.reason='工程《'+result.name+'》：'+(/^HUB_ENGINE_ALREADY_OPEN/.test(e.message)?'Godot窗口仍在运行，请先正常关闭后重试':/^HUB_TASK_ACTIVE/.test(e.message)?'关键工程任务正在执行或提交，请等待完成后重试':'无法确认关键任务状态，请恢复连接后重新检查');}}
   allProjects.push(result);}
  // P2 proofs apply only to potentially related projects. Negative relevance evidence
  // is separately retained and rechecked; missing records are never forged as known.
  const projectChecks=allProjects.filter(p=>p.relation!=='CONFIRMED_UNRELATED');
  const projectRelations=allProjects.map(({projectId,relation,relationFingerprint,reason})=>({projectId,relation,relationFingerprint,reason}));
  const blocked=requiredBy.length||projectChecks.some(p=>p.installationReferences?.length),unknown=reason||projectChecks.some(p=>!p.independent);
  const hardBlock=!!(requiredBy.length||reason||allProjects.some(p=>p.hardBlock));
  const decision=blocked?'blocked':unknown?'unknown':'allow',inspectionId=crypto.randomUUID();
  const disposition=hardBlock?'hard_block':decision==='allow'?'safe':'risk_confirmation';
  const risks=projectChecks.filter(p=>!p.independent).map(p=>({projectId:p.projectId,name:p.name,reason:p.reason,installationReferences:p.installationReferences}));
  const response={operationId:inspectionId,inspectionId,packageId:id,packageVersion:version,version,installIntegritySha256:target.receipt.integrityHash,decision,code:decision==='allow'?'PACKAGE_REMOVE_ALLOWED':blocked?'PACKAGE_IN_USE':'PROJECT_REFERENCE_UNKNOWN',message:requiredBy.length?'其他安装包仍依赖此版本':reason||projectChecks.find(p=>!p.independent)?.reason||'文件与依赖检查通过，可以卸载当前安装实例。',retryable:decision!=='allow',referenceScanComplete:!unknown,projectFilesRemoved:false,projectChecks,projectRelations,projects:allProjects,requiredBy,disposition,uninstallPolicy,risks};
  if(hardBlock){response.decision=decision==='allow'?'blocked':decision;response.retryable=true;response.code='PACKAGE_REMOVE_HARD_BLOCK';response.message=reason||allProjects.find(p=>p.hardBlock)?.reason||'其他已安装包通过requires或dependencies依赖此版本，不能卸载。';}
  else if(disposition==='risk_confirmation'){response.code='PACKAGE_REMOVE_RISK_CONFIRMATION';response.message='以下历史工程存在外部引用或独立性尚未确认。卸载可能使这些工程缺少资源；仅移除本包受管理的安装文件，工程文件不会删除。';response.recoveryAdvice='重新安装相同packageId和精确版本且文件完整的原包，可能恢复原安装位置引用；不保证修复已经修改或缺失的工程资源。';}
  tickets.set(inspectionId,{...response,at:Date.now(),bindingFingerprint:sha(JSON.stringify(projects))});if(tickets.size>64)tickets.delete(tickets.keys().next().value);return response;
 }
 async function assertManaged(folder){const rows=await inventory(folder,false),index=JSON.parse(await fs.readFile(path.join(folder,'integrity.json'),'utf8'));if(!Array.isArray(index.files))fail('PACKAGE_CHANGED','安装文件清单无效');for(const f of index.files){if(typeof f.path!=='string')fail('PACKAGE_CHANGED','安装文件归属无效');const relative=path.relative(folder,path.resolve(folder,f.path));if(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))fail('PATH_ESCAPE','文件清单超出安装边界');}const owned=new Set([...index.files.map(f=>f.path),'integrity.json','.kokora-install.json']);if(rows.some(f=>!owned.has(f.path)))fail('PACKAGE_CHANGED','安装含未登记文件，不能卸载；请先核对文件归属');}
 async function inventory(folder,hashContents=true){await canonical(folder);const rows=[];async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isSymbolicLink())fail('PATH_ESCAPE','安装目录含链接');if(e.isDirectory())await walk(f);else rows.push({path:path.relative(folder,f).replaceAll('\\','/'),...(hashContents?{sha256:sha(await fs.readFile(f))}:{})});}}await walk(folder);return rows;}
 async function settle(j,journal){
  if(j.packageId===undefined||path.resolve(j.folder)!==path.resolve(home,j.packageId,j.version)||path.resolve(j.payload)!==path.resolve(journalRoot,j.inspectionId,'payload'))fail('PACKAGE_REMOVAL_RECOVERY','恢复路径不一致');
  await canonical(journalRoot);await canonical(path.dirname(journal));
  if(await exists(j.payload)){
   // A crash after rename but before phase write is still an uninstall commit, not an active half-package.
   if(await exists(j.folder))fail('PACKAGE_REMOVAL_RECOVERY','安装位置已被其他操作占用，保留现场');
   const remaining=await inventory(j.payload);for(const f of remaining)if(!j.files.some(v=>v.path===f.path&&v.sha256===f.sha256))fail('PACKAGE_REMOVAL_RECOVERY','暂存内容有未知改动，未继续删除');
   j.phase='CLEANING';await write(journal,j);
   try{await fs.rm(j.payload,{recursive:true});}catch(e){j.phase='CLEANUP_PENDING';j.ioCode=e.code;await write(journal,j);return {uninstalled:true,cleanupPending:true,inspectionId:j.inspectionId,message:'安装已移出可用库；清理未完成，可用原检查编号重试。用户工程未删除。',projectFilesRemoved:false};}
  }else if(await exists(j.folder))fail('PACKAGE_REMOVAL_RECOVERY','移出安装目录未完成，原安装仍保留，请重新检查');
  j.phase='COMPLETE';await write(journal,j);return {uninstalled:true,packageId:j.packageId,version:j.version,inspectionId:j.inspectionId,cleanupPending:false,projectFilesRemoved:false,gamesPreserved:true,originalArchivePreserved:true};
 }
 async function write(file,data){const{atomicJson}=await import('../settings/ownership.mjs');atomicJson(file,data);}
 async function remove(id,version,request={}){
  const token=request.inspectionId;if(!/^[a-f0-9-]{36}$/.test(token||''))fail('PACKAGE_INSPECTION_REQUIRED','请先完成卸载检查');
  if(running.has(token))return running.get(token);
  const job=(async()=>{const journal=path.join(journalRoot,token,'operation.json');if(await exists(journal)){await canonical(journal);const j=JSON.parse(await fs.readFile(journal,'utf8'));if(j.inspectionId!==token||j.packageId!==id||j.version!==version||request.installIntegritySha256!==j.installIntegritySha256)fail('PACKAGE_INSPECTION_REQUIRED','检查身份不匹配');if(j.phase==='COMPLETE')return {uninstalled:true,alreadyCompleted:true,packageId:id,version,projectFilesRemoved:false};if(j.phase==='ABORTED')fail('PACKAGE_INSPECTION_REQUIRED','上次未移出安装目录；请解除占用后重新检查');return settle(j,journal);}
   const original=tickets.get(token);if(!original||Date.now()-original.at>300000||original.packageId!==id||original.version!==version||request.installIntegritySha256!==original.installIntegritySha256)fail('PACKAGE_INSPECTION_REQUIRED','检查缺失、过期或未获准');
   if(!removalPermitted(original,request))fail(original.disposition==='hard_block'?'PACKAGE_REMOVE_HARD_BLOCK':'PACKAGE_RISK_CONFIRMATION_REQUIRED',original.disposition==='hard_block'?original.message:'请先阅读可能受影响的工程与恢复条件，明确确认资源缺失风险后再卸载');
   const fresh=await inspect(id,version);const latest=tickets.get(fresh.inspectionId);if(!removalPermitted(fresh,request))fail(fresh.code,fresh.message);
   if(latest.bindingFingerprint!==original.bindingFingerprint||fresh.disposition!==original.disposition||JSON.stringify(fresh.projectChecks)!==JSON.stringify(original.projectChecks)||JSON.stringify(fresh.projectRelations)!==JSON.stringify(original.projectRelations)||fresh.installIntegritySha256!==original.installIntegritySha256)fail('PACKAGE_INSPECTION_REQUIRED','工程或安装状态已经变化，请重新检查');
   const target=await verify(record(id,version)),folder=path.resolve(target.folder);if(folder!==path.resolve(home,id,version))fail('PATH_ESCAPE','卸载路径不一致');
   const files=await inventory(folder),index=JSON.parse(await fs.readFile(path.join(folder,'integrity.json'),'utf8'));const owned=new Set([...index.files.map(f=>f.path),'integrity.json','.kokora-install.json']);if(files.some(f=>!owned.has(f.path)))fail('PACKAGE_CHANGED','安装含未登记文件，未删除');
   const finalCheck=await inspect(id,version);if(!removalPermitted(finalCheck,request)||finalCheck.disposition!==original.disposition||JSON.stringify(finalCheck.projectChecks)!==JSON.stringify(original.projectChecks)||JSON.stringify(finalCheck.projectRelations)!==JSON.stringify(original.projectRelations)||finalCheck.installIntegritySha256!==original.installIntegritySha256)fail('PACKAGE_INSPECTION_REQUIRED','移出安装前状态发生变化，请重新检查');
   await canonical(state);await fs.mkdir(journalRoot,{recursive:true});await canonical(journalRoot);await fs.mkdir(path.dirname(journal));await canonical(path.dirname(journal));
   const payload=path.join(path.dirname(journal),'payload'),j={inspectionId:token,packageId:id,version,folder,payload,phase:'PREPARED',riskAcknowledged:original.disposition==='risk_confirmation',uninstallPolicy,installIntegritySha256:original.installIntegritySha256,files};await write(journal,j);
   try{await fs.rename(folder,payload)}catch(e){if(await exists(folder)&&!await exists(payload)){j.phase='ABORTED';j.ioCode=e.code;await write(journal,j);}fail('PACKAGE_REMOVE_FAILED','安装目录移出失败，原目录保留（'+e.code+'），请核对占用后重新检查');}
   return settle(j,journal);
  })();running.set(token,job);try{return await job}finally{running.delete(token)}
 }
 return {inspect,remove,pendingRemovals};
}
