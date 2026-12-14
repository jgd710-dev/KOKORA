import {publicDisplayName} from "./display-name.mjs";
import {resourcePackageContent} from './module-description.mjs';
import {coreProfile} from './core-starter.mjs';
import {projectWork} from '../hub/project-work.mjs';
import {requestSignal} from '../hub/request-scope.mjs';
import {publicFailure} from '../hub/errors.mjs';
import architecture from '../diagnostics/trace.cjs';
// Thin GUI adapter around the existing reviewed CLI; manifests are the installation index.
import fs from "node:fs";
import {createUninstallSafety} from './uninstall-safety.mjs';
import {installationReferences} from './installation-references.mjs';
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {Transform,Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createReviewCatalog} from './review-catalog.mjs';
import {basicRevision} from "../hub/survivor/revisions.mjs";
import {reviewedDemo as builtinReviewedDemo,demoCopyMatchesAsync as builtinDemoCopyMatchesAsync,demoCopyMatches as builtinDemoCopyMatches} from './reviewed-demo.mjs';
import { starterIdFor } from "../hub/godot/starter.mjs";
import {contentFacts,verifiedPreview} from './content-facts.mjs';
import {basicStarterId,reviewedBasic} from '../hub/platformer/basic/identity.mjs';
import {packageId as platformerPackageId,packageKey as platformerPackageKey} from '../hub/platformer/basic/scope.mjs';
import {basicStarterId as mvStarterId,reviewedBasic as mvReview} from '../hub/metroidvania/basic/identity.mjs';
import {packageId as mvId,packageKey as mvKey} from '../hub/metroidvania/basic/content.mjs';
import {
  atomicJson,
  validateDirectory,
  readJson,
} from "../settings/ownership.mjs";
import {programFile} from '../hub/paths.mjs';
const pythonEnv=()=>({...process.env,PYTHONUTF8:"1",PYTHONIOENCODING:"utf-8"});
const execute = promisify(execFile),
  sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
export const packageHome = (root) =>
  path.join(root, "work/basic-package-r1/installed-packages");
const valid = (s) =>
  typeof s === "string" &&
  /^[a-zA-Z0-9_.-]{1,100}$/.test(s) &&
  ![".", ".."].includes(s);
