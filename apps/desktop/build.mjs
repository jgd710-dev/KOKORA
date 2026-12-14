import {nativeStyleSources} from '../../packages/hub/frontend-style-sources.mjs';
// Build only into a dedicated stage. No existing workspace/data/host is moved.
import {patchAgentChatMessage} from '../../packages/hub/stream-throttle-patch.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';import {execFileSync} from 'node:child_process';
const here=fileURLToPath(new URL('.',import.meta.url)),base=path.resolve(here,'../..');
const config=JSON.parse(fs.readFileSync(path.join(base,'packages/hub/runtime.local.json'),'utf8'));
const inputs=JSON.parse(fs.readFileSync(process.env.KOKORA_DESKTOP_BUILD_INPUTS||path.join(here,'build-inputs.json'),'utf8'));
const tracked=new Set(execFileSync('git',['-C',base,'ls-files','-z'],{encoding:'utf8'}).split('\0'));
for(const key of ['stage','frontend','installer'])if(!path.resolve(base,inputs[key]).startsWith(path.join(base,'outputs_Test-Current')+path.sep))throw Error('QA_BUILD_PATH_OUTSIDE_TEST_ROOT');
const stage=path.join(base,inputs.stage);fs.mkdirSync(stage,{recursive:true});
const copy=(a,b)=>{fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(a,b);};
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// RC builds may reuse verified immutable runtime files; rebuild only the web
// bundle without copying another source/dependency/runtime tree.
if(!process.argv.includes('--frontend-only')){
const walk=(source,destination)=>{fs.mkdirSync(destination,{recursive:true});for(const e of fs.readdirSync(source,{withFileTypes:true})){if(['node_modules','.git','dist','tests','test','spikes','assets'].includes(e.name)&&source.endsWith('desktop')||['node_modules','.git','dist','tests','test','spikes'].includes(e.name))continue;if(/local-review.*\.json|\.(test|spec)\.|runtime\.local\.json|\.env|credentials|providers\.json|\.sqlite|\.db|\.log|\.tmp|\.bak/.test(e.name))continue;const from=path.join(source,e.name),to=path.join(destination,e.name);if(e.isSymbolicLink())throw Error('BUILD_SOURCE_LINK');if(e.isDirectory())walk(from,to);else if(tracked.has(path.relative(base,from).replaceAll(path.sep,"/"))&&/\.(mjs|cjs|jsx|css|json|md|html|ps1|py|gd|tscn|tres|ts|txt|svg)$/.test(e.name))copy(from,to);}};
walk(path.join(base,'integrations'),path.join(stage,'integrations'));
// the walk above copies text sources only; the feedback dialog's QR image is the one binary the Hub serves (hub-source route)
// P1-B1 reuses the frozen pure-data contract validator; no duplicate runtime rules.
copy(path.join(base,'tools/packages/validate-manifest.mjs'),path.join(stage,'tools/packages/validate-manifest.mjs'));
copy(path.join(base,'tools/qa/basic-package.py'),path.join(stage,'tools/qa/basic-package.py'));
for(const name of ['package-manifest.schema.json','asset-pack-manifest.schema.json'])copy(path.join(base,'docs/game-packages',name),path.join(stage,'docs/game-packages',name));
for(const name of ['design-resources.json','resources']){const from=path.join(base,'resources/hub-design',name),to=path.join(stage,'resources/hub-design',name);fs.cpSync(from,to,{recursive:true});}
fs.cpSync(path.join(base,'resources/godot-export'),path.join(stage,'resources/godot-export'),{recursive:true});
// Standalone Windows editor: never copy editor_data, portable settings or caches.
const engine=JSON.parse(fs.readFileSync(path.join(base,'packages/hub/godot/runtime.local.json'),'utf8'));
if(sha(engine.executable)!=='ab1824f85bfd8e0e4128182c000c4003a3e042245b2967848d089b2a04b22424')throw Error('GODOT_EDITOR_PIN_MISMATCH');
for(const file of [engine.executable,engine.consoleExecutable])copy(file,path.join(stage,'runtime/godot',path.basename(file)));
copy(path.join(base,'resources/godot-export/GODOT-LICENSE.txt'),path.join(stage,'runtime/godot/LICENSE.txt'));
copy(path.join(here,'godot-COPYRIGHT.txt'),path.join(stage,'runtime/godot/COPYRIGHT.txt'));
const sdkSource=path.join(base,'outputs_Test-Current/Downloads/opencode-plugin-sdk-1.18.32'),sdkManifest=JSON.parse(fs.readFileSync(path.join(here,'opencode-plugin-files.json'),'utf8'));
if(sha(path.join(sdkSource,'package-lock.json'))!==sha(path.join(here,'opencode-plugin-lock.json')))throw Error('OFFLINE_SDK_LOCK_CHANGED');
for(const item of sdkManifest.files){const from=path.join(sdkSource,item.path);if(fs.lstatSync(from).isSymbolicLink()||fs.statSync(from).size!==item.bytes||sha(from)!==item.sha256)throw Error('OFFLINE_SDK_FILE_CHANGED '+item.path);copy(from,path.join(stage,'runtime/opencode-plugin-sdk',item.path));}
copy(path.join(here,'opencode-plugin-files.json'),path.join(stage,'runtime/opencode-plugin-sdk/files.json'));
const agent=path.join(stage,'apps/web/canvas-agent');fs.mkdirSync(agent,{recursive:true});
for(const name of ['dist','package.json','agent-instructions.md'])fs.cpSync(path.join(config.agentRoot,name),path.join(agent,name),{recursive:true});
const license=path.join(config.agentRoot,'../LICENSE');copy(license,path.join(agent,'LICENSE'));
const lock=JSON.parse(fs.readFileSync(path.join(config.agentRoot,'package-lock.json'),'utf8'));
// Existing exact installed production dependencies; no re-resolution or upgrade.
for(const [name,entry]of Object.entries(lock.packages)){if(!name||entry.dev||entry.optional)continue;const from=path.join(config.agentRoot,name);if(!fs.existsSync(from))throw Error('PINNED_AGENT_DEPENDENCY_MISSING '+name);fs.cpSync(from,path.join(agent,name),{recursive:true,dereference:true,filter:f=>!f.endsWith('.cache')&&!/(?:^|[\\/])(test|tests|spec|__tests__)(?:[\\/]|$)|\.(test|spec)\./.test(f)});}
copy(config.node,path.join(stage,'runtime/node/node.exe'));if(sha(config.node)!=='5c976096e04e5c2c1f091938926234cc9fbebfe9787ddd149351b3b0ecc707b5')throw Error('NODE_PIN_MISMATCH');
copy(path.join(base,'work/p5-desktop/downloads/NODE-LICENSE.txt'),path.join(stage,'runtime/node/LICENSE.txt'));
copy(config.opencode,path.join(stage,'runtime/opencode/opencode.exe'));if(sha(config.opencode)!=='cf664aa1da32b788f9b2699b84a9bb9be30b7e025693b90f9b85829d5fe4e252')throw Error('OPENCODE_PIN_MISMATCH');
for(const [name,pin]of [['python','4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3'],['git','da35e72aa21c005a5a0d298cfbae110bc1609a815730ea0dde84b01a1b3cd3be']]){
 const zip=path.join(base,'work/p5-desktop/downloads',name+'.zip');if(sha(zip)!==pin)throw Error('DISTRIBUTION_HASH_MISMATCH');
 const target=path.join(stage,'runtime',name);fs.mkdirSync(target,{recursive:true});execFileSync('powershell.exe',['-NoProfile','-Command',"Expand-Archive -LiteralPath '"+zip.replaceAll("'","''")+"' -DestinationPath '"+target.replaceAll("'","''")+"' -Force"],{windowsHide:true});
}
// Portable Python is stdlib-only; no pip, user packages or machine Python used.
const metadata={hostCommit:'dab19adc0847e32e39b7fc8ff90cb392561fb826',canvasAgent:'0.6.0',opencode:'1.18.32',node:'24.20.0',python:'3.12.10',git:'2.56.0.2',electron:'44.7.0',files:{}};
for(const f of ['runtime/node/node.exe','runtime/opencode/opencode.exe','apps/web/canvas-agent/dist/index.js','runtime/python/python.exe','runtime/git/cmd/git.exe','packages/hub/delivery/windows-process.py','packages/hub/delivery/windows-process.cjs'])metadata.files[f]=sha(path.join(stage,f));
metadata.godot='4.7.2';for(const f of ['Godot_v4.7.2-stable_win64.exe','Godot_v4.7.2-stable_win64_console.exe','LICENSE.txt','COPYRIGHT.txt'])metadata.files['runtime/godot/'+f]=sha(path.join(stage,'runtime/godot',f));
metadata.files['runtime/opencode-plugin-sdk/files.json']=sha(path.join(stage,'runtime/opencode-plugin-sdk/files.json'));
fs.writeFileSync(path.join(stage,'runtime-lock.json'),JSON.stringify(metadata,null,2));
}
if(!process.argv.includes('--runtime-only')){
const {build,loadConfigFromFile,mergeConfig}=await import(pathToFileURL(path.join(config.frontendRoot,'node_modules/vite/dist/node/index.js')));
const native=await loadConfigFromFile({command:'build',mode:'production'},path.join(config.frontendRoot,'vite.config.ts'));
const frontend=path.join(base,inputs.frontend);fs.mkdirSync(frontend,{recursive:true});
const input=path.join(frontend,'index.html');
fs.writeFileSync(input,'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KOKORA</title></head><body><div id="root"></div><script type="module" src="/@fs/'+path.join(here,'renderer.mjs').replaceAll('\\','/')+'"></script></body></html>');
const shared=['react','react-dom','react-router-dom','antd','streamdown'];
await build(mergeConfig(native.config,{configFile:false,root:frontend,publicDir:false,plugins:[{
  // The desktop entry lives outside the ignored pinned host. Explicit sources
  // keep its native Composer utilities and click-through placeholder in the CSS.
  name:'desktop-native-styles',enforce:'pre',transform(code,id){
    if(path.resolve(id.split('?')[0])!==path.join(config.frontendRoot,'src/styles/globals.css'))return;
    return nativeStyleSources(code,{frontendRoot:config.frontendRoot,applicationRoot:base});
  }
},{
  // Render-performance patch of the pinned web app's chat message (long streamed replies re-rendered quadratically): see packages/hub/stream-throttle-patch.mjs.
  // The pinned sources on disk are not edited; a changed upstream (missing anchor) fails this build.
  name:'stream-throttle',enforce:'pre',transform(code,id){
    if(!id.split('?')[0].replaceAll(String.fromCharCode(92),'/').endsWith('/src/components/agent/agent-chat-message.tsx'))return;
    return patchAgentChatMessage(code,path.join(base,'apps/web/src/hub').replaceAll(String.fromCharCode(92),'/'));
  }
},{name:"desktop-origin",enforce:"pre",transform(code,id){if(!id.replaceAll("\\","/").includes("/apps/web/src/hub/"))return;return code.replaceAll("http://127.0.0.1:19351","/desktop-api");}}],css:{postcss:config.frontendRoot},resolve:{alias:[{find:'/src',replacement:path.join(config.frontendRoot,'src')},...shared.map(name=>({find:new RegExp('^'+name+'(?=/|$)'),replacement:path.join(config.frontendRoot,'node_modules',name)}))],dedupe:shared},build:{outDir:path.join(stage,'apps/web/prebuilt'),emptyOutDir:false,rollupOptions:{input},chunkSizeWarningLimit:2500}}));
const built=path.join(stage,'apps/web/prebuilt/frontend-entry.html');if(fs.existsSync(built))fs.renameSync(built,path.join(stage,'apps/web/prebuilt/index.html'));
// Imported font CSS is inlined by Vite before transform hooks. Keep those
// transport URLs on the same desktop origin, without changing design source.
for(const name of fs.readdirSync(path.join(stage,'apps/web/prebuilt/assets'))){if(!name.endsWith('.css'))continue;const file=path.join(stage,'apps/web/prebuilt/assets',name);fs.writeFileSync(file,fs.readFileSync(file,'utf8').replaceAll('http://127.0.0.1:19351','/desktop-api'));}
}
// Keep notices with binaries, not user settings or credentials.
if(!process.argv.includes('--frontend-only'))fs.writeFileSync(path.join(stage,'THIRD_PARTY_NOTICES.md'),'# KOKORA Windows bundled components\n\nInfinite Canvas / Canvas Agent MIT, OpenCode MIT, Electron MIT, Node.js MIT and bundled notices, Python PSF license, Git GPLv2. Exact dependency license files accompany their packages. Godot 4.7.2 Windows x64 editor/runtime (MIT) and full third-party copyright notices accompany runtime/godot. The locked Windows export template is bundled under resources/godot-export with its license.\n');
console.log('Desktop runtime + unchanged Hub production build staged.');

