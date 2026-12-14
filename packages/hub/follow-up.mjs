// Only model-authored suggestions in the completed formal reply; no inference/call.
export function formalSuggestions(text=''){
 const m=text.match(/(?:^|\n)#{2,3} 后续建议[ \t]*\n([\s\S]*?)$/);
 if(!m)return {text,suggestions:[]};
 const rows=m[1].split(/\r?\n/).filter(s=>s.trim());
 if(!rows.length||rows.some(s=>!/^[-*] |^\d+[.)] /.test(s)))return {text,suggestions:[]};
 const suggestions=[...new Set(rows.map(s=>s.replace(/^([-*]|\d+[.)]) /,'').trim()).filter(Boolean))];
 return {text:text.slice(0,m.index).trimEnd(),suggestions};
}
export function assetReference(asset,projectId){
 const source=asset.source||{};
 if(source.kind==='PROJECT')return {projectId,scope:'project',resourceId:asset.assetId,name:asset.displayName};
 if(!source.packageId||!source.version||!asset.resourceId)return null;
 return {projectId,scope:'package',packageId:source.packageId,version:source.version,resourceId:asset.resourceId,name:asset.displayName};
}
export const referenceKey=r=>JSON.stringify([r.scope,r.packageId,r.version,r.resourceId]);
