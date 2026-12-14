// Zustand's public PersistStorage seam; no native store or IndexedDB schema changes.
export const CANVAS_KEY = 'infinite-canvas:canvas_store';
export function mergeExisting(local, records) {
  const owned = new Set(records.map(r => r.canvasId));
  if (owned.size !== records.length) throw Error('CANVAS_DUPLICATE_BINDING');
  return {version:local?.version ?? 0,state:{
    ...local?.state,
    projects:[...(local?.state?.projects || []).filter(p => !owned.has(p.id)),...records.map(r => r.payload)],
    deletedProjects:(local?.state?.deletedProjects || []).filter(p => !owned.has(p.id))
  }};
}
export function keepLocalOwnership(value, original, owned) {
  // Retain archival originals, but never import a missing canonical payload into a profile.
  return {...value,state:{...value.state,
    projects:[...value.state.projects.filter(p => !owned.has(p.id)),...(original?.state?.projects || []).filter(p => owned.has(p.id))],
    deletedProjects:[...(value.state.deletedProjects || []).filter(p => !owned.has(p.id)),...(original?.state?.deletedProjects || []).filter(p => owned.has(p.id))]
  }};
}
export function createCanonicalStorage({local,remote,onError=()=>{}}) {
  let original, records=[], owned=new Set(), tail=Promise.resolve(), error=null, dirty=0;
  const signatures=new Map(), attempted=new Map();let latest;
  async function getItem(name) {
    if (name !== CANVAS_KEY) throw Error('CANVAS_UNEXPECTED_KEY');
    original=JSON.parse(await local.getItem(name)||'null');
    records=await remote.list(); owned=new Set(records.map(r=>r.canvasId));
    for (const r of records) signatures.set(r.canvasId,JSON.stringify(r.payload));
    return mergeExisting(original,records);
  }
  function setItem(name,value) {
    if (name !== CANVAS_KEY) throw Error('CANVAS_UNEXPECTED_KEY');
    const snapshot=JSON.parse(JSON.stringify(value));latest=snapshot; dirty++;
    // One serial stream; optimistic fingerprints guard against another window/external edits.
    const operation=tail.then(async()=>{
      if (error) throw error;
      for (const record of records) {
        const payload=snapshot.state.projects.find(p=>p.id===record.canvasId);
        if (!payload) throw Error('CANVAS_REMOVAL_NOT_AUTHORIZED');
        const signature=JSON.stringify(payload);
        if (signature!==signatures.get(record.canvasId)) {
          attempted.set(record.canvasId,signature);
          const saved=await remote.save(record.projectId,{payload,expectedFingerprint:record.fingerprint});
          record.fingerprint=saved.fingerprint; signatures.set(record.canvasId,signature);
        }
      }
      const localValue=keepLocalOwnership(snapshot,original,owned);
      const encoded=JSON.stringify(localValue);
      if (encoded!==JSON.stringify(original)) {await local.setItem(name,encoded);original=localValue;}
    });
    tail=operation.catch(e=>{error=e;onError(e);}).finally(()=>{dirty--;});
    return tail;
  }
  async function flush() {await tail;if(error)throw error;}
  async function recover(value=latest) {
    const atStart=latest;await tail;if(!value)throw Error('CANVAS_RECOVERY_NO_SNAPSHOT');
    // Explicit save recovery, never rehydrate over live edits or retry automatically.
    const fresh=await remote.list();
    if(fresh.length!==records.length||fresh.some(r=>!records.some(old=>old.projectId===r.projectId&&old.canvasId===r.canvasId)))throw Error('CANVAS_BINDING_MISMATCH');
    for(const record of records){const current=fresh.find(r=>r.canvasId===record.canvasId);
      if(current.fingerprint!==record.fingerprint&&JSON.stringify(current.payload)!==attempted.get(record.canvasId))throw Error('CANVAS_EXTERNAL_CHANGE');
    }
    records=fresh;for(const r of records)signatures.set(r.canvasId,JSON.stringify(r.payload));
    error=null;await setItem(CANVAS_KEY,latest!==atStart?latest:value);await flush();
  }
  return {getItem,setItem,removeItem:()=>{throw Error('CANVAS_REMOVAL_NOT_AUTHORIZED');},flush,
    recover,pending:()=>dirty>0,identities:()=>records.map(r=>({projectId:r.projectId,canvasId:r.canvasId}))};
}