const key = (m) => m.packageId + "@" + m.packageVersion;
export function classify(e) {
  if(e.name==='AbortError')return 'HUB_REQUEST_CANCELLED';
  if(/PACKAGE_CANCELLED/.test(String(e.stderr||e.message||'')))return "PACKAGE_CANCELLED";
  if(/Unicode(?:Decode|Encode)Error/.test(String(e.stderr||e.message||'')))return "PACKAGE_ENCODING_ERROR";
  if(e.killed||e.code==='ETIMEDOUT')return "PACKAGE_CHECK_TIMEOUT";
  if(e.code==='ENOENT')return "PACKAGE_VALIDATOR_UNAVAILABLE";
  if(e.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'||e.code==='ENOBUFS')return "PACKAGE_OUTPUT_LIMIT";
  const text = String(e.stderr || e.message || "");
  if (/Existing resource differs/.test(text)) return 'PACKAGE_LOCAL_CHANGES';
  if (/No space left|not enough (?:free )?(?:disk )?space|ENOSPC|\[Errno 28\]|WinError 112/i.test(text)) return "DISK_FULL";
  if (/permission|EACCES|EPERM/i.test(text)) return "INSTALL_UNWRITABLE";
  if (/Unsafe|Reserved|Forbidden runtime|outside|escape/i.test(text))
    return "PATH_ESCAPE";
  if (/symlink|Duplicate/i.test(text)) return "UNSAFE_LINK_OR_DUPLICATE";
  if (/limits exceeded/i.test(text)) return "SIZE_LIMIT";
  if (/BadZip|not a zip|CRC|integrity|Untrusted ZIP/i.test(text))
    return "ZIP_CORRUPT";
  if (/dependency|Missing Starter/i.test(text)) return "DEPENDENCY_MISSING";
  if (/Invalid constant: schemaVersion|Unsupported package schema/i.test(text))
    return "SCHEMA_UNSUPPORTED";
  if (/compatibility|Invalid version/i.test(text))
    return "VERSION_INCOMPATIBLE";
  if (/Existing target|EEXIST/i.test(text)) return "FILE_CONFLICT";
  if(/manifest|schema|Invalid (?:enum|version|constant|animation)|Missing animation|KeyError: ['"](?:manifest|integrity)\.json|JSONDecodeError/i.test(text))return "MANIFEST_INVALID";
  return "PACKAGE_OPERATION_FAILED";
}
export function createPackages({ root, state, bindings, engine, activity, reviewCatalog }) {
  if(reviewCatalog===undefined){
    const policy=JSON.parse(fs.readFileSync(new URL('./review-policy.json',import.meta.url),'utf8'));
    const client=JSON.parse(fs.readFileSync(new URL('../../apps/desktop/package.json',import.meta.url),'utf8'));
    reviewCatalog=createReviewCatalog({cacheFile:path.join(state,'toolkit-review-catalog.json'),publicKey:policy.publicKey,url:policy.url,clientVersion:client.version});
  }
  const reviewedDemo=r=>builtinReviewedDemo(r,reviewCatalog);
  const demoCopyMatches=(r,f)=>builtinDemoCopyMatches(r,f,reviewCatalog);
  const demoCopyMatchesAsync=(r,f)=>builtinDemoCopyMatchesAsync(r,f,reviewCatalog);
  const historyFile=path.join(state,'package-results.json');let historyWrite=Promise.resolve();
  const home = packageHome(root),
    inbox = path.join(state, "package-preflight"),
    pending = new Map(), completed = new Map();
  try{for(const [id,value] of JSON.parse(fs.readFileSync(historyFile,'utf8')))if(/^[a-f0-9-]{36}$/.test(id))completed.set(id,value);}catch{}
  const saveResults=()=>{const text=JSON.stringify([...completed].slice(-40));historyWrite=historyWrite.catch(()=>{}).then(async()=>{await fs.promises.mkdir(state,{recursive:true});await fs.promises.writeFile(historyFile+'.tmp',text);await fs.promises.rename(historyFile+'.tmp',historyFile);});return historyWrite;};
  function phase(item,name){architecture.event('package-phase',{phase:name,bytes:item.received||0});item.phase=name;item.timings??=[];const now=performance.now();if(item.phaseAt!=null)item.timings.push({phase:item.previousPhase,ms:now-item.phaseAt});item.previousPhase=name;item.phaseAt=now;}
  function progress(token){const item=pending.get(token)||completed.get(token);return item?{phase:item.cancelRequested?'CANCELLING':item.phase,received:item.received||0,timings:item.timings||[],metrics:item.metrics||[],cancelRequested:!!item.cancelRequested,...(item.failure?{failure:item.failure}:{})}: {phase:'WAITING'};}
  const metric=item=>value=>{item.metrics??=[];if(item.metrics.length<80)item.metrics.push(value);};
  function diagnostic(phase,data){try{fs.mkdirSync(state,{recursive:true});fs.appendFileSync(path.join(state,'package-operations.jsonl'),JSON.stringify({at:new Date().toISOString(),phase,...data})+'\n');}catch{}}

  const cli = programFile(root, "tools/qa/basic-package.py");
  async function run(action, ...args) {return runPhases(action,args);}
  async function runPhases(action,args,onPhase=()=>{},cancelFile=null,onMetric=()=>{}) {
    const began=performance.now();architecture.event('python-send',{operation:'package.'+action});
    try {
      const task=execute("python", ["-X","utf8",cli, action, ...args], {
            env:{...pythonEnv(),KOKORA_PACKAGE_NODE:process.execPath,...(cancelFile?{KOKORA_PACKAGE_CANCEL_FILE:cancelFile}:{})},
            cwd: programFile(root,'.'),
            windowsHide: true,
            signal:requestSignal(),
            timeout: 120000,
            maxBuffer: 2 * 1024 * 1024,
          });
      architecture.event('package-child-created',{operation:'package.'+action,childPid:task.child?.pid});
      let pendingText='';task.child?.stderr?.on('data',chunk=>{pendingText+=String(chunk);if(pendingText.length>8192)pendingText=pendingText.slice(-8192);let at;while((at=pendingText.indexOf('\n'))>=0){const line=pendingText.slice(0,at).trim();pendingText=pendingText.slice(at+1);const m=/^KOKORA_PACKAGE_PHASE ([A-Z_]+)$/.exec(line);if(m)onPhase(m[1]);else if(line.startsWith('KOKORA_PACKAGE_METRIC ')){try{const value=JSON.parse(line.slice(22));architecture.event('package-file-work',{operation:'package.'+action,phase:value.phase,bytes:(value.hashBytes||0)+(value.zipExpandedBytes||0),files:(value.hashFiles||0)+(value.zipEntryReads||0),durationMs:value.ms});onMetric(value)}catch{}}}});
      const value=JSON.parse((await task).stdout);architecture.event('python-complete',{operation:'package.'+action,durationMs:performance.now()-began});return value;
    } catch (e) {
      throw Object.assign(Error(classify(e)),{cause:e,phase:'PACKAGE_'+action.toUpperCase()});
    }
  }
  const target = (m) => {
    if (!valid(m.packageId) || !valid(m.packageVersion))
      throw Error("MANIFEST_INVALID");
    return path.join(home, m.packageId, m.packageVersion);
  };
  function record(id, version) {
    if (!valid(id) || !valid(version)) throw Error("MANIFEST_INVALID");
    const folder = target({ packageId: id, packageVersion: version });
    if (fs.realpathSync(folder) !== folder) throw Error("PATH_ESCAPE");
    const receipt = readJson(path.join(folder, ".kokora-install.json")),
      manifest = readJson(path.join(folder, "manifest.json"));
    if (receipt.packageId !== id || receipt.version !== version)
      throw Error("INSTALL_IDENTITY_INVALID");
    return { folder, manifest, receipt };
  }
  async function verifyMetadata(r){
    const bytes=await fs.promises.readFile(path.join(r.folder,'integrity.json'));
    if(sha(bytes)!==r.receipt.integrityHash)throw Error('PACKAGE_CHANGED');
    const entry=JSON.parse(bytes).files.find(f=>f.path==='manifest.json');
    if(!entry||sha(await fs.promises.readFile(path.join(r.folder,'manifest.json')))!==entry.sha256)throw Error('PACKAGE_CHANGED');
    return r;
  }
  async function verify(r) {
    const indexBytes = await fs.promises.readFile(path.join(r.folder, "integrity.json"));
    if (sha(indexBytes) !== r.receipt.integrityHash)
      throw Error("PACKAGE_CHANGED");
    // Same checked Python implementation and request cancellation as before;
    // reuse its normal CLI path so phase metrics are observable as well.
    let manifest;try{manifest=await run('verify',r.folder);}catch(e){if(e.message==='ZIP_CORRUPT')e.message='PACKAGE_CHANGED';throw e;}
    if(key(manifest)!==key(r.manifest))throw Error('PACKAGE_CHANGED');
    return r;
  }
  async function creationRecord(r){
    if(!coreProfile(r)?.kind)return r;
    const dependencies=[];for(const d of r.manifest.requires){if(d.version.startsWith('>='))throw Error('DEMO_EXACT_DEPENDENCY_REQUIRED');let dep;try{dep=record(d.packageId,d.version);}catch{throw Error('DEPENDENCY_MISSING');}await verify(dep);if(dep.manifest.requires?.length)throw Error('DEMO_NESTED_DEPENDENCY_UNSUPPORTED');dependencies.push(dep);}
    return {...r,creationDependencies:dependencies};
  }
  function summaryUnchecked(r) {
    const m = r.manifest;
    if(m.schemaVersion==='0.2.0'&&['toolkit','demo'].includes(m.packageType)){
      const index=readJson(path.join(r.folder,'integrity.json')),checked=builtinReviewedDemo(r,reviewCatalog);
      return {key:key(m),packageType:m.packageType,packageId:m.packageId,version:m.packageVersion,name:publicDisplayName(m.displayName),gameType:m.gameType||'platformer',installed:true,candidate:true,godotVersion:m.godotVersion,starter:m.starter?.root||'.',creatable:!!checked,defaultInitialization:'starter',capabilities:(m.capabilities||[]).map(c=>c.id),skills:(m.skills||[]).length,assets:m.assets.length,projects:bindings.items.filter(p=>p.enabledToolkits?.includes(key(m))),sourceIdentity:r.receipt.zipHash,preview:m.thumbnails?.length?'/packages/preview/'+encodeURIComponent(m.packageId)+'/'+encodeURIComponent(m.packageVersion):null,content:{bytes:index.files.reduce((n,f)=>n+f.bytes,0),files:index.files.length,visuals:m.packageType==='demo'?'按明确依赖自动装配的完整示例。':'少量协调素材构成的可玩起始场景；AI可继续扩展。'},limitations:['本地候选，未发布；安装完整性与商业再分发许可分别验证。'],developer:{schema:m.schemaVersion,starter:m.starter,zipHash:r.receipt.zipHash}};
    }
    if(m.packageType==='asset_pack'){
      const index=readJson(path.join(r.folder,'integrity.json'));
      return {key:key(m),packageType:'asset_pack',packageId:m.packageId,version:m.packageVersion,name:publicDisplayName(m.displayName),
        installed:true,creatable:false,starter:null,godotVersion:null,capabilities:[],skills:0,assets:m.assets.length,projects:[],
        candidate:m.releaseStatus!=='READY_FOR_RELEASE',sourceIdentity:r.receipt.zipHash,
        content:{bytes:index.files.reduce((n,f)=>n+f.bytes,0),files:index.files.length,visuals:'独立素材包 · 原图与实际动画序列，只读浏览。',previewLabel:'素材包原始封面'},
        preview:'/packages/preview/'+encodeURIComponent(m.packageId)+'/'+encodeURIComponent(m.packageVersion),
        licensesText:fs.readFileSync(path.join(r.folder,m.licenses[0].ref),'utf8'),
        limitations:['素材身份不提供玩法或引擎权限。','安装验证文件完整性；不等于素材已用于游戏或商业许可通过。']};
    }
    if(m.packageId===mvId){
      let creatable=false;try{creatable=r.receipt.zipHash===mvReview()?.zipHash&&mvStarterId({rootPath:path.join(r.folder,m.starter)})===mvKey;}catch{}
      const c=readJson(path.join(r.folder,m.starter,'content.json')),index=readJson(path.join(r.folder,'integrity.json'));
      return {key:key(m),packageId:m.packageId,version:m.packageVersion,name:publicDisplayName(m.displayName),gameType:m.gameType,edition:m.edition,candidate:true,capabilities:m.capabilities.map(c=>c.id),skills:m.skills.length,assets:m.assets.length,godotVersion:m.godotVersion,starter:m.starter,
       content:{bytes:index.files.reduce((n,f)=>n+f.bytes,0),files:index.files.length,aiCandidateFiles:m.assets.length,visuals:'GTC 哥特边境；八房间、八种玩家动作与中性遗物候选。',release:'仅本地 Candidate 验收；公开再分发 HOLD。',audio:'未加入新音频。',aiExample:'在当前房间增加小平台与一次性奖励，不动入口、检查点或连接；先预览、采纳，再应用。',windows:'原生地图、二段跳、滑行、检查点与单槽存档。EXE+PCK 独立运行。',previewLabel:'真实 Godot 八房间候选截图'},roomCount:Object.keys(c.rooms).length,enemyTypes:1,weaponCount:0,hud:true,licensesText:fs.readFileSync(path.join(r.folder,m.licenses[0].ref),'utf8'),preview:'/packages/preview/'+encodeURIComponent(m.packageId)+'/'+encodeURIComponent(m.packageVersion),installed:true,creatable,projects:bindings.items.filter(p=>p.enabledToolkits?.includes(key(m))).map(p=>({projectId:p.projectId,name:p.name})),sourceIdentity:r.receipt.zipHash,
       developer:{schema:m.schemaVersion,manifest:path.join(r.folder,'manifest.json'),starter:m.starter,zipHash:r.receipt.zipHash},limitations:['本地候选，公开再分发 HOLD','无抓钩、冲刺、攀墙、背包、Boss 或任务系统','物理手柄、纵向视差与最终动画精修未验收']};
    }
    if(m.packageId===platformerPackageId){
      let creatable=false;try{creatable=r.receipt.zipHash===reviewedBasic()?.zipHash&&basicStarterId({rootPath:path.join(r.folder,m.starter)})===platformerPackageKey;}catch{}
      const assets=readJson(path.join(r.folder,'provenance/assets.json')),index=readJson(path.join(r.folder,'integrity.json'));
      return {key:key(m),packageId:m.packageId,version:m.packageVersion,name:publicDisplayName(m.displayName),gameType:m.gameType,edition:m.edition,candidate:true,capabilities:m.capabilities.map(c=>c.id),skills:m.skills.length,assets:m.assets.length,godotVersion:m.godotVersion,starter:m.starter,
        content:{bytes:index.files.reduce((n,f)=>n+f.bytes,0),files:index.files.length,aiCandidateFiles:assets.length,visuals:'GTC古堡主视觉；14张已审核派生候选。Player四状态Pose，不是完整跑步动画。',release:'仅获本地 Candidate 安装、试玩、导出验收授权。公开再分发 HOLD，未取得正式发行许可。',audio:'本候选未加入新音频。',aiExample:'选择当前关卡，在空处添加一个平台；预览后明确采纳，再应用到游戏。',windows:'三关依次完成后可重新开始。Windows EXE+PCK独立运行；Key、会话不进入游戏。',previewLabel:'本轮三关候选 · 真实Godot画面'},
        enemyTypes:1,weaponCount:0,hud:true,licensesText:fs.readFileSync(path.join(r.folder,m.licenses[0].ref),'utf8'),preview:'/packages/preview/'+encodeURIComponent(m.packageId)+'/'+encodeURIComponent(m.packageVersion),installed:true,creatable,projects:bindings.items.filter(p=>p.enabledToolkits?.includes(key(m))).map(p=>({projectId:p.projectId,name:p.name})),sourceIdentity:r.receipt.zipHash,
        developer:{schema:m.schemaVersion,manifest:path.join(r.folder,'manifest.json'),starter:m.starter,zipHash:r.receipt.zipHash},limitations:['仅本地候选，不可公开再分发','三关Basic；不含冲刺、双跳、攻击、背包、任务或多Room网络','物理手柄设备尚未验收']};
    }
    // Other standard packages keep their own metadata and engine acceptance.
    if(m.gameType!=='survivor'||reviewedDemo(r)){
      const index=readJson(path.join(r.folder,'integrity.json'));
      const demo=reviewedDemo(r);
      return {key:key(m),packageId:m.packageId,version:m.packageVersion,name:publicDisplayName(m.displayName),gameType:m.gameType,edition:m.edition,
        candidate:m.releaseStatus!=='READY_FOR_RELEASE',capabilities:m.capabilities.map(c=>c.id),skills:m.skills.length,assets:m.assets.length,
        godotVersion:m.godotVersion,starter:m.starter,installed:true,creatable:!!demo,
        content:{bytes:index.files.reduce((n,f)=>n+f.bytes,0),files:index.files.length,
          visuals:'工具包内容来自随包清单；安装不表示当前工程已接入其玩法。',
          release:'许可与发布边界以包内文件为准。',previewLabel:'随包示例画面 · 来源见包内记录'},
        licensesText:fs.readFileSync(path.join(r.folder,m.licenses[0].ref),'utf8'),
        preview:m.thumbnails?.[0]?'/packages/preview/'+encodeURIComponent(m.packageId)+'/'+encodeURIComponent(m.packageVersion):null,
        projects:bindings.items.filter(p=>p.enabledToolkits?.includes(key(m))).map(p=>({projectId:p.projectId,name:p.name})),
        sourceIdentity:r.receipt.zipHash,
        developer:{schema:m.schemaVersion,manifest:path.join(r.folder,'manifest.json'),starter:m.starter,zipHash:r.receipt.zipHash},
        limitations:['安装仅登记包内容，不自动接入当前工程。',demo?'已核验 Demo 可复制创建和隔离试玩；未提供独立基础框架。':'Demo尚未进入现有精确版本创建与试玩审核列表。','Skill随新工程接入；不自动修改旧工程。']};
    }
    let creatable = false;
    try {
      creatable =
        r.receipt.zipHash === basicRevision({packageKey:key(m)})?.zipHash &&
        starterIdFor({ rootPath: path.join(r.folder, m.starter) }) === key(m);
    } catch {}
    const enemies = readJson(
      path.join(r.folder, m.starter, "config/enemies.json"),
    );
    const weapons = readJson(
      path.join(r.folder, m.starter, "config/weapons.json"),
    );
    const refs = bindings.items
      .filter((p) => (p.enabledToolkits || []).includes(key(m)))
      .map((p) => ({ projectId: p.projectId, name: p.name }));
    const preview = m.thumbnails?.[0]?.ref;
    return {
      key: key(m),
      packageId: m.packageId,
      version: m.packageVersion,
      name: m.displayName,
      gameType: m.gameType,
      edition: m.edition,
      candidate: m.releaseStatus !== "READY_FOR_RELEASE",
      capabilities: m.capabilities.map((c) => c.id),
      skills: m.skills.length,
      assets: m.assets.length,
      godotVersion: m.godotVersion,
      content: contentFacts(root,r.folder,m),
      starter: m.starter,
      enemyTypes: Object.values(enemies).filter((e) => !e.is_boss).length,
      weaponCount: Object.keys(weapons).length,
      hud: fs.existsSync(path.join(r.folder, m.starter, "scripts/hud.gd")),
      licensesText: fs.readFileSync(
        path.join(r.folder, m.licenses[0].ref),
        "utf8",
      ),
      preview: preview
        ? "/packages/preview/" +
          encodeURIComponent(m.packageId) +
          "/" +
          encodeURIComponent(m.packageVersion)
        : null,
      installed: true,
      creatable,
      projects: refs,
      sourceIdentity: r.receipt.zipHash,
      developer: {
        schema: m.schemaVersion,
        manifest: path.join(r.folder, "manifest.json"),
        starter: m.starter,
        zipHash: r.receipt.zipHash,
      },
      limitations: [
        "不含冲刺、背包、任务、技能树、多阶段Boss、持久战役存档",
        m.packageVersion==='0.1.0-candidate.3'?"免费随包体验；动画、整机性能、陌生用户与干净Windows验收仍延期":"候选版，尚未通过正式发行审查",
      ],
    };
  }
  function summary(r) {
    const base=summaryUnchecked(r),value=coreProfile(r)?{...base,limitations:(base.limitations||[]).filter(s=>!s.includes('未提供独立基础框架')),defaultInitialization:'core',initializationModes:[{id:'core',name:'可玩起始场景'}]}:base,verdict=reviewCatalog?.lookup(r.manifest.packageId,r.manifest.packageVersion);
    if(verdict&&verdict.status!=='approved')return {...value,creatable:false,limitations:[...(value.limitations||[]),'官方审核不可用：'+verdict.status]};
    return value;
  }
  async function list({metadataOnly=false,packageKey}={}) {
    bindings.reload();
    const checks = [];
    if (fs.existsSync(home))
      for (const id of fs.readdirSync(home)) {
        if (!valid(id)) continue;
        for (const version of fs.readdirSync(path.join(home, id))) {
          if(packageKey&&id+'@'+version!==packageKey)continue;
          try {
            const r = record(id, version);
            
            if(metadataOnly){
              const bytes=fs.readFileSync(path.join(r.folder,'integrity.json'));
              if(sha(bytes)!==r.receipt.integrityHash)throw Error('PACKAGE_CHANGED');
              const manifestEntry=JSON.parse(bytes).files.find(f=>f.path==='manifest.json');
              if(!manifestEntry||sha(fs.readFileSync(path.join(r.folder,'manifest.json')))!==manifestEntry.sha256)throw Error('PACKAGE_CHANGED');
              checks.push(Promise.resolve({...summary(r),integrityStatus:'CHECKED_ON_USE'}));
            }else checks.push(verify(r).then(()=>({...summary(r),integrityStatus:'VERIFIED'})).catch(()=>null));
          } catch {}
        }
      }
    return (await Promise.all(checks)).filter(Boolean);
  }
  async function recoverAbandonedPreflight(){
    for(const entry of await fs.promises.readdir(inbox,{withFileTypes:true}).catch(()=>[])){
      if(!entry.isDirectory()||entry.isSymbolicLink()||!/^[a-f0-9-]{36}$/.test(entry.name))continue;
      const folder=path.join(inbox,entry.name),file=path.join(folder,'.kokora-preflight.json');
      try{
        if((await fs.promises.stat(file)).size>4096)continue;const owner=JSON.parse(await fs.promises.readFile(file,'utf8'));
        if(owner.schema!==1||owner.token!==entry.name||!Number.isInteger(owner.pid)||owner.pid<1||await fs.promises.realpath(folder)!==folder)continue;
        try{process.kill(owner.pid,0);continue;}catch(error){if(error.code!=='ESRCH')continue;}
        const childFile=path.join(folder,'.kokora-stage-process.json');
        try{const child=JSON.parse(await fs.promises.readFile(childFile,'utf8'));if(Number.isInteger(child.pid)&&child.pid>0){try{process.kill(child.pid,0);continue;}catch(error){if(error.code!=='ESRCH')continue;}}}catch(error){if(error.code!=='ENOENT')continue;}
        const entries=await fs.promises.readdir(folder,{withFileTypes:true});
        if(entries.some(x=>!['.kokora-preflight.json','.kokora-stage-process.json','package.zip','package.zip.cancel-requested'].includes(x.name)&&!x.name.startsWith('basic-install-')))continue;
        await fs.promises.rm(folder,{recursive:true,force:true});
        if(!completed.has(entry.name))completed.set(entry.name,{phase:'FAILED',failure:publicFailure(Error('HUB_TASK_INTERRUPTED'),'package.preflight'),timings:[]});
        while(completed.size>40)completed.delete(completed.keys().next().value);await saveResults();
        diagnostic('preflight.abandoned-cleaned',{token:entry.name,code:'HUB_TASK_INTERRUPTED'});
      }catch(error){diagnostic('preflight.abandoned-preserved',{token:entry.name,code:error.code||'STAGING_IDENTITY_INVALID'});}
    }
  }
  const abandonedCleanup=recoverAbandonedPreflight();
  async function cleanup(token,force=false) {
    const item=pending.get(token);if(!item){const previous=completed.get(token);if(previous)return {cancelled:previous.phase==='CANCELLED',completed:true,phase:previous.phase,message:previous.phase==='INSTALLED'?'安装已经完成，不会将已完成任务标记为取消。':'任务已结束，请核对最终状态。'};if(/^[a-f0-9-]{36}$/.test(token)){completed.set(token,{phase:'CANCELLED',timings:[]});while(completed.size>40)completed.delete(completed.keys().next().value);await saveResults();}return {cancelled:true};}
    if(item.running&&!force){if(item.committing)return {cancelling:false,committing:true,message:'安装正在安全提交登记，本次不再取消；请查询最终状态。'};item.cancelRequested=true;await fs.promises.writeFile(item.archive+'.cancel-requested','cancel',{flag:'wx'}).catch(error=>{if(!['EEXIST','ENOENT'].includes(error.code))diagnostic('cancel.signal-unavailable',{token,code:error.code});});return {cancelling:true,message:'正在完成当前校验并清理本次安装，已有安装不会删除。'};}
    if(!force)phase(item,'CANCELLED');
    const folder=path.dirname(item.archive);if(path.dirname(folder)!==inbox)throw Error("STAGING_IDENTITY_INVALID");
    await fs.promises.rm(folder,{recursive:true,force:true});pending.delete(token);
    completed.set(token,{phase:item.phase,timings:item.timings,metrics:item.metrics,failure:item.failure});while(completed.size>40)completed.delete(completed.keys().next().value);await saveResults();
    return {cancelled:true};
  }
  async function preflight(input,{operationId}={}) {
    await abandonedCleanup;
    // Same 512 MiB resource safety envelope as the ZIP validator, plus real disk availability.
    const limit=512*1024*1024,declared=Buffer.isBuffer(input)?input.length:Number(input.headers?.['content-length'])||0;
    if(declared>limit)throw Error('SIZE_LIMIT');
    fs.mkdirSync(inbox, { recursive: true });
    const disk=fs.statfsSync(inbox),available=disk.bavail*disk.bsize;
    if(declared&&available<declared*2)throw Error('DISK_FULL');
    const token = operationId||crypto.randomUUID(),
      folder = path.join(inbox, token);
    if(!/^[a-f0-9-]{36}$/.test(token)||pending.has(token))throw Error("OPERATION_CONFLICT");
    if(completed.get(token)?.phase==='CANCELLED')throw Error('PACKAGE_CANCELLED');
    fs.mkdirSync(folder);
    const archive = path.join(folder, "package.zip");
    pending.set(token, { archive,running:true });
    const operation=pending.get(token);phase(operation,"RECEIVING");
    try {
    await fs.promises.writeFile(path.join(folder,'.kokora-preflight.json'),JSON.stringify({schema:1,token,pid:process.pid}),{flag:'wx'});
      let received=0;const hash=crypto.createHash('sha256');
      const meter=new Transform({transform(chunk,encoding,callback){received+=chunk.length;operation.received=received;if(operation.cancelRequested)return callback(Error('PACKAGE_CANCELLED'));if(received>limit)return callback(Error('SIZE_LIMIT'));if(received>available/2)return callback(Error('DISK_FULL'));hash.update(chunk);callback(null,chunk);}});
      await pipeline(Buffer.isBuffer(input)?Readable.from([input]):input,meter,fs.createWriteStream(archive,{flags:'wx'}));
      if(declared&&received!==declared)throw Error('UPLOAD_INCOMPLETE');
      const zipHash=hash.digest('hex');diagnostic('received',{token,zipHash,bytes:received});Object.assign(pending.get(token),{zipHash});
      if(operation.cancelRequested)throw Error("PACKAGE_CANCELLED");
      const manifest = await runPhases("validate",[archive,zipHash],name=>phase(operation,name),archive+'.cancel-requested',metric(operation));
      if(operation.cancelRequested)throw Error("PACKAGE_CANCELLED");
      phase(operation,"OFFICIAL_REVIEW");
      if(reviewCatalog)await reviewCatalog.refresh();
      if(operation.cancelRequested)throw Error("PACKAGE_CANCELLED");
      target(manifest);diagnostic('validated',{token,zipHash,packageId:manifest.packageId,version:manifest.packageVersion,assets:manifest.assets?.length});
      const index = await execute(
        "python",
        [
          "-X","utf8","-c",
          "import sys,zipfile,json,hashlib;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps({'files':len(z.infolist()),'bytes':sum(x.file_size for x in z.infolist()),'refs':[x.filename for x in z.infolist()],'integrityHash':hashlib.sha256(z.read('integrity.json')).hexdigest(),'descriptors':{a['moduleDescriptorRef']:z.read(a['moduleDescriptorRef']).decode('utf-8') for a in json.loads(z.read('manifest.json')).get('assets',[]) if a.get('moduleDescriptorRef')},'verifiedFiles':json.loads(z.read('integrity.json'))['files'] if any(a.get('moduleDescriptorRef') for a in json.loads(z.read('manifest.json')).get('assets',[])) else []}))",
          archive,
        ],
        { windowsHide: true, timeout:120000, env:pythonEnv() },
      );
      const {descriptors,verifiedFiles,...size} = JSON.parse(index.stdout);
      const resourceContent = manifest.packageType==='asset_pack'?resourcePackageContent(manifest,descriptors,verifiedFiles):null;
      if (
        fs.statfsSync(inbox).bavail * fs.statfsSync(inbox).bsize <
        size.bytes * 2
      )
        throw Error("DISK_FULL");
      const engineState=await engine();
      if(operation.cancelRequested)throw Error('PACKAGE_CANCELLED');
      Object.assign(pending.get(token), { manifest, size,running:false });
      phase(operation,"PREFLIGHT_READY");
      return {
        token,
        zipHash,
        manifest,
        size,
        engine: engineState,
        ...(resourceContent?{resourceContent}:{}),
        permissions:
          "不执行安装脚本。后续打开Godot可能加载包内编辑器插件；创建本身不运行Godot或模型。",
        authenticity: "完整性校验不等于发行认证",
        installed: fs.existsSync(target(manifest)),
      };
    } catch (e) {
      if(operation.cancelRequested)e=Error('PACKAGE_CANCELLED');else if(input.destroyed&&e.code==='ECONNRESET')e=Error('UPLOAD_INTERRUPTED');e.phase??=operation.phase;operation.failure=publicFailure(e,'package.preflight',architecture.current());diagnostic('preflight.failed',{token,code:e.message});phase(operation,e.message==='PACKAGE_CANCELLED'?'CANCELLED':'FAILED');await cleanup(token,true);
      throw e;
    }
  }
  // A receipt-sized journal records only this operation's ownership. It never grants review rights.
  const recoveryHome=path.join(state,'package-install-recovery');
  const recoveryFile=m=>path.join(recoveryHome,sha(Buffer.from(key(m)))+'.json');
  async function receiptWrite(dest,journal){
    const file=path.join(dest,'.kokora-install.json'),temp=path.join(dest,journal.receiptTemporary);
    if(!/^\.kokora-install\.[a-f0-9-]{36}\.tmp$/.test(journal.receiptTemporary))throw Error('INSTALL_IDENTITY_INVALID');
    await fs.promises.writeFile(temp,JSON.stringify({packageId:journal.packageId,version:journal.version,zipHash:journal.zipHash,integrityHash:journal.integrityHash,installedAt:new Date().toISOString()},null,2),{flag:'wx'});
    fs.renameSync(temp,file);
  }
  async function recoverReceipt(m,item,dest){
    const f=recoveryFile(m);if(!fs.existsSync(f))throw Error('PACKAGE_INSTALL_INCOMPLETE');
    const j=readJson(f);
    if(j.schemaVersion!==1||j.destination!==dest||j.packageId!==m.packageId||j.version!==m.packageVersion||j.zipHash!==item.zipHash||j.integrityHash!==item.size.integrityHash||fs.realpathSync(dest)!==dest)throw Error('PACKAGE_INSTALL_RECOVERY_MISMATCH');
    if(sha(await fs.promises.readFile(path.join(dest,'integrity.json')))!==j.integrityHash)throw Error('PACKAGE_CHANGED');
    const checked=await runPhases('verify',[dest],name=>phase(item,name),item.archive+'.cancel-requested');
    if(checked.packageId!==m.packageId||checked.packageVersion!==m.packageVersion)throw Error('INSTALL_IDENTITY_INVALID');
    if(!/^\.kokora-install\.[a-f0-9-]{36}\.tmp$/.test(j.receiptTemporary))throw Error('INSTALL_IDENTITY_INVALID');
    const oldTemp=path.join(dest,j.receiptTemporary);
    if(fs.existsSync(oldTemp)){
      const stat=await fs.promises.lstat(oldTemp);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>16384)throw Error('PACKAGE_INSTALL_RECOVERY_MISMATCH');
      // Preserve interrupted metadata outside the install, rather than deleting an unknown file.
      await fs.promises.rename(oldTemp,path.join(recoveryHome,crypto.randomUUID()+'.receipt-interrupted.json'));
    }
    j.receiptTemporary='.kokora-install.'+crypto.randomUUID()+'.tmp';atomicJson(f,j);
    await receiptWrite(dest,j);diagnostic('install.receipt-recovered',{packageId:m.packageId,version:m.packageVersion,zipHash:item.zipHash});
  }

  async function install(token) {
    const item = pending.get(token);
    if (!item?.manifest) throw Error("PREFLIGHT_EXPIRED");
    const m = item.manifest,
      dest = target(m);
    let owned = false;item.running=true;phase(item,"INSTALL_CHECK");
    diagnostic('install.started',{token,packageId:m.packageId,version:m.packageVersion,zipHash:item.zipHash});
    try {
      if (fs.existsSync(dest)) {
        if(!fs.existsSync(path.join(dest,'.kokora-install.json')))await recoverReceipt(m,item,dest);
        let r=record(m.packageId,m.packageVersion);
        if(r.receipt.zipHash!==item.zipHash)throw Error('FILE_CONFLICT');
        try{r=await verify(r);}catch(e){
          if(e.message!=='PACKAGE_CHANGED')throw e;
          if(item.cancelRequested)throw Error('PACKAGE_CANCELLED');
          await runPhases('repair-missing',[item.archive,item.zipHash,dest],name=>phase(item,name),item.archive+'.cancel-requested',metric(item));
          r=await verify(record(m.packageId,m.packageVersion));
        }
        if(item.cancelRequested)throw Error("PACKAGE_CANCELLED");await fs.promises.unlink(recoveryFile(m)).catch(e=>{if(e.code!=='ENOENT')throw e;});phase(item,"INSTALLED");return summary(r);
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (fs.realpathSync(path.dirname(dest)) !== path.dirname(dest))
        throw Error("PATH_ESCAPE");
      validateDirectory(path.dirname(dest));
      if(item.cancelRequested)throw Error("PACKAGE_CANCELLED");
      fs.mkdirSync(recoveryHome,{recursive:true});
      const journal={schemaVersion:1,packageId:m.packageId,version:m.packageVersion,zipHash:item.zipHash,integrityHash:item.size.integrityHash,destination:dest,receiptTemporary:'.kokora-install.'+crypto.randomUUID()+'.tmp',phase:'INSTALLING'};
      atomicJson(recoveryFile(m),journal);
      await runPhases("install",[item.archive,item.zipHash,dest,path.dirname(item.archive)],name=>phase(item,name),item.archive+'.cancel-requested',metric(item));
      owned = true;
      if(item.cancelRequested)throw Error('PACKAGE_CANCELLED');item.committing=true;phase(item,"REGISTRATION");
      await receiptWrite(dest,journal);
      phase(item,"FINAL_VERIFY");
      const r = await verify(record(m.packageId, m.packageVersion));
      await fs.promises.unlink(recoveryFile(m));phase(item,"INSTALLED");
      diagnostic('install.completed',{token,packageId:m.packageId,version:m.packageVersion,zipHash:item.zipHash});return summary(r);
    } catch (e) {
      Object.assign(e,{phase:item.phase,packageId:m.packageId,packageVersion:m.packageVersion});item.failure=publicFailure(e,'package.install',architecture.current());
      diagnostic('install.failed',{token,code:e.message,packageId:m.packageId,version:m.packageVersion});
      phase(item,e.message==='PACKAGE_CANCELLED'?'CANCELLED':'FAILED');
      if (
        owned &&
        fs.existsSync(dest) &&
        path.dirname(dest) === path.join(home, m.packageId)
      )
        await fs.promises.rm(dest, { recursive: true });
      throw e;
    } finally {
      item.running=false;await cleanup(token,true);
    }
  }

  const uninstallSafety=createUninstallSafety({home,state,bindings,record,verifyMetadata,verify,activity});
  async function uninstallInfo(id,version){return uninstallSafety.inspect(id,version);}
  async function detach(id,version,projectId){
    const r=await verifyMetadata(record(id,version)),p=bindings.get(projectId),key=id+'@'+version;
    if(!(p.enabledToolkits||[]).includes(key))throw Error('PACKAGE_BINDING_CHANGED');
    if(activity)await activity(p);else throw Error('HUB_TASK_STATE_UNKNOWN');
    const refs=await installationReferences(p,r.folder);if(refs.length)throw Error('PACKAGE_IN_USE：工程《'+p.name+'》仍直接引用 '+refs.join('、')+'，未解除绑定。');
    // Existing locked metadata writer; no game file, copied Skill or archive is deleted.
    const latest=bindings.get(projectId);if(latest.rootPath!==p.rootPath||latest.canvasId!==p.canvasId||latest.executorSessionId!==p.executorSessionId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
    bindings.mutate(projectId,{enabledToolkits:latest.enabledToolkits.filter(k=>k!==key)});
    diagnostic('binding.detached',{packageId:id,version,projectId});return {detached:true,projectId,gamesPreserved:true};
  }

  async function uninstall(id,version,request){return uninstallSafety.remove(id,version,request);}
  return {
    uninstall,
    uninstallInfo,detach,
    pendingRemovals:uninstallSafety.pendingRemovals,
    list,
    preflight,
    progress,
    install,
    cancel: cleanup,
    record,
    verify,
    verifyMetadata,
    defaultInitialization:key=>{const at=key?.lastIndexOf('@');try{return at>0&&coreProfile(record(key.slice(0,at),key.slice(at+1)))?'core':'starter';}catch{return 'starter';}},
    createCore:async(r,target,projectId)=>{if(!reviewedDemo(r))throw Error('PACKAGE_NOT_REVIEWED');return projectWork('core-create',{record:await creationRecord(r),source:r.folder,target,projectId});},
    coreCopyMatches:async(r,target,projectId)=>projectWork('core-check',{record:await creationRecord(r),source:r.folder,target,projectId}),
    summary,
    demoCopyMatches,
    demoCopyMatchesAsync,
    run,
    home,
    async detail(id, version) {
      return summary(await verify(record(id, version)));
    },
    preview(id, version) {
      const r = record(id, version),
        ref = r.manifest.thumbnails?.[0]?.ref;
      const captured=verifiedPreview(root,r.folder,r.manifest);
      if(captured)return captured.file;
      const f = path.resolve(r.folder, ref || "");
      if (
        !ref ||
        !f.startsWith(r.folder + path.sep) ||
        fs.realpathSync(f) !== f
      )
        throw Error("PREVIEW_UNAVAILABLE");
      return f;
    },
  };
}
