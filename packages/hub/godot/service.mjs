import fs from "node:fs";
import path from "node:path";
import {execFile, spawn} from "node:child_process";
import {promisify} from "node:util";
import net from "node:net";
import {pathToFileURL, fileURLToPath} from "node:url";
import {config, verifyConfig, hash, toolkitId} from "./config.mjs";
import {engineBalance, verifySurvivor, validateParameter, matchesSurvivor, profile as survivorProfile} from "./survivor.mjs";

import {matchesStarter, starterFacts, validateScriptTarget, projectFile, starterIdFor, master, basic, basicRevisions, verifyStarter} from './starter.mjs';
import {presentationFacts,starterAsset} from './presentation.mjs';
import {hierarchyFacts} from './hierarchy-service.mjs';
import {worldRoute,worldAsset,worldCompatible,freezeWorld} from './world-service.mjs';
import {layoutAsset} from './scene-layout-service.mjs';
import {startTaskState} from './task-state.mjs';
const exec = promisify(execFile);
const same = (a,b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const origin = "http://127.0.0.1:19300";
let nativeClient, nativeTransport, connecting;
let writing = false, ownedPlay = null, openingUntil = 0;
export function isGodot(p) { return p.enabledToolkits?.includes(toolkitId); }
export function requireProject(p) {
  if (!isGodot(p) || (p.status || "ACTIVE") !== "ACTIVE") throw Error("Active Godot project required");
  if (!fs.existsSync(path.join(p.rootPath,"project.godot"))) throw Error("project.godot missing");
}
export function sceneFile(p, ref) {
  if (typeof ref !== "string" || !/^res:\/\/[^:]+\.tscn$/.test(ref) || ref.includes(".."))
    throw Error("Invalid scene reference");
  const file = path.resolve(p.rootPath,ref.slice(6));
  const rel = path.relative(fs.realpathSync(p.rootPath),fs.realpathSync(file));
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw Error("Scene outside project");
  return file;
}
async function client() {
  if (nativeClient) return nativeClient;
  if (!connecting) connecting = (async()=>{
    const c = verifyConfig();
    const sdk = path.join(c.mcpRoot,"node_modules","@modelcontextprotocol","sdk","dist","esm");
    const {Client} = await import(pathToFileURL(path.join(sdk,"client/index.js")));
    const {StdioClientTransport} = await import(pathToFileURL(path.join(sdk,"client/stdio.js")));
    nativeTransport = new StdioClientTransport({command:process.execPath,args:[path.join(c.mcpRoot,"build/index.js")],cwd:c.mcpRoot,env:{...process.env,GODOT_PATH:c.consoleExecutable},stderr:"ignore"});
    const instance = new Client({name:"workbench-godot-adapter",version:"0.1.0"});
    await instance.connect(nativeTransport);
    nativeClient = instance;
    return instance;
  })().catch(e=>{connecting=null;throw e;});
  return connecting;
}
export async function nativeTool(name,args={}) {
  const response = await (await client()).callTool({name,arguments:args});
  const text = (response.content||[]).filter(c=>c.type==="text").map(c=>c.text).join("\n");
  if (response.isError) throw Error(text);
  let value;
  try { value=JSON.parse(text); } catch { value={message:text}; }
  if (value.error) throw Error(typeof value.error==="string"?value.error:JSON.stringify(value.error));
  return value;
}
export async function editorStatus(p, required=false) {
  requireProject(p);
  const s = await nativeTool("godot_editor_status");
  if (!s.connected) {
    if (required) throw Error("请先在 Godot 中打开此项目");
    return {...s,projectMatched:false,observedFrom:"live_editor",observedAt:new Date().toISOString()};
  }
  if (!s.project_root || !same(s.project_root,p.rootPath)) throw Error("Godot 连接到了另一工程，禁止写入；请先保存并关闭另一工程");
  if (!Array.isArray(s.unsaved_scenes)) throw Error("Bridge 未提供未保存状态，禁止自动写入");
  return {...s,projectMatched:true,observedFrom:"live_editor",observedAt:new Date().toISOString()};
}
export async function readScene(p, ref) {
  requireProject(p);
  if(ref)sceneFile(p,ref);
  const c=config();
  const {stdout}=await exec(c.consoleExecutable,["--headless","--path",p.rootPath,"--script",fileURLToPath(new URL("./scene-read.gd",import.meta.url)),"--",ref||"@main"],{windowsHide:true,timeout:20000,maxBuffer:512*1024});
  const line=stdout.split(/\r?\n/).find(s=>s.startsWith("WORKBENCH_JSON:"));
  if (!line) throw Error("Godot did not return saved scene evidence");
  const data=JSON.parse(line.slice("WORKBENCH_JSON:".length));
  if (data.error || !same(data.projectRoot,p.rootPath)) throw Error(data.error||"Saved scene project mismatch");
  data.nodes=data.nodes.map(n=>({...n,nodePath:n.nodePath.replace(/^\.\//,"")}));
  const sharedData=matchesSurvivor(p)?await engineBalance(p):undefined;
  return {...data,sharedData,starter:starterFacts(p),projectId:p.projectId,sourceHash:hash(sceneFile(p,data.resourcePath)),observedAt:new Date().toISOString(),semanticRole:"场景/未分类"};
}
function cleanEditor(status,ref) {
  if (status.unsaved_scenes.length) throw Error("Godot 有未保存编辑；请先在编辑器保存或取消，再刷新工作台");
  if (ref && status.current_scene!==ref) throw Error("Godot 当前场景与选定场景不一致，请打开目标场景后刷新");
}
export function captureTask(p,context,dir,turn,expectedHash,{conversation=false}={}) {
  if (!isGodot(p)) return;
  if(conversation){
    // No engine/selection preflight for conditional conversation. The only
    // permitted Creator tool performs its own frozen-source/engine validation.
    startTaskState(path.join(dir,"godot-task.json"),{turn,sessionId:p.executorSessionId,projectId:p.projectId,targets:[],hierarchyScopes:[],mechanicHash:null,world:null},{expectedHash});
    return;
  }
  const targets=context.filter(n=>n.metadata?.godot).map(n=>({canvasNodeId:n.id,...n.metadata.godot}));
  for (const t of targets) {
    if (t.projectId!==p.projectId || !t.resourcePath) throw Error("Godot selection project mismatch");
    if (t.invalid || hash(sceneFile(p,t.resourcePath))!==t.sourceHash) throw Error("Godot 目标已变化，请先刷新并重新选择");
    if(t.scriptRef && (!matchesStarter(p)||hash(projectFile(p,t.scriptRef))!==t.scriptHash))throw Error('Starter script changed; refresh and reselect');
    if(t.referent && hash(projectFile(p,t.referent))!==t.referentHash)throw Error('Starter reference changed; refresh and reselect');
    if(t.balanceHash && hash(verifySurvivor(p))!==t.balanceHash)throw Error("Survivor 共享参数已变化，请刷新后重新选择");
  }
  const scopes=context.filter(n=>n.metadata?.hierarchyScope).map(n=>structuredClone(n.metadata.hierarchyScope));
  for(const scope of scopes)if(scope.profileHash&&hash(path.join(p.rootPath,'workbench-hierarchy.json'))!==scope.profileHash)throw Error('导航配置已变化，请刷新并重新选择');
  const world=freezeWorld(p,dir,context);
  const mechanicHash=matchesStarter(p)&&starterIdFor(p)===master.id+'@'+master.version?starterFacts(p).mechanic.hash:null;
  startTaskState(path.join(dir,"godot-task.json"),{turn,sessionId:p.executorSessionId,projectId:p.projectId,targets,hierarchyScopes:scopes,mechanicHash,world},{expectedHash});
}
export function operationFact(dir,turn) {
  const f=path.join(dir,"godot-operation.json");
  if(!fs.existsSync(f))return null;
  const fact=JSON.parse(fs.readFileSync(f,"utf8"));
  return fact.turn===turn ? fact : null;
}
export async function closeNative() {
  await nativeClient?.close();await nativeTransport?.close();
  nativeClient=null;nativeTransport=null;connecting=null;
}
export async function setAndSave(p, dir, args) {
  if (writing) throw Error("Godot operation already active");
  writing=true;
  const evidence={projectId:p.projectId,at:new Date().toISOString(),scene:args.sceneRef,nodePath:args.nodePath,property:args.property,phase:"checking"};
  try {
    requireProject(p);
    const task=JSON.parse(fs.readFileSync(path.join(dir,"godot-task.json"),"utf8"));
    evidence.turn=task.turn;
    const result=JSON.parse(fs.readFileSync(path.join(dir,"result.json"),"utf8"));
    if (task.cancelled || result.turn!==task.turn || task.projectId!==p.projectId || task.sessionId!==p.executorSessionId || result.status!=="running")
      throw Error("No active frozen Godot task");
    const target=task.targets.find(t=>t.resourcePath===args.sceneRef && t.nodePath===args.nodePath);
    if (!target) throw Error("Write target is not the frozen Canvas instance");
    const before=await readScene(p,args.sceneRef);
    if (before.inherited) throw Error("Inherited scenes are read-only in this toolkit");
    if (before.sourceHash!==args.sourceHash || before.sourceHash!==target.sourceHash) throw Error("目标文件已变化，请刷新后重新提交");
    if (!before.nodes.some(n=>n.nodePath===args.nodePath)) throw Error("NodePath 已失效，未写入");
    if (!["position","scale","rotation","text"].includes(args.property)) throw Error("R1 supports simple position/scale/rotation/text properties only");
    if (["position","scale"].includes(args.property) && (!Number.isFinite(args.value?.x)||!Number.isFinite(args.value?.y))) throw Error("Expected finite Vector2 x/y");
    if (args.property==="text" && (typeof args.value!=="string"||args.value.length>1000)) throw Error("Expected bounded text");
    if (args.property==="rotation" && !Number.isFinite(args.value)) throw Error("Expected finite rotation");
    cleanEditor(await editorStatus(p,true),args.sceneRef);
    const properties=await nativeTool("godot_get_node_properties",{node_path:args.nodePath});
    if(!properties.properties?.some(x=>x.name===args.property))throw Error("目标不具有此属性，未写入");
    const currentTask=JSON.parse(fs.readFileSync(path.join(dir,"godot-task.json"),"utf8"));
    if(currentTask.cancelled || currentTask.turn!==task.turn)throw Error("Task stopped before native write; no write dispatched");
    evidence.phase="native_write_dispatched";
    evidence.before=before.sourceHash;
    fs.writeFileSync(path.join(dir,"godot-operation.json"),JSON.stringify(evidence));
    const changed=await nativeTool("godot_set_property",{node_path:args.nodePath,property:args.property,value:args.value});
    if (!changed.success) throw Error("Native edit was not confirmed");
    // Do not retry: an unknown save result must be reconciled from editor/disk.
    const saved=await nativeTool("godot_save_scene");
    const after=await readScene(p,args.sceneRef);
    const persisted=after.nodes.find(n=>n.nodePath===args.nodePath)?.properties?.[args.property];
    const matches=["position","scale"].includes(args.property)
      ? persisted?.x===args.value.x && persisted?.y===args.value.y
      : persisted===args.value;
    if(!matches)throw Error("Godot 保存重读未确认目标值；保留实际状态，禁止自动重试");
    const live=await editorStatus(p,true);
    if (live.unsaved_scenes.length) throw Error("Editor still has unsaved changes after save");
    evidence.phase="saved_and_reread";
    evidence.after=after.sourceHash;
    return {changed,saved,savedScene:after,editor:live};
  } catch(e) {
    evidence.error=e.message;
    throw e;
  } finally {
    fs.writeFileSync(path.join(dir,"godot-operation.json"),JSON.stringify(evidence));
    writing=false;
  }
}
export async function openEditor(p,ref) {
  ref=ref||(await readScene(p)).resourcePath;
  requireProject(p);sceneFile(p,ref);
  const s=await editorStatus(p);
  if (s.connected) {
    cleanEditor(s);
    return nativeTool("godot_open_scene",{scene_path:ref});
  }
  const c=verifyConfig();
  if(Date.now()<openingUntil)throw Error("编辑器正在启动/重连，请等待后刷新，不重复启动");
  const occupied=await new Promise(resolve=>{
    const socket=net.connect({host:"127.0.0.1",port:6008});
    const finish=value=>{socket.destroy();resolve(value);};
    socket.once("connect",()=>finish(true));socket.once("error",()=>finish(false));socket.setTimeout(1000,()=>finish(false));
  });
  if(occupied)throw Error("Godot Bridge 端口已占用，等待连接并核验工程；未启动第二个编辑器");
  const version=(await exec(c.consoleExecutable,["--version"],{windowsHide:true,timeout:10000})).stdout.trim();
  const expected=JSON.parse(fs.readFileSync(new URL("./manifest.json",import.meta.url),"utf8")).engineVersion;
  if(version!==expected)throw Error("Godot executable version differs from verified toolkit version");
  openingUntil=Date.now()+45000;
  const q=s=>"'"+s.replaceAll("'","''")+"'";
  // The short helper detaches the interactive editor from Workbench's service tree.
  const command="Start-Process -FilePath "+q(c.executable)+" -ArgumentList @('--editor','--path',"+q('"'+p.rootPath+'"')+","+q(ref)+") -PassThru | Select-Object -ExpandProperty Id";
  const {stdout}=await exec("powershell.exe",["-NoProfile","-Command",command],{windowsHide:true,timeout:10000});
  return {launchedPid:Number(stdout.trim()),connection:"请等待编辑器就绪后刷新",observedFrom:"process_launch"};
}
export async function play(p,sceneRef) {
  if(sceneRef){sceneFile(p,sceneRef);cleanEditor(await editorStatus(p,true),sceneRef);}
  cleanEditor(await editorStatus(p,true));
  if (ownedPlay && ownedPlay!==p.projectId) throw Error("Another managed playtest is active");
  const s=await editorStatus(p,true);
  if (s.is_playing && !ownedPlay) throw Error("编辑器已有试玩；请在原入口停止，不能接管未知运行");
  const result=await nativeTool("godot_run_scene",{project_path:p.rootPath,...(sceneRef?{scene:sceneRef}:{})});
  ownedPlay=p.projectId;
  return {...result,verification:"进程/编辑器状态；请核对实际游戏画面"};
}
export async function stopPlay(p) {
  await editorStatus(p,true);
  if (ownedPlay!==p.projectId) throw Error("没有本工作台管理的此项目试玩");
  const result=await nativeTool("godot_stop_scene");
  ownedPlay=null;
  return result;
}
export async function capture(p,dir,source="game") {
  const status=await editorStatus(p,true);
  if(source==="game"&&!status.is_playing)throw Error("试玩未运行，未生成新截图");
  const response=await (await client()).callTool({name:source==="game"?"godot_take_game_screenshot":"godot_take_screenshot",arguments:{}});
  const image=response.content?.find(c=>c.type==="image"&&c.data);
  if(response.isError||!image)throw Error("当前 MCP 未返回可靠截图；保留上次图像，使用实际游戏窗口核验");
  const bytes=Buffer.from(image.data,"base64");
  if(bytes.length<24 || bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a" || bytes.readUInt32BE(16)<64 || bytes.readUInt32BE(20)<64)
    throw Error("当前 MCP 返回未渲染的小图，截图暂不可用；请核对实际游戏窗口");
  const filename=source==="game"?"godot-preview.png":"godot-editor.png";
  fs.writeFileSync(path.join(dir,filename),bytes);
  const evidence={projectId:p.projectId,scene:status.current_scene,source:source==="game"?"game_runtime":"live_editor",capturedAt:new Date().toISOString(),sourceHash:hash(sceneFile(p,status.current_scene)),filename};
  fs.writeFileSync(path.join(dir,filename+".json"),JSON.stringify(evidence));
  return evidence;
}
export async function route({req,res,parts,p,dir,json,body}) {
  requireProject(p);
  const action=parts[2];
  if(!["image","starter-asset","world-asset","scene-asset"].includes(action) && req.method!=="POST")throw Error("Godot operations require POST");
  if (req.method==="POST" && req.headers.origin!==origin) throw Error("Untrusted Godot origin");
  if(action==='world-asset'){if(!worldCompatible(p))throw Error('工程没有空间世界配置');res.setHeader('Content-Type','image/svg+xml');return res.end(worldAsset(new URL(req.url,'http://127.0.0.1').searchParams.get('id')));}
  if(action==='scene-asset'){const a=layoutAsset(p,new URL(req.url,'http://127.0.0.1').searchParams.get('id'),dir);res.setHeader('Content-Type',a.type);return res.end(fs.readFileSync(a.file));}
  if(action.startsWith('world-')||action.startsWith('scene-'))return json(await worldRoute({p,dir,action,body,readScene,editorStatus}));
  if(worldCompatible(p)&&['set-and-save','survivor-set','starter-script','survivor-dash'].includes(action))throw Error('本世界配置仅允许逻辑设计，不支持直接修改 Godot');
    if (action==="status") return json(await editorStatus(p));
    if (action==="hierarchy") return json(await hierarchyFacts(p,body.scope,readScene));
  if (action==="starter-presentation") return json(presentationFacts(p));
  if (action==="starter-asset" && req.method==="GET") {
    res.setHeader("Content-Type","image/png");
    res.setHeader("Cache-Control","private, max-age=60");
    return res.end(starterAsset(p,new URL(req.url,'http://127.0.0.1').searchParams.get('key')));
  }
  if(action==='starter-script')return json(await setStarterScript(p,dir,body));
  if(action==='survivor-dash')return json(await setSurvivorDash(p,dir,body));
  if(action==='basic-read')return json(await engineBasic(p));
  if(action==='basic-tank')return json(await setBasicTank(p,dir,body));
  if (action==="survivor-read") return json(await engineBalance(p));
  if (action==="survivor-set") return json(await setSurvivorParameter(p,dir,body));
  if (action==="read") {
    const data=await readScene(p,body.sceneRef);
    return json({...data,editor:await editorStatus(p)});
  }
  if (action==="open") return json(await openEditor(p,body.sceneRef));
  if (action==="play") return json(await play(p,body.sceneRef));
  if (action==="stop-play") return json(await stopPlay(p));
  if (action==="capture") return json(await capture(p,dir,body.source==="editor"?"editor":"game"));
  if (action==="image" && req.method==="GET") {
    res.setHeader("Content-Type","image/png");
    return res.end(fs.readFileSync(path.join(dir,"godot-preview.png")));
  }
  if (action==="set-and-save") return json(await setAndSave(p,dir,body));
  throw Error("Unknown Godot action");
}

async function setSurvivorParameter(p,dir,args) {
  if(writing)throw Error("Godot operation already active");
  writing=true;
  const evidence={projectId:p.projectId,phase:"checking",at:new Date().toISOString(),resource:survivorProfile.balanceRef};
  try {
    requireProject(p);
    const task=JSON.parse(fs.readFileSync(path.join(dir,"godot-task.json")));
    const result=JSON.parse(fs.readFileSync(path.join(dir,"result.json")));
    evidence.turn=task.turn;
    if(task.cancelled||result.status!=="running"||task.turn!==result.turn||task.sessionId!==p.executorSessionId||task.projectId!==p.projectId)throw Error("No active frozen Survivor task");
    const before=await engineBalance(p),[group,key]=(args.parameter||"").split(".");
    const nodePath=validateParameter(args.parameter,args.value,before.balance[group]?.[key]);
    const target=task.targets.find(t=>t.resourcePath===survivorProfile.sceneRef&&t.nodePath===nodePath);
    if(!target||target.invalid||target.balanceHash!==before.sourceHash||args.sourceHash!==before.sourceHash||hash(sceneFile(p,target.resourcePath))!==target.sourceHash)throw Error("Shared parameter target changed; refresh and reselect");
    const live=await editorStatus(p,true);cleanEditor(live,survivorProfile.sceneRef);
    if(live.is_playing)throw Error("Stop playtest before changing shared startup data");
    const current=JSON.parse(fs.readFileSync(path.join(dir,"godot-task.json")));
    if(current.cancelled||current.turn!==task.turn)throw Error("Stopped before write");
    evidence.phase="native_write_dispatched";evidence.before=before.sourceHash;
    fs.writeFileSync(path.join(dir,"godot-operation.json"),JSON.stringify(evidence));
    await engineBalance(p,["write",before.sourceHash,args.parameter,String(args.value)]);
    const after=await engineBalance(p); // Separate engine process, not the writer's cached data.
    const expected=structuredClone(before.balance);expected[group][key]=args.value;
    if(JSON.stringify(expected)!==JSON.stringify(after.balance))throw Error("Saved parameter differs from requested single-field edit; do not retry");
    evidence.phase="saved_and_reread";evidence.after=after.sourceHash;
    return {before,after,modifiedFile:survivorProfile.balanceRef,scope:"shared startup data; restart playtest to observe",editorSceneSaved:false};
  }catch(e){evidence.error=e.message;throw e;}
  finally{fs.writeFileSync(path.join(dir,"godot-operation.json"),JSON.stringify(evidence));writing=false;}
}
async function engineBasic(p,args=[]) {
  requireProject(p);verifyStarter(p);
  const selected=verifyStarter(p);
  if(!basicRevisions.some(x=>x.id===selected.id&&x.version===selected.version&&x.baseline===selected.baseline))throw Error('Exact installed Basic candidate required');
  projectFile(p,'res://config/enemies.json');
  const {stdout}=await exec(config().consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./basic-data.gd',import.meta.url)),'--',...args],{windowsHide:true,timeout:20000,maxBuffer:128*1024});
  const line=stdout.split(/\r?\n/).find(x=>x.startsWith('BASIC_DATA:'));
  if(!line)throw Error('Missing independent Basic data');
  const data=JSON.parse(line.slice(11));
  if(data.error||!same(data.projectRoot,p.rootPath))throw Error(data.error||'Basic root mismatch');
  return data;
}
export async function setBasicTank(p,dir,args) {
  if(writing)throw Error('Godot operation already active');
  writing=true;
  const evidence={projectId:p.projectId,phase:'checking',at:new Date().toISOString(),resource:'res://config/enemies.json'};
  try {
    requireProject(p);
    const task=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json'))),result=JSON.parse(fs.readFileSync(path.join(dir,'result.json')));
    evidence.turn=task.turn;
    if(task.cancelled||result.status!=='running'||task.turn!==result.turn||task.sessionId!==p.executorSessionId||task.projectId!==p.projectId)throw Error('No active frozen Basic task');
    const target=task.targets.find(t=>t.referent==='res://config/enemies.json'&&t.resourcePath==='res://scenes/main.tscn');
    if(!target||target.invalid)throw Error('Select the real Enemy definitions card');
    const before=await engineBasic(p);
    if(target.referentHash!==before.sourceHash||args.sourceHash!==before.sourceHash||hash(sceneFile(p,target.resourcePath))!==target.sourceHash)throw Error('Basic target changed; refresh and reselect');
    if(!Number.isFinite(args.value)||args.value<43.2||args.value>48)throw Error('Candidate only allows Tank speed 43.2 through 48');
    const live=await editorStatus(p,true);cleanEditor(live,target.resourcePath);
    if(live.is_playing)throw Error('Stop playtest before shared config changes');
    const current=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json')));
    if(current.cancelled||current.turn!==task.turn)throw Error('Stopped before write');
    evidence.phase='engine_write_dispatched';evidence.before=before.sourceHash;
    fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));
    await engineBasic(p,['write',before.sourceHash,String(args.value)]);
    const after=await engineBasic(p),expected=structuredClone(before.data);expected.tank.speed=args.value;
    if(JSON.stringify(expected)!==JSON.stringify(after.data))throw Error('Single-field reread mismatch; reconcile without retry');
    evidence.phase='saved_and_reread';evidence.after=after.sourceHash;
    return {before,after,modifiedFile:evidence.resource,scope:'Tank shared definition only; restart playtest to observe'};
  }catch(e){evidence.error=e.message;throw e;}
  finally{fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));writing=false;}
}

async function engineMechanic(p,args=[]) {
  const {stdout}=await exec(config().consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./mechanic-data.gd',import.meta.url)),'--',...args],{windowsHide:true,timeout:20000,maxBuffer:128*1024});
  const line=stdout.split(/\r?\n/).find(x=>x.startsWith('MECHANIC_DATA:'));
  if(!line)throw Error('Missing independent mechanic evidence');
  const data=JSON.parse(line.slice('MECHANIC_DATA:'.length));
  if(data.error||!same(data.projectRoot,p.rootPath))throw Error(data.error||'Mechanic project root mismatch');
  return data;
}

async function setSurvivorDash(p,dir,args) {
  if(writing)throw Error('Godot operation already active');
  writing=true;
  const evidence={projectId:p.projectId,phase:'checking',at:new Date().toISOString(),resource:master.mechanicConfig};
  try {
    requireProject(p);
    if(starterIdFor(p)!==master.id+'@'+master.version)throw Error('Installed Dash requires the exact Master working version');
    const task=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json')));
    const result=JSON.parse(fs.readFileSync(path.join(dir,'result.json')));
    evidence.turn=task.turn;
    if(task.cancelled||result.status!=='running'||task.turn!==result.turn||task.sessionId!==p.executorSessionId||task.projectId!==p.projectId)throw Error('No active frozen Starter task');
    const target=task.targets.find(t=>t.resourcePath==='res://scenes/main.tscn'&&t.nodePath==='Player');
    if(!target||target.invalid||target.scriptRef!=='res://scripts/player.gd')throw Error('Select the real Starter Player before enabling Dash');
    const scene=await readScene(p,target.resourcePath);
    if(scene.sourceHash!==target.sourceHash||scene.starter?.scriptHash!==target.scriptHash)throw Error('Player scene or script changed; refresh and reselect');
    const configFile=projectFile(p,master.mechanicConfig);
    const before=await engineMechanic(p);
    if(hash(configFile)!==args.sourceHash||task.mechanicHash!==args.sourceHash||before.sourceHash!==args.sourceHash)throw Error('Mechanic config changed; refresh and reselect');
    if(typeof args.enabled!=='boolean'||typeof before.data?.dash?.enabled!=='boolean')throw Error('Invalid bounded Dash change');
    const live=await editorStatus(p,true);cleanEditor(live,target.resourcePath);
    if(live.is_playing)throw Error('Stop playtest before changing the installed mechanic');
    const current=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json')));
    if(current.cancelled||current.turn!==task.turn)throw Error('Stopped before write');
    evidence.phase='engine_write_dispatched';evidence.before=before.sourceHash;
    fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));
    await engineMechanic(p,['write',before.sourceHash,String(args.enabled)]);
    const after=await engineMechanic(p);
    const expected=structuredClone(before.data);expected.dash.enabled=args.enabled;
    if(JSON.stringify(after.data)!==JSON.stringify(expected)||after.sourceHash!==hash(configFile))throw Error('Saved mechanic differs from requested one-field edit; reconcile before any retry');
    evidence.phase='saved_and_reread';evidence.after=after.sourceHash;
    return {before,after,modifiedFile:master.mechanicConfig,scope:'installed Dash switch only; restart graphical play to observe',editorSceneSaved:false};
  }catch(e){evidence.error=e.message;throw e;}
  finally{fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));writing=false;}
}

