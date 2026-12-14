import {ensureCreatorTour} from './creator-tour-provision.mjs';
import architecture from '../diagnostics/trace.cjs';
import {projectWork} from './project-work.mjs';
import {sourceVersion,sourceVersionAsync} from './scene-index.mjs';
import {importResources} from './import-resources.mjs';
import {nativeSkillPermissions,mergeNativeSkillAliases} from './project-skills.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createProjects} from './project/create.mjs';
import {blankGodotRequest} from './project/blank-godot.mjs';
import {Lifecycle} from './project/lifecycle.mjs';
import {createCanonicalCanvases,validateCanvas,fingerprint} from '../../apps/web/src/canvas-context/canonical.mjs';
import {randomUUID} from 'node:crypto';
import {programFile,runtimeConfigFile} from './paths.mjs';
import {readJson} from '../settings/ownership.mjs';
import {uiOrigin} from '../../apps/desktop/network.mjs';
export function generatedProjectFolder(root,name,projectsRoot=path.join(root,'projects')){
  if(typeof name!=='string'||!name.trim()||name.trim().length>80)throw Error('INVALID_NAME');
  const leaf=name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/g,'').slice(0,48)||'game';
  return path.join(projectsRoot,'game-'+leaf+'-'+randomUUID().slice(0,8));
}
export function godotProjectName(folder){
  const text=fs.readFileSync(path.join(folder,'project.godot'),'utf8');
  const raw=text.match(/^config\/name=("(?:[^"\\]|\\.)*")\s*$/m)?.[1];
  try{if(raw)return JSON.parse(raw).trim().slice(0,80)||path.basename(folder);}catch{}
  return path.basename(folder);
}
export const hubValidationCommand=(root,projectRoot,node)=>'& '+[node,programFile(root,'packages/hub/validate.mjs'),projectRoot].map(value=>"'"+value.replaceAll("'","''")+"'").join(' ');
// What the creation dialog shows while the import runs for the second time: {firstExit:{code,signal},attempt:2}, or null when the first run was clean.
export function importResumeInfo(state,operationId){
  try{const j=JSON.parse(fs.readFileSync(path.join(state,'creation-'+operationId+'.import-resume.json'),'utf8'));return {firstExit:{code:j.firstExit?.code??null,signal:j.firstExit?.signal??null},attempt:Number(j.attempt)||2};}catch{return null;}
}
export async function prepareHubCopy(record,{state,engine,bindings,run=promisify(execFile)}){
  const current=await engine();
  if(current.status!=='AVAILABLE'||current.version!=='4.7.2')throw Error('HUB_ENGINE_REQUIRED');
  const log=path.join(state,'creation-'+record.operationId+'.godot.log');
  // The creator-tour runtime is part of the code identity the seed compares. A completed creation already contains it, so a fresh copy
  // must too before the comparison; provisioning only writes this new copy and refuses to overwrite files that differ from the product's.
  const creatorTour=await ensureCreatorTour({rootPath:record.rootPath,projectId:record.projectId,creationId:record.operationId},{reason:'new-project'});
  let seed={status:'ABSENT'};
  // Reuse only a previously completed creation of this exact source ZIP. All
  // resource settings, actual inputs, cached outputs and engine bytes are
  // checked by the existing Worker. A real Godot --import always follows.
  const candidates=(bindings?.items||[]).filter(p=>p.projectId!==record.projectId&&p.creationId&&(p.enabledToolkits||[]).includes(record.packageKey)).slice().reverse();
  // P0: a candidate that no longer qualifies (e.g. its scenes were edited and saved) no longer ends the search: the next eligible
  // project of the same source is tried, at most SEED_ATTEMPTS of them (each attempt hashes files, so the search stays bounded).
  // The outcome of every attempt is kept so a full import can be explained.
  const SEED_ATTEMPTS=3,attempts=[];
  for(const candidate of candidates){
   if(attempts.length>=SEED_ATTEMPTS)break;
   try{
    const previous=readJson(path.join(state,'creation-'+candidate.creationId+'.json'));
    if(previous.status!=='REGISTERED'||previous.rootPath!==candidate.rootPath||previous.source?.packageSourceIdentity!==record.source?.packageSourceIdentity||(previous.initialization||'starter')!==(record.initialization||'starter')||previous.source?.coreProfileId!==record.source?.coreProfileId||previous.source?.coreProfileHash!==record.source?.coreProfileHash||previous.preparation?.importCache?.status!=='RECORDED')continue;
    seed=await architecture.span('creation.seed',()=>projectWork('seed',{source:candidate.rootPath,target:record.rootPath,engine:current,purpose:'creation'}));
    attempts.push({projectId:candidate.projectId,status:seed.status});
    if(seed.status==='COPIED'){seed.sourceProjectId=candidate.projectId;break;}
    // A failed attempt publishes nothing (the worker commits atomically), so the next candidate starts from the same clean copy.
    if(fs.existsSync(path.join(record.rootPath,'.godot')))break;
   }catch{seed={status:'UNAVAILABLE'};attempts.push({projectId:candidate.projectId,status:'UNAVAILABLE'});}
  }
  if(attempts.length)seed={...seed,attempts};
  // An abnormal end of the first import (a crash exit code) is continued once; the dialog is told through a marker file that progress() reads, both runs are logged and recorded.
  const marker=path.join(state,'creation-'+record.operationId+'.import-resume.json');try{fs.rmSync(marker,{force:true});}catch{}
  const imp=await importResources({executable:current.executable,project:record.rootPath,run,log,onResume:i=>{try{fs.writeFileSync(marker,JSON.stringify({firstExit:{code:i.code,signal:i.signal??null},attempt:2,at:new Date().toISOString()}));}catch{}}});
  // Only this new creation copy receives its own save namespace.
  const file=path.join(record.rootPath,'project.godot');let text=fs.readFileSync(file,'utf8');
  if(!/^\[application\][ \t]*\r?$/m.test(text))throw Error('HUB_GODOT_PROJECT_REQUIRED');
  const saveNamespace='KOKORAHubGames/'+record.projectId;
  text=text.replace(/^config\/(use_custom_user_dir|custom_user_dir_name)=.*\r?\n/gm,'').replace(/^\[application\][ \t]*\r?$/m,'[application]\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name="'+saveNamespace+'"');
  fs.writeFileSync(file,text);
  // This new copy has just passed real Godot import. Record only its verified
  // outputs in the existing file worker, after the final save namespace is set.
  // Optional seed failure must not turn a valid game into a failed creation.
  let importCache;try{importCache={status:'RECORDED',...await projectWork('record-import',{source:record.rootPath,engine:current})};}
  catch(error){importCache={status:'UNAVAILABLE',reason:/^SEED_[A-Z_]+$/.test(error.message)?error.message:'SEED_NOT_RECORDED'};}
  return {engine:current.version,validation:'PASS',log,saveNamespace,seed,importCache,creatorTour,importAttempts:imp?.attempts||[],sourceVersion:await sourceVersionAsync(record.rootPath)};
}
export function createHubProjects({root,state,bindings,hub,initialize}){
  const lifecycle=new Lifecycle({root,state,bindings,initialize});
  const projects=createProjects({root,state,bindings,packages:hub.packages,lifecycle,engine:hub.engine,prepareProject:r=>prepareHubCopy(r,{state,engine:hub.engine,bindings}),finalizePreparation:async r=>r.preparation?{...r.preparation,sourceVersion:await sourceVersionAsync(r.rootPath)}:null});
  const canonical=createCanonicalCanvases({bindings});
  function importTarget(body){
    if(typeof body.rootPath!=='string'||!path.isAbsolute(body.rootPath)||/(^|[\\/])\.\.([\\/]|$)/.test(body.rootPath))throw Error('HUB_INVALID_PROJECT_ROOT');
    const target=fs.realpathSync(body.rootPath),allowed=fs.realpathSync(path.join(root,'projects'));
    if(path.dirname(target)!==allowed||path.resolve(body.rootPath)!==target||!fs.existsSync(path.join(target,'project.godot')))throw Error('HUB_INVALID_PROJECT_ROOT');
    bindings.reload();return bindings.items.find(p=>p.rootPath.toLowerCase()===target.toLowerCase())||null;
  }
  return {
    progress(operationId){
      if(!/^[\w-]{8,64}$/.test(operationId||''))throw Error('INVALID_OPERATION');
      const file=path.join(state,'creation-'+operationId+'.json');if(!fs.existsSync(file))return {operationId,status:'CHECKING',phase:'VERIFY_AND_DESTINATION'};
      const r=readJson(file),g=path.join(state,'creation-'+operationId+'.godot.log.status.json');let detail;
      if(r.status==='INITIALIZATION_INCOMPLETE'&&r.failedPhase==='GODOT_IMPORT'&&fs.existsSync(g)){const s=readJson(g);detail={phase:s.phase,exitCode:s.code??null,killed:s.killed===true,attempts:Number(s.attempt)||1};}
      return {operationId,cancelRequested:projects.cancelling(operationId),status:r.status,phase:r.phase||r.status,failedPhase:r.failedPhase||null,timings:r.timings||[],elapsedMs:r.startedAt?Date.now()-Date.parse(r.startedAt):null,error:/^[A-Z0-9_]+$/.test(r.initializationError||'')?r.initializationError:null,...(detail?{engineFailure:detail}:{}),...(r.status!=='REGISTERED'&&importResumeInfo(state,operationId)?{importResume:importResumeInfo(state,operationId)}:{}),projectId:r.projectId};
    },
    cancel(body){return projects.cancel(body.operationId);},
    async resolveImport(body){await hub.authorize('IMPORT_PROJECT',body);const project=importTarget(body);return {project,name:project?.name||godotProjectName(body.rootPath)};},
    async stage(body){if(!blankGodotRequest(body))throw Error('HUB_BLANK_GODOT_REQUIRED');await hub.authorize('CREATE_BLANK',body);
      const old=/^[\w-]{8,64}$/.test(body.operationId||'')?path.join(state,'creation-'+body.operationId+'.json'):null;
      const rootPath=body.rootPath||(old&&fs.existsSync(old)?JSON.parse(fs.readFileSync(old,'utf8')).rootPath:generatedProjectFolder(root,body.name,(fs.existsSync(process.env.KOKORA_DESKTOP_OWNER?runtimeConfigFile:path.join(root,'packages/hub/runtime.local.json'))?readJson(process.env.KOKORA_DESKTOP_OWNER?runtimeConfigFile:path.join(root,'packages/hub/runtime.local.json')).defaultProjectsRoot:null)||path.join(root,'projects')));
      return projects.stage({...body,rootPath});},
    async finish(body){
      if(!/^[\w-]{8,64}$/.test(body.operationId||''))throw Error('INVALID_OPERATION');
      const record=JSON.parse(fs.readFileSync(path.join(state,'creation-'+body.operationId+'.json'),'utf8'));
      if(record.creatorModel!=='godot-blank')throw Error('HUB_BLANK_GODOT_REQUIRED');
      await hub.authorize('CREATE_BLANK');
      if(body.payload?.id!==body.canvasId)throw Error('HUB_CANVAS_IDENTITY_MISMATCH');
      validateCanvas({projectId:record.projectId,canvasId:body.canvasId},body.payload);
      const p=await projects.finish(body);
      if(!canonical.read(p.projectId))canonical.preserve(p.projectId,body.payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:fingerprint(body.payload)});
      const creatorTour=await ensureCreatorTour(p,{reason:'new-project'});
      return {...p,creatorTour};
    },
    async importProject(body){
      await hub.authorize('IMPORT_PROJECT',body);
      const existing=importTarget(body);if(existing){if(body.canvasId&&body.canvasId!==existing.canvasId)throw Error('HUB_CANVAS_IDENTITY_MISMATCH');return existing;}
      validateCanvas({canvasId:body.canvasId},body.payload);
      const p=await lifecycle.openGodot({...body,name:godotProjectName(body.rootPath)});
      if(!canonical.read(p.projectId))canonical.preserve(p.projectId,body.payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:fingerprint(body.payload)});
      return p;
    },
  };
}
// Reuses the native original session and Agent startup in the same state directory.
export async function initializeHubProject({root,bindings,locations,settings,projectId,startNative=true}){
  const p=bindings.get(projectId),l=locations(projectId),profile=path.join(l.dir,'agent-profile','.infinite-canvas');
  const {randomBytes}=await import('node:crypto');
  fs.mkdirSync(profile,{recursive:true});
  if(!fs.existsSync(path.join(p.rootPath,'.git')))execFileSync('git',['init','--quiet',p.rootPath],{windowsHide:true});
  const configFile=path.join(profile,'canvas-agent.json');
  const config=fs.existsSync(configFile)?JSON.parse(fs.readFileSync(configFile,'utf8')):{token:randomBytes(18).toString('hex')};
  Object.assign(config,{url:'http://127.0.0.1:'+l.agentPort,origins:[uiOrigin],workspace:{workspacePath:p.rootPath,...(p.executorSessionId?{activeThreadId:p.executorSessionId}:{})}});
  fs.writeFileSync(configFile,JSON.stringify(config,null,2));
  if(!fs.existsSync(path.join(l.dir,'opencode.json'))){
    const skillsDir=path.join(p.rootPath,'.opencode','skills'),skills={};
    Object.assign(skills,nativeSkillPermissions(p.rootPath));
    const command=hubValidationCommand(root,p.rootPath,settings.node);
    const files={'**':'allow','..*':'deny','.git/**':'deny','.env*':'deny','**/opencode.json':'deny','**/provider.json':'deny'};
    fs.writeFileSync(path.join(l.dir,'opencode.json'),JSON.stringify({autoupdate:false,share:'disabled',snapshot:false,lsp:false,formatter:false,skills:{paths:Object.keys(skills).length?[skillsDir]:[]},permission:{'*':'deny',external_directory:'deny',read:files,edit:files,skill:{'*':'deny',...skills},bash:{'*':'deny',[command]:'allow'},'infinite-canvas_canvas_get_state':'allow','infinite-canvas_canvas_get_selection':'allow'},mcp:{'infinite-canvas':{type:'local',command:[settings.node,path.join(settings.agentRoot,'dist/index.js'),'mcp'],environment:{USERPROFILE:path.join(l.dir,'agent-profile')},enabled:true,timeout:15000}}},null,2));
  }
  else {const native=readJson(path.join(l.dir,'opencode.json')),old=native.permission?.skill||{},next=mergeNativeSkillAliases(p.rootPath,old);if(JSON.stringify(old)!==JSON.stringify(next)){native.permission={...native.permission,skill:next};fs.writeFileSync(path.join(l.dir,'opencode.json'),JSON.stringify(native,null,2));}}
  if(!startNative)return;
  // Cold native setup may prepare locked dependencies; stay within the desktop's
  // existing 120s startup budget. This does not time-limit AI creation tasks.
  await promisify(execFile)(settings.node,[programFile(root,'packages/hub/start.mjs'),'--project',projectId,'--initialize'],{cwd:root,windowsHide:true,timeout:process.env.KOKORA_DESKTOP_OWNER?110000:60000});
}
import {projectFile} from './access.mjs';
