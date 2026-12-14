import {mergeNativeSkillAliases} from './project-skills.mjs';
import {withAgentRules} from './agent-rules.mjs';
// Explicit per-project opt-in. Never invokes runtime.mjs start (all trusted projects).
import fs from 'node:fs';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {root,state,settings,bindings,locations} from './runtime.mjs';
import {programFile} from './paths.mjs';
import {recordDesktopProcess} from '../../apps/desktop/owned.mjs';
import {uiOrigin,apiOrigin,uiPort} from '../../apps/desktop/network.mjs';
const args=process.argv.slice(2),option=k=>args[args.indexOf(k)+1];
const id=args.includes('--project')?option('--project'):null;
if(!id)throw Error('Use node packages/hub/start.mjs --project <existing id> [--reload-native --native-process-record <owned record>]');
const p={...bindings.get(id)},l=locations(id),logs=path.join(l.dir,'hub');
if((!p.executorSessionId&&!args.includes('--initialize')&&!args.includes('--local-only'))||!fs.existsSync(path.join(l.dir,'opencode.json')))throw Error('HUB_EXISTING_RUNTIME_REQUIRED');
fs.mkdirSync(logs,{recursive:true});
const health=async url=>{try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)});return r.ok;}catch{return false;}};
const wait=async url=>{const end=Date.now()+30000;while(Date.now()<end){if(await health(url))return;await new Promise(r=>setTimeout(r,200));}throw Error('HUB_START_TIMEOUT');};
function launch(name,exe,argv,cwd,env={}){
  const out=fs.openSync(path.join(logs,name+'.out.log'),'a'),err=fs.openSync(path.join(logs,name+'.err.log'),'a');
  const child=spawn(exe,argv,{cwd,env:{...process.env,...env},detached:true,windowsHide:true,stdio:['ignore',out,err]});
  child.unref();fs.closeSync(out);fs.closeSync(err);
  fs.writeFileSync(path.join(logs,name+'.process.json'),JSON.stringify({pid:child.pid,exe,args:argv,cwd}));
  recordDesktopProcess(child.pid,exe,argv);return child.pid;
}
if(!await health(apiOrigin+'/health')){launch('server',settings.node,[fileURLToPath(new URL('./server.mjs',import.meta.url))],root);await wait(apiOrigin+'/health');}
if(!await health(uiOrigin+'/')){
  if(process.env.KOKORA_DESKTOP_OWNER)launch('frontend',settings.node,[programFile(root,'apps/desktop/static-server.mjs')],root);
  else launch('frontend',settings.node,[path.join(settings.frontendRoot,'node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','19300','--strictPort','--config',path.join(root,'apps/web/src/canvas-context/vite.config.mjs')],settings.frontendRoot);
  await wait(uiOrigin+'/');
}
if(args.includes('--local-only')){console.log(JSON.stringify({localReady:true,projectId:id}));process.exit(0);}
const nativeUrl='http://127.0.0.1:'+l.executorPort;
let online=await health(nativeUrl+'/global/health');
let reloadedHistory;
const pluginFile=path.join(l.dir,'hub-plugin-loaded.json');
const ownedRecord=path.join(logs,'opencode.process.json');
if(args.includes('--reload-native')){
  if(!online)throw Error('HUB_RELOAD_REQUIRES_LIVE_OWNED_RUNTIME');
  const status=await fetch(nativeUrl+'/session/status').then(r=>r.json());
  if(Object.values(status).some(s=>s.type!=='idle'))throw Error('ACTIVE_NATIVE_TASK');
  const file=args.includes('--native-process-record')?option('--native-process-record'):ownedRecord;
  const record=JSON.parse(fs.readFileSync(file,'utf8'));
  const observed=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(record.pid)}" | Select-Object ExecutablePath,CommandLine | ConvertTo-Json -Compress`],{encoding:'utf8',windowsHide:true}));
  if(record.exe!==settings.opencode||record.cwd!==p.rootPath||!record.args.includes(String(l.executorPort))||!observed.ExecutablePath||path.resolve(observed.ExecutablePath).toLowerCase()!==path.resolve(settings.opencode).toLowerCase()||!observed.CommandLine.includes('--port '+l.executorPort))throw Error('HUB_PROCESS_OWNER_MISMATCH');
  const history=await fetch(nativeUrl+'/session/'+p.executorSessionId+'/message').then(r=>r.json());
  reloadedHistory=history;
  fs.writeFileSync(path.join(logs,'pre-reload-history.json'),JSON.stringify(history));
  process.kill(record.pid,'SIGTERM');
  const end=Date.now()+10000;while(Date.now()<end){try{process.kill(record.pid,0);}catch{break;}await new Promise(r=>setTimeout(r,100));}
  if(await health(nativeUrl+'/global/health'))throw Error('HUB_OLD_PROCESS_STILL_LISTENING');
  online=false;
}
if(!online){
  // The old config is preserved. Provider/model/options and scoped permission rules are inherited unchanged.
  const seed=JSON.parse(fs.readFileSync(path.join(l.dir,'opencode.json'),'utf8'));
  const native=withAgentRules({...seed,permission:{...seed.permission,skill:mergeNativeSkillAliases(p.rootPath,seed.permission?.skill||{}),hub_assets:'allow',hub_reference:'allow',hub_godot_check:'allow',hub_game_screenshot:'allow'},plugin:[...(seed.plugin||[]),new URL('./permission.mjs',import.meta.url).href],mcp:{'infinite-canvas':seed.mcp?.['infinite-canvas']?{...seed.mcp['infinite-canvas'],command:[settings.node,path.join(settings.agentRoot,'dist/index.js'),'mcp']}:undefined}});
  if(!native.mcp['infinite-canvas'])throw Error('HUB_NATIVE_CANVAS_BRIDGE_REQUIRED');
  const configFile=path.join(logs,'opencode.json');fs.writeFileSync(configFile,JSON.stringify(native,null,2));
  launch('opencode',settings.opencode,['serve','--hostname','127.0.0.1','--port',String(l.executorPort)],p.rootPath,{OPENCODE_CONFIG:configFile,XDG_DATA_HOME:process.env.KOKORA_PREVIEW_NATIVE_AUTH_STORAGE||path.join(root,'work','native-opencode'),WORKBENCH_HUB_PROJECT_ID:id,OPENCODE_DISABLE_AUTOUPDATE:'true',OPENCODE_DISABLE_DEFAULT_PLUGINS:'true',OPENCODE_DISABLE_PROJECT_CONFIG:'true',WORKBENCH_TASK_DIR:l.dir,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'safe.directory',GIT_CONFIG_VALUE_0:p.rootPath});
  await wait(nativeUrl+'/global/health');
  const current=await fetch(nativeUrl+'/project/current?directory='+encodeURIComponent(p.rootPath)).then(r=>r.json());
  if(path.resolve(current.worktree)!==path.resolve(p.rootPath))throw Error('HUB_NATIVE_WORKTREE_MISMATCH');
}
if(!p.executorSessionId&&args.includes('--initialize')){
  const r=await fetch(nativeUrl+'/session?directory='+encodeURIComponent(p.rootPath),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:p.name})});
  if(!r.ok)throw Error('HUB_NATIVE_SESSION_CREATE_FAILED');bindings.session(id,(await r.json()).id);
  p.executorSessionId=bindings.get(id).executorSessionId;
  const f=path.join(l.dir,'agent-profile','.infinite-canvas','canvas-agent.json'),c=JSON.parse(fs.readFileSync(f,'utf8'));c.workspace.activeThreadId=p.executorSessionId;fs.writeFileSync(f,JSON.stringify(c,null,2));
}
if(!fs.existsSync(pluginFile))throw Error('HUB_PERMISSION_PLUGIN_NOT_LOADED; explicitly reload the owned idle native instance');
const loaded=JSON.parse(fs.readFileSync(pluginFile,'utf8'));
const owned=JSON.parse(fs.readFileSync(ownedRecord,'utf8'));
if(loaded.pid!==owned.pid)throw Error('HUB_PERMISSION_PLUGIN_OWNER_MISMATCH');
if(!await health('http://127.0.0.1:'+l.agentPort+'/config')){
  launch('agent',settings.node,['--experimental-loader',new URL('../executor-opencode/opencode/loader.mjs',import.meta.url).href,path.join(settings.agentRoot,'dist/index.js')],settings.agentRoot,{USERPROFILE:path.join(l.dir,'agent-profile'),PORT:String(l.agentPort),IC_AGENT_ROOT:settings.agentRoot,WORKBENCH_PROJECT_ID:id,WORKBENCH_OPENCODE_URL:nativeUrl,WORKBENCH_RUNTIME_MODE:'hub'});
  await wait('http://127.0.0.1:'+l.agentPort+'/config');
}
if(reloadedHistory){
  const now=await fetch(nativeUrl+'/session/'+p.executorSessionId+'/message').then(r=>r.json());
  if(JSON.stringify(now)!==JSON.stringify(reloadedHistory))throw Error('HUB_SESSION_HISTORY_CHANGED');
}
console.log(JSON.stringify({mode:'hub',projectId:id,url:'http://127.0.0.1:19351/hub/open/'+id,legacyCreatorStarted:false,oldProjectsStarted:0,modelCalls:0}));