// R3 reuses native script.create_and_attach; the only writable script is frozen Player.
async function setStarterScript(p,dir,args) {
  if(writing)throw Error('Godot operation already active');
  writing=true;
  const evidence={projectId:p.projectId,phase:'checking',at:new Date().toISOString(),resource:args.scriptRef};
  try {
    requireProject(p);
    const task=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json')));
    const result=JSON.parse(fs.readFileSync(path.join(dir,'result.json')));
    evidence.turn=task.turn;
    if(task.cancelled||result.status!=='running'||task.turn!==result.turn||task.sessionId!==p.executorSessionId||task.projectId!==p.projectId)throw Error('No active frozen Starter task');
    const {target,file}=validateScriptTarget(p,task,args);
    if(hash(sceneFile(p,target.resourcePath))!==target.sourceHash)throw Error('Scene changed; refresh and reselect');
    const live=await editorStatus(p,true);cleanEditor(live,target.resourcePath);
    if(live.is_playing)throw Error('Stop playtest before script change');
    const open=await nativeTool('godot_get_open_scripts');
    if(open.scripts?.length)throw Error('Close script editor tabs after saving; native bridge cannot verify unsaved script buffers');
    const attached=await nativeTool('godot_get_script_for_node',{node_path:'Player'});
    if(attached.script_path!==args.scriptRef)throw Error('Live Player script differs');
    const current=JSON.parse(fs.readFileSync(path.join(dir,'godot-task.json')));
    if(current.cancelled||current.turn!==task.turn)throw Error('Stopped before write');
    validateScriptTarget(p,task,args);
    evidence.phase='native_write_dispatched';evidence.before=hash(file);
    fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));
    const write=await nativeTool('godot_create_script',{node_path:'Player',script_path:args.scriptRef,template:args.content});
    if(!write.success)throw Error('Native script write unconfirmed');
    const saved=await nativeTool('godot_save_scene');
    if(fs.readFileSync(file,'utf8')!==args.content)throw Error('Saved script bytes differ; no retry');
    const {stdout}=await exec(config().consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./script-read.gd',import.meta.url))],{windowsHide:true,timeout:20000,maxBuffer:128*1024});
    const line=stdout.split(/\r?\n/).find(x=>x.startsWith('STARTER_SCRIPT:'));
    const reread=line?JSON.parse(line.slice(15)):null;
    if(!reread?.valid||!same(reread.projectRoot,p.rootPath)||reread.sourceHash!==hash(file))throw Error('Saved bytes not validated by independent engine; reconcile before repair');
    evidence.phase='saved_and_reread';evidence.after=reread.sourceHash;
    return {write,saved,reread,scope:'shared Player script, graphical play remains separate',editor:await editorStatus(p,true)};
  }catch(e){evidence.error=e.message;throw e;}
  finally{fs.writeFileSync(path.join(dir,'godot-operation.json'),JSON.stringify(evidence));writing=false;}
}
