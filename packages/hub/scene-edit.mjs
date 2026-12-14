// R6: safe, text-level edits of existing nodes in a Godot .tscn scene file, plus the save/undo-save machinery around them.
// Only Node built-ins, so the project-file worker thread and the unit tests share it. Nothing here talks to Godot.
//
// A staged change set ("ops") comes from the tour: one entry per node, net of everything the user did before pressing Save:
//   {kind:'edit', path:'World/Crate', before:{position:[x,y],scale:[sx,sy],flip_h:false,flip_v:false}, after:{...same keys...}}
//   {kind:'delete', path:'World/Crate', before:{...}}
// {kind:'add', path:'Parent/Name', parent:'Parent'|'.', name, texture:'res://….png', textureUid?, placementId, before:null, after:{position,scale,flip_h,flip_v,z_index?}} (P4a)
// {kind:'add', …, instance:'res://….tscn' (instead of texture), metadata:{kokora_prefab}, after:{position,scale?}} (M4a): an official block saved as an INSTANCE node; never flipped.
// appends one new Sprite2D node (plus the ext_resource for its texture when the scene does not have it yet). Only Sprite2D / AnimatedSprite2D nodes that are written directly in the scene file are editable.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';

export class SceneEditError extends Error{constructor(code,detail){super(code);this.code=code;this.detail=detail;}}
export const fingerprint=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
export const EDITABLE_TYPES=['Sprite2D','AnimatedSprite2D'];
export const SCALE_MIN=0.05,SCALE_MAX=20;
export const extIdFor=(texture,n)=>n+'_'+crypto.createHash('sha256').update(texture).digest('hex').slice(0,5);
const KEEP_BACKUPS=20,MAX_RECORDS=200,SAVE_TIMEOUT_NOTE='journal';

