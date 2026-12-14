// Third-party Godot editor plugins shipped inside a function module (descriptor `editorPlugins`).
// Everything here is deterministic code, never an AI edit: the plugin folder is copied byte for byte to res://addons/<name>/ (no rewriting),
// and project.godot gets exactly two kinds of entries: the plugin in [editor_plugins] enabled, and its autoloads in [autoload].
// Both are reversible: the receipt keeps the original project.godot text, and removal puts the file back exactly when the settings still
// match what the install produced (the engine and the plugin itself rewrite project.godot while importing, so a byte compare is not enough).
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import {spawnSync} from 'node:child_process';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export const RECEIPT_DIR='.kokora/editor-plugins';
// Import sidecars are written by the engine itself (Godot 4.7.2 re-saves them in its own format after the first import), so they are copied like every other file but never judged as "changed" and are removed with the plugin.
const ENGINE_MANAGED=/\.import$/;
const fail=(code,detail)=>{throw Object.assign(Error(code+(detail?' '+JSON.stringify(detail):'')),{code,detail});};
const safeRel=p=>typeof p==='string'&&p.length>0&&!/[\\:\x00]/.test(p)&&!p.startsWith('/')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[. ]$/.test(x));
export const validTarget=t=>/^addons\/[A-Za-z0-9_-]+$/.test(String(t||''));

