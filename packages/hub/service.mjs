import {projectCover} from './project-cover.mjs';
import {discoverMaterialSeries,loadMaterialSeries} from './material-series.mjs';
import {createMaterialIndex} from './material-index.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createPackages} from '../registry/service.mjs';
import {projectAssets,importedProjectAssets} from './assets/pool.mjs';
import {installedMaterials} from './materials.mjs';
import {engineAccess,assertProjectIdentity,godotExecutable,requiredEngineVersion} from './access.mjs';
import {promptResources} from './inspiration.mjs';
import {packageView} from './package-view.mjs';
import {loadPrefabMap} from './prefab-map.mjs';
import {scanProjectCached,decoratePrefabCard,foldStates} from './prefab-compat.mjs';
import {placeability} from './placeability.mjs';
import {readPurposes,customBlock,customPrefabOf} from './asset-purposes.mjs';
import {traySourceOf} from './tray-ui.mjs';
import {traySourceKey} from './build-tray-key.mjs';
const execute=promisify(execFile);
export function createHub({root,state,bindings,locations,executable=godotExecutable,run=execute,packageService,assets={projectAssets,importedProjectAssets},packageActivity}) {
  let detection;
  async function engine(){
    if(!detection)detection=(async()=>{try{
      if(!fs.existsSync(executable))throw Error('ENGINE_NOT_CONFIGURED');
      const {stdout}=await run(executable,['--version'],{windowsHide:true,timeout:10000});
      const version=stdout.trim().match(/^\d+\.\d+\.\d+/)?.[0];
      return {executable,version:version||null,status:version===requiredEngineVersion?'AVAILABLE':'INCOMPATIBLE',observedFrom:'actual executable --version'};
    }catch{return {executable,version:null,status:'UNAVAILABLE',observedFrom:'actual executable check'};}})();
    return detection;
  }
  const packages=packageService||createPackages({root,state,bindings,engine,activity:packageActivity});
  const materialIndex=createMaterialIndex({state,packages});
  async function authorize(action,body={}){
    let projectReady=false;
    if(body.projectId){const p=bindings.get(body.projectId);assertProjectIdentity(p,body);
      if(fs.realpathSync(p.rootPath)!==path.resolve(p.rootPath)||!fs.existsSync(path.join(p.rootPath,'project.godot')))throw Error('HUB_GODOT_PROJECT_REQUIRED');
      projectReady=true;
    }else if(!['CREATE_BLANK','CREATE_DEMO','IMPORT_PROJECT'].includes(action))throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
    const currentEngine=await engine();
    if(typeof packages.verify!=='function'||typeof packages.record!=='function'||typeof packages.summary!=='function')return engineAccess(action,{packages:await packages.list(),engine:currentEngine,packageKey:body.packageKey,projectReady});
    const metadata=await packages.list({metadataOnly:true});
    const logical=engineAccess(action,{packages:metadata,engine:currentEngine,packageKey:body.packageKey,projectReady});
    // These existing authorized-project actions never require an installed package.
    if(['CREATE_BLANK','IMPORT_PROJECT'].includes(action)||projectReady&&['OPEN_ENGINE','PLAY','MODIFY_PROJECT','VALIDATE_PROJECT','EXPORT'].includes(action))return logical;
    const preferred=body.projectId?bindings.get(body.projectId).enabledToolkits||[]:[];
    const candidates=metadata.filter(p=>p.packageType!=='asset_pack'&&p.installed&&(body.packageKey?p.key===body.packageKey:true)&&p.godotVersion===currentEngine.version&&(action!=='CREATE_DEMO'||p.creatable&&p.starter)).sort((a,b)=>Number(preferred.includes(b.key))-Number(preferred.includes(a.key)));
    let lastError;
    for(const candidate of candidates){try{const verified=await packages.verify(packages.record(candidate.packageId,candidate.version));return engineAccess(action,{packages:[packages.summary(verified)],engine:currentEngine,packageKey:body.packageKey,projectReady});}catch(e){lastError=e;if(body.packageKey)throw e;}}
    throw lastError||Error('HUB_TOOLKIT_REQUIRED');
  }
  async function snapshot(projectId,{basic=false}={}){
    bindings.reload();const projects=bindings.items.map(p=>({...p,godotProject:fs.existsSync(path.join(p.rootPath,'project.godot')),pathAvailable:fs.existsSync(p.rootPath),hubReady:fs.existsSync(path.join(locations(p.projectId).dir,'hub/opencode.process.json')),displayCover:projectCover(locations(p.projectId).dir)}));
    const project=projectId?{...bindings.get(projectId),displayCover:projectCover(locations(projectId).dir)}:null;
    const installed=(await packages.list({metadataOnly:basic})).map(p=>({...p,packageType:p.packageType||'toolkit',hub:p.packageType!=='asset_pack'&&typeof packages.record==='function'?packageView(packages,p):null})),env=basic?{status:'CHECKING',version:null}:await engine();
    materialIndex.warm(installed);
    const file=project?path.join(locations(projectId).dir,'result.json'):null;
    const receipt=file&&fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
    return {mode:'hub',project,projects,engine:env,pendingRemovals:await packages.pendingRemovals?.()||[],packages:installed.filter(p=>p.packageType==='toolkit'),materialPackages:installed.filter(p=>p.assets>0&&packages.record(p.packageId,p.version).manifest.assets.some(a=>!a.moduleDescriptorRef&&a.semanticType!=='GAME_MODULE')),materialSeries:discoverMaterialSeries(installed,packages),
      demos:installed.filter(p=>p.starter).map(p=>({packageKey:p.key,name:p.name,starter:p.starter,registered:true,creatable:p.creatable,godotVersion:p.godotVersion})),
      assets:basic?{installed:[],project:[],status:'ON_DEMAND'}:{installed:assets.packedAssets?assets.packedAssets():installedMaterials(packages,installed).map(a=>{const r=packages.record(a.source.packageId,a.source.version),index=JSON.parse(fs.readFileSync(path.join(r.folder,"integrity.json"),"utf8"));const e=r.manifest.assets.find(e=>e.id===a.source.assetKey)||r.manifest.assets.find(e=>index.files.find(f=>f.path===e.ref)?.sha256===a.sha256);return {...a,resourceId:e?.id};}),project:project?assets.projectAssets(project):[]},
      inspiration:basic?{items:[],warnings:[]}:promptResources(packages,installed),
      task:receipt?{status:receipt.status,turn:receipt.turn,sessionId:receipt.sessionId,changes:receipt.changes||[],error:receipt.error||null}:null,
      gaps:{sceneIndex:'READ_ONLY_PROJECT_FILES',engineScreenshots:'ON_DEMAND_ISOLATED_GODOT_CAPTURE',storyIndex:'SOURCE_CONNECTED_OR_DRAFT',projectCapabilityVerification:'NOT_IMPLEMENTED'},
      sources:{projects:bindings.file,packages:'installed manifest + integrity receipt',assets:'existing asset pool / project .kokora/assets.json',task:'existing result.json',engine:'actual executable --version'}};
  }
  // P4a: each card carries the server's placeability verdict (build tray) and, for official imports, the package's own name when the package is installed.
  function decorateMaterials(r,project=null){
    let scan=null;try{scan=project?.rootPath?scanProjectCached(project.rootPath):null;}catch{}
    const maps=new Map(),entryOf=(pid,ver,key)=>{const k=pid+'@'+ver;if(!maps.has(k)){let m=null;try{m=new Map(packages.record(pid,ver).manifest.assets.map(e=>[e.id,e]));}catch{}maps.set(k,m);}return maps.get(k)?.get(key);};
    // M4a: official prefab blocks. The block's own manifest card (a .tscn) is hidden when it replaces an original PNG card; that PNG card is shown as the block (same picture, placement = block).
    const prefabMaps=new Map(),prefabsOf=(pid,ver)=>{const k=pid+'@'+ver;if(!prefabMaps.has(k)){let m=[];try{m=loadPrefabMap(packages.record(pid,ver)).entries;}catch{}prefabMaps.set(k,m);}return prefabMaps.get(k);};
    const forInstalled=a=>{const e=a.source?.kind==='INSTALLED_PACK'?entryOf(a.source.packageId,a.source.version,a.source.assetKey):null;
      const decorated=e?decoratePrefabCard(a,e,prefabsOf(a.source.packageId,a.source.version),scan):null;if(decorated)return decorated;
      return {...a,placement:placeability(e?{...e,size:a.size}:a)};};
    // candidate.4: the pictures a block lists in stateAssets are shown under the block (foldedInto / states); the cards stay in the list, the AI catalogue never reads this
    const foldInstalled=list=>{
      const groups=new Map();for(const c of list){if(c.source?.kind!=='INSTALLED_PACK')continue;const k=c.source.packageId+'@'+c.source.version;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
      const swapped=new Map();
      for(const cs of groups.values()){
        const pid=cs[0].source.packageId,ver=cs[0].source.version,entries=prefabsOf(pid,ver);if(!entries.some(e=>e.states?.length))continue;
        const out=foldStates(cs,entries,c=>{const e=entryOf(pid,ver,c.source.assetKey);return e?(e.assetKey||e.id):c.source.assetKey;});
        out.forEach((c,i)=>{if(c!==cs[i])swapped.set(cs[i].assetId,c);});
      }
      return swapped.size?list.map(c=>swapped.get(c.assetId)||c):list;
    };
    const forProject=a=>{let card=a;if(a.source?.origin==='PACKAGE_IMPORT'){const e=entryOf(a.source.packageId,a.source.packageVersion,a.source.assetKey);card=e?{...a,displayName:e.displayName||e.name||a.displayName,semanticType:e.semanticType||a.semanticType}:{...a,sourceUnavailable:true};}return {...card,placement:placeability({...card,ref:card.sourceRef||card.ref})};};
    // asset purposes: the card's status (purpose.*), and once a real run verified the AI's scene, the card is a placeable custom block (never an official 'prefab')
    let registry=null;try{registry=project?.rootPath?readPurposes(project.rootPath):null;}catch{}
    const withPurpose=c=>{
      if(!registry||!c||c.hiddenByPrefab)return c;const src=traySourceOf(c);if(!src)return c;
      const key=traySourceKey(src),e=registry.entries[key];if(!e)return c;let cb={ok:false,state:'none'};try{cb=customBlock(project.rootPath,key);}catch{}
      const purpose={key,status:e.status,purpose:e.purpose,reason:e.reason||null,state:cb.ok?'done':cb.state,...(cb.ok?{summary:cb.block.summary}:{})};
      if(cb.ok&&!c.prefab){const prefab=customPrefabOf(key,cb.block,c.displayName);return {...c,purpose,custom:true,placement:placeability({...c,prefab})};}
      return {...c,purpose};
    };
    const purposed=list=>registry&&Object.keys(registry.entries).length?list.map(withPurpose):list;
    return {...r,...(Array.isArray(r.installed)?{installed:purposed(foldInstalled(r.installed.map(forInstalled)))}:{}),...(Array.isArray(r.project)?{project:purposed(r.project.map(forProject))}:{}),...(Array.isArray(r.displayCards)?{displayCards:r.displayCards.map(c=>({...c,asset:c.asset?withPurpose(forInstalled(c.asset)):c.asset}))}:{})};
  }
  async function materials(projectId,packageKey,seriesId){let project=null;try{project=projectId?bindings.get(projectId):null;}catch{}return decorateMaterials(await rawMaterials(projectId,packageKey,seriesId),project);}
  async function rawMaterials(projectId,packageKey,seriesId){
    if(seriesId&&packageKey)throw Error('不能同时请求系列与单个素材包。');
    if(seriesId)return loadMaterialSeries({seriesId,packages,index:materialIndex});
    if(packageKey){const all=await packages.list({metadataOnly:true}),p=all.find(p=>p.key===packageKey);if(!p)throw Error('HUB_TOOLKIT_REQUIRED');const indexed=await materialIndex.load(p),r=packages.record(p.packageId,p.version),integrity=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8'));const entries=r.manifest.assets||[],ids=new Set(entries.map(e=>e.id)),hashIds=new Map();for(const e of entries){const hash=integrity.files.find(f=>f.path===e.ref)?.sha256;if(hash&&!hashIds.has(hash))hashIds.set(hash,e.id);}const installed=indexed.assets.map(a=>({...a,resourceId:ids.has(a.source?.assetKey)?a.source.assetKey:hashIds.get(a.sha256)}));return {installed,project:[],index:{cacheHit:indexed.cacheHit,elapsedMs:indexed.elapsedMs}};}
    const p=bindings.get(projectId);return {installed:[],project:[...assets.projectAssets(p),...(assets.importedProjectAssets?.(p)||[])]};
  }
  return {snapshot,materials,materialIndexStatus:materialIndex.status,authorize,engine,packages};
}
