import {bindFirstMaterialCover} from './project-cover.mjs';
// Selected package resources only. Runs inside the existing per-project Worker lane.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {godotRunner,runImportWithResume} from './import-resume.mjs';
import {promisify} from 'node:util';
import {atomicJson} from '../settings/ownership.mjs';
import {projectFile} from './access.mjs';
import {packageResource} from './package-animation.mjs';
import {readGameModule,assertGameModuleImport} from './game-modules.mjs';
import {installEditorPlugins,rendererChangeNeeded,setRendererText,probeRenderer} from './editor-plugins.mjs';
import {readAssetRecordsCore,recoverAssetRecordsCore,mergeAssetRecordsCore} from './assets/records.mjs';
import {validateImportRequest,validateImportResult} from '../registry/tools/validate-manifest.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const textType=/\.(tscn|tres|gd|gdshader|gdshaderinc)$/i;
const leafType=/\.(png|jpe?g|webp|svg|wav|ogg|mp3|flac)$/i;
const noticeType=/(?:^|\/)(?:LICENSE(?:-[A-Za-z0-9_-]+)?|NOTICE)\.txt$/i;
export function importFailure(code,detail={}) {
 const reasons={RENDERER_CHANGE_CONSENT_REQUIRED:'需要用户同意：这个模块（例如 Lit 光照）只能在 Forward+ 渲染方式下工作，而这个工程现在用的是 Compatibility（兼容模式）。请先把下面的话讲给用户听，用户同意后才能继续，不要替用户决定：“切换到 Forward+ 后画面效果更好（光照、阴影、后期效果）；但它对显卡要求更高，显卡必须支持 Vulkan；比较老的电脑可能无法运行；将来玩你游戏的人的电脑也需要支持，否则打不开。要切换吗？”用户同意后，再次导入同一个模块并设置 confirmRendererChange: true；软件会先试着启动一次，不行就自动恢复原来的设置。没有得到同意时，不要导入，也不要自己改 project.godot。',RENDERER_UNSUPPORTED:'这台电脑不支持 Forward+（试着用新的渲染设置启动时失败，或引擎悄悄退回了 OpenGL），已经把渲染设置恢复成原来的样子，工程没有被改动。这个模块暂时不能在这台电脑上使用；可以改用 Godot 自带灯光，并如实告诉用户。',ASSET_IMPORT_SELECTION:'没有找到精确的已登记素材身份。',ASSET_IMPORT_DEPENDENCY:'资源依赖未登记、越界或无法确定，请补全包内依赖后重试。',ASSET_IMPORT_DYNAMIC:'此资源包含无法安全重写的动态加载，尚不能保证独立导入。',ASSET_IMPORT_UID:'UID引用没有可验证的包内路径，未导入。',ASSET_IMPORT_DESTINATION_CONFLICT:'工程内的目标资源或导入设置已改变；不会覆盖，请保留修改后选择新的导入位置。',ASSET_IMPORT_ENGINE:'Godot资源验证失败；已复制文件保留供诊断，未登记完整导入成功。',ASSET_IMPORT_ENGINE_REQUIRED:'未找到已配置的Godot，不能确认资源可加载。',ASSET_IMPORT_RECOVERY_CONFLICT:'上次导入的诊断记录损坏；请保留现场，未自动覆盖工程记录。',ASSET_IMPORT_IDENTITY:'安装身份或完整性登记已变化，未写入工程。'};
 return Object.assign(Error(code+'：'+(reasons[code]||code)),{code,detail});
}
function fail(code,detail){throw importFailure(code,detail)}
function safeRef(ref){if(typeof ref!=='string'||!ref||ref.split('/').some(x=>!x||x==='.'||x==='..'||/[. ]$/.test(x))||/[\\:\0<>"|?*]/.test(ref))fail('ASSET_IMPORT_DEPENDENCY',{ref});return ref;}
function file(root,ref){safeRef(ref);const f=projectFile(root,ref);let a=f;while(!fs.existsSync(a))a=path.dirname(a);if(fs.realpathSync(a).toLowerCase()!==path.resolve(a).toLowerCase())fail('ASSET_IMPORT_DEPENDENCY',{ref});return f;}
// Same exclusive atomic-create pattern already used by the shared records writer.
// The temporary alias exists only during publication within one project; no shared/cross-project hard links remain.
function publishNew(root,relative,bytes){
 const target=file(root,relative),temp=file(root,path.posix.join(path.posix.dirname(relative),'.kokora-import-'+crypto.randomUUID()+'.tmp'));
 let fd,identity;
 try{fd=fs.openSync(temp,'wx');identity=fs.fstatSync(fd);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  file(root,relative);if(sha(fs.readFileSync(temp))!==sha(bytes))fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:relative});fs.linkSync(temp,target);
 }finally{if(fd!==undefined)fs.closeSync(fd);if(identity&&fs.existsSync(temp)){const now=fs.lstatSync(temp);if(!now.isSymbolicLink()&&now.ino===identity.ino&&now.dev===identity.dev)fs.unlinkSync(temp);}}
}
function params(text){const m=/^\[params\]\s*\r?\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(text);return m?m[1].trim().replace(/\r/g,''):'';}
function configHash(f){if(!fs.existsSync(f+'.import'))return null;const text=fs.readFileSync(f+'.import','utf8');return sha(JSON.stringify([[...text.matchAll(/^(?:importer|importer_version|type)=[^\r\n]+/gm)].map(m=>m[0]),params(text)]));}
export async function importPackageResourcesCore(args,{signal}={}) {
 signal?.throwIfAborted();
 const {record:r,project,request,engine}=args;
 if(!r?.receipt?.integrityHash||!r.manifest?.packageId)fail('ASSET_IMPORT_IDENTITY');
 if(!validateImportRequest(request).ok||request.projectId!==project.projectId)fail('ASSET_IMPORT_SELECTION');
 const indexBytes=fs.readFileSync(path.join(r.folder,'integrity.json')),index=JSON.parse(indexBytes);
 if(sha(indexBytes)!==r.receipt.integrityHash||r.manifest.packageId!==request.packageId||r.manifest.packageVersion!==request.packageVersion)fail('ASSET_IMPORT_IDENTITY');
 if(JSON.stringify(JSON.parse(packageResource(r,'manifest.json',index).bytes))!==JSON.stringify(r.manifest))fail('ASSET_IMPORT_IDENTITY');
 if(r.manifest.requires?.length)fail('ASSET_IMPORT_DEPENDENCY',{reason:'cross-package runtime dependencies require a verified closure; no automatic install',requires:r.manifest.requires});
 if(!fs.existsSync(file(project.rootPath,'project.godot')))fail('ASSET_IMPORT_ENGINE_REQUIRED');
 recoverAssetRecordsCore(args);
 const baseline=readAssetRecordsCore(args);
 const starter=typeof r.manifest.starter==='string'?r.manifest.starter:r.manifest.starter?.root||'';
 const rootPrefix=starter&&starter!=='.'?starter+'/':'';
 const indexed=new Map(index.files.map(x=>[x.path,x]));
 // A 0.2 asset pack can preserve a project tree below a package directory
 // without a toolkit starter. Resolve its project-root literals only through
 // this selection's explicit dependsOn declarations, never by scanning or
 // guessing a payload root. Multiple declared candidates remain an error.
 const declaredPaths=r.manifest.schemaVersion==='0.2.0'&&r.manifest.packageType==='asset_pack'
  ?new Set(r.manifest.assets.filter(e=>request.assetIds.includes(request.packageId+':'+(e.assetKey||e.id))).flatMap(e=>e.dependsOn||[])):new Set();
 function resolveRef(raw,from){
  if(raw.startsWith('uid://'))return resolveUid(raw);
  if(/^(?:[a-z]+:|[A-Za-z]:|\/|\\)/i.test(raw)&&!raw.startsWith('res://'))fail('ASSET_IMPORT_DEPENDENCY',{ref:raw});
  if(raw.startsWith('res://')){const rel=raw.slice(6);safeRef(rel);for(const p of [rootPrefix+rel,rel])if(indexed.has(p))return p;
   const declared=[...declaredPaths].filter(p=>p.endsWith('/'+rel)&&indexed.has(p));
   if(declared.length===1){safeRef(declared[0]);return declared[0];}
   if(declared.length>1)fail('ASSET_IMPORT_DEPENDENCY',{ref:raw,from,reason:'ambiguous declared project-root dependency'});
  }
  else {const relative=from?path.posix.normalize(path.posix.join(path.posix.dirname(from),raw)):raw;for(const p of [relative,raw,rootPrefix+raw]){safeRef(p);if(indexed.has(p))return p;}}
  fail('ASSET_IMPORT_DEPENDENCY',{ref:raw,from});
 }
 let uidMap;
 function resolveUid(uid){
  if(!uidMap){uidMap=new Map();for(const e of index.files){if(!textType.test(e.path)&&!e.path.endsWith('.uid'))continue;const b=packageResource(r,e.path,index).bytes.toString('utf8');const u=e.path.endsWith('.uid')?b.trim():/^\[(?:gd_scene|gd_resource)[^\n]*\buid="([^"]+)"/.exec(b)?.[1];if(!u)continue;const target=e.path.endsWith('.uid')?e.path.slice(0,-4):e.path;if(uidMap.has(u)&&uidMap.get(u)!==target)fail('ASSET_IMPORT_UID',{uid:u});uidMap.set(u,target);}}
  const result=uidMap.get(uid);if(!result||!indexed.has(result))fail('ASSET_IMPORT_UID',{uid});return result;
 }
 const resources=new Map(),selected=[];
 function collect(ref){
  safeRef(ref);if(resources.has(ref))return;
  const legalNotice=noticeType.test(ref)&&declaredPaths.has(ref)&&r.manifest.assets.some(e=>e.moduleDescriptorRef&&request.assetIds.includes(request.packageId+':'+(e.assetKey||e.id))&&(e.dependsOn||[]).includes(ref));
  if(!legalNotice&&!leafType.test(ref)&&!textType.test(ref))fail('ASSET_IMPORT_DEPENDENCY',{ref,reason:'unsupported resource type'});
  const source=packageResource(r,ref,index),text=textType.test(ref)?source.bytes.toString('utf8'):null;
  const value={...source,sourceRef:ref,text,legalNotice,links:[],semantic:'DEPENDENCY',importParams:''};resources.set(ref,value);
  if(indexed.has(ref+'.import')){
   const raw=packageResource(r,ref+'.import',index).bytes.toString('utf8');value.sourceImport=packageResource(r,ref+'.import',index);value.importParams=params(raw);value.importHeader=[...raw.matchAll(/^(?:importer|importer_version|type)=[^\r\n]+/gm)].map(x=>x[0]).join('\n');
   if(/(?:res:\/\/|uid:\/\/|[A-Za-z]:[\\/])/.test(value.importParams))fail('ASSET_IMPORT_DYNAMIC',{ref:ref+'.import'});
  }
  if(text===null){if(/\.svg$/i.test(ref)&&/(?:href=["'](?!data:)|url\(\s*(?!#))/i.test(source.bytes.toString('utf8')))fail('ASSET_IMPORT_DYNAMIC',{ref});return;}
  if(/["'](?:[A-Za-z]:[\\/]|file:\/\/)/.test(text))fail('ASSET_IMPORT_DYNAMIC',{ref,reason:'external filesystem literal'});
  // Literal references are supported. Unknown runtime loads are never silently treated as complete.
  if(/\b(?:load|preload|load_threaded_request|change_scene_to_file|get_file_as_string|get_file_as_bytes|load_from_file)\s*\(\s*([^\s])/.test(text))for(const m of text.matchAll(/\b(?:load|preload|load_threaded_request|change_scene_to_file|get_file_as_string|get_file_as_bytes|load_from_file)\s*\(\s*([^\s])/g))if(!['"',"'"].includes(m[1]))fail('ASSET_IMPORT_DYNAMIC',{ref});
  for(const m of text.matchAll(/["']((?:res|uid):\/\/[^"'\n]+)["']/g)){
   if(m[1].startsWith('uid://')&&/\buid=$/.test(text.slice(Math.max(0,m.index-5),m.index)))continue;
   const target=resolveRef(m[1],ref);value.links.push({literal:m[1],target});collect(target);
  }
  for(const m of text.matchAll(/(?:\bpath\s*=\s*|#include\s+|\bextends\s+)["']([^"'\n]+)["']/g))if(!/^(res|uid):\/\//.test(m[1])){const target=resolveRef(m[1],ref);value.links.push({literal:m[1],target});collect(target);}
  for(const m of text.matchAll(/\b(?:load|preload)\s*\(\s*["']([^"']+)["']/g))if(!/^(res|uid):\/\//.test(m[1])){const target=resolveRef(m[1],ref);value.links.push({literal:m[1],target});collect(target);}
 }
 const identity=e=>e.assetKey||e.id;
 for(const id of request.assetIds){
  const e=r.manifest.assets.find(e=>request.packageId+':'+identity(e)===id);if(!e)fail('ASSET_IMPORT_SELECTION',{id});
  const module=readGameModule(r,e);assertGameModuleImport(project,module);
  const ref=resolveRef(e.resourceRef||e.ref);collect(ref);resources.get(ref).semantic=e.semanticType||'UNCLASSIFIED';
  const declared=(e.dependsOn||[]).map(d=>resolveRef(d));for(const d of declared)collect(d);
  const clips=(e.animationStates||[]).filter(c=>!args.actions?.length||args.actions.includes(c.name));
  if(args.actions?.some(n=>!(e.animationStates||[]).some(c=>c.name===n)))throw Error('ANIMATION_NOT_REGISTERED');
  for(const c of clips)for(const f of c.frames){collect(resolveRef(f.ref));}
  selected.push({e,ref,declared,clips,module});
 }
 // A plugin that needs another renderer: ask the user first. Nothing has been written yet.
 const rendererNeed=rendererChangeNeeded(project.rootPath,selected.flatMap(x=>x.module?.editorPlugins||[]));
 if(rendererNeed&&args.confirmRendererChange!==true)fail('RENDERER_CHANGE_CONSENT_REQUIRED',{...rendererNeed,confirmWith:'confirmRendererChange: true'});
 const prefix='assets/installed/'+request.packageId+'/'+request.packageVersion;
 const previous=baseline.data.imports||[];
 for(const v of resources.values()){
  const ext=path.posix.extname(v.sourceRef).toLowerCase();
  const compatibleKey=sha(JSON.stringify([v.sha256,ext,v.semantic,v.importParams+(v.importHeader?'\n'+v.importHeader:'')]));
  v.path=v.text===null&&!v.legalNotice?'assets/installed/shared/'+compatibleKey+ext:prefix+'/'+v.sourceRef;
  // Reuse only a current verified receipt with matching semantics and settings, not bare hash presence.
  if(v.text===null&&!v.legalNotice)for(const old of previous.flatMap(x=>x.files||[])){
   if(old.equivalenceKey!==compatibleKey)continue;const f=file(project.rootPath,old.path);
   if(fs.existsSync(f)&&sha(fs.readFileSync(f))===v.sha256&&configHash(f)===(old.importConfigHash??null)){v.path=old.path;break;}
  }
  v.equivalenceKey=compatibleKey;
 }
 for(const v of resources.values()){
  let text=v.text;
  if(text!==null){
   text=text.replace(/^(\[(?:gd_scene|gd_resource|ext_resource)\b[^\n]*)/gm,line=>line.replace(/\s+uid="uid:\/\/[^"]+"/g,''));
   const links=new Map(v.links.map(x=>[x.literal,'res://'+resources.get(x.target).path]));
   text=text.replace(/(["'])((?:\\.|(?!\1)[^\n])*?)\1/g,(whole,quote,literal)=>links.has(literal)?quote+links.get(literal)+quote:whole);
   // Any remaining source URI is a missing rewrite, not a valid project reference.
   for(const m of text.matchAll(/["']((?:res|uid):\/\/[^"'\n]+)["']/g))if(![...resources.values()].some(x=>'res://'+x.path===m[1]))fail('ASSET_IMPORT_DEPENDENCY',{ref:v.sourceRef,literal:m[1]});
  }
  v.output=text===null?v.bytes:Buffer.from(text);v.outputHash=sha(v.output);
 }
 const journalDir=file(args.state,'package-imports/'+sha(project.rootPath.toLowerCase()+'\0'+project.projectId));fs.mkdirSync(journalDir,{recursive:true});
 const journal=file(journalDir,request.operationId+'.json');
 let interrupted;try{interrupted=JSON.parse(fs.readFileSync(journal,'utf8'));if(JSON.stringify(interrupted.request)!==JSON.stringify(request))fail('ASSET_IMPORT_IDENTITY');}catch(e){if(e.code!=='ENOENT'){if(e.code==='ASSET_IMPORT_IDENTITY')throw e;fail('ASSET_IMPORT_RECOVERY_CONFLICT',{operationId:request.operationId});}}
 const written=[],existing=[];const saveJournal=phase=>atomicJson(journal,{request,phase,files:[...resources.values()].map(v=>({path:v.path,sha256:v.outputHash,importConfigHash:configHash(file(project.rootPath,v.path))})),written,existing});
 saveJournal('COPYING');
 for(const v of resources.values()){
  const target=file(project.rootPath,v.path);
  if(fs.existsSync(target)){
   if(sha(fs.readFileSync(target))!==v.outputHash)fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:v.path});
   const old=previous.flatMap(x=>x.files||[]).find(x=>x.path===v.path);
   if(old&&configHash(target)!==(old.importConfigHash??null))fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:v.path,reason:'import settings changed'});
   const prior=interrupted?.files.find(x=>x.path===v.path&&x.sha256===v.outputHash);
   if(!old&&configHash(target)!==null&&(!prior||configHash(target)!==prior.importConfigHash))fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:v.path,reason:'unverified settings; retry with original operationId'});
   if(v.sourceImport&&!fs.existsSync(target+'.import')){const config='[remap]\n'+(v.importHeader||'')+'\n\n[deps]\nsource_file="res://'+v.path+'"\n\n[params]\n'+v.importParams+'\n';publishNew(project.rootPath,v.path+'.import',Buffer.from(config));}
   existing.push(v.sourceRef);continue;
  }
  fs.mkdirSync(path.dirname(target),{recursive:true});file(project.rootPath,v.path);
  // Only new exclusive files; an interrupted copy can never overwrite an existing game resource.
  publishNew(project.rootPath,v.path,v.output);written.push(v.sourceRef);
  if(v.sourceImport){const config='[remap]\n'+(v.importHeader||'')+'\n\n[deps]\nsource_file="res://'+v.path+'"\n\n[params]\n'+v.importParams+'\n';publishNew(project.rootPath,v.path+'.import',Buffer.from(config));}
  saveJournal('COPYING');
 }
 for(const v of resources.values())if(sha(fs.readFileSync(file(project.rootPath,v.path)))!==v.outputHash)fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:v.path});
 // Editor plugins of a module (third-party code copied byte for byte to res://addons/, project.godot entries added by this code, never by the AI). Before the engine import so that import plugins and autoloads exist for it.
 let rendererSwitch=null,trueOriginal=null;
 if(rendererNeed){trueOriginal=fs.readFileSync(file(project.rootPath,'project.godot'),'utf8');const switched=setRendererText(trueOriginal,rendererNeed.to);fs.writeFileSync(file(project.rootPath,'project.godot'),switched.text);
  const probe=probeRenderer({projectRoot:project.rootPath,engine:args.engine,expected:rendererNeed.to,extraArgs:args.rendererProbeArgs||[]});
  if(!probe.ok){fs.writeFileSync(file(project.rootPath,'project.godot'),trueOriginal);saveJournal('RENDERER_UNSUPPORTED');fail('RENDERER_UNSUPPORTED',{reason:probe.reason,actual:probe.actual,restored:true});}
  rendererSwitch={from:rendererNeed.from,to:rendererNeed.to};}
 for(const s of selected)if(s.module?.editorPlugins?.length){try{installEditorPlugins({projectRoot:project.rootPath,moduleId:s.module.moduleId,...(rendererSwitch?{originalText:trueOriginal,rendererChange:rendererSwitch}:{}),plugins:s.module.editorPlugins.map(p=>({...p,files:p.files.map(f=>({relative:f.relative,sha256:f.sha256,bytes:packageResource(r,f.ref,index).bytes}))}))});}catch(e){saveJournal('EDITOR_PLUGIN_FAILED');fail('ASSET_IMPORT_DESTINATION_CONFLICT',{reason:'editor plugin: '+e.message});}}
 if(!engine||!fs.existsSync(engine))fail('ASSET_IMPORT_ENGINE_REQUIRED');
 saveJournal('GODOT_IMPORT');
 const run=godotRunner.exec,log=file(journalDir,request.operationId+'.godot.log');
 let validation;
 // an abnormal ending of the engine import (a crash exit code) is continued ONCE on the same project and cache; the first run is kept next to the log as .1 (OPEN-ISSUES 119 / 132)
 try{validation=(await runImportWithResume(()=>run(engine,['--headless','--editor','--path',project.rootPath,'--import','--quit'],{cwd:project.rootPath,windowsHide:true,signal,timeout:120000,maxBuffer:4*1024*1024}),{signal,onResume:i=>{try{fs.writeFileSync(log+'.1',i.stdout+'\n'+i.stderr+'\n[exit code '+i.code+']');}catch{}saveJournal('GODOT_IMPORT');}})).result;fs.writeFileSync(log,validation.stdout+'\n'+validation.stderr);if(/SCRIPT ERROR|Parse Error|ERROR:/i.test(validation.stdout+'\n'+validation.stderr))throw Error('Godot reported an error');}
 catch(e){if(signal?.aborted){saveJournal('CANCELLED');throw signal.reason;}fs.writeFileSync(log,String(e.stdout||validation?.stdout||'')+'\n'+String(e.stderr||validation?.stderr||e.message));saveJournal('ENGINE_FAILED');fail('ASSET_IMPORT_ENGINE',{phase:'GODOT_IMPORT',written,existing,logRelative:path.relative(args.state,log),retryable:true,attempts:e.attempts?.length||1});}
 // ResourceLoader validation after real incremental import (never a substitute for visual play).
 const check=file(journalDir,request.operationId+'.gd');const refs=selected.map(x=>'res://'+resources.get(x.ref).path);
 fs.writeFileSync(check,'extends SceneTree\nfunc _initialize():\n\tfor ref in '+JSON.stringify(refs)+':\n\t\tif ResourceLoader.load(ref)==null:\n\t\t\tquit(2);return\n\tprint("KOKORA_RESOURCE_LOAD_PASS")\n\tquit()\n');
 try{const v=await run(engine,['--headless','--path',project.rootPath,'--script',check],{cwd:project.rootPath,windowsHide:true,signal,timeout:30000,maxBuffer:2*1024*1024});fs.appendFileSync(log,v.stdout+'\n'+v.stderr);if(!v.stdout.includes('KOKORA_RESOURCE_LOAD_PASS')||/SCRIPT ERROR|ERROR:/i.test(v.stdout+'\n'+v.stderr))throw Error('load failed');}catch(e){if(signal?.aborted){saveJournal('CANCELLED');throw signal.reason;}saveJournal('ENGINE_FAILED');fail('ASSET_IMPORT_ENGINE',{phase:'RESOURCE_LOAD',written,existing,retryable:true});}
 const filesFor=chosen=>{
  const seen=new Set();function visit(ref){if(seen.has(ref))return;seen.add(ref);const v=resources.get(ref);for(const l of v.links)visit(l.target);}visit(chosen.ref);for(const d of chosen.declared)visit(d);for(const c of chosen.clips)for(const f of c.frames)visit(resolveRef(f.ref));
  const result=new Map();
  for(const ref of seen){
   const v=resources.get(ref),f=file(project.rootPath,v.path);if(sha(fs.readFileSync(f))!==v.outputHash)fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:v.path});
   const value={sourceRef:ref,sourceSha256:v.sha256,path:v.path,sha256:v.outputHash,bytes:v.output.length,role:ref===chosen.ref?'primary':'dependency',equivalenceKey:v.equivalenceKey,importConfigHash:configHash(f)};
   const old=result.get(v.path);
   if(old){const primary=value.role==='primary'?value:old,alias=value.role==='primary'?old:value;primary.sourceAliases=[...(old.sourceAliases||[]),{sourceRef:alias.sourceRef,sourceSha256:alias.sourceSha256}];result.set(v.path,primary);}else result.set(v.path,value);
   if(v.sourceImport){const sidecar=f+'.import',bytes=fs.readFileSync(sidecar);result.set(v.path+'.import',{sourceRef:ref+'.import',sourceSha256:v.sourceImport.sha256,path:v.path+'.import',sha256:sha(bytes),bytes:bytes.length,role:'dependency'});}
  }
  return [...result.values()];
 };
 const imports=selected.map(s=>({assetId:request.packageId+':'+identity(s.e),assetKey:identity(s.e),source:{packageId:request.packageId,packageVersion:request.packageVersion,sha256:resources.get(s.ref).sha256},...(s.module?{module:{moduleId:s.module.moduleId,moduleVersion:s.module.moduleVersion,descriptorSha256:s.module.descriptorSha256}}:{}),files:filesFor(s),by:request.by,complete:true,observedAt:new Date().toISOString()}));
 // Additional actions extend the previous verified receipt; they never erase prior imported dependencies.
 for(const receipt of imports){
  const old=previous.find(x=>x.assetId===receipt.assetId&&x.source?.packageVersion===request.packageVersion&&x.source?.sha256===receipt.source.sha256&&x.files?.find(f=>f.role==='primary')?.path===receipt.files.find(f=>f.role==='primary').path);
  if(!old)continue;
  for(const prior of old.files){
   if(receipt.files.some(f=>f.path===prior.path))continue;
   const target=file(project.rootPath,prior.path);
   if(!fs.existsSync(target)||sha(fs.readFileSync(target))!==prior.sha256||configHash(target)!==(prior.importConfigHash??null))fail('ASSET_IMPORT_DESTINATION_CONFLICT',{path:prior.path});
   if(packageResource(r,prior.sourceRef,index).sha256!==prior.sourceSha256)fail('ASSET_IMPORT_IDENTITY');
   receipt.files.push(prior);
  }
  // Preserve historical ordering so subset/repeat calls do not advance revision.
  receipt.files=[...old.files.map(f=>receipt.files.find(n=>n.path===f.path)),...receipt.files.filter(f=>!old.files.some(o=>o.path===f.path))];
 }
 // Repeated identical import keeps the original receipt timestamp (and avoids revision churn).
 for(let i=0;i<imports.length;i++){const old=previous.find(x=>x.assetId===imports[i].assetId&&x.source?.packageVersion===request.packageVersion&&x.source?.sha256===imports[i].source.sha256&&JSON.stringify(x.files)===JSON.stringify(imports[i].files));if(old)imports[i]=old;}
 signal?.throwIfAborted();
 saveJournal('METADATA_COMMIT');
 const committed=mergeAssetRecordsCore({...args,baseline,assets:[],imports,extendImports:true});
 let diagnosticWarning=null;try{saveJournal('COMPLETED');}catch{diagnosticWarning='素材与收据已经提交成功，但末次诊断状态未保存；请先核对工程，不要按失败重复写入。';}
 let coverBinding=null;if(selected.some(s=>!s.module)){try{coverBinding=await bindFirstMaterialCover({state:args.state,project,record:r,engine,firstSource:previous.find(i=>i.complete&&!i.module)?.source});}catch{coverBinding={status:'UNAVAILABLE',issue:'PROJECT_COVER_PREPARATION_FAILED'};}}
 const result={...(coverBinding?{coverBinding}:{}),...request,status:'completed',phase:'RESOURCE_READY',code:'ASSET_IMPORT_COMPLETED',message:'所选素材及依赖已独立导入工程，Godot加载验证通过；重新打开场景可使用。',retryable:false,complete:true,engineValidation:'PASS',record:{schemaVersion:'0.2.0',projectId:project.projectId,revision:committed.snapshot.revision,assets:[],imports},version:request.packageVersion,written,existing,files:[...resources.values()].map(v=>({sourceRef:v.sourceRef,ref:'res://'+v.path,sha256:v.outputHash})),assets:selected.map(s=>({id:identity(s.e),assetId:request.packageId+':'+identity(s.e),name:s.e.displayName||s.e.id,ref:'res://'+resources.get(s.ref).path,actions:s.clips.map(c=>({...c,frames:c.frames.map(f=>({...f,ref:'res://'+resources.get(resolveRef(f.ref)).path}))}))})),revision:committed.snapshot.revision,...(diagnosticWarning?{diagnosticWarning}:{}),sourceUnchanged:true,refreshRequired:true};
 if(!validateImportResult(result,{request}).ok)throw Error('ASSET_IMPORT_RESULT_INVALID');return result;
}
