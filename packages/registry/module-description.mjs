// Shared description checks for verified ZIP entries and installed resources.
// Callers must establish full package integrity before providing this metadata.
import path from 'node:path';
const fail=code=>{throw Object.assign(Error(code),{code});};
const safe=ref=>typeof ref==='string'&&ref.length>0&&!/[\\:\x00]/.test(ref)&&!ref.startsWith('/')&&ref.split('/').every(x=>x&&x!=='.'&&x!=='..');
export function describeGameModule(manifest,entry,descriptor,descriptorSha256,resource,engineVersion='4.7.2'){
 if(!safe(entry.moduleDescriptorRef))fail('GAME_MODULE_DESCRIPTOR_INVALID');
 const key=entry.assetKey||entry.id;
 if(descriptor.moduleId!==key||!/^([A-Z][A-Z0-9]*)-\d{3}$/.test(key)||!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(descriptor.moduleVersion||'')||!['ui','mechanic'].includes(descriptor.category)||!/^\d+\.\d+\.\d+$/.test(descriptor.godotVersion||''))fail('GAME_MODULE_DESCRIPTOR_INVALID');
 const base=path.posix.dirname(entry.moduleDescriptorRef),ref=value=>{if(!safe(value))fail('GAME_MODULE_DESCRIPTOR_INVALID');return path.posix.join(base,value);};
 const sourceEntry=ref(descriptor.entry),readme=ref(descriptor.readmeAI);
 if(sourceEntry!==(entry.resourceRef||entry.ref)||!Array.isArray(descriptor.runtimeFiles)||!descriptor.runtimeFiles.length||new Set(descriptor.runtimeFiles).size!==descriptor.runtimeFiles.length||!Array.isArray(descriptor.dependencies)||!descriptor.interfaces||typeof descriptor.interfaces!=='object')fail('GAME_MODULE_DESCRIPTOR_INVALID');
 const runtime=descriptor.runtimeFiles.map(ref),declared=[sourceEntry,...(entry.dependsOn||[])];
 if(new Set(runtime).size!==new Set(declared).size||runtime.some(p=>!declared.includes(p)))fail('GAME_MODULE_CLOSURE_MISMATCH');
 const sourceFiles=runtime.map(p=>{const f=resource(p);return {ref:p,sha256:f.sha256,bytes:f.bytes};});
 resource(readme);
 const preview={};
 for(const [kind,pattern]of [['cover',/\.(png|webp|jpe?g)$/i],['video',/\.(webm|mp4)$/i]])if(descriptor.preview?.[kind]){const p=ref(descriptor.preview[kind]);if(!pattern.test(p))fail('GAME_MODULE_PREVIEW_INVALID');resource(p);preview[kind]=p;}
 if(descriptor.preview?.icons){if(!Array.isArray(descriptor.preview.icons)||descriptor.preview.icons.length>12)fail('GAME_MODULE_PREVIEW_INVALID');preview.icons=descriptor.preview.icons.map(value=>{const p=ref(value);if(!/\.(png|webp|svg)$/i.test(p))fail('GAME_MODULE_PREVIEW_INVALID');resource(p);return p;});}
 if(descriptor.preview?.uiKind){if(!['inventory','equipment','hud','nodes','list','dialogue','menu','stats','map'].includes(descriptor.preview.uiKind)||descriptor.category!=='ui')fail('GAME_MODULE_PREVIEW_INVALID');preview.uiKind=descriptor.preview.uiKind;}
 const layouts=(descriptor.layouts||[]).map(layout=>{const target=ref(layout.entry);if(!runtime.includes(target)||typeof layout.id!=='string'||typeof layout.name!=='string')fail('GAME_MODULE_DESCRIPTOR_INVALID');return {id:layout.id,name:layout.name,entry:target};});

 // Optional third-party editor plugins (copied byte for byte to res://addons/<name>/ by the importer). Absent for every other module.
 const editorPlugins=(descriptor.editorPlugins||[]).map(p=>{
  const okId=/^[a-z][a-z0-9_]*$/.test(p?.id||''),files=Array.isArray(p?.files)?p.files:null;
  if(!okId||!/^addons\/[A-Za-z0-9_-]+$/.test(p.target||'')||p.target!=='addons/'+p.id||!safe(p.config)||!files?.length||new Set(files).size!==files.length||!files.every(safe)||!files.includes(p.config)||!Array.isArray(p.autoloads||[])||!(p.autoloads||[]).every(a=>/^[A-Za-z_][A-Za-z0-9_]*$/.test(a?.name||'')&&safe(a.path)&&files.includes(a.path))||(p.requiresRenderer!==undefined&&!['forward_plus','mobile','gl_compatibility'].includes(p.requiresRenderer))||typeof p.license!=='string'||!p.license||!safe(p.licenseFile)||!files.includes(p.licenseFile)||!p.source?.url||!p.version||!Array.isArray(p.projectSettings||[])||!(p.projectSettings||[]).every(s=>/^[A-Za-z_][A-Za-z0-9_]*$/.test(s?.section||'')&&/^[A-Za-z_][A-Za-z0-9_/]*$/.test(s?.key||'')&&typeof s.value==='string'&&s.value.length>0&&!/[\r\n]/.test(s.value)))fail('GAME_MODULE_DESCRIPTOR_INVALID');
  const root=ref(p.packageRoot);
  return {id:p.id,version:p.version,target:p.target,config:p.config,autoloads:p.autoloads||[],license:p.license,licenseFile:p.licenseFile,source:p.source,sideEffects:p.sideEffects||[],...((p.projectSettings||[]).length?{projectSettings:p.projectSettings}:{}),...(p.requiresRenderer?{requiresRenderer:p.requiresRenderer}:{}),files:files.map(rel=>{const f=resource(path.posix.join(root,rel));return {relative:rel,ref:path.posix.join(root,rel),sha256:f.sha256,bytes:f.bytes};})};
 });
 return {moduleId:key,displayName:descriptor.displayName||entry.displayName||key,moduleVersion:descriptor.moduleVersion,packageId:manifest.packageId,packageVersion:manifest.packageVersion,category:descriptor.category,subcategory:descriptor.subcategory||null,description:descriptor.description||entry.description||'',godotVersion:descriptor.godotVersion,engineCompatible:descriptor.godotVersion===engineVersion,sourceEntry,descriptorRef:entry.moduleDescriptorRef,descriptorSha256:descriptorSha256,sourceFiles,dependencies:descriptor.dependencies,interfaces:descriptor.interfaces,layouts,preview,readmeAI:{packageId:manifest.packageId,version:manifest.packageVersion,ref:readme},validation:descriptor.validation||{},installedFileState:'NOT_CHECKED',wiring:'NOT_VERIFIED',runtime:'NOT_VERIFIED',...(editorPlugins.length?{editorPlugins}:{})};
}
export function resourcePackageContent(manifest,descriptors,verifiedFiles){
 const index=new Map(verifiedFiles.map(f=>[f.path,f]));
 const resource=ref=>{const f=index.get(ref);if(!f)fail('GAME_MODULE_DESCRIPTOR_INVALID');return {sha256:f.sha256,bytes:f.bytes};};
 const modules=[];
 for(const entry of manifest.assets||[]){
  if(!entry.moduleDescriptorRef){if(entry.semanticType==='GAME_MODULE')fail('GAME_MODULE_DESCRIPTOR_INVALID');continue;}
  let descriptor;try{descriptor=JSON.parse(descriptors[entry.moduleDescriptorRef]);}catch{fail('GAME_MODULE_DESCRIPTOR_INVALID');}
  if(!descriptor||typeof descriptor!=='object')fail('GAME_MODULE_DESCRIPTOR_INVALID');
  modules.push(describeGameModule(manifest,entry,descriptor,resource(entry.moduleDescriptorRef).sha256,resource));
 }
 const materialCount=(manifest.assets||[]).length-modules.length;
 return {resourceKind:modules.length?(materialCount?'mixed':'modules'):'assets',moduleCount:modules.length,materialCount,moduleIds:modules.map(m=>m.moduleId),libraryScope:'WORKSPACE'};
}
