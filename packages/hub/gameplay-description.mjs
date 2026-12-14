// Optional descriptive metadata only: never grants installation, execution or official review rights.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_.-]{1,100}$/.test(v);
const text=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x08\x0b-\x1f]/.test(v);
function localFile(root,ref){
 if(typeof ref!=='string'||ref.length>512||ref.includes('\\')||ref.split('/').some(p=>!p||p==='.'||p==='..')||path.isAbsolute(ref))throw Error('GAMEPLAY_EVIDENCE_PATH');
 const file=path.resolve(root,ref),relative=path.relative(root,file);
 if(!relative||relative.startsWith('..')||path.isAbsolute(relative)||fs.realpathSync(file)!==file||fs.statSync(file).size>1024*1024)throw Error('GAMEPLAY_EVIDENCE_PATH');
 return file;
}
export function descriptiveGameplay(record){
 const folder=path.resolve(record.folder),m=record.manifest;
 const external=path.join(path.dirname(path.dirname(folder)),'..','gameplay-descriptions',m.packageId,m.packageVersion+'.json');
 const internal=path.join(folder,'docs','gameplay.json'),file=fs.existsSync(internal)?internal:external;
 if(!fs.existsSync(file))return null;
 try{
  if(fs.lstatSync(file).isSymbolicLink()||fs.realpathSync(file)!==path.resolve(file)||fs.statSync(file).size>128*1024)throw Error('GAMEPLAY_METADATA_PATH_OR_SIZE');
  const bytes=fs.readFileSync(file),d=JSON.parse(bytes);
  if(file===internal){const index=JSON.parse(fs.readFileSync(path.join(folder,'integrity.json'),'utf8')),e=index.files.find(f=>f.path==='docs/gameplay.json');if(!e||e.sha256!==hash(bytes))throw Error('GAMEPLAY_METADATA_INTEGRITY');}
  if(d.schemaVersion!==1||d.packageId!==m.packageId||d.packageVersion!==m.packageVersion||(file!==internal&&d.zipSha256!==record.receipt.zipHash)||!Number.isSafeInteger(d.revision)||d.revision<1||!Array.isArray(d.features)||d.features.length>100)throw Error('GAMEPLAY_METADATA_IDENTITY');
  const seen=new Set(),features=[];
  for(const f of d.features){
   if(!id(f.id)||seen.has(f.id)||!text(f.name,100)||!text(f.description,1000)||!['implemented','configured','guidance'].includes(f.status)||!Array.isArray(f.evidence)||!f.evidence.length||f.evidence.length>16)throw Error('GAMEPLAY_METADATA_FIELDS');seen.add(f.id);
   let verified=true;const evidence=[];
   for(const e of f.evidence){
    if(!text(e.ref,512)||e.ref.includes('\\')||e.ref.includes(':')||e.ref.split('/').some(p=>!p||p==='.'||p==='..')||!Number.isSafeInteger(e.line)||e.line<1||!text(e.symbol,300)||!['source','scene','skill-guidance','documentation'].includes(e.kind)||!/^[a-f0-9]{64}$/.test(e.sha256))throw Error('GAMEPLAY_EVIDENCE_FIELDS');
    let ok=false;try{const bytes=fs.readFileSync(localFile(folder,e.ref)),line=bytes.toString('utf8').split(/\r?\n/)[e.line-1];ok=hash(bytes)===e.sha256&&line?.includes(e.symbol);}catch{}verified&&=!!ok;
    evidence.push({ref:e.ref,line:e.line,symbol:e.symbol,kind:e.kind});
   }
   features.push({id:f.id,name:f.name,description:verified?f.description:'实现依据已变化或缺失，当前说明待重新核查。',status:verified?f.status:'unverified',runtimeVerified:false,evidenceVerified:verified,evidence,...(text(f.applicability,500)?{applicability:f.applicability}:{})});
  }
  return {source:file===internal?'PACKAGE_DESCRIPTION':'WORKSPACE_DESCRIPTION',revision:d.revision,runtimeVerified:false,features};
 }catch(e){return {source:'INVALID_DESCRIPTION',features:[],runtimeVerified:false,issue:/^GAMEPLAY_[A-Z_]+$/.test(e.message)?e.message:'GAMEPLAY_METADATA_INVALID'};}
}