// ---- project.godot text model: sections of lines; only what the two entries need ----
const HEADER=/^\[([^\]\r\n]+)\]\s*$/;
function eolOf(text){return text.includes('\r\n')?'\r\n':'\n';}
function split(text){const eol=eolOf(text);const lines=text.split(/\r?\n/);return {eol,lines,trailing:lines.length&&lines[lines.length-1]===''};}
function sectionRange(lines,name){let start=-1;for(let i=0;i<lines.length;i++){const m=HEADER.exec(lines[i]);if(m){if(start>=0)return [start,i];if(m[1]===name)start=i;}}return start>=0?[start,lines.length]:null;}
const quoted=list=>[...String(list).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m=>m[1]);
const packed=items=>'PackedStringArray('+items.map(s=>'"'+s+'"').join(', ')+')';
function setKey(lines,eolKeepTrailing,section,key,value){
  let r=sectionRange(lines,section);
  if(!r){while(lines.length&&lines[lines.length-1]==='')lines.pop();lines.push('','['+section+']','',key+'='+value,'');return;}
  for(let i=r[0]+1;i<r[1];i++){const m=/^([^=;\s][^=]*)=(.*)$/.exec(lines[i]);if(m&&m[1].trim()===key){lines[i]=key+'='+value;return;}}
  let at=r[1];while(at>r[0]+1&&lines[at-1]==='')at--;lines.splice(at,0,key+'='+value);if(at===r[1]&&r[1]<lines.length&&lines[r[1]]!=='')lines.splice(at+1,0,'');
}
function getKey(lines,section,key){const r=sectionRange(lines,section);if(!r)return undefined;for(let i=r[0]+1;i<r[1];i++){const m=/^([^=;\s][^=]*)=(.*)$/.exec(lines[i]);if(m&&m[1].trim()===key)return m[2];}return undefined;}
function removeKey(lines,section,key){
  const r=sectionRange(lines,section);if(!r)return;
  for(let i=r[0]+1;i<r[1];i++){const m=/^([^=;\s][^=]*)=(.*)$/.exec(lines[i]);if(m&&m[1].trim()===key){lines.splice(i,1);break;}}
  const r2=sectionRange(lines,section);if(!r2)return;
  const body=lines.slice(r2[0]+1,r2[1]).filter(l=>l.trim()!=='');
  if(!body.length){lines.splice(r2[0],r2[1]-r2[0]);while(r2[0]>0&&lines[r2[0]-1]===''&&(r2[0]>=lines.length||lines[r2[0]]===''))lines.splice(r2[0]-1,1),r2[0]--;}
}
// Removes every key of `section` whose name matches `re` together with its multi-line value ({...}, [...], (...) spanning lines), then drops the section when nothing is left.
function removeKeysMatching(lines,section,re){
  const depth=l=>{const t=l.replace(/"(?:[^"\\]|\\.)*"/g,'""');let d=0;for(const c of t){if('{[('.includes(c))d++;else if('}])'.includes(c))d--;}return d;};
  for(;;){
    const r=sectionRange(lines,section);if(!r)return;
    let hit=-1;for(let i=r[0]+1;i<r[1];i++){const m=/^([^=;\s"][^=]*)=(.*)$/.exec(lines[i]);if(m&&re.test(m[1].trim())){hit=i;break;}}
    if(hit<0)break;
    let end=hit,d=depth(lines[hit].slice(lines[hit].indexOf('=')+1));while(d>0&&end+1<lines.length){end++;d+=depth(lines[end]);}
    lines.splice(hit,end-hit+1);
  }
  const r2=sectionRange(lines,section);if(!r2)return;
  if(!lines.slice(r2[0]+1,r2[1]).filter(l=>l.trim()!=='').length){lines.splice(r2[0],r2[1]-r2[0]);while(r2[0]>0&&lines[r2[0]-1]===''&&(r2[0]>=lines.length||lines[r2[0]]===''))lines.splice(r2[0]-1,1),r2[0]--;}
}
const join=({eol,lines})=>lines.join(eol);

// Settings snapshot (section -> key -> value) ignoring comments and blank lines, used to decide "the same as before".
export function settingsOf(text){
  const out={};let section='';
  for(const raw of String(text).split(/\r?\n/)){
    const line=raw.trim();if(!line||line.startsWith(';'))continue;
    const h=HEADER.exec(line);if(h){section=h[1];out[section]??={};continue;}
    const m=/^([^=]+)=(.*)$/.exec(line);if(m)(out[section]??={})[m[1].trim()]=m[2].trim();
  }
  return out;
}
export const sameSettings=(a,b)=>JSON.stringify(sortKeys(settingsOf(a)))===JSON.stringify(sortKeys(settingsOf(b)));
function sortKeys(o){return Object.fromEntries(Object.keys(o).sort().map(k=>[k,typeof o[k]==='object'&&o[k]!==null?sortKeys(o[k]):o[k]]));}

// Adds the plugin and its autoloads. Throws EDITOR_PLUGIN_AUTOLOAD_CONFLICT when a different autoload of that name exists.
// `settings` [{section,key,value}] are the plugin's own switches (e.g. turn its update check off): written only when the project does not set that key yet (a value the user chose is never overwritten).
export function enablePluginText(text,{config,autoloads=[],repair=[],settings=[]}){
  const t=split(text),lines=t.lines;
  for(const a of autoloads){
    const want='"*'+a.path+'"',have=getKey(lines,'autoload',a.name);
    if(have!==undefined&&have.trim().replace(/^"\*?/,'"*')!==want&&!repair.includes(a.name))fail('EDITOR_PLUGIN_AUTOLOAD_CONFLICT',{name:a.name,existing:have.trim()});
  }
  const enabled=getKey(lines,'editor_plugins','enabled');const list=enabled===undefined?[]:quoted(enabled);
  if(!list.includes(config))list.push(config);
  setKey(lines,t.eol,'editor_plugins','enabled',packed(list));
  for(const a of autoloads){const have=getKey(lines,'autoload',a.name);if(have===undefined||have.trim().replace(/^"\*?/,'"*')!=='"*'+a.path+'"')setKey(lines,t.eol,'autoload',a.name,'"*'+a.path+'"');}
  for(const s of settings)if(getKey(lines,s.section,s.key)===undefined)setKey(lines,t.eol,s.section,s.key,s.value);
  return join(t);
}
// Removes only what enablePluginText adds, plus values matching `sideEffects` (settings the plugin itself writes while importing).
export function disablePluginText(text,{config,autoloads=[],sideEffects=[]}){
  const t=split(text),lines=t.lines;
  const enabled=getKey(lines,'editor_plugins','enabled');
  if(enabled!==undefined){const list=quoted(enabled).filter(x=>x!==config);if(list.length)setKey(lines,t.eol,'editor_plugins','enabled',packed(list));else removeKey(lines,'editor_plugins','enabled');}
  for(const a of autoloads){const have=getKey(lines,'autoload',a.name);if(have!==undefined&&have.trim().replace(/^"\*?/,'"*')==='"*'+a.path+'"')removeKey(lines,'autoload',a.name);}
  for(const s of sideEffects){
    if(s.removeKeysMatching){removeKeysMatching(lines,s.section,new RegExp(s.removeKeysMatching));continue;}
    const have=getKey(lines,s.section,s.key);if(have===undefined)continue;
    const re=new RegExp(s.removeValuesMatching),keep=quoted(have).filter(v=>!re.test(v));
    if(keep.length===quoted(have).length)continue;
    if(keep.length)setKey(lines,t.eol,s.section,s.key,packed(keep));else removeKey(lines,s.section,s.key);
  }
  return join(t);
}

// ---- files ----
const target=(root,rel)=>{if(!safeRel(rel))fail('EDITOR_PLUGIN_PATH_INVALID',{rel});const f=path.join(root,...rel.split('/'));if(path.relative(root,f).startsWith('..'))fail('EDITOR_PLUGIN_PATH_INVALID',{rel});return f;};
function writeExclusive(file,bytes){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.kokora-'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(temp,bytes,{flag:'wx'});fs.renameSync(temp,file);}finally{try{fs.unlinkSync(temp);}catch{}}}
function writeAtomic(file,bytes){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.kokora-'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(temp,bytes,{flag:'wx'});fs.renameSync(temp,file);}finally{try{fs.unlinkSync(temp);}catch{}}}
const receiptFile=(root,moduleId)=>target(root,RECEIPT_DIR+'/'+moduleId+'.json');
export function readReceipt(projectRoot,moduleId){try{return JSON.parse(fs.readFileSync(receiptFile(projectRoot,moduleId),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}

// plugins: [{id,target,config,autoloads:[{name,path}],sideEffects?,files:[{relative,bytes,sha256}],license,source,version}]
export function installEditorPlugins({projectRoot,moduleId,plugins,now=()=>new Date().toISOString(),originalText,rendererChange}){
  const projectFile=path.join(projectRoot,'project.godot');
  if(!fs.existsSync(projectFile))fail('EDITOR_PLUGIN_PROJECT_REQUIRED');
  const current=fs.readFileSync(projectFile,'utf8'),original=originalText??current,prior=readReceipt(projectRoot,moduleId);
  const written=[];let text=original;
  try{
    for(const p of plugins){
      if(!validTarget(p.target))fail('EDITOR_PLUGIN_PATH_INVALID',{target:p.target});
      for(const f of p.files){
        if(sha(f.bytes)!==f.sha256)fail('EDITOR_PLUGIN_SOURCE_CHANGED',{file:f.relative});
        const dest=target(projectRoot,p.target+'/'+f.relative);
        if(fs.existsSync(dest)){if(sha(fs.readFileSync(dest))!==f.sha256)fail('EDITOR_PLUGIN_DESTINATION_CONFLICT',{path:p.target+'/'+f.relative});continue;}
        writeExclusive(dest,f.bytes);written.push(dest);
      }
      const configRes='res://'+p.target+'/'+p.config,autoloads=(p.autoloads||[]).map(a=>({name:a.name,path:'res://'+p.target+'/'+a.path}));
      const owned=(prior?.plugins||[]).filter(q=>q.id===p.id).flatMap(q=>(q.autoloads||[]).map(a=>a.name));text=enablePluginText(text,{config:configRes,autoloads,repair:owned,settings:p.projectSettings||[]});
    }
    const receipt={schema:1,moduleId,installedAt:prior?.installedAt||now(),projectGodotOriginal:prior?.projectGodotOriginal??original,projectGodotOriginalSha256:prior?.projectGodotOriginalSha256??sha(original),
      plugins:plugins.map(p=>({id:p.id,version:p.version,license:p.license,source:p.source,target:p.target,requiresRenderer:p.requiresRenderer||null,config:'res://'+p.target+'/'+p.config,autoloads:(p.autoloads||[]).map(a=>({name:a.name,path:'res://'+p.target+'/'+a.path})),sideEffects:p.sideEffects||[],projectSettings:p.projectSettings||[],files:p.files.map(f=>({relative:f.relative,sha256:f.sha256,bytes:f.bytes.length}))}))};
    let renderer=prior?.rendererChange||null;if(rendererChange&&!renderer){const r=setRendererText(text,rendererChange.to);text=r.text;renderer={...r.change,from:rendererChange.from};}
    receipt.rendererChange=renderer;
    if(text!==current)writeAtomic(projectFile,Buffer.from(text));
    writeAtomic(receiptFile(projectRoot,moduleId),Buffer.from(JSON.stringify({...receipt,projectGodotAfterInstallSha256:sha(fs.readFileSync(projectFile))},null,2)));
    return {changed:text!==original||!prior,receipt:RECEIPT_DIR+'/'+moduleId+'.json',filesWritten:written.length};
  }catch(e){
    // roll back what this call did: files it created and the project.godot text
    for(const f of written.reverse())try{fs.unlinkSync(f);}catch{}
    try{if(fs.readFileSync(projectFile,'utf8')!==original)writeAtomic(projectFile,Buffer.from(original));}catch{}
    throw e;
  }
}

// Reverses installEditorPlugins. Returns {restored:'exact'|'entries-only', filesRemoved, filesKept:[...]}.
export function removeEditorPlugins({projectRoot,moduleId}){
  const receipt=readReceipt(projectRoot,moduleId);if(!receipt)fail('EDITOR_PLUGIN_NOT_INSTALLED',{moduleId});
  const projectFile=path.join(projectRoot,'project.godot'),filesKept=[];let removed=0;
  let text=fs.readFileSync(projectFile,'utf8');
  for(const p of receipt.plugins)text=disablePluginText(text,{config:p.config,autoloads:p.autoloads,sideEffects:p.sideEffects||[]});
  if(receipt.rendererChange)text=restoreRendererText(text,receipt.rendererChange);
  // the settings are back to the original: put the original bytes back; otherwise keep the surgical result (someone else changed project.godot meanwhile)
  const exact=sameSettings(text,receipt.projectGodotOriginal);
  writeAtomic(projectFile,Buffer.from(exact?receipt.projectGodotOriginal:text));
  for(const p of receipt.plugins){
    for(const f of p.files){
      const file=target(projectRoot,p.target+'/'+f.relative);
      if(!fs.existsSync(file))continue;
      if(!ENGINE_MANAGED.test(f.relative)&&sha(fs.readFileSync(file))!==f.sha256){filesKept.push(p.target+'/'+f.relative);continue;}
      fs.unlinkSync(file);removed++;
      try{fs.unlinkSync(file+'.import');}catch{}
    }
    // engine-made leftovers inside the plugin folder (import sidecars, caches) go too; anything else stays and is reported
    const dir=target(projectRoot,p.target);
    if(fs.existsSync(dir)){
      const left=[];(function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name);if(e.isDirectory())walk(f);else if(/\.import$/.test(e.name)&&!fs.existsSync(f.slice(0,-7)))fs.unlinkSync(f);else left.push(path.relative(projectRoot,f).replaceAll('\\','/'));}})(dir);
      (function prune(d){for(const e of fs.readdirSync(d,{withFileTypes:true}))if(e.isDirectory())prune(path.join(d,e.name));if(!fs.readdirSync(d).length)fs.rmdirSync(d);})(dir);
      for(const l of left)if(!filesKept.includes(l))filesKept.push(l);
    }
  }
  fs.unlinkSync(receiptFile(projectRoot,moduleId));
  for(const d of [path.join(projectRoot,'.kokora/editor-plugins'),path.join(projectRoot,'.kokora'),path.join(projectRoot,'addons')])try{if(!fs.readdirSync(d).length)fs.rmdirSync(d);}catch{}
  return {restored:exact?'exact':'entries-only',filesRemoved:removed,filesKept};
}

// ---- what hub_godot_check tells the AI (advisory only; never changes `passed`, never blocks, reads files only) ----
// Plain sentences: what is wrong, why it matters, what to do. At most MAX_PLUGIN_PROBLEMS.
export const MAX_PLUGIN_PROBLEMS=3;
export function collectPluginProblems({projectRoot,output=''}){
  try{
    const dir=path.join(projectRoot,RECEIPT_DIR);if(!fs.existsSync(dir))return [];
    const out=[],settings=settingsOf(fs.readFileSync(path.join(projectRoot,'project.godot'),'utf8'));
    const enabled=quoted(settings.editor_plugins?.enabled||'');
    for(const name of fs.readdirSync(dir).filter(n=>n.endsWith('.json')).sort()){
      let receipt;try{receipt=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));}catch{continue;}
      const fix='不要手改 project.godot 或 addons 里的文件；请用户重新导入模块 '+receipt.moduleId+'，导入程序会确定性地补齐。';
      for(const p of receipt.plugins||[]){
        const label='插件 '+p.id+'（模块 '+receipt.moduleId+'）';
        if(!enabled.includes(p.config))out.push(label+'没有启用：project.godot 的 [editor_plugins] 里找不到 '+p.config+'。插件的编辑器功能和导入器不会生效，依赖它们的资源（例如对话文件）可能导入失败。'+fix);
        for(const a of p.autoloads||[]){
          const have=settings.autoload?.[a.name];
          if(have===undefined)out.push(label+'的自动加载 '+a.name+' 缺失：运行时会报找不到 '+a.name+'。'+fix);
          else if(have.replace(/^"\*?/,'"*')!=='"*'+a.path+'"')out.push(label+'的自动加载 '+a.name+' 路径不对（现在是 '+have+'，应为 '+a.path+'）。'+fix);
        }
        if(p.requiresRenderer){
          const raw=(settings.rendering?.['renderer/rendering_method']||'"forward_plus"').replace(/"/g,''),names={forward_plus:'Forward+',mobile:'Mobile',gl_compatibility:'Compatibility'};
          if(raw!==p.requiresRenderer)out.push(label+'需要 '+(names[p.requiresRenderer]||p.requiresRenderer)+' 渲染器，当前工程用的是 '+(names[raw]||raw)+'：它在这个工程里不会有效果或会报错。不要自己改工程的渲染设置，也不要自己手改 project.godot。请先征得用户同意（要说明：画面更好，但对显卡要求更高、需要支持 Vulkan，旧电脑可能无法运行，玩家的电脑也要支持），再用导入的渲染器切换选项处理（重新导入该模块并设 confirmRendererChange: true），软件会先试着启动一次，不行就自动恢复。');
        }
        const missing=[],changed=[];
        for(const f of p.files||[]){if(ENGINE_MANAGED.test(f.relative))continue;const file=path.join(projectRoot,...(p.target+'/'+f.relative).split('/'));try{if(sha(fs.readFileSync(file))!==f.sha256)changed.push(f.relative);}catch{missing.push(f.relative);}}
        if(missing.length)out.push(label+'有 '+missing.length+' 个文件缺失（例如 '+p.target+'/'+missing[0]+'）：插件可能加载失败。'+fix);
        if(changed.length)out.push(label+'有 '+changed.length+' 个文件被改动（例如 '+p.target+'/'+changed[0]+'）：这不是原版插件，行为可能不同；重新导入不会覆盖被改动的文件。如果不是有意改的，请告诉用户，由用户决定是否恢复原文件。');
        const compile=new RegExp('(Parse Error|Compile Error|is not compiling|Could not parse global class)[\\s\\S]{0,300}?res://'+p.target.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/');
        // with the plugin switched off its own scripts cannot find its global classes: that is the "not enabled" problem above, not a version problem
        if(enabled.includes(p.config)&&compile.test(output))out.push(label+'的脚本在当前 Godot 版本下无法编译，可能是插件版本与 Godot 不兼容。不要改插件源码；如实告诉用户，建议换用匹配版本的工程或模块版本。');
      }
    }
    return out.slice(0,MAX_PLUGIN_PROBLEMS);
  }catch{return [];}
}


// ---- renderer requirement (a plugin that only works on one renderer, e.g. Lit needs Forward+) ----
// Never changed silently: the importer asks for the user's consent first (see package-import.mjs), writes ONE key after consent, probes a real start, and the receipt keeps the original values so removal puts them back.
export const RENDERER_NAMES={forward_plus:'Forward+',mobile:'Mobile',gl_compatibility:'Compatibility（兼容模式）'};
const FEATURE_TAG={forward_plus:'Forward Plus',mobile:'Mobile',gl_compatibility:'GL Compatibility'};
export function rendererOf(text){const v=settingsOf(text).rendering?.['renderer/rendering_method'];return v?v.replace(/"/g,''):'forward_plus';}
// {from,to,plugins:[ids]} when some plugin needs a renderer the project does not use, else null
export function rendererChangeNeeded(projectRoot,plugins){
  const want=(plugins||[]).filter(p=>p.requiresRenderer);if(!want.length)return null;
  const from=rendererOf(fs.readFileSync(path.join(projectRoot,'project.godot'),'utf8')),to=want[0].requiresRenderer;
  return from===to?null:{from,to,plugins:want.map(p=>p.id)};
}
// Writes renderer/rendering_method (and swaps the editor's feature tag when the project has one). Returns {text,change} where change is what removal needs to undo it.
export function setRendererText(text,to){
  const t=split(text),lines=t.lines,rawKey=getKey(lines,'rendering','renderer/rendering_method'),feat=getKey(lines,'application','config/features');
  const change={from:rendererOf(text),to,hadKey:rawKey!==undefined,originalValue:rawKey===undefined?null:rawKey,originalFeatures:feat===undefined?null:feat};
  setKey(lines,t.eol,'rendering','renderer/rendering_method','"'+to+'"');
  if(feat!==undefined&&FEATURE_TAG[change.from]&&FEATURE_TAG[to]){const tags=quoted(feat).filter(x=>x!==FEATURE_TAG[change.from]);if(!tags.includes(FEATURE_TAG[to]))tags.push(FEATURE_TAG[to]);setKey(lines,t.eol,'application','config/features',packed(tags));}
  return {text:join(t),change};
}
export function restoreRendererText(text,change){
  const t=split(text),lines=t.lines;
  if(change.hadKey)setKey(lines,t.eol,'rendering','renderer/rendering_method',change.originalValue);else removeKey(lines,'rendering','renderer/rendering_method');
  if(change.originalFeatures!==null)setKey(lines,t.eol,'application','config/features',change.originalFeatures);
  else{ // the project had no feature list; the editor adds one (version tag + renderer tag) when it re-saves after the switch: take back only that
    const now=getKey(lines,'application','config/features');if(now!==undefined&&quoted(now).every(x=>/^(\d+\.\d+|Forward Plus|Mobile|GL Compatibility)$/.test(x)))removeKey(lines,'application','config/features');
  }
  return join(t);
}
const PROBE_SCRIPT='extends SceneTree\nfunc _initialize():\n\tawait process_frame\n\tawait process_frame\n\tvar img = root.get_texture().get_image()\n\tprint("KOKORA_RENDERER actual=", RenderingServer.get_current_rendering_method(), " driver=", RenderingServer.get_current_rendering_driver_name(), " image=", img != null and img.get_width() > 0)\n\tquit()\n';
// One real start of the project with the new setting: the engine must really run on `expected` (it silently falls back to OpenGL when Vulkan is missing) and draw a frame.
export function probeRenderer({projectRoot,engine,expected,extraArgs=[],timeout=60000,run=spawnSync}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kokora-renderer-probe-')),file=path.join(dir,'probe.gd');
  try{
    fs.writeFileSync(file,PROBE_SCRIPT);
    const exe=String(engine).replace(/_win64\.exe$/i,'_win64_console.exe');
    const r=run(exe,['--path',projectRoot,...extraArgs,'--script',file],{cwd:projectRoot,encoding:'utf8',timeout,windowsHide:true});
    const out=String(r.stdout||'')+String(r.stderr||''),m=/KOKORA_RENDERER actual=(\S+) driver=(\S+) image=(true|false)/.exec(out);
    if(!m)return {ok:false,actual:null,reason:'没能启动（'+(r.error?.message||'退出码 '+r.status)+'）'};
    if(m[1]!==expected)return {ok:false,actual:m[1],driver:m[2],reason:'引擎悄悄退回到了 '+(RENDERER_NAMES[m[1]]||m[1])+'（驱动 '+m[2]+'）'};
    if(m[3]!=='true')return {ok:false,actual:m[1],driver:m[2],reason:'启动了但没有画出画面'};
    return {ok:true,actual:m[1],driver:m[2]};
  }finally{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}}
}
