// story-source/v1: a read-only index of existing Godot data. No gameplay writes,
// arbitrary GDScript evaluation, engine launches, or alternate story body store.
import fs from 'node:fs';import crypto from 'node:crypto';import {projectFile} from './access.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),nonempty=v=>typeof v==='string'&&v.trim().length>0;
const attrs=text=>Object.fromEntries([...text.matchAll(/([\w/]+)=("(?:[^"\\]|\\.)*")/g)].map(m=>[m[1],JSON.parse(m[2])]));
function complete(text){let depth=0,string=false,escape=false;for(const c of text){if(escape){escape=false;continue;}if(string&&c==='\\'){escape=true;continue;}if(c==='"'){string=!string;continue;}if(!string){if('([{'.includes(c))depth++;if(')]}'.includes(c))depth--;}}return !string&&depth===0;}
export function parseStoryScene(text){
 const nodes=new Map(),scripts=new Map(),connections=[];let owner=null,rootType=null;
 const lines=text.split(/\r?\n/);for(let i=0;i<lines.length;i++){
  const line=lines[i].trim(),head=line.match(/^\[(node|ext_resource|connection)\s+(.+)\]$/);
  if(head){const a=attrs(head[2]);owner=null;if(head[1]==='ext_resource'&&a.type==='Script')scripts.set(a.id,a.path);
   if(head[1]==='connection')connections.push(a);
   if(head[1]==='node'){const ref=a.parent===undefined?'.':a.parent==='.'?a.name:a.parent+'/'+a.name;if(nodes.has(ref))throw Error('STORY_NODE_AMBIGUOUS');owner={...a,path:ref,properties:new Map()};nodes.set(ref,owner);if(ref==='.')rootType=a.type;}
   continue;
  }
  if(line.startsWith('[')){owner=null;continue;}if(!owner)continue;
  const value=line.match(/^([^\s=]+)\s*=\s*(.+)$/);if(!value)continue;let raw=value[2];while(!complete(raw)&&i+1<lines.length)raw+='\n'+lines[++i];owner.properties.set(value[1],raw);
 }
 return {nodes,scripts,connections,rootType};
}
function literal(raw){
 if(typeof raw!=='string')throw Error('STORY_PROPERTY_MISSING');let text=raw.trim();
 if(/^PackedStringArray\(/.test(text)&&text.endsWith(')'))text='['+text.slice(18,-1)+']';
 else if(/^Array\[String\]\(/.test(text)&&text.endsWith(')'))text=text.slice(14,-1);
 try{return JSON.parse(text);}catch{throw Error('STORY_PROPERTY_UNSUPPORTED');}
}
function pointer(data,value){if(typeof value!=='string'||!value.startsWith('/'))throw Error('STORY_POINTER_INVALID');let result=data;for(const part of value.slice(1).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~'))){if(['__proto__','prototype','constructor'].includes(part)||result===null||typeof result!=='object'||!Object.hasOwn(result,part))throw Error('STORY_POINTER_MISSING');result=result[part];}return result;}
const allowed=new Set(['id','kind','scene','node','consumer','text','speaker','trigger','conditions','branches']);
export function storySources(project,refs,metadata){
 const chapters=[],warnings=[],consumed=new Set(),sceneCache=new Map(),sourceCache=new Map(),byRef=new Map(refs.map(r=>[r.ref,r.text]));
 const source=ref=>{if(typeof ref!=='string'||!ref.startsWith('res://')||!/[.](json|tscn|gd)$/.test(ref))throw Error('STORY_SOURCE_UNREADABLE');if(sourceCache.has(ref))return sourceCache.get(ref);try{const file=projectFile(project.rootPath,ref.slice(6));if(fs.statSync(file).size>4*1024*1024)throw Error('large');const bytes=fs.readFileSync(file),value={text:bytes.toString('utf8'),sha256:hash(bytes)};sourceCache.set(ref,value);return value;}catch{throw Error('STORY_SOURCE_UNREADABLE');}};
 const scene=ref=>{if(!sceneCache.has(ref))sceneCache.set(ref,parseStoryScene(source(ref).text));return sceneCache.get(ref);};
 const warn=(code,entry={},message='')=>warnings.push({code,source:entry.source||entry.scene||'res://.kokora/hub-index.json',sceneRef:entry.scene||null,storyId:entry.id||null,nodePath:entry.node||null,message});
 let entries=[];const contract=metadata?.story;
 if(contract!==undefined){if(!contract||contract.schemaVersion!==1||!Array.isArray(contract.entries))warn('STORY_SCHEMA_INVALID',{},'story-source/v1 需要 schemaVersion=1 和 entries 数组。');else if(contract.projectId!==project.projectId)warn('STORY_PROJECT_MISMATCH',{},'剧情登记工程身份与当前绑定不一致。');else entries=contract.entries;}
 const counts=new Map();for(const e of entries)counts.set(e?.id,(counts.get(e?.id)||0)+1);
 for(const e of entries){
  try{
   if(!e||Object.keys(e).some(k=>!allowed.has(k))||!nonempty(e.id)||!/^[\w.:-]{1,128}$/.test(e.id)||!['dialogue','region','boss'].includes(e.kind)||!nonempty(e.scene)||!e.scene.endsWith('.tscn')||!nonempty(e.node)||!e.consumer||!e.text||!e.trigger)throw Error('STORY_ENTRY_FIELDS_INVALID');
   if(counts.get(e.id)>1)throw Error('STORY_ID_DUPLICATE');
   const parsed=scene(e.scene),node=parsed.nodes.get(e.node);if(!node)throw Error('STORY_NODE_MISSING');
   const scriptId=node.properties.get('script')?.match(/^ExtResource\("([^"\r\n]+)"\)$/)?.[1],script=parsed.scripts.get(scriptId);
   if(script!==e.consumer.script||!nonempty(e.consumer.method)||!/^\w+$/.test(e.consumer.method))throw Error('STORY_CONSUMER_MISMATCH');
   const gd=source(script).text;if(!new RegExp('^\\s*func\\s+'+e.consumer.method+'\\s*\\(','m').test(gd))throw Error('STORY_CONSUMER_MISMATCH');
   const t=e.trigger;if(!parsed.nodes.has(t.from)||t.to!==e.node||t.method!==e.consumer.method||!parsed.connections.some(c=>['from','signal','to','method'].every(k=>c[k]===t[k])))throw Error('STORY_TRIGGER_UNBOUND');
   const proofs=new Map([[e.scene,source(e.scene).sha256],[script,source(script).sha256]]);
   const select=selector=>{
    if(!selector||typeof selector!=='object')throw Error('STORY_SELECTOR_INVALID');const ref=selector.ref,doc=source(ref);proofs.set(ref,doc.sha256);
    if(ref.endsWith('.json')){if(!gd.includes(JSON.stringify(ref))&&!gd.includes("'"+ref+"'"))throw Error('STORY_DATA_NOT_REFERENCED');let data;try{data=JSON.parse(doc.text);}catch{throw Error('STORY_JSON_INVALID');}return pointer(data,selector.pointer);}
    if(ref!==e.scene||selector.node!==e.node||typeof selector.property!=='string')throw Error('STORY_SELECTOR_UNBOUND');return literal(node.properties.get(selector.property));
   };
   const value=select(e.text),lines=typeof value==='string'?[value]:value;if(!Array.isArray(lines)||!lines.length||!lines.every(nonempty))throw Error('STORY_TEXT_INVALID');
   const speaker=e.speaker?select(e.speaker):e.id;if(!nonempty(speaker))throw Error('STORY_SPEAKER_INVALID');
   const conditions=e.conditions?select(e.conditions):null,branches=e.branches?select(e.branches):[];
   if(conditions!==null&&(typeof conditions!=='object'||Array.isArray(conditions))||!Array.isArray(branches)||!branches.every(b=>nonempty(b?.id)&&Array.isArray(b.lines)&&b.lines.every(nonempty))||new Set(branches.map(b=>b.id)).size!==branches.length)throw Error('STORY_STATE_DATA_INVALID');
   const id=hash(project.projectId+'\0story-source/v1\0'+e.id).slice(0,20),documentSha256=hash(JSON.stringify({entry:e,sources:[...proofs]}));
   const branchLines=branches.flatMap(b=>b.lines);chapters.push({id,storyId:e.id,kind:e.kind,name:speaker,title:speaker,sceneId:hash(e.scene).slice(0,24),sceneRef:e.scene,nodePath:e.node,source:e.text.ref,state:'DATA_BOUND',contractVersion:'story-source/v1',documentSha256,sourceHashes:Object.fromEntries(proofs),lines:[...lines,...branchLines],conditions,branches,trigger:{...t},gameplayVerified:false,description:'同一 Godot 数据来源与节点/信号引用已核对；实际触发、分支条件及画面尚未试玩验证。',events:[{id:e.id,title:e.kind+' · '+t.signal,source:e.scene,state:'DATA_BOUND'}]});
   consumed.add(e.scene+'\0'+e.node+'\0'+e.text.property);consumed.add(e.scene+'\0'+e.text.ref);
  }catch(error){warn(error.message,{...e,source:e?.text?.ref||e?.scene},'登记未通过确定性引用校验：'+(e?.node||'')+'；没有生成替代剧情正文。');}
 }
 // Diagnose unregistered literal exported arrays without guessing that arbitrary
 // GDScript is dialogue. The property names and paths are not game-specific.
 for(const ref of refs.filter(r=>r.ref.endsWith('.tscn')&&!/(?:^|\/)(addons|assets|prefabs|components|\d*_?presets)\//i.test(r.ref))){
  if(!/PackedStringArray\(|Array\[String\]\(/.test(ref.text))continue;let parsed;try{parsed=scene(ref.ref);}catch{continue;}if(parsed.rootType!=='Node2D')continue;
  for(const node of parsed.nodes.values()){
   const sid=node.properties.get('script')?.match(/^ExtResource\("([^"\r\n]+)"\)$/)?.[1],gd=byRef.get(parsed.scripts.get(sid))||'';
   for(const [property,raw]of node.properties){if(consumed.has(ref.ref+'\0'+node.path+'\0'+property)||!/^\w+$/.test(property)||!new RegExp('@export[^\\n]*\\bvar\\s+'+property+'\\b').test(gd))continue;let value;try{value=literal(raw);}catch{continue;}if(!Array.isArray(value)||!value.length||!value.every(nonempty))continue;
    warn('STORY_NODE_TEXT_UNREGISTERED',{scene:ref.ref,node:node.path},'节点属性 '+node.path+'.'+property+' 是未登记字符串数组，未推断其用途；若用于叙事，请登记 story-source/v1 引用。');
   }
  }
 }
 return {chapters,warnings,consumed};
}
