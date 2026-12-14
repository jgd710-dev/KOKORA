import fs from 'node:fs';import path from 'node:path';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {readLevel} from './adapter/service.mjs';
import {contentHash,explicitPreserve,checkPlanScope} from './plan-contract.mjs';
import {levelScope,isPlatformer} from './basic/scope.mjs';
import {compactPlanContext} from './plan-dispatch.mjs';
export async function freezePlatformerPlan(p,canvas,selection,dir,turn,model,prompt){
 if(!isPlatformer(p))return null;
 if(canvas.projectId!==p.canvasId||!canvas.nodes.some(n=>n.id==='platformer-magic'&&n.metadata?.projectId===p.projectId))throw Error('请先打开当前工程的关卡布局。');
 const d=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora/'+levelScope(p).draftFile))),native=await readLevel(p);
 if(native.fingerprint!==d.baseFingerprint||contentHash(native.modules)!==contentHash(d.applied)||native.observations.some(o=>o.result!=='APPLIED'))throw Error('游戏发生外部变化；草稿保留，请先重新读取。');
 const frozen={projectId:p.projectId,rootPath:p.rootPath,canvasId:p.canvasId,sessionId:p.executorSessionId,roomId:d.sceneIdentity,coordinateSpaceId:d.coordinateSpaceId,revision:d.revision,fingerprint:d.baseFingerprint,moduleHash:contentHash(d.modules),preserve:explicitPreserve(prompt),selection:selection.filter(n=>n.id.startsWith('pm_')).map(n=>n.id.slice(3)),model,turn};
 checkPlanScope(frozen,p,d);
 const dispatch=compactPlanContext(p,d,frozen,prompt);
 const file=path.join(dir,'godot-task.json'),task=readJson(file);task.platformerPlan={frozen,dispatch,contextRead:true,stage:'SCENE_ANALYZED',proposal:null,attempts:0};atomicJson(file,task);return frozen;
}
export const platformerPlanInstruction='Platformer planning only. First load the native platformer-scene-planning Skill, then read platformer_plan_context. Submit exactly one structured proposal using platformer_propose_plan. Facts and module capabilities are authoritative; do not infer capabilities from visual names. Never edit any file, Canvas or Godot, run shell, apply a Draft, launch games or use other tools. Use concise Chinese explanations. Missing safe scope requires one clarification; unsupported requests require refusal. No retries after rejection or uncertain state. Only the user may adopt and apply later.';
