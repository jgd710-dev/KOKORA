import {digest} from './catalog.mjs';
import {layoutDelta} from '../godot/scene-layout-contract.mjs';
export const arenaBindingVersion='kokora.arena-visual/1';
const parent='Arena/KokoraVisuals';
const rootBlock='[node name="KokoraVisuals" type="Node2D" parent="Arena"]\nmetadata/kokora_binding = "'+arenaBindingVersion+'"\n';
const textureId=m=>'kokora_'+digest(m.moduleId).slice(0,12);
const number=v=>{if(!Number.isFinite(v))throw Error('坐标无效');return String(v);};
const vector=(x,y)=>'Vector2('+number(x)+', '+number(y)+')';
function nodeChunks(text){
  const starts=[...text.matchAll(/^\[node [^\r\n]*\]\r?\n/gm)];
  return starts.map((m,i)=>({start:m.index,end:starts[i+1]?.index??text.length,text:text.slice(m.index,starts[i+1]?.index??text.length),header:m[0]}));
}
const attribute=(header,key)=>header.match(new RegExp('(?:^|\\s)'+key+'="([^"]*)"'))?.[1];
const nodePath=c=>{const parent=attribute(c.header,'parent');return parent==='.'?attribute(c.header,'name'):parent+'/'+attribute(c.header,'name');};
const readVector=(text,key,fallback)=>{const m=text.match(new RegExp('^'+key+' = Vector2\\(([-+.0-9eE]+),\\s*([-+.0-9eE]+)\\)','m'));return m?[Number(m[1]),Number(m[2])]:fallback;};
function blocks(p,module){
  const name=p.placementId;
  let text='[node name="'+name+'" type="Node2D" parent="'+parent+'"]\nposition = '+vector(p.x,p.y)+'\nscale = '+vector(p.scale??1,p.scale??1)+'\nmetadata/kokora_placement = "'+name+'"\nmetadata/kokora_module = "'+module.moduleId+'"\n';
  if(module.role==='ground-region') {
    for(let y=0;y<3;y++)for(let x=0;x<3;x++) {
      const hex=module.colors[(x+y)%2]?.slice(1);
      if(!/^[0-9a-f]{6}$/i.test(hex||''))throw Error('地面真实色值不可用');
      const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      text+='\n[node name="Cell_'+x+'_'+y+'" type="Polygon2D" parent="'+parent+'/'+name+'"]\nposition = '+vector(x*64,y*64)+'\npolygon = PackedVector2Array(0, 0, 64, 0, 64, 64, 0, 64)\ncolor = Color('+rgb.join(', ')+', 1)\n';
    }
  }else text+='\n[node name="Visual" type="Sprite2D" parent="'+parent+'/'+name+'"]\ntexture = ExtResource("'+textureId(module)+'")\ncentered = false\n';
  return text;
}
export function arenaDelta(draft,modules,mode,ids=[]) {
  const compact=p=>({placementId:p.placementId,moduleId:p.moduleId,x:p.x,y:p.y});
  const previous=draft.lastAppliedSceneLayout||[];
  // R7 owns selection and ChangeSet targeting. Visual scale remains an explicit
  // P4 field; it is not sent into the protected generic instance contract.
  const base=layoutDelta({...draft,mappingMode:'GODOT_2D_LOCAL',modules,placements:draft.placements.map(compact),lastAppliedSceneLayout:previous.map(compact)},mode,ids);
  const delta=base.targets.flatMap(targetId=>{
    const before=previous.find(p=>p.placementId===targetId)||null,after=draft.placements.find(p=>p.placementId===targetId)||null;
    return JSON.stringify(before)===JSON.stringify(after)?[]:[{kind:!before?'ADD':!after?'REMOVE':before.moduleId!==after.moduleId?'REPLACE':'MOVE',targetId,before,after}];
  });
  return {delta,targets:base.targets,placements:[...previous.filter(p=>!base.targets.includes(p.placementId)),...draft.placements.filter(p=>base.targets.includes(p.placementId))]};
}
export function patchArena(text,draft,modules,delta) {
  if(!text.includes('[node name="Arena"'))throw Error('场景缺少真实 Arena');
  const own=rootBlock.trimEnd(),roots=nodeChunks(text).filter(c=>nodePath(c)===parent);
  if(roots.length>1||roots.some(c=>attribute(c.header,'type')!=='Node2D'||!c.text.includes('metadata/kokora_binding = "'+arenaBindingVersion+'"')))throw Error('场景视觉子树身份冲突');
  // The pinned Candidate ends in a literal backslash-n marker. It is harmless
  // at EOF but Godot consumes a following node header as its value. Preserve
  // that legacy suffix at EOF rather than appending new nodes after it.
  const suffix=text.match(/\r?\n\\n\s*$/)?.[0]||'';
  let next=suffix?text.slice(0,-suffix.length):text;
  if(!roots.length)next=next.trimEnd()+'\n\n'+rootBlock;
  for(const d of delta) {
    const module=modules.find(m=>m.moduleId===(d.after||d.before).moduleId);
    if(!module)throw Error('素材未登记');
    if(d.before){
      const owned=nodeChunks(next).filter(c=>nodePath(c)===parent+'/'+d.targetId||nodePath(c).startsWith(parent+'/'+d.targetId+'/'));
      const target=owned.filter(c=>nodePath(c)===parent+'/'+d.targetId);
      const position=target.length===1?readVector(target[0].text,'position',[0,0]):null,scale=target.length===1?readVector(target[0].text,'scale',[1,1]):null;
      if(target.length!==1||attribute(target[0].header,'type')!=='Node2D'||!target[0].text.includes('metadata/kokora_placement = "'+d.targetId+'"')||!target[0].text.includes('metadata/kokora_module = "'+d.before.moduleId+'"')||position[0]!==d.before.x||position[1]!==d.before.y||scale[0]!== (d.before.scale??1)||scale[1]!== (d.before.scale??1))throw Error('对象文件身份或保存内容已变化，禁止同名覆盖');
      if(d.after&&d.before.moduleId===d.after.moduleId){
        const chunk=target[0];let changed=chunk.text;
        for(const [key,value] of [['position',vector(d.after.x,d.after.y)],['scale',vector(d.after.scale??1,d.after.scale??1)]]){
          const line=new RegExp('^'+key+' = [^\\r\\n]*','m');changed=line.test(changed)?changed.replace(line,key+' = '+value):changed.trimEnd()+'\n'+key+' = '+value+'\n';
        }
        next=next.slice(0,chunk.start)+changed+next.slice(chunk.end);continue;
      }
      for(const chunk of owned.reverse())next=next.slice(0,chunk.start)+next.slice(chunk.end);
    }else if(next.includes('name="'+d.targetId+'"'))throw Error('对象名称已被场景使用');
    if(d.after){
      if(module.role!=='ground-region') {
        const id=textureId(module),line='[ext_resource type="Texture2D" path="'+module.previewRef+'" id="'+id+'"]';
        const existing=next.match(new RegExp('^\\[ext_resource [^\\r\\n]*id="'+id+'"[^\\r\\n]*','m'))?.[0];
        if(existing&&(!existing.includes('type="Texture2D"')||!existing.includes('path="'+module.previewRef+'"')))throw Error('资源身份冲突');
        if(!existing) {
          const index=next.search(/\n\[(?:sub_resource|node) /);if(index<0)throw Error('场景格式不受支持');
          next=next.slice(0,index)+'\n'+line+'\n'+next.slice(index);
          next=next.replace(/load_steps=(\d+)/,(_,n)=>'load_steps='+(Number(n)+1));
        }
      }
      next=next.trimEnd()+'\n\n'+blocks(d.after,module);
    }
  }
  return next+(suffix?'\n'+suffix.trim()+'\n':'');
}
export function assertArenaReadback(actual,placements){
  if(placements.length&&!actual.nodes.some(n=>n.nodePath===parent&&n.type==='Node2D'&&n.properties?.['metadata/kokora_binding']===arenaBindingVersion))throw Error('独立重读缺少受控视觉根节点');
  const owned=actual.nodes.filter(n=>n.nodePath.startsWith(parent+'/')&&n.properties?.['metadata/kokora_placement']);
  if(owned.length!==placements.length)throw Error('独立重读的视觉对象数量不一致');
  for(const p of placements){
    const n=owned.find(n=>n.nodePath===parent+'/'+p.placementId),a=n?.properties;
    if(!a||a['metadata/kokora_placement']!==p.placementId||a['metadata/kokora_module']!==p.moduleId||a.position?.x!==p.x||a.position?.y!==p.y||(a.scale?.x??1)!==(p.scale??1)||(a.scale?.y??1)!==(p.scale??1))throw Error('独立重读的对象身份、位置或尺寸不一致');
  }
  return true;
}
