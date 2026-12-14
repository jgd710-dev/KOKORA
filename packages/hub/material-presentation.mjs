// P1-A: presentation-only projection. No filesystem, registry, AI, or draft-map imports.
// Not wired into production until a trusted series relationship is approved.
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const versionOf=s=>s?.version??s?.packageVersion;
export const materialSourceKey=a=>JSON.stringify([a.source?.packageId,versionOf(a.source),a.source?.assetKey,a.assetId]);
const packageKey=a=>a.source?.packageId+'@'+versionOf(a.source);
function stable(v){if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(stable).join(',')+']';if(object(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';throw Error('UNPROVEN_METADATA');}
// `trusted` can only be supplied by the existing backend trust boundary, never a web request.
// Tests may supply an approved TEST-ONLY table; this does not activate the official draft.
export function approvedSeriesLookup(table,{trusted=false}={}){
 if(!trusted||table?.status!=='approved'||!Array.isArray(table.entries))return ()=>null;
 const entries=new Map(),ambiguous=new Set();for(const e of table.entries){if(!object(e)||typeof e.packageId!=='string'||typeof e.packageVersion!=='string')return ()=>null;const k=e.packageId+'@'+e.packageVersion;if(entries.has(k))ambiguous.add(k);entries.set(k,e);}
 return source=>{const k=source?.packageId+'@'+versionOf(source),e=entries.get(k);return !ambiguous.has(k)&&e?.evidenceStatus==='supported'&&typeof e.seriesId==='string'&&e.seriesId?e.seriesId:null;};
}
function equivalence(a,proof){
 if(a.source?.kind!=='INSTALLED_PACK'||!a.assetId||!a.source.packageId||!versionOf(a.source)||!a.source.assetKey||!sha(a.sha256)||!a.semanticType||a.semanticType==='UNCLASSIFIED')return null;
 if(!proof||proof.complete!==true||proof.mainSha256!==a.sha256||!Array.isArray(proof.dependencies))return null;
 const roles=new Set();for(const d of proof.dependencies){if(!object(d)||typeof d.role!=='string'||!d.role||roles.has(d.role)||!sha(d.sha256)||!Number.isSafeInteger(d.bytes)||d.bytes<0)return null;roles.add(d.role);}
 // Require explicit animation information. Missing is unknown, not an empty animation set.
 if(!Array.isArray(a.animationStates))return null;
 try{return stable({hash:a.sha256,semanticType:a.semanticType,resourceRole:a.resourceRole??null,mediaKind:a.mediaKind??null,format:a.format??null,resourceRef:a.resourceRef??null,characterId:a.characterId??null,properties:a.properties??null,size:a.size??null,pivot:a.pivot??null,anchor:a.anchor??null,placementSurface:a.placementSurface??null,supportedTransforms:a.supportedTransforms??[],animationStates:a.animationStates,dependencies:proof.dependencies.map(d=>({role:d.role,sha256:d.sha256,bytes:d.bytes})).sort((x,y)=>x.role.localeCompare(y.role))});}catch{return null;}
}
const card=members=>({asset:members[0],members:[...members],sources:members.flatMap(a=>a.character?.resources||[a]).map(a=>({...a.source,assetId:a.assetId,resourceId:a.resourceId??a.source?.assetKey??null}))});
export function materialCards(materials,{scope='aggregate',focusPackageKey,seriesForSource=()=>null,proofs=new Map()}={}){
 if(!['aggregate','package','project'].includes(scope))throw Error('MATERIAL_VIEW_SCOPE_INVALID');
 const rows=scope==='package'?materials.filter(a=>a.source?.kind==='INSTALLED_PACK'&&packageKey(a)===focusPackageKey):[...materials];
 if(scope!=='aggregate'){const cards=rows.map(a=>card([a]));return {cards,counts:{rawResources:rows.length,visibleCards:cards.length,retainedSources:rows.length}};}
 const buckets=new Map(),ordered=[];
 for(const a of rows){const proof=proofs.get(materialSourceKey(a)),key=equivalence(a,proof),series=key?seriesForSource(a.source):null;if(typeof series!=='string'||!series){ordered.push([a]);continue;}const groupKey=stable([series,key]);let b=buckets.get(groupKey);if(!b){b=[];buckets.set(groupKey,b);ordered.push(b);}b.push(a);}
 // A sole package is never collapsed just because it has repeated content internally.
 const cards=ordered.flatMap(members=>new Set(members.map(packageKey)).size>1?[card(members)]:members.map(a=>card([a])));
 return {cards,counts:{rawResources:rows.length,visibleCards:cards.length,retainedSources:cards.reduce((n,c)=>n+c.sources.length,0)}};
}
