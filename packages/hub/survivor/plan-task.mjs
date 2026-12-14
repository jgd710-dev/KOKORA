import fs from 'node:fs';import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {packageHome} from '../../registry/service.mjs';
import {survivorFacts,packageKey,sceneRef} from './catalog.mjs';
import {basicRevision} from "./revisions.mjs";
export function supportsArenaPlan(p){return !!basicRevision(p);}
export function freezeArenaPlan(p,canvas,selection,dir,turn,model){
  const node=canvas.nodes?.find(n=>n.id==='survivor-magic');
  if(!node)return null;
  const anchor=node.metadata?.draftContext;
  if(!anchor)throw Error('竞技场上下文尚未保存，请刷新后再发送。');
  if(!supportsArenaPlan(p)||canvas.projectId!==p.canvasId||anchor.projectId!==p.projectId)throw Error('竞技场请求目标不匹配。');
  const draft=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora/arena-draft.json'),'utf8'));
  const facts=survivorFacts(p,path.join(packageHome(fileURLToPath(new URL('../../',import.meta.url))),'kokora.survivor.classic.basic',basicRevision(p).version));
  if(anchor.revision!==draft.revision||anchor.coordinateSpaceId!==draft.coordinateSpaceId||anchor.baseEngineFingerprint!==draft.baseEngineFingerprint||draft.baseEngineFingerprint!==facts.baseFingerprint)throw Error('竞技场或草稿已变化，请刷新后再发送。');
  const frozen={projectId:p.projectId,rootPath:p.rootPath,canvasId:p.canvasId,sessionId:p.executorSessionId,sceneId:sceneRef,coordinateSpaceId:draft.coordinateSpaceId,draftRevision:draft.revision,engineFingerprint:facts.baseFingerprint,selection:selection.map(n=>n.id),lockedPlacementIds:draft.lockedPlacementIds||[],allowedModuleIds:facts.modules.map(m=>m.moduleId),allowedTransforms:facts.modules.map(m=>({moduleId:m.moduleId,allowScale:m.allowScale,allowedScaleRange:m.allowedScaleRange,allowRotate:m.allowRotate,allowMirror:m.allowMirror})),operationBudget:32,model,outboundScope:'current Arena facts, registered visual modules, selected context, relevant local Skills; no credentials or other project',turn};
  const file=path.join(dir,'godot-task.json'),task=readJson(file);task.arenaPlan={frozen,contextRead:false,proposal:null};atomicJson(file,task);return frozen;
}
export const arenaPlanInstruction='Survivor Arena visual planning only. First use native skill to read game-master and genuinely relevant specialist Skills (asset-director and qa are relevant). Read godot_arena_plan_context to get the exact frozen scope and registered modules. Use godot_arena_propose_plan for a versioned plan; do not edit any file or Canvas, change gameplay, or call any engine-write tool. A proposal is only a preview, not accepted, saved, applied or verified. Chat-only requests may be answered without proposing. For user requests to play or run the game, use godot_request_product_play to request the existing UI Play action; do not apply or launch through any other tool. Respect locked placements and the operation budget. Do not retry an unknown or rejected action through another tool.';
