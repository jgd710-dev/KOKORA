// Godot-native export, reusing Delivery processes, output protection and artifact checks.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {command} from './delivery/process.mjs';import {outputDirectory,verifyArtifacts} from './delivery/contract.mjs';
import {atomicJson,configGate} from '../settings/ownership.mjs';
import {copyPreview} from './launch.mjs';import {idleProject,assertEngineClosed} from './project-operation.mjs';
import {programFile} from './paths.mjs';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const quote=s=>JSON.stringify(s.replaceAll('\\','/'));
const preset=JSON.parse(fs.readFileSync(fileURLToPath(new URL('./delivery/windows-preset.json',import.meta.url)),'utf8'));
// A game key can be an inventory Resource or icon. Credential names and key documents
// stay blocked; this only distinguishes native resource formats inside the same root.
export function privateExportFile(name){
 if(/auth|credential|secret|provider|(?:api|access|private)[._-]?key/i.test(name))return true;
 return /(^|[._-])key([._-]|$)/i.test(name)&&!(/\.(tres|tscn|png|jpe?g|webp|svg)(\.(import|uid))?$/i.test(name));
}
export function runtimeFingerprint(root){
 const rows=[];const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
  if(e.name.startsWith('.')||e.name==='AGENTS.md')continue;
  const f=path.join(d,e.name);if(e.isSymbolicLink()||fs.realpathSync(f).toLowerCase()!==path.resolve(f).toLowerCase())throw Error('HUB_UNSAFE_PROJECT_LINK');
  if(e.isDirectory())walk(f);else if(privateExportFile(e.name))throw Error('HUB_PRIVATE_RUNTIME_FILE');else rows.push([path.relative(root,f).replaceAll('\\','/'),hash(f)]);
 }};walk(root);return hashBuffer(JSON.stringify(rows));
}
const hashBuffer=s=>crypto.createHash('sha256').update(s).digest('hex');
// Release packaging for the already locked MetSys SDK, never arbitrary resources.
export function verifiedEditorExclusions(projectRoot){
 const review=JSON.parse(fs.readFileSync(new URL('./metroidvania/basic/reviewed.json',import.meta.url),'utf8')).immutableFiles;
 const preview='addons/MetroidvaniaSystem/Nodes/RoomPreview.tscn',owner='addons/MetroidvaniaSystem/Scripts/RoomInstance.gd';
 if(![preview,owner].every(ref=>fs.existsSync(path.join(projectRoot,ref))&&hash(path.join(projectRoot,ref))===review[ref]))return [];
 const uid=fs.readFileSync(path.join(projectRoot,preview),'utf8').match(/uid="([^"]+)"/)?.[1];let referenced=false;
 const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(e.name.startsWith('.'))continue;const file=path.join(dir,e.name);if(e.isDirectory())walk(file);else if(/\.(gd|tscn|tres|json|godot)$/.test(e.name)&&![preview,owner].includes(path.relative(projectRoot,file).replaceAll('\\','/'))){const text=fs.readFileSync(file,'utf8');if(text.includes('res://'+preview)||uid&&text.includes(uid)||text.includes('_update_neighbor_previews'))referenced=true;}}};walk(projectRoot);
 return referenced?[]:[preview];
}
export function createHubExport({root,hub,bindings,locations,run=command,closed=assertEngineClosed,identity=idleProject}){
 let active=false;const deps={hub,bindings,locations};
 const file=p=>path.join(locations(p.projectId).dir,'hub/export.json');
 const read=p=>fs.existsSync(file(p))?JSON.parse(fs.readFileSync(file(p),'utf8')):null;
 const archive=r=>{if(r?.buildId&&/^[a-f0-9-]{36}$/.test(r.buildId)){const dir=path.join(root,'work/hub-exports',r.buildId);if(fs.existsSync(dir))atomicJson(path.join(dir,'result.json'),r);}};
 const persist=(p,r)=>{fs.mkdirSync(path.dirname(file(p)),{recursive:true});archive(r);atomicJson(file(p),r);return r;};
 async function checks(body){const p=await identity(deps,body,'EXPORT');await closed(p.rootPath);const env=await hub.engine(),template=programFile(root,'resources/godot-export/windows_release_x86_64.exe');
  if(!fs.existsSync(template))throw Error('HUB_EXPORT_TEMPLATE_MISSING');if(hash(template)!==preset.templateSha256)throw Error('HUB_EXPORT_TEMPLATE_MISMATCH');
  return {p,env,template};
 }
 return {
  async preflight(body){const {p,env,template}=await checks(body);return {engine:env.version,templateVerified:true,format:'Windows EXE + PCK',sourceFingerprint:runtimeFingerprint(p.rootPath),preset:'Windows 游戏',presetSource:fs.existsSync(path.join(p.rootPath,'export_presets.cfg'))?'EXISTING_WINDOWS_OR_SNAPSHOT_DEFAULT':'DELIVERY_DEFAULT_IN_SNAPSHOT',defaultOutput:path.join(root,'work/exports'),note:'只导出磁盘工程；不采纳或应用旧Creator草稿。许可证与发布资格独立核对。'};},
  async start(body){
   if(active)throw Error('HUB_EXPORT_BUSY');active=true;let record,p;
   try{
    const checked=await checks(body);p=checked.p;
    const prev=read(p);if(prev&&['PREPARING','BUILDING','VERIFYING','UNCONFIRMED'].includes(prev.state))throw Error('HUB_EXPORT_PREVIOUS_UNCONFIRMED');
    archive(prev);
    const sourceFingerprint=runtimeFingerprint(p.rootPath);if(sourceFingerprint!==body.sourceFingerprint)throw Error('HUB_EXPORT_SOURCE_CHANGED');
    const id=crypto.randomUUID(),home=path.join(root,'work/hub-exports',id),snapshot=path.join(home,'source');
    const out=outputDirectory(body.outputDirectory,p.rootPath,id);
    for(const protectedRoot of [...(bindings.items||[]).map(p=>p.rootPath),hub.packages.home,programFile(root,'integrations'),programFile(root,'hosts')].filter(f=>f&&fs.existsSync(f))){const rel=path.relative(fs.realpathSync(protectedRoot),out);if(rel===''||(!rel.startsWith('..')&&!path.isAbsolute(rel)))throw Error('HUB_EXPORT_PROTECTED_DIRECTORY');}
    fs.mkdirSync(home,{recursive:true});
    record={buildId:id,projectId:p.projectId,canvasId:p.canvasId,sessionId:p.executorSessionId,state:'PREPARING',sourceFingerprint,sourceRoot:p.rootPath,snapshot,outputDirectory:out,at:new Date().toISOString(),artifacts:[],logs:{import:path.join(home,'import.log'),facts:path.join(home,'facts.log'),export:path.join(home,'export.log')}};persist(p,record);
    await configGate(root,async()=>{await identity(deps,body,'EXPORT');if(runtimeFingerprint(p.rootPath)!==sourceFingerprint)throw Error('HUB_EXPORT_SOURCE_CHANGED');copyPreview(p.rootPath,snapshot,{isolateSave:false});if(runtimeFingerprint(snapshot)!==sourceFingerprint||runtimeFingerprint(p.rootPath)!==sourceFingerprint)throw Error('HUB_EXPORT_SOURCE_CHANGED');fs.mkdirSync(out);});
    // Owned Godot export hook, only in the frozen build copy. Runtime game stays intact.
    const plugin=path.join(snapshot,'.kokora-export');fs.mkdirSync(plugin);
    fs.copyFileSync(fileURLToPath(new URL('./raw-export-plugin.gd',import.meta.url)),path.join(plugin,'plugin.gd'),fs.constants.COPYFILE_EXCL);
    fs.copyFileSync(fileURLToPath(new URL('./raw-export-files.gd',import.meta.url)),path.join(plugin,'raw-files.gd'),fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(path.join(plugin,'plugin.cfg'),'[plugin]\nname="KOKORA export media"\nauthor="KOKORA"\nversion="1"\ndescription="Build copy only"\nscript="plugin.gd"\n',{flag:'wx'});
    record=persist(p,{...record,state:'BUILDING'});
    // Long CLI work reads the frozen copy, not mutable user files.
    void (async()=>{try{
     const exe=checked.env.executable.replace('_win64.exe','_win64_console.exe');
     await run(exe,['--headless','--editor','--path',snapshot,'--import','--quit'],snapshot,record.logs.import);
     if(/SCRIPT ERROR|Parse Error|ERROR:/i.test(fs.readFileSync(record.logs.import,'utf8')))throw Error('HUB_EXPORT_RESOURCE_ERROR');
     await run(exe,['--headless','--path',snapshot,'--script',fileURLToPath(new URL('./export-facts.gd',import.meta.url)),'--',checked.template,path.join(out,'KOKORAGame.exe'),JSON.stringify(verifiedEditorExclusions(snapshot))],snapshot,record.logs.facts);
     const line=fs.readFileSync(record.logs.facts,'utf8').split(/\r?\n/).find(s=>s.startsWith('HUB_EXPORT_FACTS='));if(!line)throw Error('HUB_EXPORT_PREFLIGHT_FAILED');const facts=JSON.parse(line.slice('HUB_EXPORT_FACTS='.length));
     if(facts.engine_version!==checked.env.version||!facts.engine_hash?.startsWith(preset.engineVersion.split('.').at(-1)))throw Error('HUB_EXPORT_ENGINE_VERSION_MISMATCH');
     if(!facts.main_scene||!facts.main_exists)throw Error('HUB_EXPORT_MAIN_SCENE_MISSING');
     record.excludedEditorResources=facts.excluded_editor_resources||[];
     record.originalWindowsPreset=facts.windows_presets[0]||null;
     record.presetSource=record.originalWindowsPreset?'EXISTING_WINDOWS_IN_SNAPSHOT':'DELIVERY_DEFAULT_IN_SNAPSHOT';
     persist(p,record);
     await run(exe,['--headless','--path',snapshot,'--export-release',preset.name,path.join(out,'KOKORAGame.exe')],snapshot,record.logs.export);
     if(/SCRIPT ERROR|Parse Error|ERROR:/i.test(fs.readFileSync(record.logs.export,'utf8')))throw Error('HUB_EXPORT_ENGINE_ERROR');
     record=persist(p,{...record,state:'VERIFYING'});const artifacts=verifyArtifacts(out,'KOKORAGame');
     // Keep actual license/notices from the installed Toolkit alongside the build.
     const pack=(await hub.packages.list()).find(t=>p.enabledToolkits?.includes(t.key));
     if(pack){const r=hub.packages.record(pack.packageId,pack.version);for(const name of ['LICENSE.md','KNOWN_LIMITATIONS.md','notices/THIRD_PARTY_NOTICES.md','licenses/GODOT-LICENSE.txt','licenses/GODOT-THIRD-PARTY.json']){const from=path.join(r.folder,name);if(fs.existsSync(from))fs.copyFileSync(from,path.join(out,path.basename(name)),fs.constants.COPYFILE_EXCL);}}
     const result={...record,state:'SUCCEEDED',artifacts,completedAt:new Date().toISOString(),releaseStatus:pack?.candidate?'LOCAL_CANDIDATE_ONLY':'LICENSE_REVIEW_REQUIRED',gameplayAcceptance:'NOT_TESTED'};
     atomicJson(path.join(out,'kokora-build.json'),result);persist(p,result);
    }catch(e){persist(p,{...record,state:'FAILED',error:e.message,completedAt:new Date().toISOString(),artifacts:fs.existsSync(out)?fs.readdirSync(out):[]});}finally{active=false;}})();
    return record;
   }catch(e){active=false;if(record&&p)persist(p,{...record,state:'FAILED',error:e.message});throw e;}
  },
  status(body){const p=bindings.get(body.projectId);for(const k of ['projectId','rootPath','canvasId','executorSessionId'])if(p[k]!==body[k])throw Error('HUB_PROJECT_IDENTITY_MISMATCH');let r=read(p);if(r&&!active&&['PREPARING','BUILDING','VERIFYING'].includes(r.state))r=persist(p,{...r,state:'UNCONFIRMED',error:'HUB_EXPORT_INTERRUPTED',note:'保留现有产物，未自动重试。'});return {build:r};},
  open(body){const p=bindings.get(body.projectId);for(const k of ['projectId','rootPath','canvasId','executorSessionId'])if(p[k]!==body[k])throw Error('HUB_PROJECT_IDENTITY_MISMATCH');const r=read(p);if(r?.state!=='SUCCEEDED')throw Error('HUB_EXPORT_NOT_SUCCEEDED');const now=verifyArtifacts(r.outputDirectory,'KOKORAGame');if(JSON.stringify(now)!==JSON.stringify(r.artifacts))throw Error('HUB_EXPORT_ARTIFACT_CHANGED');spawn('explorer.exe',[r.outputDirectory],{windowsHide:true,detached:true,stdio:'ignore'}).unref();return {opened:true,path:r.outputDirectory};}
 };
}
