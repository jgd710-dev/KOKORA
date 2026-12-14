// Objective, ADVISORY hints returned by hub_godot_check. Static reading of the project's own files only (no Godot run, no model, no network).
// Hints never change `passed`, never block anything and have no allow-list; each is one or two plain sentences (why it matters, what to try). At most MAX_HINTS are returned; a clean project returns nothing.
import fs from 'node:fs';import path from 'node:path';

export const MAX_HINTS=4;
const SKIP_DIRS=/^(\.godot|\.git|addons|KokoraCreatorTour|node_modules)$/;
const LABEL=/占位|placeholder/i;
const RUN=/^(run|walk|move|dash|sprint)/i,IDLE=/^(idle|stand|wait|rest|breath)/i;
const read=f=>{try{return fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');}catch{return null;}};
const res=(root,p)=>path.join(root,String(p||'').replace(/^res:\/\//,''));

// ---- compact .tscn/.tres reader (nodes, ext/sub resources, simple properties) ----
const attrs=text=>{const o={};for(const m of text.matchAll(/(\w+)=("([^"]*)"|[^\s\]]+)/g))o[m[1]]=m[3]!==undefined?m[3]:m[2];return o;};
const vec2=v=>{const m=/^Vector2\(\s*(-?[\d.eE+-]+)\s*,\s*(-?[\d.eE+-]+)\s*\)$/.exec(String(v||'').trim());return m?[Number(m[1]),Number(m[2])]:null;};
export function parseScene(text){
 const r={ext:{},subs:{},nodes:[],body:''};let cur=null;
 for(const line of String(text).replace(/\r\n/g,'\n').split('\n')){
  const h=/^\[(\w+)([^\]]*)\]\s*$/.exec(line.trim());
  if(h){const [,kind,rest]=h,a=attrs(rest);
   if(kind==='ext_resource'){r.ext[a.id]={type:a.type,path:a.path};cur=null;}
   else if(kind==='sub_resource'){cur={kind:'sub',id:a.id,type:a.type,props:{}};r.subs[a.id]=cur;}
   else if(kind==='resource'){cur={kind:'res',props:{}};r.resource=cur;}
   else if(kind==='node'){const inst=/instance=ExtResource\("?([^")]+)"?\)/.exec(rest);cur={kind:'node',name:a.name,type:a.type||null,parent:a.parent===undefined?null:a.parent,instance:inst?r.ext[inst[1]]?.path||null:null,props:{}};r.nodes.push(cur);}
   else cur=null;
   continue;}
  const p=/^([\w/:.]+)\s*=\s*(.*)$/.exec(line);
  if(p&&cur)cur.props[p[1]]=p[2];
 }
 const root=r.nodes.find(n=>n.parent===null)||null;
 for(const n of r.nodes)n.path=n.parent===null?'.':n.parent==='.'?n.name:n.parent+'/'+n.name;
 const by=new Map(r.nodes.map(n=>[n.path,n]));
 r.root=root;r.parentOf=n=>n.parent===null?null:n.parent==='.'?root:by.get(n.parent)||null;
 r.ancestors=n=>{const o=[];let p=r.parentOf(n);while(p){o.push(p);p=r.parentOf(p);}return o;};
 r.scriptPath=n=>{const m=/ExtResource\("?([^")]+)"?\)/.exec(n.props.script||'');return m?r.ext[m[1]]?.path||null:null;};
 r.scale=n=>{let sx=1,sy=1;for(const c of [n,...r.ancestors(n)]){const s=vec2(c.props.scale);if(s){sx*=s[0];sy*=s[1];}}return [sx,sy];};
 return r;
}

// ---- SpriteFrames clips: [{name, textures:[ref...]}]; a ref is an ext path or an atlas region ----
export function readClips(text){
 const s=parseScene(text),src=s.resource?Object.values(s.resource.props).join('\n'):'';
 const whole=String(text).replace(/\r\n/g,'\n'),clips=[];
 const i=whole.indexOf('animations');const body=i>=0?whole.slice(i):'';
 for(const part of body.split(/\{\s*"frames"\s*:/).slice(1)){
  const name=/"name"\s*:\s*&?"([^"]+)"/.exec(part)?.[1];if(!name)continue;
  const frames=/^\s*\[(.*?)\]\s*,\s*"loop"/s.exec(part)?.[1]||'';
  const refs=[...frames.matchAll(/"texture"\s*:\s*(ExtResource|SubResource)\("?([^")]+)"?\)/g)].map(m=>{
   if(m[1]==='ExtResource')return {key:'ext:'+(s.ext[m[2]]?.path||m[2]),path:s.ext[m[2]]?.path||null};
   const sub=s.subs[m[2]];const atlas=sub&&sub.type==='AtlasTexture'?{reg:/Rect2\(\s*([^)]*)\)/.exec(sub.props.region||'')?.[1],atlas:/ExtResource\("?([^")]+)"?\)/.exec(sub.props.atlas||'')?.[1]}:null;
   return {key:'sub:'+m[2]+(atlas?.reg||''),path:atlas?.atlas?s.ext[atlas.atlas]?.path||null:null,region:atlas?.reg?atlas.reg.split(',').map(Number):null};
  });
  clips.push({name,textures:refs});
 }
 return clips;
}
// PNG height without decoding: IHDR is at a fixed offset.
export function pngSize(file){try{const fd=fs.openSync(file,'r'),b=Buffer.alloc(24);fs.readSync(fd,b,0,24,0);fs.closeSync(fd);return b.toString('latin1',1,4)==='PNG'?{w:b.readUInt32BE(16),h:b.readUInt32BE(20)}:null;}catch{return null;}}

