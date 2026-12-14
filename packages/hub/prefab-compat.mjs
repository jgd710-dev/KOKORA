// M4a 2e: can this project use an official block? Read-only. The authority is what the block's scripts will CALL (level methods, the player's launch(), the player group): they are
// looked for in the project's own scripts. The package's toolkit declaration only blocks a KNOWN mismatch inside the declared package family; a project from another lineage is left to the
// interface check. A block that declares nothing to call (scriptless, e.g. Platform) is compatible with every project. Exit asks the level's try_exit(), which in the Q core needs a
// defeatable boss: without one the Exit block is greyed with a plain reason (plan A) - never hidden, never "fixed" by changing the core or the block.
import fs from 'node:fs';import path from 'node:path';
import {prefabView} from './prefab-map.mjs';import {placeability} from './placeability.mjs';

export const EXIT_NEEDS_BOSS='需要关卡有可击败的 Boss，或让 AI 接线';
const KNOWN_LEVEL=['hurt_player','activate_checkpoint','try_exit'],KNOWN_PLAYER=['launch'];
const SKIP_DIR=new Set(['.godot','.git','node_modules','addons','.kokora','.opencode']);
const MAX_FILES=2000,MAX_BYTES=512*1024,MAX_DEPTH=6;

function scripts(root){
  const out=[];
  const walk=(dir,depth,rel)=>{
    if(out.length>=MAX_FILES||depth>MAX_DEPTH)return;
    let ents;try{ents=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}
    for(const e of ents){
      if(e.isSymbolicLink())continue;
      const r=rel?rel+'/'+e.name:e.name;
      if(e.isDirectory()){if(SKIP_DIR.has(e.name)||r==='assets/installed')continue;walk(path.join(dir,e.name),depth+1,r);}
      else if(e.isFile()&&/\.gd$/i.test(e.name)){try{if(fs.statSync(path.join(dir,e.name)).size<=MAX_BYTES)out.push(path.join(dir,e.name));}catch{}}
    }
  };
  walk(root,0,'');return out;
}
function tryExitBody(text){
  const m=/^func\s+try_exit\s*\([^)]*\)[^\n]*\n/m.exec(text);if(!m)return null;
  const rest=text.slice(m.index+m[0].length).split('\n'),body=[];
  for(const l of rest){if(l.length&&!/^\s/.test(l))break;body.push(l);}
  return body.join('\n');
}
// A scan result is remembered until one of the project's scripts changes (size or modification time), so a tray refresh does not re-read the project for every slot.
const memo=new Map();
export function scanProjectCached(root){
  const files=scripts(root);let sig=String(files.length);
  for(const f of files){try{const st=fs.statSync(f);sig+='|'+f+':'+st.size+':'+st.mtimeMs;}catch{}}
  try{const st=fs.statSync(path.join(root,'.kokora/core-source.json'));sig+='|cs:'+st.mtimeMs;}catch{}
  const hit=memo.get(root);if(hit&&hit.sig===sig)return hit.scan;
  const scan=scanProject(root);memo.set(root,{sig,scan});if(memo.size>32)memo.delete(memo.keys().next().value);return scan;
}
// -> {levelMethods, playerMethods, playerGroup, toolkit:{packageId,version}|null, exit:{needsBoss:true|false|null, hasBoss}}
export function scanProject(root){
  const level=new Set(),player=new Set();let group=false,needsBoss=null,hasBoss=false;
  for(const file of scripts(root)){
    let t;try{t=fs.readFileSync(file,'utf8');}catch{continue;}
    for(const m of t.matchAll(/^func\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)){if(KNOWN_LEVEL.includes(m[1]))level.add(m[1]);if(KNOWN_PLAYER.includes(m[1]))player.add(m[1]);}
    if(/add_to_group\(\s*["']platformer_player["']\s*\)/.test(t))group=true;
    const body=tryExitBody(t);if(body!==null)needsBoss=needsBoss===true?true:/\bboss\b/.test(body);
    if(/spawn_enemy\s*\([^\n]*\btrue\s*\)/.test(t)||/\bis_boss\s*=\s*true/.test(t)||/\bboss\s*=\s*spawn_enemy/.test(t))hasBoss=true;
  }
  let toolkit=null;
  try{const j=JSON.parse(fs.readFileSync(path.join(root,'.kokora/core-source.json'),'utf8').replace(/^﻿/,'')),s=j.source||{};if(s.packageId&&s.packageVersion)toolkit={packageId:String(s.packageId),version:String(s.packageVersion)};}catch{}
  return {levelMethods:[...level],playerMethods:[...player],playerGroup:group,toolkit,exit:{needsBoss,hasBoss}};
}
const cmp=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true});
const versionOk=(range,version)=>range===version||(typeof range==='string'&&range.startsWith('>=')&&cmp(version,range.slice(2))>=0);
// -> {ok:true} | {ok:false, reason}
export function compatVerdict(prefab,scan){
  const name=prefab.displayName||prefab.type,s=scan||{};
  const tk=prefab.requiresToolkit||[];
  if(s.toolkit&&tk.some(t=>t.packageId===s.toolkit.packageId)&&!tk.some(t=>t.packageId===s.toolkit.packageId&&versionOk(t.versionRange,s.toolkit.version)))
    return {ok:false,reason:'这个工程用的工具包版本（'+s.toolkit.version+'）不在「'+name+'」支持的列表里；可以让 AI 接线。'};
  const levelHave=new Set(s.levelMethods||[]),playerHave=new Set(s.playerMethods||[]);
  const lack=(prefab.requiredMethods||[]).filter(m=>!levelHave.has(m));
  if(lack.length)return {ok:false,reason:'这个工程的玩法核心里没有 '+lack.map(m=>m+'()').join('、')+'，「'+name+'」不会起作用；可以让 AI 接线。'};
  const lackPlayer=(prefab.requiredPlayerMethods||[]).filter(m=>!playerHave.has(m));
  if(lackPlayer.length)return {ok:false,reason:'这个工程的角色没有 '+lackPlayer.map(m=>m+'()').join('、')+'，「'+name+'」不会起作用；可以让 AI 接线。'};
  if((prefab.requiredPlayerGroups||[]).length&&!s.playerGroup)return {ok:false,reason:'这个工程的角色不在 '+prefab.requiredPlayerGroups.join('、')+' 分组里，「'+name+'」不会起作用；可以让 AI 接线。'};
  if((prefab.requiredMethods||[]).includes('try_exit')&&s.exit?.needsBoss===true&&!s.exit.hasBoss)return {ok:false,reason:EXIT_NEEDS_BOSS};
  return {ok:true};
}

// Library card of an installed package (service.decorateMaterials): null when the card has nothing to do with a prefab. Otherwise: the ORIGINAL PNG card a block replaces becomes the block
// (its own name/placement), the block's own scene card is marked hidden (it would be a second card for the same thing), and a block this project cannot use stays visible and greyed.
// `scan` = scanProject() of the current project, or null when the library is shown without a project.
export function decoratePrefabCard(card,entry,entries,scan){
  const pv=entry?prefabView(entry,entries):null;if(!pv)return null;
  const verdict=scan?compatVerdict(pv.prefab,scan):{ok:true};
  const placement=verdict.ok?placeability({...entry,ref:pv.prefab.sceneKey,prefab:pv.prefab}):{placeable:false,code:'incompatible',reason:verdict.reason,category:'block',badge:'prefab',prefab:pv.prefab};
  if(pv.kind==='replaced')return {...card,displayName:pv.prefab.displayName,prefab:pv.prefab,placement};
  return {...card,prefab:pv.prefab,...(pv.prefab.replacesAssetRef?{hiddenByPrefab:true}:{}),placement};
}

// Grouping of a block's other pictures (candidate.4 stateAssets, resolved by prefab-map.mjs into entry.states). Pure: takes the cards of ONE package and that package's resolved entries.
// - every state picture that is not itself the block's card gets `foldedInto: <block card assetId>` (the library hides it: it is shown under the block);
// - the block card gets `states:[{assetKey,label,assetId,displayName,folded}]` in the map's order (the picture the block replaces IS the block card: folded=false).
// Nothing is removed from the list: the cards stay, so counting, searching and the AI catalogue (which reads the manifest, not these cards) are unaffected.
export function foldStates(cards,entries,keyOf=c=>c.source?.assetKey){
  if(!Array.isArray(cards)||!Array.isArray(entries)||!entries.some(e=>e.states?.length))return cards;
  const byKey=new Map(cards.filter(c=>keyOf(c)!==undefined).map(c=>[keyOf(c),c])),foldedInto=new Map(),statesOf=new Map();   // keyOf: the manifest assetKey the map speaks of (a card's source.assetKey is the manifest id)
  for(const e of entries){
    if(!e.states?.length)continue;
    const block=cards.find(c=>c.prefab?.assetId===e.assetId&&!c.hiddenByPrefab);if(!block)continue;
    const list=[];
    for(const s of e.states){const c=byKey.get(s.assetKey);if(!c)continue;const folded=c!==block;if(folded)foldedInto.set(c.assetId,block.assetId);list.push({assetKey:s.assetKey,label:s.label,assetId:c.assetId,displayName:c.displayName,folded});}
    if(list.length)statesOf.set(block.assetId,list);
  }
  if(!foldedInto.size&&!statesOf.size)return cards;
  return cards.map(c=>{let o=c;if(foldedInto.has(c.assetId))o={...o,foldedInto:foldedInto.get(c.assetId)};if(statesOf.has(c.assetId))o={...o,states:statesOf.get(c.assetId)};return o;});
}
