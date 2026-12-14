import fs from 'node:fs';
import path from 'node:path';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {validatePlan,checkFrozenDraft,planVersion} from './plan-contract.mjs';

// Proposals belong to the existing frozen turn. Only explicit acceptance enters
// the existing Draft owner; there is no second project, session or design store.
export function createArenaPlans({survivor,bindings,locations}) {
  function scope(id, active=false) {
    const p=bindings.get(id), dir=locations(id).dir;
    if(!p || (p.status && p.status!=='ACTIVE'))throw Error('当前项目不可编辑');
    const file=path.join(dir,'godot-task.json'), result=readJson(path.join(dir,'result.json'));
    const task=readJson(file), record=task?.arenaPlan;
    if(!record || task.cancelled || result?.turn!==record.frozen.turn || record.frozen.projectId!==id || record.frozen.canvasId!==p.canvasId || record.frozen.sessionId!==p.executorSessionId || path.resolve(record.frozen.rootPath)!==path.resolve(p.rootPath))throw Error('当前方案任务已停止或目标失效，请重新选择');
    if(active && result.status!=='running')throw Error('当前规划任务已结束');
    return {p,file,task,record,result};
  }
  return {
    context(id) {
      const s=scope(id,true),{draft,facts}=survivor.state(id);
      checkFrozenDraft(s.record.frozen,draft,facts);
      s.record.contextRead=true;atomicJson(s.file,s.task);
      return {version:planVersion,frozen:s.record.frozen,bounds:{width:draft.width,height:draft.height},grid:draft.grid,placements:draft.placements,modules:facts.modules.map(({moduleId,displayName,bounds,allowedScaleRange,allowScale,role})=>({moduleId,displayName,bounds,allowedScaleRange,allowScale,role})),contract:{operations:['ADD_INSTANCE','MOVE_INSTANCE','DUPLICATE_INSTANCE','REMOVE_INSTANCE','APPEARANCE'],planFields:['version','planId','projectId','sceneId','draftRevision','engineFingerprint','scope','operations','warnings'],scopeFields:['canvasId','sessionId','coordinateSpaceId'],operationFields:['id','operation','args','reason','dependencies'],placementId:'p_ followed by 1–48 ASCII letters/digits/underscores',coordinates:'top-left, finite pixels; footprint must fit bounds; grid is recommended',args:{ADD_INSTANCE:['placementId','moduleId','x','y'],MOVE_INSTANCE:['placementId','x','y'],DUPLICATE_INSTANCE:['placementId','newPlacementId','x','y'],REMOVE_INSTANCE:['placementId'],APPEARANCE:['placementId','scale']},effects:'Preview only. Never writes Draft or Godot.'}};
    },
    propose(id,plan) {
      const s=scope(id,true);
      if(!s.record.contextRead)throw Error('请先读取当前冻结方案上下文');
      if(s.record.proposal)throw Error('当前任务已提交方案，不重复生成');
      const {draft,facts}=survivor.state(id),value=validatePlan(plan,s.record.frozen,draft,facts);
      s.record.proposal={status:'PREVIEW',plan:value.plan,diff:value.diff,summary:value.summary,moduleIds:value.moduleIds,createdAt:new Date().toISOString()};atomicJson(s.file,s.task);
      return {status:'PREVIEW',summary:value.summary,draftWrites:0,engineWrites:0,message:'方案已生成，等待用户预览并采纳为草稿；未应用游戏。'};
    },
    preview(id) {
      try {const s=scope(id);return {turn:s.record.frozen.turn,taskStatus:s.result.status,proposal:s.record.proposal};}
      catch{return {proposal:null};}
    },
    decide(id,{turn,planId,decision,revision}) {
      const s=scope(id),proposal=s.record.proposal;
      if(s.record.frozen.turn!==turn || proposal?.plan.planId!==planId || proposal.status!=='PREVIEW')throw Error('当前方案已失效或已处理');
      if(!['accept','discard'].includes(decision))throw Error('不支持此方案操作');
      if(decision==='discard'){proposal.status='DISCARDED';atomicJson(s.file,s.task);return {discarded:true,draftWrites:0,engineWrites:0};}
      if(s.result.status!=='completed')throw Error('请等待当前规划任务结束后采纳');
      const {draft,facts}=survivor.state(id);
      if(revision!==draft.revision)throw Error('草稿已变化，请刷新后继续');
      const value=validatePlan(proposal.plan,s.record.frozen,draft,facts);
      const saved=survivor.transition(id,revision,()=>({...value.projected,updatedBy:'accepted-scene-plan',acceptedPlan:{turn,planId},previewKind:'DRAFT_UNAPPLIED'}));
      // A crash after the Draft acknowledgement cannot replay acceptance: its
      // frozen revision is now stale even if this evidence update is interrupted.
      proposal.status='ACCEPTED';proposal.acceptedRevision=saved.revision;atomicJson(s.file,s.task);
      return {draft:saved,saved:true,engineWrites:0};
    },
  };
}
