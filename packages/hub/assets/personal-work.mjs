// One coordinator for the existing personal writers; reuses projectWork and records.
import fs from 'node:fs';
import path from 'node:path';
import {workspaceRoot} from '../paths.mjs';
import {projectFile} from '../access.mjs';
import {projectWork} from '../project-work.mjs';
import {createAssetRecordStore,readAssetRecordsCore,recoverAssetRecordsCore,mergeAssetRecordsCore,updatePersonalAssetCore,AssetRecordError} from './records.mjs';

export function personalAssetStore(project, engine={}) {
  if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(project?.projectId||'')) throw new AssetRecordError('ASSET_RECORD_PROJECT_MISMATCH');
  const state = engine.recordState || path.join(workspaceRoot,'work/foundation-r4',project.projectId);
  // This is the existing runtime per-project state, not a second lock or registry.
  let ancestor=path.resolve(state);while(!fs.existsSync(ancestor))ancestor=path.dirname(ancestor);
  if(fs.realpathSync(ancestor).toLowerCase()!==ancestor.toLowerCase()) throw new AssetRecordError('ASSET_RECORD_PATH_INVALID');
  fs.mkdirSync(state,{recursive:true});
  return createAssetRecordStore({project,state});
}
export async function personalAssetWork(action, project, body, engine={}, options={}) {
  const frozen = {projectId:project.projectId,rootPath:fs.realpathSync(project.rootPath)}, input=structuredClone(body);
  const state=engine.recordState || path.join(workspaceRoot,'work/foundation-r4',frozen.projectId);
  const store=personalAssetStore(frozen,{recordState:state});
  // Capture a real baseline before preparing media; another writer may win while we wait.
  // Conflicts are surfaced, never automatically retried with a stale user operation.
  const {snapshot:baseline}=await store.status(options);
  return projectWork('personal-assets-write',{project:frozen,projectId:frozen.projectId,state,baseline,action,body:input,
    engine:{...(engine.consoleExecutable?{consoleExecutable:engine.consoleExecutable}:{})}},options);
}
export async function personalAssetWorkCore(args) {
  recoverAssetRecordsCore(args);
  const current=readAssetRecordsCore(args);
  if(args.baseline?.projectId!==args.projectId || args.baseline?.rootPath?.toLowerCase()!==current.rootPath.toLowerCase()) throw new AssetRecordError('ASSET_RECORD_PROJECT_MISMATCH');
  if(current.data.schemaVersion!==undefined && !['0.1.0','0.2.0'].includes(current.data.schemaVersion)) throw new AssetRecordError('ASSET_RECORD_SCHEMA_UNSUPPORTED');
  if(current.exists!==args.baseline.exists || current.revision!==args.baseline.revision || current.fingerprint!==args.baseline.fingerprint)
    throw new AssetRecordError('ASSET_RECORD_CONFLICT');
  // Validate the media directory as well as assets.json before any legacy preparation.
  const media=projectFile(args.project.rootPath,'semantic-assets');
  if(fs.existsSync(media)&&fs.realpathSync(media).toLowerCase()!==media.toLowerCase()) throw new AssetRecordError('ASSET_RECORD_PATH_INVALID');
  args.engine={...args.engine,existingAssets:current.data.assets,scratchRoot:projectFile(args.state,'asset-records/prepare')};
  let records,result;
  if(args.action==='update') {
    const {prepareAssetType}=await import('./import.mjs');
    const asset=prepareAssetType(args.project,args.body,current);
    result=updatePersonalAssetCore({...args,asset});records=[asset];
  } else {
    if(args.action==='image') {
      const {prepareImageAsset}=await import('./pool.mjs');records=[prepareImageAsset(args.project,args.body,args.engine)];
    } else if(args.action==='import') {
      const {preparePersonalAssets}=await import('./import.mjs');records=preparePersonalAssets(args.project,args.body,args.engine);
    } else throw new AssetRecordError('ASSET_RECORD_INVALID');
    // Reimporting the same file preserves the user's existing classification/edits.
    records=records.map(a=>{const old=current.data.assets.find(old=>old.assetId===a.assetId);if(old&&(old.ref!==a.ref||old.sha256!==a.sha256||old.source?.kind!=='PROJECT'))throw new AssetRecordError('ASSET_RECEIPT_CONFLICT');return old||a;});
    result=mergeAssetRecordsCore({...args,assets:records,imports:[]});
  }
  return {records,metadata:{changed:result.changed,revision:result.snapshot.revision,fingerprint:result.snapshot.fingerprint,
    receiptId:result.receipt?.id||null,phase:'ASSET_RECORD_COMMITTED',projectId:args.projectId}};
}