// ---- project helpers ----
export function projectSettings(root){
 const t=read(path.join(root,'project.godot'))||'';
 const num=k=>{const m=new RegExp('^'+k.replace(/[/]/g,'\\/')+'\\s*=\\s*(\\d+)','m').exec(t);return m?Number(m[1]):null;};
 return {main:(/^run\/main_scene="([^"]+)"/m.exec(t)||[])[1]||null,viewport:{w:num('window/size/viewport_width')||1152,h:num('window/size/viewport_height')||648}};
}
function* walk(dir,rel=''){
 let list;try{list=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
 for(const e of list){if(e.isDirectory()){if(SKIP_DIRS.test(e.name)||(rel===''&&e.name==='assets'))continue;yield* walk(path.join(dir,e.name),rel+e.name+'/');}else yield rel+e.name;}
}
const polygonArea=pts=>{const inner=/\(([^)]*)\)/.exec(String(pts||''));const n=[...(inner?inner[1]:'').matchAll(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)].map(m=>Number(m[0]));if(n.length<6||n.length%2)return null;let a=0;for(let i=0;i<n.length;i+=2){const j=(i+2)%n.length;a+=n[i]*n[j+1]-n[j]*n[i+1];}return Math.abs(a)/2;};
const rectArea=n=>{const sz=vec2(n.props.size);if(sz)return sz[0]*sz[1];const g=k=>n.props[k]===undefined?0:Number(n.props[k]);const w=g('offset_right')-g('offset_left'),h=g('offset_bottom')-g('offset_top');return Number.isFinite(w)&&Number.isFinite(h)&&w&&h?Math.abs(w*h):null;};
const UI=/(CanvasLayer|Control|Container|Panel)$/;

// Scenes to read: the given scene plus the project scenes it instances (transitively, depth 3). Installed pack/module scenes are not the game's own work and are skipped.
function sceneSet(root,start){
 const out=new Map();const visit=(ref,depth)=>{const key=String(ref).replace(/^res:\/\//,'');if(out.has(key)||depth>3||/^assets\/installed\//.test(key))return;const t=read(res(root,key));if(t===null)return;const s=parseScene(t);out.set(key,s);for(const n of s.nodes)if(n.instance)visit(n.instance,depth+1);};
 if(start)visit(start,0);return out;
}

const playerLike=n=>/player|hero|主角|character/i.test(n.name||'');
function findHero(root,scenes){
 for(const [file,s] of scenes)for(const n of s.nodes){
  if(n.type!=='AnimatedSprite2D'&&n.type!=='AnimatedSprite3D')continue;
  const m=/ExtResource\("?([^")]+)"?\)/.exec(n.props.sprite_frames||'');const sf=m?s.ext[m[1]]?.path:null;
  let clips=null;if(sf){const t=read(res(root,sf));if(t!==null)clips=readClips(t);}
  else if(/SubResource\("?([^")]+)"?\)/.test(n.props.sprite_frames||'')){/* inline frames: read from this file */clips=readClips(read(res(root,file))||'');}
  if(!clips)continue;
  const named=playerLike(n)||s.ancestors(n).some(playerLike);
  if(clips.some(c=>RUN.test(c.name))||named)return {file,scene:s,node:n,clips,named};
 }
 return null;
}

