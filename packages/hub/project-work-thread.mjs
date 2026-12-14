import {parentPort,workerData,threadId} from 'node:worker_threads';
import architecture from '../diagnostics/trace.cjs';
const began=performance.now();architecture.event('worker-start',{traceId:workerData.traceId,operation:workerData.operation,threadId});
import {inspectProject,sourceVersion} from './scene-index.mjs';
import {copyPreview} from './launch.mjs';
import {copyImportCache,importCacheState,validImportCacheState,recordImportCache} from './import-cache.mjs';
import {saveScene,undoLastSave,lastSaveInfo} from './scene-edit.mjs';
try{
 const {operation,args}=workerData;let result;
 switch(operation){
  case 'package-assets-import':{const m=await import('./package-import.mjs'),cancel=new AbortController(),onCancel=()=>cancel.abort(Object.assign(Error('素材导入已取消；已复制文件保留，未登记虚假成功。'),{code:'HUB_REQUEST_CANCELLED'}));parentPort.on('message',onCancel);try{result=await m.importPackageResourcesCore(args,{signal:cancel.signal});}finally{parentPort.off('message',onCancel);}break;}
  // P1-B1: internal-only assets.json operations share the existing project write queue.
  case 'personal-assets-write':{const m=await import('./assets/personal-work.mjs');result=await m.personalAssetWorkCore(args);break;}
  case 'asset-record-status':case 'asset-record-undo-last':case 'asset-record-read':case 'asset-record-merge':case 'asset-record-undo':case 'asset-record-recover':{
   const m=await import('./assets/records.mjs');
   const name={'asset-record-status':'assetRecordStatusCore','asset-record-undo-last':'undoLastAssetRecordsCore','asset-record-read':'readAssetRecordsCore','asset-record-merge':'mergeAssetRecordsCore','asset-record-undo':'undoAssetRecordsCore','asset-record-recover':'recoverAssetRecordsCore'}[operation];
   result=m[name](args);break;
  }
  case 'core-create':case 'core-check':{const m=await import('../registry/core-starter.mjs');result=operation==='core-create'?await m.createCore(args.record,args.target,{projectId:args.projectId}):await m.coreCopyMatches(args.record,args.target,{projectId:args.projectId});break;}
  case 'index':result=inspectProject(args.project);break;
  case 'version':result=sourceVersion(args.root);break;
  case 'copy':result=copyPreview(args.source,args.target);break;
  case 'seed':result=await copyImportCache(args);break;
  case 'record-import':result=recordImportCache(args);break;
  case 'cache-state':result=importCacheState(args.root);break;
  // R6 scene writes: the only operations that change a project's scene file. They run here so they share the per-project write lock with every other file job.
  case 'scene-save':result=saveScene({root:args.root,state:args.state,projectId:args.projectId,scene:args.scene,baseFp:args.baseFp,ops:args.ops});break;
  case 'scene-undo-save':result=undoLastSave({root:args.root,state:args.state,projectId:args.projectId});break;
  case 'scene-last-save':result=lastSaveInfo({root:args.root,state:args.state,projectId:args.projectId});break;
  // P4a: the build tray file (.kokora/build-tray.json). Same per-project queue, so it never races another project file job.
  case 'tray-update':result=(await import('./build-tray.mjs')).applyTrayChange(args.root,args.change);break;
  // asset purposes: .kokora/asset-purposes.json, same per-project queue
  case 'purpose-update':result=(await import('./asset-purposes.mjs')).applyPurposeChange(args.root,args.change);break;
  case 'cache-valid':result=validImportCacheState(args.root,args.state);break;
  case 'snapshot':{
   const {createWorldStory}=await import('./world-story.mjs');
   result=createWorldStory({root:args.root,bindings:{get:id=>{if(id!==args.project.projectId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');return args.project}},hub:{},activeJobs:args.activeJobs}).snapshot(args.project.projectId);break;
  }
  default:throw Error('HUB_PROJECT_WORK_UNSUPPORTED');
 }
 architecture.event('worker-complete',{traceId:workerData.traceId,operation,threadId,durationMs:performance.now()-began});await architecture.flush();parentPort.postMessage({ok:true,result});
}catch(error){parentPort.postMessage({ok:false,error:error.message,code:error.code,detail:error.detail,phase:error.phase||error.detail?.phase,rolledBack:error.rolledBack});}
