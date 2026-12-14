// Read only JSON data demonstrably loaded by a script connected to this scene.
// This extends the existing disposable story projection, never gameplay state.
import fs from 'node:fs';import crypto from 'node:crypto';import {projectFile} from './access.mjs';
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
export function connectedStoryDocuments(project,scene,scripts){
 const chapters=[],warnings=[],seen=new Set();
 for(const source of scripts){
  const gd=source.text;
  if(!gd.includes('JSON.parse_string'))continue;
  const dialogue= /get\(\s*["']npcId["']/.test(gd)&&/get\(\s*["']lines["']/.test(gd);
  const event=/extends\s+Area2D\b/.test(gd)&&/get\(\s*["']event_id["']/.test(gd)&&gd.includes('body_entered.connect');
  if(!dialogue&&!event)continue;
  for(const match of gd.matchAll(/(?:const|var)\s+(\w+)\s*(?::[^=\n]+)?\s*:?=\s*["'](res:\/\/[^"'\r\n]+\.json)["']/g)){
   const [,symbol,ref]=match;
   if(!new RegExp('FileAccess\\.get_file_as_string\\(\\s*'+symbol+'\\s*\\)').test(gd)||seen.has(ref))continue;
   seen.add(ref);let bytes,data;
   try{bytes=fs.readFileSync(projectFile(project.rootPath,ref.slice(6)));data=JSON.parse(bytes.toString('utf8'));}
   catch{warnings.push({sceneRef:scene.ref,source:ref,script:source.ref,code:'STORY_CONNECTED_DATA_UNREADABLE'});continue;}
   const common={id:hash(scene.ref+ref).slice(0,20),sceneId:scene.id,sceneRef:scene.ref,source:ref,script:source.ref,state:'SOURCE_CONNECTED',documentSha256:hash(bytes),nodePath:null};
   if(dialogue){
    const expected=gd.match(/const\s+NPC_ID\s*(?::[^=\n]+)?\s*:?=\s*["']([^"']+)["']/)?.[1];
    if(!data||!nonempty(data.npcId)||expected&&expected!==data.npcId||!Array.isArray(data.lines)||!data.lines.length||!data.lines.every(nonempty)){
     warnings.push({sceneRef:scene.ref,source:ref,script:source.ref,code:'STORY_DIALOGUE_DATA_INVALID'});continue;
    }
    const name=nonempty(data.speaker)?data.speaker:data.npcId;
    chapters.push({...common,npcId:data.npcId,dialogueId:data.id||null,nodeNameFromSource:gd.match(/\bname\s*=\s*["']([^"']+)["']/)?.[1]||null,name,title:name+' · 对话',description:'已连接场景脚本实际读取的对话资源；真实节点路径及当前游戏进度需运行时确认。',lines:data.lines,events:[{id:hash(ref).slice(0,16),title:'对话 · '+data.lines.length+'句',source:ref,state:'SOURCE_CONNECTED'}]});
   }else if(event){
    if(!data||!nonempty(data.event_id)||data.scene!==scene.ref||!Array.isArray(data.center)||data.center.length!==2||!data.center.every(Number.isFinite)||!Number.isFinite(data.warning_seconds)){
     warnings.push({sceneRef:scene.ref,source:ref,script:source.ref,code:'STORY_EVENT_DATA_INVALID_OR_SCENE_MISMATCH'});continue;
    }
    const title=nonempty(data.clear_message)?data.clear_message:data.event_id;
    chapters.push({...common,eventId:data.event_id,name:title,title,worldPosition:data.center,coordinateSpace:'WORLD_2D',triggerRadius:data.trigger_radius,warningSeconds:data.warning_seconds,roomId:data.room||null,conditionFromSource:'Area2D.body_entered',description:'事件配置坐标 ('+data.center.join(', ')+')；预警 '+data.warning_seconds+' 秒。触发接线来自脚本，未证明当前游戏已完成。',lines:[],events:[{id:data.event_id,title:'进入区域 · '+data.event_id,source:ref,method:'body_entered',state:'SOURCE_CONNECTED'}]});
   }
  }
 }
 return {chapters,warnings};
}