// Hint 1: a run clip but no real standing clip.
function idleHint(hero){
 const run=hero.clips.find(c=>RUN.test(c.name));if(!run)return null;
 const idle=hero.clips.filter(c=>IDLE.test(c.name));
 if(!idle.length)return '主角有跑步动画但没有待机（idle）动画：站着不动时会停在跑步或某个动作的第一帧。可以让待机用素材里真正的站立帧，或明确回退到一张站立图并在回复里说明。';
 const first=run.textures[0]?.key;
 if(first&&idle.every(c=>c.textures.length&&c.textures.every(t=>t.key===first)))return '主角的待机动画只是跑步的第一帧，站着时看上去像定格在跑步姿势。可以换成素材里真正的站立帧。';
 return null;
}

// Hint 2: animation / facing logic in scripts outside the player. In KOKORA's live interaction the game is run by the tour host, which freezes scripts outside the player subtree.
const ANIM_TOKEN=/\bflip_h\b|\.play\(\s*&?["'](?:idle|run|walk|stand)|get_node\([^)]*AnimatedSprite|\$\s*"?[\w/]*AnimatedSprite|\bAnimatedSprite2D\b/;
const HERO_TOKEN=/player|hero|主角/i;
const PLAYERISH_EXTENDS=/^\s*extends\s+(CharacterBody2D|CharacterBody3D|RigidBody2D|RigidBody3D|AnimatedSprite2D)\b/m;
const VERIFY_FILE=/(^|[/_])(tests?|verify|probe|preview|pose|debug)([/_.]|$)/i;
const LOAD=/(?:preload|load)\(\s*"res:\/\/([^"]+\.gd)"\s*\)/g;
function closure(root,seeds){
 const seen=new Set();const stack=[...seeds];
 while(stack.length){const f=stack.pop();if(seen.has(f)||/^assets\/installed\//.test(f))continue;seen.add(f);const t=read(path.join(root,f));if(t===null)continue;for(const m of t.matchAll(LOAD))stack.push(m[1]);}
 return seen;
}
// Scripts reachable from the scenes (attached, or preloaded by an attached script) that mix the player with animation/facing code but are not the player's own script or helpers of it.
function outsideAnimationHint(root,hero,scenes){
 const attached=new Set(),insidePlayer=new Set();
 for(const [,sc] of scenes)for(const n of sc.nodes){const sp=sc.scriptPath(n);if(sp)attached.add(sp.replace(/^res:\/\//,''));}
 if(hero){
  for(const n of hero.scene.nodes){const sp=hero.scene.scriptPath(n);if(sp&&(n===hero.node||hero.scene.ancestors(n).includes(hero.node)))insidePlayer.add(sp.replace(/^res:\/\//,''));}
  for(let p=hero.node;p;p=hero.scene.parentOf(p)){const sp=hero.scene.scriptPath(p);if(sp&&playerLike(p))insidePlayer.add(sp.replace(/^res:\/\//,''));}
 }
 const reached=closure(root,attached),helpers=closure(root,insidePlayer),bad=[];
 for(const f of reached){
  if(!f.endsWith('.gd')||VERIFY_FILE.test(f)||helpers.has(f))continue;
  const t=read(path.join(root,f));if(t===null)continue;
  const code=t.replace(/#.*$/gm,'');
  if(!ANIM_TOKEN.test(code)||!HERO_TOKEN.test(code))continue;
  if(PLAYERISH_EXTENDS.test(code)||/(^|\/)(player|hero|character)[\w-]*\.gd$/i.test(f)||/AnimatedSprite2D\.new\(\)/.test(code))continue;
  bad.push(f);
 }
 if(!bad.length)return null;
 return '动画或朝向逻辑写在玩家以外的脚本里（'+bad.slice(0,2).join('、')+'）：在 KOKORA 实时交互里这类脚本会被暂停，主角会不动画、不转向。请把这部分挪到玩家节点或它的子节点的脚本上。';
}

// Hint 3: large flat blocks with no texture (colour rectangles / untextured polygons) covering more than 5% of the screen.
export const LARGE_FRACTION=0.05;
function flatBlockHint(scenes,viewport){
 const screen=viewport.w*viewport.h,large=[];
 for(const [file,s] of scenes)for(const n of s.nodes){
  const anc=s.ancestors(n),inUi=anc.some(a=>a.type&&UI.test(a.type))||n.type==='ColorRect'&&anc.some(a=>/^(HUD|UI|Hud|Ui)/.test(a.name||''));
  let area=null;
  if(n.type==='ColorRect'&&!inUi)area=rectArea(n);else if(n.type==='Polygon2D'&&!n.props.texture)area=polygonArea(n.props.polygon);else continue;
  if(area===null)continue;
  if(LABEL.test(n.name||'')||anc.some(a=>LABEL.test(a.name||''))||Object.entries(n.props).some(([k,v])=>k.startsWith('metadata/')&&LABEL.test(v)))continue;
  const [sx,sy]=s.scale(n);if(area*Math.abs(sx*sy)/screen>LARGE_FRACTION)large.push(n.name);
 }
 if(!large.length)return null;
 return large.length+' 块没有贴图的纯色色块各占画面 5% 以上（'+large.slice(0,3).join('、')+'）：如果这些是占位，请换成贴图，或在回复里说明是占位；如果是刻意的纯色风格，无需处理。';
}

// Info line (not a warning): hero height on screen, a static estimate from the first frame of the standing/first clip.
function heroRatioLine(root,hero,scenes,viewport){
 const clip=hero.clips.find(c=>IDLE.test(c.name))||hero.clips[0];const t=clip?.textures[0];if(!t)return null;
 let h=t.region?t.region[3]:null;if(h===null&&t.path){const sz=pngSize(res(root,t.path));h=sz?sz.h:null;}
 if(!h)return null;
 const [,sy]=hero.scene.scale(hero.node);let zoom=1;
 for(const [,s] of scenes)for(const n of s.nodes)if(n.type==='Camera2D'){const z=vec2(n.props.zoom);if(z){zoom=z[1];}}
 const ratio=h*Math.abs(sy)*zoom/viewport.h;if(!Number.isFinite(ratio)||ratio<=0)return null;
 return '主角约占屏高 '+Math.round(ratio*100)+'%（静态估算，可能偏大，以截图为准；按首帧图高、缩放、镜头 zoom 算，还没有可对照的策划目标值）。';
}

// Entry: returns {hints:[...]} (possibly empty). Never throws: any failure yields no hints.
export function collectCheckHints({rootPath,scene,target}={}){
 try{
  const root=rootPath,st=projectSettings(root),start=(scene||st.main||'').replace(/^res:\/\//,'');
  const scenes=sceneSet(root,start);if(!scenes.size)return {hints:[]};
  const hero=findHero(root,scenes),out=[];
  if(hero){const a=idleHint(hero);if(a)out.push(a);}
  const b=outsideAnimationHint(root,hero,scenes);if(b)out.push(b);
  const c=flatBlockHint(scenes,st.viewport);if(c)out.push(c);
  const warnings=out.slice(0,MAX_HINTS);
  if(hero){const l=heroRatioLine(root,hero,scenes,st.viewport);if(l&&warnings.length<MAX_HINTS+1)warnings.push(target?l.replace('还没有可对照的策划目标值','策划目标 '+target):l);}
  return {hints:warnings};
 }catch{return {hints:[]};}
}
