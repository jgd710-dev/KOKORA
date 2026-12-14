// Target-specific, read-only reference evidence. No project migrations or inferred series identity.
import fs from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const inside=(root,file)=>{const r=path.relative(root,file);return !r||!r.startsWith('..'+path.sep)&&r!=='..'&&!path.isAbsolute(r)};
const ignored=new Set(['.git','.godot','node_modules']);
// Examine each read argument, not just its first character: a quoted prefix
// plus a variable is still dynamic. Nested calls and later calls on a line
// are examined independently. This is deliberately not a GDScript interpreter.
function hasDynamicRead(text){
 const methods=/\b(load|preload|Image\.load_from_file|ResourceLoader\.load|FileAccess\.(?:open|get_file_as_string|get_file_as_bytes|get_sha256|file_exists)|DirAccess\.(?:open|get_files_at|get_directories_at))\s*\(/g;
 for(const m of text.matchAll(methods)){
  let arg='',depth=0,quote=null,escaped=false;
  for(let i=m.index+m[0].length;i<text.length;i++){
   const c=text[i];if(quote){arg+=c;if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c===quote)quote=null;continue;}
   if(c==='"'||c==="'"){quote=c;arg+=c;continue;}
   if(c==='(')depth++;if(c===')'){if(!depth)break;depth--;}
   if(c===','&&!depth)break;arg+=c;
  }
  if(!/^\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*$/.test(arg))return true;
 }
 return /OS\.get_environment|OS\.execute|HTTPClient|HTTPRequest/.test(text);
}
export async function projectPackageRelation(project,target){
 const out={relation:'UNKNOWN',references:[],reason:'尚未完成目标包关联检查',fingerprint:null};
 try{
  const root=path.resolve(project.rootPath),real=await fs.realpath(root),folder=await fs.realpath(target.folder),library=path.dirname(path.dirname(folder));
  if(real.toLowerCase()!==root.toLowerCase())throw Error('工程根路径存在别名，无法确认引用边界');
  const id=target.manifest.packageId,version=target.manifest.packageVersion,pins=[];
  const dynamicFiles=[];
  let related=(project.enabledToolkits||[]).includes(id+'@'+version),count=0,textBytes=0,externalDynamic=false;
  async function resolveRef(value,owner){
   let candidate;
   if(value.startsWith('file:'))candidate=fileURLToPath(value);
   else if(value.startsWith('res://'))candidate=path.resolve(root,value.slice(6));
   else if(path.isAbsolute(value))candidate=path.resolve(value);
   else if(/^(?:\.\.?)[\\/]/.test(value))candidate=path.resolve(root,value);
   else return;
   // Lexical and physical boundaries both count. A sibling path is not a target child.
   let physical;try{physical=await fs.realpath(candidate)}catch(e){if(inside(folder,candidate))throw Error('可能引用目标包，但资源路径无法核实');if(value.startsWith('file:')||path.isAbsolute(value)&&inside(library,candidate))throw Error('安装库外部引用路径无法核实');return;}
   if(inside(folder,candidate)||inside(folder,physical)){related=true;out.references.push(owner);}
   if(value.startsWith('res://')&&!inside(root,physical))throw Error('工程内部引用经路径别名越界');
   if(!inside(root,physical)&&!inside(folder,physical)&&/\.(json|cfg|gd|tscn|tres|godot|import|scn|res|pck|dll|cs)$/i.test(physical))throw Error('存在工程外部资源或配置引用，尚未核实其间接依赖');
  }
  async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){
   if(ignored.has(e.name)||dir===path.join(root,'.kokora')&&['planner','sessions','history'].includes(e.name)||/^(?:auth|credentials?|providers?|secrets?|opencode|runtime\.local)(?:\.[^/]*)?\.json$|^\.env(?:\.|$)/i.test(e.name))continue;
   const f=path.join(dir,e.name),rel=path.relative(root,f).replaceAll('\\','/');
   if(e.isSymbolicLink()){const dest=await fs.realpath(f);if(inside(folder,dest)){related=true;out.references.push(rel);}else throw Error('工程存在未核实的路径别名');continue;}
   if(e.isDirectory()){await walk(f);continue;}if(++count>30000)throw Error('关联扫描文件数超过安全范围');
   const st=await fs.stat(f);pins.push([rel,st.size,st.mtimeMs]);if(!/\.(gd|tscn|tres|godot|cfg|json|md|import|gdshader|gdextension|cs|dll|res|scn|pck)$/i.test(e.name))continue;
   if(/\.(cs|dll|gdextension|res|scn|pck)$/i.test(e.name))throw Error('存在当前无法静态核对的脚本或Godot资源引用');
   if(st.size>8*1024*1024||(textBytes+=st.size)>128*1024*1024)throw Error('关联扫描文本超过安全范围');
   const raw=await fs.readFile(f),text=raw.toString('utf8');pins.push([rel,hash(raw)]);
   let explicitlyOtherVersion=false;
   if(rel==='.kokora/assets.json'){
    const data=JSON.parse(text);if(data.projectId&&data.projectId!==project.projectId)throw Error('素材记录工程身份冲突');
    if(data.imports!==undefined&&!Array.isArray(data.imports))throw Error('工程imports格式无效');
    const samePackage=(data.imports||[]).filter(a=>a.source?.packageId===id);if(samePackage.some(a=>a.source.packageVersion===version))related=true;else if(samePackage.length&&samePackage.every(a=>typeof a.source.packageVersion==='string'))explicitlyOtherVersion=true;
   }
   const literals=[...text.matchAll(/"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g)].map(m=>{try{return m[1]!==undefined?JSON.parse('"'+m[1]+'"'):m[2].replaceAll('\\\\','\\')}catch{return m[1]||m[2]}});
   for(const literal of literals){if(literal===id&&!explicitlyOtherVersion||literal===id+'@'+version)related=true;await resolveRef(literal,rel);}
   const normalized=text.replaceAll('\\\\','/').replaceAll('\\','/');
   const libraryMention=normalized.toLowerCase().includes(library.replaceAll('\\','/').toLowerCase())||/installed-packages/.test(text);
   // Local strings elsewhere in a file are not evidence for a variable load.
   // Only literal project/user resource reads can be discharged here; dynamic reads
   // require a separate, trustworthy provenance proof and otherwise stay UNKNOWN.
   const reads=text.replace(/FileAccess\.open\s*\(\s*[^,\n]+,\s*FileAccess\.WRITE\s*\)/g,'');
   const dynamic=(!/\.import$/i.test(rel)&&/uid:\/\//.test(reads))||hasDynamicRead(reads);
   if(dynamic){externalDynamic=true;dynamicFiles.push(rel+(libraryMention||related?':安装库或目标关联':':动态读取边界未证明'));}

  }}await walk(root);
  out.fingerprint=hash(JSON.stringify(pins.sort((a,b)=>a[0].localeCompare(b[0]))));
  out.references=[...new Set(out.references)];
  if(out.references.length){out.relation='CONFIRMED_RELATED';out.reason='存在指向目标安装实例的实际路径引用';return out;}
  if(related){out.relation='CONFIRMED_RELATED';out.reason='登记或实际资源声明关联此精确包版本';return out;}
  if(externalDynamic){out.dynamicFiles=dynamicFiles;out.reason='动态资源读取边界未证明：'+dynamicFiles.slice(0,3).join('、')+'；请核对这些脚本的资源路径来源后重新检查';return out;}
  out.relation='CONFIRMED_UNRELATED';out.reason='目标身份、安装路径与只读工程引用检查均未发现关联；缺少旧imports不作为阻断依据';return out;
 }catch(e){out.reason=e.code==='ENOENT'?'工程或关联路径无法读取':e.code?'关联检查无法完成，请核对路径、权限与占用':e.message;return out;}
}
