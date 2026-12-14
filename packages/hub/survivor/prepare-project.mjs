// Exact Basic.2 Toolkit creation profile. Never prepares an existing project.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {verifyConfig} from '../godot/config.mjs';
import {starterIdFor} from '../godot/starter.mjs';
import {packageKey,sceneRef,hash,survivorFacts} from './catalog.mjs';
import {packageHome} from '../../registry/service.mjs';
import {atomicJson} from '../../settings/ownership.mjs';
import {basicRevision} from "./revisions.mjs";
const execute = promisify(execFile);
const profile = {version:1,profileId:'kokora-scene-layout-r7@0.1.0',scenes:[sceneRef]};
const plugins = ['plugin.gd','plugin.cfg'];
const enabledBefore = 'enabled=PackedStringArray("res://addons/godot_mcp_bridge/plugin.cfg")';
const enabledAfter = 'enabled=PackedStringArray("res://addons/godot_mcp_bridge/plugin.cfg", "res://addons/kokora_scene_reload/plugin.cfg")';
const available = () => new Promise(resolve => {
  const socket=net.createConnection({host:'127.0.0.1',port:6008});
  const finish=value=>{socket.destroy();resolve(value);};
  socket.once('connect',()=>finish(false));socket.once('error',()=>finish(true));socket.setTimeout(1000,()=>finish(false));
});
export function basicProjectPreparation({root,state,getConfig=verifyConfig,run=execute,portAvailable=available}) {
  return async record => {
    const revision=basicRevision(record);
    if(!revision)return null;
    const packageKey=revision.key;
    const target=fs.realpathSync(record.rootPath);
    if(target!==record.rootPath || starterIdFor({rootPath:target})!==packageKey)
      throw Error('Starter 初始化目标身份无效');
    if(fs.existsSync(path.join(target,'.kokora','arena-draft.json')))
      throw Error('已有 Draft 不得重新初始化来源');
    const c=getConfig();
    if(!await portAvailable())throw Error('Godot Bridge 端口已占用；请先保存并关闭另一工程再重试创建');
    const version=(await run(c.consoleExecutable,['--version'],{windowsHide:true,timeout:10000})).stdout.trim();
    if(version!==c.expectedVersion)throw Error('Godot 版本与已锁 Toolkit 不一致');
    const source=fileURLToPath(new URL('../godot/scene-layout-editor/',import.meta.url));
    const dst=path.join(target,'addons','kokora_scene_reload');
    fs.mkdirSync(dst,{recursive:true});
    for(const name of plugins){
      const from=path.join(source,name),to=path.join(dst,name);
      if(fs.existsSync(to)&&hash(to)!==hash(from))throw Error('已有重载组件不同，禁止覆盖');
      if(!fs.existsSync(to))fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
    }
    const profileFile=path.join(target,'workbench-scene-layout.json');
    if(fs.existsSync(profileFile)&&JSON.stringify(JSON.parse(fs.readFileSync(profileFile)))!==JSON.stringify(profile))
      throw Error('已有场景 Profile 不同，禁止覆盖');
    if(!fs.existsSync(profileFile))atomicJson(profileFile,profile);
    const configFile=path.join(target,'project.godot'),before=fs.readFileSync(configFile,'utf8');
    if(!before.includes(enabledBefore)&&!before.includes(enabledAfter))throw Error('Starter 插件配置不符合已核验合同');
    if(before.includes(enabledBefore))fs.writeFileSync(configFile,before.replace(enabledBefore,enabledAfter));
    // Normal graphical import uses the locked engine; the known failing headless
    // initial import is not retried. It exits before project/session publication.
    const result=await run(c.executable,['--editor','--path',target,'--import','--quit'],{windowsHide:true,timeout:45000,maxBuffer:512*1024});
    fs.mkdirSync(path.join(state,'project-preparation'),{recursive:true});
    const log=path.join(state,'project-preparation',record.operationId+'.log');
    fs.writeFileSync(log,String(result.stdout||'')+'\n'+String(result.stderr||''));
    // This Windows shell-folder query diagnostic is not a project import error.
    // Preserve it in the original log; every other engine error remains blocking.
    const diagnostics=String(result.stdout||'')+String(result.stderr||'');
    const nativeWarning=/ERROR: Condition "res != \(\(HRESULT\)0x00000000\)" is true\. Returning: String\(\)\r?\n\s+at: get_system_dir \(platform\/windows\/os_windows\.cpp:2502\)/g;
    const warnings=diagnostics.match(nativeWarning)||[];
    if(/SCRIPT ERROR:|Parse Error:|ERROR:/.test(diagnostics.replace(nativeWarning,'')))
      throw Error('Godot 初始导入失败，请核对初始化日志；工程已保留');
    if(starterIdFor({rootPath:target})!==packageKey)throw Error('导入后 Starter 身份核验失败');
    const p={...record,enabledToolkits:record.toolkits};
    const facts=survivorFacts(p,path.join(packageHome(root),'kokora.survivor.classic.basic',revision.version));
    const receipt={profileId:'survivor-basic-first-apply@0.1.0',status:'PREPARED',projectId:record.projectId,rootPath:target,packageKey,
      engineVersion:version,sceneRef,reloadPluginHashes:Object.fromEntries(plugins.map(n=>[n,hash(path.join(dst,n))])),
      profileHash:hash(profileFile),projectGodotHash:hash(configFile),initialSourceFingerprint:facts.baseFingerprint,preparedAt:new Date().toISOString(),importLog:log,nativeEnvironmentWarnings:warnings.length};
    fs.mkdirSync(path.join(target,'.kokora'),{recursive:true});
    atomicJson(path.join(target,'.kokora','project-preparation.json'),receipt);
    return receipt;
  };
}