// ---------- parsing ----------
const eolOf=text=>text.includes('\r\n')?'\r\n':'\n';
function sections(text){
  const marks=[...text.matchAll(/^\[/gm)].map(m=>m.index);
  return marks.map((start,i)=>({start,end:i+1<marks.length?marks[i+1]:text.length,text:text.slice(start,i+1<marks.length?marks[i+1]:text.length)}));
}
function headerOf(sectionText){return sectionText.slice(0,(sectionText.search(/\r?\n/)+1||sectionText.length+1)-1);}
function attrs(header){
  const out={},re=/([A-Za-z_]+)=("(?:[^"\\]|\\.)*"|\[[^\]]*\]|[A-Za-z_]+\([^)]*\)|[^\s\]]+)/g;let m;
  const kind=header.match(/^\[(\w+)/)?.[1];
  while((m=re.exec(header))){let v=m[2];if(v.startsWith('"'))v=JSON.parse(v);out[m[1]]=v;}
  return {kind,...out};
}
const nodePathOf=a=>a.parent===undefined?'.':a.parent==='.'?a.name:a.parent+'/'+a.name;
function nodeSections(text){
  return sections(text).map(s=>({...s,header:headerOf(s.text),a:attrs(headerOf(s.text))})).map(s=>({...s,isNode:s.a.kind==='node',path:s.a.kind==='node'?nodePathOf(s.a):null}));
}
const vec=(block,key)=>{const m=block.match(new RegExp('^'+key+' = Vector2\\(([-+\\d.eE]+), ([-+\\d.eE]+)\\)\\s*$','m'));return m?[Number(m[1]),Number(m[2])]:null;};
const flag=(block,key)=>{const m=block.match(new RegExp('^'+key+' = (true|false)\\s*$','m'));return m?m[1]==='true':null;};
// What the scene file says about one node; defaults are Godot's.
export function readNodeValues(block){
  const z=block.match(/^z_index = (-?\d+)\s*$/m);
  return {position:vec(block,'position')||[0,0],scale:vec(block,'scale')||[1,1],flip_h:flag(block,'flip_h')??false,flip_v:flag(block,'flip_v')??false,...(z?{z_index:Number(z[1])}:{})};
}
const close=(a,b)=>Math.abs(a-b)<1e-3;
function sameValues(file,expect){
  for(const k of ['position','scale'])if(expect[k]&&!(close(file[k][0],expect[k][0])&&close(file[k][1],expect[k][1])))return false;
  if(expect.z_index!==undefined&&(file.z_index??0)!==expect.z_index)return false;
  for(const k of ['flip_h','flip_v'])if(expect[k]!==undefined&&file[k]!==expect[k])return false;
  return true;
}
const fmt=n=>{const r=Number(Number(n).toFixed(4));return String(Object.is(r,-0)?0:r);};

// ---------- editability (the same rules are checked when editing starts and again before saving) ----------
// Returns {editable:true} or {editable:false, code, reason}. `text` is the scene file as it is on disk now.
export function checkEditable(text,nodePath,{forDelete=false}={}){
  const nodes=nodeSections(text),hits=nodes.filter(n=>n.isNode&&n.path===nodePath);
  if(hits.length!==1)return {editable:false,code:hits.length?'NODE_NOT_UNIQUE':'NODE_NOT_FOUND',reason:hits.length?'场景文件里有多个同路径节点，无法确定是哪一个。':'场景文件里找不到这个节点（可能是代码在运行时生成的）。'};
  const n=hits[0];
  const isInstance=n.a.instance!==undefined;
  if(!isInstance&&!EDITABLE_TYPES.includes(n.a.type))return {editable:false,code:'NOT_EDITABLE_TYPE',reason:'只支持直接修改 Sprite2D / AnimatedSprite2D 节点。'};
  if(forDelete){
    const name=n.a.name,kids=nodes.filter(o=>o.isNode&&o!==n&&o.a.parent!==undefined&&(o.a.parent===nodePath||o.a.parent.startsWith(nodePath+'/')));
    if(kids.length)return {editable:false,code:'HAS_CHILDREN',reason:'这个节点有子节点，直接删除会连带删除它们；请交给 AI。'};
    for(const s of nodes)if(s.a.kind==='connection'&&(s.a.from===nodePath||s.a.to===nodePath))return {editable:false,code:'HAS_CONNECTION',reason:'场景里有信号连接指向这个节点；请交给 AI。'};
    for(const s of nodes)if(s.a.kind==='editable'&&String(s.a.path||'')===nodePath)return {editable:false,code:'HAS_EDITABLE',reason:'这个节点被标记为可编辑子场景；请交给 AI。'};
    const refs=[...text.matchAll(/NodePath\("([^"]*)"\)/g)].map(m=>m[1]);
    if(refs.some(r=>r===nodePath||r.split('/').pop()===name&&r!=='.'))return {editable:false,code:'REFERENCED',reason:'场景里有其他节点用路径引用了它；请交给 AI。'};
  }
  // An official block (an instance carrying the kokora_prefab marker) may be put to front / back: its root takes the z_index, everything below follows. Other prefab instances may not.
  const isBlock=isInstance&&/^metadata\/kokora_prefab = "/m.test(n.text);
  return {editable:true,kind:isInstance?'instance':'sprite',type:n.a.type||null,canFlip:!isInstance,...(isBlock?{canOrder:true}:{}),values:readNodeValues(n.text)};
}

// Nodes in the scene file whose marker says the mechanism is still to be wired (metadata kokora_wiring = "pending").
export function wiringItems(text){
  const out=[];
  for(const n of nodeSections(text)){
    if(!n.isNode||!/^metadata\/kokora_wiring = "pending"\s*$/m.test(n.text))continue;
    const meta=k=>n.text.match(new RegExp('^metadata/'+k+' = "([^"]*)"\\s*$','m'))?.[1]||'';
    out.push({name:n.a.name,path:n.path,position:readNodeValues(n.text).position,asset:meta('kokora_asset'),hint:meta('kokora_hint'),placementId:meta('kokora_placement_id')});
  }
  return out;
}

// Paths of the nodes that the scene file itself instances from another scene (instance=ExtResource(...)).
export function instanceRoots(text){return nodeSections(text).filter(n=>n.isNode&&n.a.instance!==undefined).map(n=>n.path);}

// ---------- patch ----------
export const ADD_METADATA_KEYS=['kokora_wiring','kokora_asset','kokora_hint','kokora_prefab','kokora_name','kokora_about'];
// A block's display name and its one-sentence description are free text (any printable characters except quotes, backslashes and control characters), kept short.
const FREE_TEXT_KEYS={kokora_name:64,kokora_about:120};
function validateAdd(op){
  const bad=(code,extra={})=>{throw new SceneEditError(code,{path:op.path,...extra});};
  const parentOk=typeof op.parent==='string'&&(op.parent==='.'||(!op.parent.startsWith('/')&&!/[\x00-\x1f"]/.test(op.parent)&&!op.parent.split('/').includes('..')&&!op.parent.split('/').includes('')));
  if(!parentOk||typeof op.name!=='string'||!/^[\p{L}\p{N}_-]{1,64}$/u.test(op.name)||op.path!==(op.parent==='.'?op.name:op.parent+'/'+op.name))bad('OP_PATH_INVALID');
  const isInstance=op.instance!==undefined;
  if(isInstance){
    if(op.texture!==undefined||op.textureUid!==undefined)bad('OP_INSTANCE_INVALID');
    if(typeof op.instance!=='string'||!/^res:\/\/[^\x00-\x1f"\\:?#%]+\.tscn$/.test(op.instance)||op.instance.slice(6).split('/').some(x=>!x||x==='.'||x==='..'))bad('OP_INSTANCE_INVALID');
  }else if(typeof op.texture!=='string'||!/^res:\/\/[^\x00-\x1f"\\:?#%]+\.png$/.test(op.texture)||op.texture.slice(6).split('/').some(x=>!x||x==='.'||x==='..'))bad('OP_TEXTURE_INVALID');
  if(typeof op.placementId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(op.placementId))bad('OP_VALUES_INVALID');
  if(op.textureUid!==undefined&&(typeof op.textureUid!=='string'||!/^uid:\/\/[a-z0-9]{1,40}$/.test(op.textureUid)))bad('OP_VALUES_INVALID');
  if(op.metadata!==undefined){
    const m=op.metadata;
    const textOk=(k,v)=>typeof v==='string'&&(FREE_TEXT_KEYS[k]?[...v].length>=1&&[...v].length<=FREE_TEXT_KEYS[k]&&!/["\\\u0000-\u001f\u007f]/.test(v):/^[\p{L}\p{N}_.:#@ /-]{1,200}$/u.test(v));
    if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(k=>!ADD_METADATA_KEYS.includes(k))||Object.entries(m).some(([k,v])=>!textOk(k,v)))bad('OP_VALUES_INVALID');
  }
  const a=op.after,pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
  if(op.before!==null&&op.before!==undefined||!a||typeof a!=='object'||!pair(a.position))bad('OP_VALUES_INVALID');
  if(a.scale!==undefined&&(!pair(a.scale)||a.scale.some(v=>Math.abs(v)<SCALE_MIN||Math.abs(v)>SCALE_MAX)))bad('OP_SCALE_OUT_OF_RANGE');
  if(a.z_index!==undefined&&(!Number.isInteger(a.z_index)||a.z_index < -4096||a.z_index > 4096))bad('OP_VALUES_INVALID');
  for(const k of ['flip_h','flip_v'])if(a[k]!==undefined&&typeof a[k]!=='boolean')bad('OP_VALUES_INVALID');
  if(isInstance&&(a.flip_h===true||a.flip_v===true))bad('OP_VALUES_INVALID');   // a block is never flipped (its draw order may be changed: z_index on the root)
}
function validateOp(op){
  if(op&&op.kind==='add'&&typeof op.path==='string'&&op.path&&!/[\x00-\x1f]/.test(op.path)&&!op.path.startsWith('/')&&!op.path.split('/').includes('..'))return validateAdd(op);
  if(!op||typeof op.path!=='string'||!op.path||/[\x00-\x1f]/.test(op.path)||op.path.startsWith('/')||op.path.split('/').includes('..'))throw new SceneEditError('OP_PATH_INVALID',{path:op?.path});
  if(!['edit','delete'].includes(op.kind))throw new SceneEditError('OP_KIND_UNSUPPORTED',{kind:op.kind});
  const before=op.before;if(!before||typeof before!=='object')throw new SceneEditError('OP_BEFORE_MISSING',{path:op.path});
  const pair=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
  for(const side of op.kind==='edit'?[op.before,op.after]:[op.before]){
    if(!side||typeof side!=='object')throw new SceneEditError('OP_VALUES_INVALID',{path:op.path});
    if(side.z_index!==undefined&&(!Number.isInteger(side.z_index)||side.z_index < -4096||side.z_index > 4096))throw new SceneEditError('OP_VALUES_INVALID',{path:op.path});
    if(side.position!==undefined&&!pair(side.position))throw new SceneEditError('OP_VALUES_INVALID',{path:op.path});
    if(side.scale!==undefined&&(!pair(side.scale)||side.scale.some(v=>Math.abs(v)<SCALE_MIN||Math.abs(v)>SCALE_MAX)))throw new SceneEditError('OP_SCALE_OUT_OF_RANGE',{path:op.path});
    for(const k of ['flip_h','flip_v'])if(side[k]!==undefined&&typeof side[k]!=='boolean')throw new SceneEditError('OP_VALUES_INVALID',{path:op.path});
  }
}
// Returns the new text. Throws SceneEditError for anything that is not exactly what the staged change set says.
export function applyOps(text,ops){
  if(!Array.isArray(ops)||!ops.length)throw new SceneEditError('NOTHING_TO_SAVE');
  if(new Set(ops.map(o=>o?.path)).size!==ops.length)throw new SceneEditError('OP_DUPLICATE_PATH');
  const eol=eolOf(text),nodes=nodeSections(text),edits=[],adds=ops.filter(o=>o?.kind==='add');
  for(const op of ops){
    validateOp(op);
    if(op.kind==='add')continue;
    const chk=checkEditable(text,op.path,{forDelete:op.kind==='delete'});
    if(!chk.editable)throw new SceneEditError('NOT_EDITABLE',{path:op.path,code:chk.code,reason:chk.reason});
    const n=nodes.find(x=>x.isNode&&x.path===op.path),cur=readNodeValues(n.text);
    if(chk.kind==='instance'&&op.kind==='edit'&&(op.after.flip_h!==undefined&&op.after.flip_h!==op.before.flip_h||op.after.flip_v!==undefined&&op.after.flip_v!==op.before.flip_v))throw new SceneEditError('NOT_EDITABLE',{path:op.path,code:'INSTANCE_CANNOT_FLIP',reason:'预制体实例整体不支持翻转。'});
    if(op.kind==='edit'&&op.after.z_index!==undefined&&op.after.z_index!==(op.before.z_index??0)){
      if(!(chk.kind==='sprite'||chk.canOrder===true)||nodes.some(x=>x.isNode&&x.path.startsWith(op.path+'/')))throw new SceneEditError('NOT_EDITABLE',{path:op.path,reason:'仅支持没有子节点的独立 Sprite2D / AnimatedSprite2D 绘制排序。'});
      if(op.before.z_index===undefined)throw new SceneEditError('OP_BEFORE_MISSING',{path:op.path});
    }
    if(!sameValues(cur,op.before))throw new SceneEditError('VALUE_CHANGED',{path:op.path,file:cur,expected:op.before});
    if(op.kind==='delete'){edits.push({start:n.start,end:n.end,replace:''});continue;}
    let block=n.text;const set=(key,value,isDefault)=>{
      const re=new RegExp('^'+key+' = .*(\\r?\\n|$)','m'),has=re.test(block);
      if(value===null||isDefault){if(has)block=block.replace(re,'');return;}
      const line=key+' = '+value;
      if(has)block=block.replace(re,(_m,nl)=>line+nl);
      else{const first=block.search(/\r?\n/);block=first<0?block+eol+line+eol:block.slice(0,first)+eol+line+block.slice(first);}
    };
    const a=op.after;
    if(a.position)set('position','Vector2('+fmt(a.position[0])+', '+fmt(a.position[1])+')',a.position[0]===0&&a.position[1]===0);
    if(a.z_index!==undefined)set('z_index',String(a.z_index),a.z_index===0);
    if(a.scale)set('scale','Vector2('+fmt(a.scale[0])+', '+fmt(a.scale[1])+')',a.scale[0]===1&&a.scale[1]===1);
    for(const k of ['flip_h','flip_v'])if(a[k]!==undefined)set(k,a[k]?'true':null,false);
    edits.push({start:n.start,end:n.end,replace:block});
  }
  if(adds.length)edits.push(...addEdits(text,nodes,adds,eol));
  edits.sort((x,y)=>y.start-x.start||y.end-x.end);
  let out=text;for(const e of edits)out=out.slice(0,e.start)+e.replace+out.slice(e.end);
  return out;
}
// Insert `body` (which ends with an end-of-line) at `pos`, keeping one blank line between sections.
function blockInsert(text,pos,body,eol){
  const before=text.slice(0,pos),lead=before.endsWith(eol+eol)?'':before.endsWith('\n')?eol:eol+eol;
  return lead+body+(pos<text.length?eol:'');
}
function addEdits(text,nodes,adds,eol){
  const head=nodes[0];
  if(!head||head.start!==0||head.a.kind!=='gd_scene')throw new SceneEditError('SCENE_FORMAT_UNSUPPORTED');
  const exts=nodes.filter(s=>s.a.kind==='ext_resource'),ids=new Set(exts.map(s=>s.a.id)),byPath=new Map(exts.filter(s=>s.a.type==='Texture2D'&&s.a.path).map(s=>[s.a.path,s.a.id])),byScene=new Map(exts.filter(s=>s.a.type==='PackedScene'&&s.a.path).map(s=>[s.a.path,s.a.id]));
  const fresh=[],blocks=[],taken=new Set();
  for(const op of adds){
    const fail=(code,reason)=>{throw new SceneEditError('NOT_EDITABLE',{path:op.path,code,reason});};
    const parent=nodes.find(n=>n.isNode&&n.path===op.parent);
    if(!parent)fail('PARENT_NOT_FOUND','场景文件里找不到要放进去的父节点。');
    if(parent.a.instance!==undefined||!['Node2D','Node'].includes(parent.a.type))fail('PARENT_NOT_EDITABLE','只能放进场景里直接写出的 Node2D / Node 节点下面。');
    if(nodes.some(n=>n.isNode&&n.path===op.path)||taken.has(op.path))fail('NODE_EXISTS','场景里已经有同名节点。');
    taken.add(op.path);
    if(op.instance!==undefined){
      // M4a: a block = an instance of its scene. One ext_resource per scene file (shared by every instance); the node has no type and no texture.
      let sid=byScene.get(op.instance);
      if(!sid){for(let n=ids.size+1;;n++){sid=extIdFor(op.instance,n);if(!ids.has(sid))break;}ids.add(sid);byScene.set(op.instance,sid);fresh.push('[ext_resource type="PackedScene" path="'+op.instance+'" id="'+sid+'"]');}
      const ia=op.after,il=['[node name="'+op.name+'" parent="'+op.parent+'" instance=ExtResource("'+sid+'")]'];
      if(!(ia.position[0]===0&&ia.position[1]===0))il.push('position = Vector2('+fmt(ia.position[0])+', '+fmt(ia.position[1])+')');
      if(ia.z_index)il.push('z_index = '+ia.z_index);
      if(ia.scale&&!(ia.scale[0]===1&&ia.scale[1]===1))il.push('scale = Vector2('+fmt(ia.scale[0])+', '+fmt(ia.scale[1])+')');
      il.push('metadata/kokora_placement_id = "'+op.placementId+'"');
      for(const k of ADD_METADATA_KEYS)if(op.metadata?.[k]!==undefined)il.push('metadata/'+k+' = "'+op.metadata[k]+'"');
      blocks.push(il.join(eol)+eol);continue;
    }
    let id=byPath.get(op.texture);
    if(!id){
      for(let n=ids.size+1;;n++){id=extIdFor(op.texture,n);if(!ids.has(id))break;}
      ids.add(id);byPath.set(op.texture,id);fresh.push('[ext_resource type="Texture2D"'+(op.textureUid?' uid="'+op.textureUid+'"':'')+' path="'+op.texture+'" id="'+id+'"]');
    }
    const a=op.after,lines=['[node name="'+op.name+'" type="Sprite2D" parent="'+op.parent+'"]'];
    if(!(a.position[0]===0&&a.position[1]===0))lines.push('position = Vector2('+fmt(a.position[0])+', '+fmt(a.position[1])+')');
    if(a.z_index)lines.push('z_index = '+a.z_index);
    if(a.scale&&!(a.scale[0]===1&&a.scale[1]===1))lines.push('scale = Vector2('+fmt(a.scale[0])+', '+fmt(a.scale[1])+')');
    for(const k of ['flip_h','flip_v'])if(a[k])lines.push(k+' = true');
    lines.push('texture = ExtResource("'+id+'")','metadata/kokora_placement_id = "'+op.placementId+'"');
    for(const k of ADD_METADATA_KEYS)if(op.metadata?.[k]!==undefined)lines.push('metadata/'+k+' = "'+op.metadata[k]+'"');
    blocks.push(lines.join(eol)+eol);
  }
  const out=[],lastNode=[...nodes].reverse().find(s=>s.isNode);
  if(!lastNode)throw new SceneEditError('SCENE_FORMAT_UNSUPPORTED');
  const m=head.header.match(/load_steps=(\d+)/);
  if(fresh.length&&m){const at=head.start+m.index+'load_steps='.length;out.push({start:at,end:at+m[1].length,replace:String(Number(m[1])+fresh.length)});}
  if(fresh.length){
    if(exts.length){
      const last=exts[exts.length-1],hdrEnd=last.start+last.header.length,nl=text.startsWith('\r\n',hdrEnd)?2:text.startsWith('\n',hdrEnd)?1:0;
      out.push({start:hdrEnd+nl,end:hdrEnd+nl,replace:(nl?'':eol)+fresh.join(eol)+eol});
    }else out.push({start:head.end,end:head.end,replace:blockInsert(text,head.end,fresh.join(eol)+eol,eol)});
  }
  out.push({start:lastNode.end,end:lastNode.end,replace:blockInsert(text,lastNode.end,blocks.join(eol),eol)});
  return out;
}
// Independent check of a written file against the original: every section outside the edited nodes is byte-identical, edited nodes carry exactly the
// requested values, deleted nodes are gone and nothing else was added.
export function verifyResult(before,after,ops){
  const b=nodeSections(before),a=nodeSections(after),touched=new Set(ops.map(o=>o.path)),issues=[];
  const adds=ops.filter(o=>o.kind==='add'),bIds=new Set(b.filter(s=>s.a.kind==='ext_resource').map(s=>s.a.id));
  const newExt=a.filter(s=>s.a.kind==='ext_resource'&&!bIds.has(s.a.id)),addPaths=new Set(adds.map(o=>o.path));
  const isTouched=s=>s.isNode&&touched.has(s.path),bKeep=b.filter(s=>!isTouched(s)),aKeep=a.filter(s=>!isTouched(s)&&!newExt.includes(s));
  // With adds, a section next to an insertion gains/loses only its trailing blank lines and the scene header's load_steps changes.
  const same=(x,y)=>adds.length?x.replace(/load_steps=\d+/,'load_steps=N').trimEnd()===y.replace(/load_steps=\d+/,'load_steps=N').trimEnd():x===y;
  if(aKeep.length!==bKeep.length)issues.push('SECTION_COUNT_CHANGED');
  else bKeep.forEach((s,i)=>{if(!same(s.text,aKeep[i].text))issues.push('UNTOUCHED_SECTION_CHANGED:'+(s.path||s.header));});
  if(adds.length){
    const want=new Set(adds.filter(o=>o.instance===undefined).map(o=>o.texture)),wantScenes=new Set(adds.filter(o=>o.instance!==undefined).map(o=>o.instance)),bHas=new Set(b.filter(s=>s.a.kind==='ext_resource'&&s.a.type==='Texture2D').map(s=>s.a.path)),bHasScenes=new Set(b.filter(s=>s.a.kind==='ext_resource'&&s.a.type==='PackedScene').map(s=>s.a.path));
    if(newExt.some(s=>!((s.a.type==='Texture2D'&&want.has(s.a.path)&&!bHas.has(s.a.path))||(s.a.type==='PackedScene'&&wantScenes.has(s.a.path)&&!bHasScenes.has(s.a.path)))))issues.push('UNEXPECTED_EXT_RESOURCE');
    if(new Set(newExt.map(s=>s.a.path)).size!==newExt.length)issues.push('DUPLICATE_EXT_RESOURCE');
    const hb=b[0].header.match(/load_steps=(\d+)/),ha=a[0].header.match(/load_steps=(\d+)/);
    if(hb?Number(ha?.[1])!==Number(hb[1])+newExt.length:!!ha)issues.push('LOAD_STEPS_WRONG');
  }
  for(const op of ops){
    if(op.kind==='add'){
      const n=a.find(s=>s.isNode&&s.path===op.path);if(!n){issues.push('MISSING:'+op.path);continue;}
      if(op.instance!==undefined){
        const iid=String(n.a.instance||'').match(/^ExtResource\("([^"]+)"\)$/)?.[1],ires=a.find(s=>s.a.kind==='ext_resource'&&s.a.id===iid);
        if(n.a.type!==undefined||n.a.parent!==op.parent||/^texture = /m.test(n.text))issues.push('ADD_HEADER_WRONG:'+op.path);
        if(!ires||ires.a.type!=='PackedScene'||ires.a.path!==op.instance)issues.push('ADD_INSTANCE_WRONG:'+op.path);
      }else{
      const tex=n.text.match(/^texture = ExtResource\("([^"]+)"\)\s*$/m)?.[1],res=a.find(s=>s.a.kind==='ext_resource'&&s.a.id===tex);
      if(n.a.type!=='Sprite2D'||n.a.parent!==op.parent)issues.push('ADD_HEADER_WRONG:'+op.path);
      if(!res||res.a.path!==op.texture)issues.push('ADD_TEXTURE_WRONG:'+op.path);
      }
      if(!n.text.includes('metadata/kokora_placement_id = "'+op.placementId+'"'))issues.push('ADD_ID_MISSING:'+op.path);
      for(const k of ADD_METADATA_KEYS)if(op.metadata?.[k]!==undefined&&!n.text.includes('metadata/'+k+' = "'+op.metadata[k]+'"'))issues.push('ADD_METADATA_MISSING:'+k);
      if(!sameValues(readNodeValues(n.text),op.after))issues.push('VALUE_MISMATCH:'+op.path);
      continue;
    }
    const n=a.find(s=>s.isNode&&s.path===op.path);
    if(op.kind==='delete'){if(n)issues.push('NOT_DELETED:'+op.path);continue;}
    if(!n){issues.push('MISSING:'+op.path);continue;}
    if(!sameValues(readNodeValues(n.text),op.after))issues.push('VALUE_MISMATCH:'+op.path);
    const old=b.find(s=>s.isNode&&s.path===op.path);if(old&&old.header!==n.header)issues.push('HEADER_CHANGED:'+op.path);
  }
  return issues;
}

// ---------- files ----------
export function resolveScene(root,scene){
  if(typeof scene!=='string'||!scene.startsWith('res://')||!scene.endsWith('.tscn')||/[\x00-\x1f\\?#%]/.test(scene))throw new SceneEditError('SCENE_PATH_INVALID');
  const parts=scene.slice(6).split('/');if(parts.some(p=>!p||p==='.'||p==='..'||p.includes(':')))throw new SceneEditError('SCENE_PATH_INVALID');
  const base=fs.realpathSync(root),file=path.join(base,...parts);
  if(!fs.existsSync(file))throw new SceneEditError('SCENE_NOT_FOUND');
  const real=fs.realpathSync(file),rel=path.relative(base,real);
  if(rel.startsWith('..')||path.isAbsolute(rel)||!fs.statSync(real).isFile())throw new SceneEditError('SCENE_PATH_INVALID');
  return real;
}
const dirFor=(state,projectId)=>path.join(state,'scene-edits',String(projectId).replace(/[^A-Za-z0-9._-]/g,'_'));
const readJson=(file,fallback)=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw new SceneEditError('STATE_UNREADABLE',{file});}};
function writeJsonAtomic(file,value){const tmp=file+'.tmp';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(value,null,1));fs.renameSync(tmp,file);}
function replaceFileAtomic(file,bytes,{beforeRename}={}){
  const tmp=file+'.kokora-save.tmp';
  fs.writeFileSync(tmp,bytes,{flag:'wx'});
  try{
    if(fingerprint(fs.readFileSync(tmp))!==fingerprint(bytes))throw new SceneEditError('TEMP_VERIFY_FAILED');
    beforeRename?.(file);
    fs.renameSync(tmp,file);
  }catch(e){fs.rmSync(tmp,{force:true});throw e;}
}

// A save that was cut short (worker killed by the queue timeout, power loss) leaves a journal. Settle it before doing anything else.
export function recoverJournal({state,projectId}){
  const dir=dirFor(state,projectId),jf=path.join(dir,'pending.json'),j=readJson(jf,null);
  if(!j)return {recovered:false};
  const records=readJson(path.join(dir,'records.json'),{records:[]});
  let cur=null;try{cur=fingerprint(fs.readFileSync(j.file));}catch{}
  let outcome;
  if(cur===j.afterFp){
    if(!records.records.some(r=>r.id===j.opId))records.records.push({...j.record,recoveredFromJournal:true});
    writeJsonAtomic(path.join(dir,'records.json'),{records:records.records.slice(-MAX_RECORDS)});outcome='COMPLETED_RECORDED';
  }else if(cur===j.beforeFp)outcome='NOT_APPLIED';
  else outcome='FILE_CHANGED_BY_OTHERS';
  fs.rmSync(j.tmp||'',{force:true});fs.rmSync(jf,{force:true});
  return {recovered:true,outcome,opId:j.opId};
}

export function saveScene({root,state,projectId,scene,baseFp,ops,now=()=>new Date(),opId=crypto.randomUUID(),hooks={}}){
  recoverJournal({state,projectId});
  const file=resolveScene(root,scene),bytes=fs.readFileSync(file),curFp=fingerprint(bytes);
  if(curFp!==baseFp)throw new SceneEditError('FILE_CHANGED',{expected:baseFp,actual:curFp});
  const text=bytes.toString('utf8');if(!Buffer.from(text,'utf8').equals(bytes))throw new SceneEditError('NOT_UTF8_ROUNDTRIP');
  const nextText=applyOps(text,ops),next=Buffer.from(nextText,'utf8'),dir=dirFor(state,projectId),backups=path.join(dir,'backups');
  const issues=verifyResult(text,nextText,ops);if(issues.length)throw new SceneEditError('PATCH_SELF_CHECK_FAILED',{issues});
  fs.mkdirSync(backups,{recursive:true});
  const stamp=now().toISOString().replace(/[:.]/g,'-'),backup=path.join(backups,stamp+'-'+opId.slice(0,8)+'-'+path.basename(file));
  fs.writeFileSync(backup,bytes);if(fingerprint(fs.readFileSync(backup))!==curFp)throw new SceneEditError('BACKUP_VERIFY_FAILED');
  const afterFp=fingerprint(next),record={id:opId,time:now().toISOString(),scene,kind:'save',beforeFp:curFp,afterFp,backup,undone:false,
    ops:ops.map(o=>({kind:o.kind,path:o.path,before:o.before??null,after:o.after??null,...(o.kind==='add'?{texture:o.texture,instance:o.instance,parent:o.parent,placementId:o.placementId,...(o.metadata?{metadata:o.metadata}:{})}:{})}))};
  const tmp=file+'.kokora-save.tmp',jf=path.join(dir,'pending.json');
  writeJsonAtomic(jf,{opId,file,beforeFp:curFp,afterFp,backup,tmp,record,startedAt:SAVE_TIMEOUT_NOTE});
  let wrote=false;
  try{
    replaceFileAtomic(file,next,{beforeRename:f=>{hooks.beforeRename?.(f);if(fingerprint(fs.readFileSync(f))!==curFp)throw new SceneEditError('FILE_CHANGED_DURING_SAVE',{actual:fingerprint(fs.readFileSync(f))});}});
    wrote=true;const after=fs.readFileSync(file);
    if(hooks.afterWrite)hooks.afterWrite(file);
    const reread=fs.readFileSync(file);
    if(!reread.equals(next)||after.length!==next.length)throw new SceneEditError('REREAD_MISMATCH');
    const issues2=verifyResult(text,reread.toString('utf8'),ops);if(issues2.length)throw new SceneEditError('VERIFY_FAILED',{issues:issues2});
  }catch(e){
    // Roll back to the backup (only if the file is not already the original) and say so.
    let rolledBack=false,rollbackError=null;
    try{
      // Only a file that WE already replaced is rolled back; if the failure came before the rename the file is not ours to touch.
      const now2=fingerprint(fs.readFileSync(file));
      if(wrote&&now2!==curFp){replaceFileAtomic(file,bytes);rolledBack=fingerprint(fs.readFileSync(file))===curFp;}
      else rolledBack=now2===curFp;
    }catch(err){rollbackError=String(err.message||err);}
    fs.rmSync(tmp,{force:true});fs.rmSync(jf,{force:true});
    throw Object.assign(e instanceof SceneEditError?e:new SceneEditError('SAVE_FAILED',{message:String(e.message||e)}),{rolledBack,rollbackError});
  }
  const rf=path.join(dir,'records.json'),records=readJson(rf,{records:[]}).records;records.push(record);
  writeJsonAtomic(rf,{records:records.slice(-MAX_RECORDS)});fs.rmSync(jf,{force:true});
  pruneBackups(dir);
  return {afterFp,beforeFp:curFp,backup,record,bytesBefore:bytes.length,bytesAfter:next.length};
}
function pruneBackups(dir){
  const bdir=path.join(dir,'backups');if(!fs.existsSync(bdir))return;
  const files=fs.readdirSync(bdir).map(f=>({f,m:fs.statSync(path.join(bdir,f)).mtimeMs})).sort((x,y)=>y.m-x.m).slice(KEEP_BACKUPS);
  for(const x of files)fs.rmSync(path.join(bdir,x.f),{force:true});
}
// The newest save that can still be undone, and whether it can be undone right now.
export function lastSaveInfo({root,state,projectId}){
  recoverJournal({state,projectId});
  const records=readJson(path.join(dirFor(state,projectId),'records.json'),{records:[]}).records;
  const saved=savedObjects(records);
  const last=[...records].reverse().find(r=>r.kind==='save'&&!r.undone);
  if(!last)return {available:false,reason:'没有可撤销的保存。',saved};
  if(!fs.existsSync(last.backup))return {available:false,reason:'这次保存的备份已按“保留最近 20 次”清理，无法撤销。',record:summary(last),saved};
  let cur=null;try{cur=fingerprint(fs.readFileSync(resolveScene(root,last.scene)));}catch{}
  if(cur!==last.afterFp)return {available:false,conflict:true,reason:'场景文件在保存之后被 AI 或其他程序改过，为避免覆盖，不能撤销。',record:summary(last),saved};
  return {available:true,record:summary(last),saved};
}
// Scene → node paths whose position/scale a save (not undone) has written. Only these are checked for script control.
function savedObjects(records){
  const out={};
  for(const r of records)if(r.kind==='save'&&!r.undone)for(const op of r.ops||[])if(op.kind!=='delete'&&(out[r.scene]||(out[r.scene]=[])).indexOf(op.path)<0)out[r.scene].push(op.path);
  return out;
}
// Compares what the scene file says with what the running game has for the same node. A difference means game code sets the value
// every run, so a change made in the view would not take effect. Returns the differing keys ('position' / 'scale').
export function scriptOverride(file,live){
  const out=[];
  for(const [k,tol] of [['position',0.5],['scale',0.01]])if(file?.[k]&&live?.[k]&&(Math.abs(file[k][0]-live[k][0])>tol||Math.abs(file[k][1]-live[k][1])>tol))out.push(k);
  return out;
}
const summary=r=>({id:r.id,time:r.time,scene:r.scene,count:r.ops.length});
export function undoLastSave({root,state,projectId,now=()=>new Date(),hooks={}}){
  const info=lastSaveInfo({root,state,projectId});
  if(!info.available)throw new SceneEditError(info.conflict?'UNDO_CONFLICT':'NOTHING_TO_UNDO',{reason:info.reason});
  const dir=dirFor(state,projectId),rf=path.join(dir,'records.json'),records=readJson(rf,{records:[]}).records,last=records.find(r=>r.id===info.record.id);
  const file=resolveScene(root,last.scene),cur=fs.readFileSync(file),old=fs.readFileSync(last.backup);
  if(fingerprint(old)!==last.beforeFp)throw new SceneEditError('BACKUP_CORRUPT');
  const safety=path.join(dir,'backups',now().toISOString().replace(/[:.]/g,'-')+'-pre-undo-'+path.basename(file));fs.mkdirSync(path.dirname(safety),{recursive:true});fs.writeFileSync(safety,cur);
  replaceFileAtomic(file,old,{beforeRename:f=>{hooks.beforeRename?.(f);if(fingerprint(fs.readFileSync(f))!==last.afterFp)throw new SceneEditError('UNDO_CONFLICT',{reason:'场景文件在撤销过程中被改动。'});}});
  if(fingerprint(fs.readFileSync(file))!==last.beforeFp)throw new SceneEditError('UNDO_VERIFY_FAILED');
  last.undone=true;records.push({id:crypto.randomUUID(),time:now().toISOString(),scene:last.scene,kind:'undo-save',undoes:last.id,beforeFp:last.afterFp,afterFp:last.beforeFp,ops:[],undone:true});
  writeJsonAtomic(rf,{records:records.slice(-MAX_RECORDS)});
  return {restoredFp:last.beforeFp,scene:last.scene,undid:summary(last)};
}

// ---------- placement records for the planner ----------
const OP_LABEL={move:'移动',scale:'缩放','flip-h':'水平翻转','flip-v':'垂直翻转',delete:'删除',add:'新增'};
function kindsOf(op){
  if(op.kind==='delete')return ['delete'];
  if(op.kind==='add')return ['add'];
  const out=[],b=op.before||{},a=op.after||{},diff=(x,y)=>x&&y&&(Math.abs(x[0]-y[0])>1e-3||Math.abs(x[1]-y[1])>1e-3);
  if(diff(b.position,a.position))out.push('move');if(diff(b.scale,a.scale))out.push('scale');
  if(b.flip_h!==undefined&&b.flip_h!==a.flip_h)out.push('flip-h');if(b.flip_v!==undefined&&b.flip_v!==a.flip_v)out.push('flip-v');
  return out.length?out:['move'];
}
export function placementRecords({state,projectId,limit=20}){
  const records=readJson(path.join(dirFor(state,projectId),'records.json'),{records:[]}).records.filter(r=>r.kind==='save');
  const out=[];
  for(const r of records.slice(-limit).reverse())for(const op of r.ops)out.push({time:r.time,scene:r.scene,object:op.path,action:kindsOf(op).map(k=>OP_LABEL[k]).join('+'),before:op.before,after:op.after,undone:!!r.undone});
  return out.slice(0,limit);
}

// ---------- Godot editor ----------
// True when a Godot *editor* process of this project is running (preview processes carry --script and the Hub's own headless imports carry --headless; neither is counted).
export function godotEditorOpen(root,{exec=execFile}={}){
  return new Promise(resolve=>{
    exec('powershell.exe',['-NoProfile','-Command',"Get-CimInstance Win32_Process | Where-Object {$_.Name -like 'Godot*'} | Select-Object CommandLine | ConvertTo-Json -Compress"],{windowsHide:true,timeout:10000},(err,stdout)=>{
      if(err||!stdout.trim())return resolve(false);
      let list;try{list=[JSON.parse(stdout)].flat();}catch{return resolve(false);}
      const want=path.resolve(root).replaceAll('\\','/').toLowerCase();
      resolve(list.some(p=>{const c=String(p.CommandLine||'').replaceAll('\\','/').toLowerCase();return c.includes(want)&&/(^|\s)(--editor|-e)(\s|$)/.test(c)&&!/(^|\s)--headless(\s|$)/.test(c)&&!c.includes('--script');}));
    });
  });
}
