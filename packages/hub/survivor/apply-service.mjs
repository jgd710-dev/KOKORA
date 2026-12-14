import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {config} from '../godot/config.mjs';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {hash,projectFile,sceneRef,digest} from './catalog.mjs';
import {arenaDelta,patchArena,assertArenaReadback,arenaBindingVersion} from './arena-binding.mjs';
import {editorStatus,readScene} from '../godot/service.mjs';
import {requireReloadAdapter,reloadAppliedScene} from '../godot/scene-layout-reload.mjs';
async function validateCandidate(p,text,dir){
  const file=path.join(dir,'arena-candidate-'+crypto.randomUUID()+'.tscn');fs.writeFileSync(file,text,{flag:'wx'});
  const {stdout}=await promisify(execFile)(config().consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./arena-check.gd',import.meta.url)),'--',file],{windowsHide:true,timeout:20000,maxBuffer:128*1024});
  const line=stdout.split(/\r?\n/).find(l=>l.startsWith('P5_VALIDATE:'));if(!line)throw Error('场景候选未通过引擎解析，未写入');
  const value=JSON.parse(line.slice(12));if(!value.valid||value.nodeCount>100||path.resolve(value.projectRoot).toLowerCase()!==path.resolve(p.rootPath).toLowerCase())throw Error('场景候选身份或解析失败，未写入');
  return {file,sha256:hash(file),nodeCount:value.nodeCount};
}

// One-scene bounded adapter, not a gameplay editor or a new task system.
export function createArenaApply({survivor,bindings,locations,engine={editorStatus,readScene,requireReloadAdapter,reloadAppliedScene,validateCandidate}}){
  const busy=new Set();
  function clean(s){if(!s.projectMatched||s.unsaved_scenes?.length||s.current_scene!==sceneRef||s.is_playing)throw Error('请先停止试玩，打开并保存当前工程的竞技场场景');}
  function idle(id){const result=readJson(path.join(locations(id).dir,'result.json'));if(result?.status==='running')throw Error('请等待或停止当前 AI 任务，再应用草稿');}
  function evidence(id,value){atomicJson(path.join(locations(id).dir,'godot-operation.json'),value);}
  function sameSources(before,after,exceptScene=false){return Object.keys(before).length===Object.keys(after).length&&Object.entries(before).every(([ref,v])=>exceptScene&&ref===sceneRef||after[ref]===v);}
  async function finish(id,draft,operation){
    const p=bindings.get(id),file=projectFile(p,sceneRef),start=performance.now();
    if(hash(file)!==operation.afterHash)throw Error('场景在写入后又发生变化，停止核对；不会自动覆盖');
    const actual=await engine.readScene(p,sceneRef);
    if(actual.truncated||actual.sourceHash!==operation.afterHash)throw Error('独立重读不完整或文件已变化');
    assertArenaReadback(actual,operation.placements);
    const rereadMs=performance.now()-start;
    await engine.reloadAppliedScene(p,sceneRef,operation.afterHash);
    const state=survivor.state(id);
    if(state.draft.revision!==draft.revision||!sameSources(operation.readSet,state.facts.sourceFiles,true))throw Error('重读期间工程或草稿变化，保留已写入事实等待核对');
    const saved=survivor.transition(id,draft.revision,d=>{
      d.baseEngineFingerprint=state.facts.baseFingerprint;d.baseSourceFiles=state.facts.sourceFiles;d.sceneIdentity.sourceHash=operation.afterHash;
      d.lastAppliedSceneLayout=operation.placements;d.undo=[];d.redo=[];
      for(const c of d.changes)if(!c.undone&&operation.targets.includes(c.targetId)&&c.status==='PENDING'&&
        (operation.changeIds?operation.changeIds.includes(c.changeId):JSON.stringify(d.placements.find(p=>p.placementId===c.targetId))===JSON.stringify(operation.placements.find(p=>p.placementId===c.targetId)))){c.status='APPLIED';c.gameImpact='GODOT_2D_LOCAL';}
      d.application={...operation,priorError:operation.priorError||operation.error,error:undefined,phase:'applied',fileState:'APPLIED',reread:'PASS',rereadMs,completedAt:new Date().toISOString(),playtest:'NOT_RUN'};
      d.previewKind=d.changes.some(c=>!c.undone&&c.status==='PENDING')?'DRAFT_UNAPPLIED':'APPLIED_SCHEMATIC';
      return d;
    });
    evidence(id,saved.application);return {draft:saved,saved:true,result:{writes:1,independentReread:true,message:'游戏场景已更新并独立重读；图形试玩尚未核验。'}};
  }
  return {
    async apply(id,body){
      if(busy.has(id))throw Error('当前应用尚未结束');busy.add(id);
      let operation,checkpoint;
      try{
        idle(id);const p=bindings.get(id),s=survivor.state(id),d=s.draft;
        if(s.conflict||body.revision!==d.revision||d.application?.fileState==='UNKNOWN'||d.application?.phase==='needs_reconciliation')throw Error('草稿或场景已变化，请先核对；不会重试未知写入');
        const result=arenaDelta(d,s.facts.modules,body.mode,body.ids||[]);
        if(!result.targets.length)throw Error('没有待应用的修改');
        if(result.targets.some(id=>(d.lockedPlacementIds||[]).includes(id)))throw Error('当前应用包含锁定对象，请先解锁');
        await engine.requireReloadAdapter(p);clean(await engine.editorStatus(p,true));
        const actual=await engine.readScene(p,sceneRef);
        if(actual.truncated||actual.sourceHash!==s.facts.sceneHash)throw Error('场景读取不完整或指纹已变化');
        assertArenaReadback(actual,d.lastAppliedSceneLayout||[]);
        const file=projectFile(p,sceneRef),text=fs.readFileSync(file,'utf8'),next=patchArena(text,d,s.facts.modules,result.delta);
        // Existing reader is deliberately bounded to 100 nodes: refuse before
        // writing a layout it cannot independently prove.
        if((next.match(/^\[node /gm)||[]).length>100)throw Error('场景超出当前独立重读范围，请减少视觉对象');
        const candidate=await engine.validateCandidate(p,next,locations(id).dir);
        const start=performance.now();
        clean(await engine.editorStatus(p,true));idle(id);
        const latest=survivor.state(id);
        if(latest.draft.revision!==d.revision||latest.facts.baseFingerprint!==s.facts.baseFingerprint||hash(file)!==actual.sourceHash)throw Error('写入前目标发生变化，未写入');
        operation={operationId:crypto.randomUUID(),projectId:id,rootPath:p.rootPath,canvasId:p.canvasId,sessionId:p.executorSessionId,sceneRef,coordinateSpaceId:d.coordinateSpaceId,binding:arenaBindingVersion,draftRevision:d.revision,candidate,readSet:s.facts.sourceFiles,writeSet:[sceneRef],beforeHash:actual.sourceHash,afterHash:digest(next),targets:result.targets,placements:result.placements,delta:result.delta,phase:'write_dispatched',fileState:'NOT_APPLIED',reread:'NOT_RUN',at:new Date().toISOString()};
        operation.changeIds=d.changes.filter(c=>!c.undone&&c.status==='PENDING'&&result.targets.includes(c.targetId)).map(c=>c.changeId);
        checkpoint=survivor.transition(id,d.revision,v=>({...v,application:operation}));evidence(id,operation);
        const temp=file+'.kokora-p5-'+operation.operationId+'.tmp';
        fs.writeFileSync(temp,next,{flag:'wx'});
        if(hash(file)!==actual.sourceHash)throw Error('场景写入竞争，临时结果保留用于核对，未覆盖原文件');
        fs.renameSync(temp,file);operation.fileState='APPLIED';operation.phase='independent_reread';operation.writeMs=performance.now()-start;
        checkpoint=survivor.transition(id,checkpoint.revision,v=>({...v,application:operation}));evidence(id,operation);
        return await finish(id,checkpoint,operation);
      }catch(e){
        if(operation){
          const file=projectFile(bindings.get(id),sceneRef),current=hash(file);
          operation.fileState=current===operation.afterHash?'APPLIED':current===operation.beforeHash?'NOT_APPLIED':'UNKNOWN';
          operation.phase=operation.fileState==='NOT_APPLIED'?'failed':'needs_reconciliation';operation.error=e.message;
          evidence(id,operation);
          if(checkpoint)try{survivor.transition(id,checkpoint.revision,v=>({...v,application:operation}));}catch{/* Preserve operation evidence even when Draft acknowledgement is uncertain. */}
        }
        throw e;
      }finally{busy.delete(id);}
    },
    async reconcile(id,body){
      if(busy.has(id))throw Error('当前应用尚未结束');busy.add(id);
      try{
        idle(id);const state=survivor.state(id),draft=state.draft,op=draft.application;
        if(body.revision!==draft.revision||!['needs_reconciliation','applied'].includes(op?.phase))throw Error('没有匹配的待核对应用');
        clean(await engine.editorStatus(bindings.get(id),true));
        if(op.phase==='applied'){
          if(!state.conflict||!sameSources(draft.baseSourceFiles,state.facts.sourceFiles,true))throw Error('没有可核对的单场景外部保存；其它源文件变化需另行核对');
          const actual=await engine.readScene(bindings.get(id),sceneRef);assertArenaReadback(actual,draft.lastAppliedSceneLayout||[]);
          if(actual.truncated||actual.sourceHash!==state.facts.sceneHash)throw Error('外部场景读取不完整或发生变化');
          return await finish(id,draft,{...op,priorAfterHash:op.afterHash,afterHash:actual.sourceHash,readSet:state.facts.sourceFiles,externalSaveAcknowledgedAt:new Date().toISOString()});
        }
        return await finish(id,draft,op);
      }
      finally{busy.delete(id);}
    },
  };
}
