// The compendium and Agent share installed manifests; no second asset registry.
import {newestVersion} from '../registry/version-order.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {registeredResources} from './materials.mjs';
import {packageResource} from './package-animation.mjs';
import {projectFile} from './access.mjs';
import {projectAssets} from './assets/pool.mjs';
import {readGameModule,gameModuleState} from './game-modules.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const resourcePattern=/\.(png|jpe?g|webp|svg|gif|wav|ogg|mp3|flac|tscn|tres|gd|gdshader)$/i;
// hub_assets walked and SHA-256-hashed EVERY resource file of the project on EVERY call (measured 2 s on an empty project, 22 s per call once a few hundred imported
// files existed, and parallel calls each repeated the whole walk). A file is now re-read only when its size or modification time changed; the walk itself (readdir + stat) stays.
// Trade-off: a content change that keeps both size and mtime to the millisecond is not noticed until either changes (does not happen with normal edits).
const resourceCache=new Map();   // project root -> Map(file -> {size,mtimeMs,entry})
export async function gameResources(project){
 const files=[];if(!await fs.promises.stat(project.rootPath).catch(e=>{if(e.code==='ENOENT')return null;throw e}))return files;
 const root=path.resolve(project.rootPath);let cache=resourceCache.get(root);if(!cache){cache=new Map();resourceCache.set(root,cache);}
 const seen=new Set();
 async function walk(dir){for(const e of await fs.promises.readdir(dir,{withFileTypes:true})){if(e.isSymbolicLink()||['.git','.godot','.opencode','.kokora','node_modules'].includes(e.name))continue;
  const f=path.join(dir,e.name);if(e.isDirectory())await walk(f);else if(resourcePattern.test(e.name)){
   const file=projectFile(project.rootPath,f),st=await fs.promises.stat(file),hit=cache.get(file);seen.add(file);
   if(hit&&hit.size===st.size&&hit.mtimeMs===st.mtimeMs){files.push(hit.entry);continue;}
   const hash=crypto.createHash('sha256');let size=0;const chunks=[];const text=/\.(tscn|tres|gd|gdshader)$/i.test(file);
   for await(const chunk of fs.createReadStream(file)){hash.update(chunk);size+=chunk.length;if(text)chunks.push(chunk);}const bytes=text?Buffer.concat(chunks):null;
   const references=/\.(tscn|tres|gd|gdshader)$/i.test(file)?[...new Set([...bytes.toString('utf8').matchAll(/res:\/\/([^"'\s)]+)/g)].map(m=>'res://'+m[1]))]:null;
   const entry={ref:'res://'+path.relative(project.rootPath,file).replaceAll('\\','/'),bytes:size,sha256:hash.digest('hex'),...(references?{references}:{})};
   cache.set(file,{size:st.size,mtimeMs:st.mtimeMs,entry});files.push(entry);
  }}}
 await walk(project.rootPath);for(const k of [...cache.keys()])if(!seen.has(k))cache.delete(k);return files;
}
// A module record can carry a third-party editor plugin with its full file list (PCAM-001: ~50 KB of paths and hashes). The agent's tool result is cut at ~50 KB, so the whole
// answer - including the module ID the agent asked for - was replaced by a "truncated" notice and the agent concluded the module did not exist. The agent only needs to know the
// plugin exists and how many files it has; the importer reads the real descriptor, not this answer.
const AGENT_MODULE_FILES_KEPT=0;
export function compactAgentResult(result,args=null){
 if(!result||typeof result!=='object')return result;
 let out=result;
 if(Array.isArray(result.modules))out={...result,modules:result.modules.map(m=>Array.isArray(m.editorPlugins)?{...m,editorPlugins:m.editorPlugins.map(p=>{const files=Array.isArray(p.files)?p.files:[];const {files:_omit,...rest}=p;return {...rest,fileCount:files.length,files:files.slice(0,AGENT_MODULE_FILES_KEPT),filesOmitted:'完整文件清单只给导入程序使用，导入模块时自动处理；需要了解用法请读该模块的 README-AI。'};})}:m)};
 // A list with no keyword and no IDs (the whole pack: 159 KB, all installed packs: 825 KB) is a menu, not an answer: IDs, names, kinds and action names only.
 // Details (frames, size, pivot, tags, hashes, import state) come from the same tool with search or assetIds - those answers are unchanged.
 const scope=args?.scope||'package';
 if(args&&args.action==='list'&&!args.search&&!(Array.isArray(args.assetIds)&&args.assetIds.length)&&['package','installed','game'].includes(scope)){
  const note='精简清单（无关键词时的默认）：只含 ID、名称、类型和动作名。需要某个素材的动作帧、尺寸、锚点、描述、标签或导入状态时，用 assetIds 或 search 再查（那种答复仍是完整详情）。';
  if(scope==='game'&&Array.isArray(out.resources))return {...out,resources:out.resources.map(f=>({ref:f.ref,bytes:f.bytes})),compact:true,compactNote:note};
  if(Array.isArray(out.assets)||Array.isArray(out.modules))return {...out,
   assets:(out.assets||[]).map(x=>({id:x.id,name:x.name,category:x.category,type:x.semanticType,...(Array.isArray(x.actions)&&x.actions.length?{actions:x.actions.map(c=>c.name)}:{}),...(x.packageId&&scope==='installed'?{packageId:x.packageId}:{})})),
   modules:(out.modules||[]).map(m=>({moduleId:m.moduleId,displayName:m.displayName,category:m.category,subcategory:m.subcategory,description:String(m.description||'').slice(0,60),packageId:m.packageId,installedFileState:m.installedFileState?.status})),
   compact:true,compactNote:note};
 }
 return out;
}
export function createAgentAssets({packages,project,getContext=()=>null,materialState}){
 let index;
 async function catalog({packageId,version,scope='package',search='',assetIds=[]}={}){
  const currentPackage=getContext()?.currentPackage||null,all=await packages.list({metadataOnly:true});
  if(!packageId&&scope==='package'&&currentPackage){packageId=currentPackage.packageId;version=currentPackage.version;}
  // without an explicit version only the NEWEST installed version of each package is listed: after a built-in upgrade the old version stays on disk, and two versions would list every module twice (GAME_MODULE_ID_AMBIGUOUS)
  const newestOf=id=>newestVersion(all.filter(x=>x.packageId===id).map(x=>x.version));
  const installed=all.filter(p=>(!packageId||p.packageId===packageId)&&(version?p.version===version:p.version===newestOf(p.packageId))),resources=await gameResources(project);
  const references=ref=>resources.filter(f=>f.references?.includes(ref)).map(f=>f.ref);
  const personal=projectAssets(project).filter(a=>a.source?.kind==='PROJECT').map(a=>({id:a.assetId,name:a.displayName,source:'USER_IMPORTED',ref:a.ref,mediaKind:a.mediaKind,category:a.semanticCategory,actions:(a.animationStates||[]).map(c=>({name:c.name,frames:c.frames.length,refs:c.frames.map(f=>f.ref),fps:c.fps,loop:c.loop})),exists:resources.some(f=>f.ref===a.ref),referencedBy:references(a.ref),runtimeValidation:'NOT_VERIFIED'}));
  const matches=a=>(!assetIds.length||(assetIds.includes(a.id||a.ref)||assetIds.includes(a.stableAssetId)))&&(!search||[a.name,a.id,a.ref,a.category,...(a.tags||[])].join(' ').toLowerCase().includes(search.toLowerCase()));
  if(scope==='project')return {projectId:project.projectId,scope,currentPackage,assets:personal.filter(matches)};
  if(scope==='game')return {projectId:project.projectId,scope,currentPackage,resources:resources.filter(f=>matches(f)).map(f=>({...f,referencedBy:references(f.ref),runtimeValidation:'NOT_VERIFIED'}))};
  let indexed;
  if(packages.home){const {createMaterialIndex}=await import('./material-index.mjs');index ||= createMaterialIndex({packages,state:materialState||(await import('./paths.mjs')).workspaceRoot+'/work/foundation-r4'});indexed=(await Promise.all(installed.map(async p=>{if(packages.verifyMetadata)await packages.verifyMetadata(packages.record(p.packageId,p.version));return (await index.load({...p,key:p.key||p.packageId+'@'+p.version})).assets}))).flat();}
  let receipts=[];try{receipts=JSON.parse((await fs.promises.readFile(projectFile(project.rootPath,'.kokora/assets.json'),'utf8')).replace(/^\uFEFF/,'')).imports||[];}catch(e){if(e.code!=='ENOENT')throw e;}
  const assets=registeredResources(packages,installed,indexed).filter(matches).map(a=>{
   const r=packages.record(a.packageId,a.version),index=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8'));
   const imported=ref=>{const receiptFiles=receipts.filter(x=>x.source?.packageId===a.packageId&&x.source?.packageVersion===a.version).flatMap(x=>(x.files||[]).flatMap(f=>[f,...(f.sourceAliases||[]).map(alias=>({...f,...alias}))])).filter(x=>x.sourceRef===ref),verified=receiptFiles.filter(x=>resources.some(f=>f.ref==='res://'+x.path&&f.sha256===x.sha256));if(receiptFiles.length)return {ref,matchedBy:'VERIFIED_IMPORT_RECEIPT',files:[...new Set(verified.map(x=>'res://'+x.path))],referencedBy:verified.flatMap(x=>references('res://'+x.path)),...(verified.length!==receiptFiles.length?{modifiedDestination:'res://'+receiptFiles.find(x=>!verified.includes(x)).path}:{})};const h=index.files.find(f=>f.path===ref)?.sha256,prefix='assets/installed/'+a.packageId+'/'+a.version+'/',target='res://'+prefix+ref;
    const importedHash=/\.(tscn|tres|gd|gdshader)$/i.test(ref)?sha(Buffer.from(packageResource(r,ref,index).bytes.toString('utf8').replaceAll('res://','res://'+prefix))):h;
    const found=resources.filter(f=>f.sha256===h||f.sha256===importedHash),conflict=resources.find(f=>f.ref===target&&f.sha256!==importedHash);return {ref,matchedBy:'CONTENT_HASH',files:found.map(f=>f.ref),referencedBy:found.flatMap(f=>references(f.ref)),...(conflict?{modifiedDestination:target}:{})};};
   return {...a,actions:a.actions.map(c=>{const frames=c.frames.map(f=>imported(f.ref));return {name:c.name,frames:c.frames.length,fps:c.fps,loop:c.loop,pivot:c.pivot,importedFrames:frames.filter(f=>f.files.length).length,referencedBy:[...new Set(frames.flatMap(f=>f.referencedBy))],runtimeValidation:'NOT_VERIFIED',...(assetIds.length?{refs:c.frames.map(f=>f.ref),importedFiles:frames.flatMap(f=>f.files)}:{})};}),imported:imported(a.resourceRef||a.ref)};
  });
  const modules=assets.filter(a=>a.moduleDescriptorRef).map(a=>{const r=packages.record(a.packageId,a.version),entry=r.manifest.assets.find(e=>(e.assetKey||e.id)===a.id),module=readGameModule(r,entry);return {...module,installedFileState:gameModuleState(project,module)};});
  const moduleIds=new Set();for(const m of modules){if(moduleIds.has(m.moduleId))throw Error('GAME_MODULE_ID_AMBIGUOUS');moduleIds.add(m.moduleId);}
  return {projectId:project.projectId,scope,currentPackage,selectionAvailable:!currentPackage||all.some(p=>p.packageId===currentPackage.packageId&&p.version===currentPackage.version),packages:installed.map(p=>({packageId:p.packageId,version:p.version,name:p.name,packageType:p.packageType})),assets,modules,projectAssets:personal,note:'Package availability, project files and confirmed references are distinct. File presence or references do not prove animation playback. Current package is a default, not exclusive permission; use scope installed or an explicit package ID for other installed packs. Query exact module IDs with assetIds; modules supplies verified source entry, README-AI, interfaces and project file state. Import is not scene wiring or runtime acceptance.'};
 }
 async function importAssets(input,options={}){
  const {randomUUID}=await import('node:crypto');
  const {personalAssetStore}=await import('./assets/personal-work.mjs');
  const {projectWork}=await import('./project-work.mjs');
  const {workspaceRoot}=await import('./paths.mjs');
  const {godotExecutable}=await import('./access.mjs');
  const {importFailure}=await import('./package-import.mjs');
  const current=getContext()?.currentPackage;
  const packageId=input.packageId||current?.packageId,version=input.packageVersion||input.version||current?.version;
  if(!packageId||!version||!input.assetIds?.length)throw importFailure('ASSET_IMPORT_SELECTION');
  const initial=packages.record(packageId,version),record=await (packages.verifyMetadata?packages.verifyMetadata(initial):packages.verify(initial));
  const entries=record.manifest.assets;
  const assetIds=input.assetIds.map(id=>{const e=entries.find(e=>e.id===id||e.assetKey===id||packageId+':'+(e.assetKey||e.id)===id||e.aliases?.includes(id)||'pack:'+sha(packageId+'@'+version+':'+e.id).slice(0,24)===id);if(!e)throw importFailure('ASSET_IMPORT_SELECTION',{id});return packageId+':'+(e.assetKey||e.id)});
  const state=options.state||path.join(workspaceRoot,'work/foundation-r4',project.projectId);
  personalAssetStore(project,{recordState:state});
  const request={operationId:input.operationId||randomUUID(),projectId:project.projectId,packageId,packageVersion:version,assetIds:[...new Set(assetIds)],by:input.by||'ai'};
  return projectWork('package-assets-import',{project:{projectId:project.projectId,rootPath:fs.realpathSync(project.rootPath)},projectId:project.projectId,state,record,request,actions:input.actions,confirmRendererChange:input.confirmRendererChange===true,engine:options.engine||godotExecutable},options).catch(error=>{error.detail={...error.detail,operationId:request.operationId,projectId:project.projectId};Object.assign(error,{operationId:request.operationId,packageId,packageVersion:version});error.message+='（操作编号：'+request.operationId+'）';throw error});
 }
 return {catalog,importAssets};
}
