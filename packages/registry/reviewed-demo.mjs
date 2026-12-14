// Existing package integrity remains authoritative. These are scoped engine
// acceptance records, not gameplay/AI operation allowlists.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {declarativeProfile} from './declarative-starter.mjs';
const stage6File=new URL('./reviewed-stage6.json',import.meta.url);
const stage6=fs.existsSync(stage6File)?JSON.parse(fs.readFileSync(stage6File,'utf8')):{};
const reviewed = {
  ...stage6,
  'kokora.metroidvania.courtyard@1.0.0-candidate.1': {
    zipHash: '4f5fb7b6c2b2c0a2fa1cd68f2de0e53c6e4b5a57e3d49bea8fb4755a058466c8',
    engine: '4.7.2',
    starter: 'demos/courtyard',
    evidence: 'docs/KOKORA_HUB_METROIDVANIA_TOOLKIT_IMPORT_FIX_R1.md',
  },
};
export function reviewedDemo(record,catalog=null) {
  const m=record.manifest,external=catalog?.lookup(m.packageId,m.packageVersion);
  if(external&&external.status!=='approved')return null;
  // A profile is a copy recipe, never approval. P7 must use the same signed
  // catalog as other reviewed releases, including explicit revocation.
  const profile=declarativeProfile(record);if(profile&&!external)return null;
  const starter=(typeof m.starter==='object'?m.starter.root:m.starter)||(profile?'.':null);
  const entry=external?{zipHash:external.entry.zipSha256,engine:external.entry.requiredGodotVersion,starter:external.entry.starter,evidence:external.entry.evidence}:reviewed[m.packageId+'@'+m.packageVersion];
  if(!entry||record.receipt.zipHash!==entry.zipHash||m.godotVersion!==entry.engine||starter!==entry.starter)return null;
  // Assembly recipes obtain project.godot from their exact dependencies; the
  // existing assembly validator checks it before creating a project.
  if(profile?.kind==='assembly')return entry;
  return fs.existsSync(path.join(record.folder,starter,'project.godot'))?entry:null;
}
export function demoCopyMatches(record,folder,catalog=null) {
  if(!reviewedDemo(record,catalog))return false;
  const starter=typeof record.manifest.starter==='object'?record.manifest.starter.root:record.manifest.starter,prefix=starter==='.'?'':starter+'/',index=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'));
  const files=index.files.filter(f=>f.path.startsWith(prefix));
  return files.length>0&&files.every(f=>{
    const file=path.join(folder,f.path.slice(prefix.length));
    try{return fs.realpathSync(file)===path.resolve(file)&&fs.statSync(file).size===f.bytes&&crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')===f.sha256;}catch{return false;}
  });
}

// Same byte-for-byte copy checks, streamed off the Hub event loop; no cache or weakened verification.
export async function demoCopyMatchesAsync(record,folder,catalog=null) {
 if(!reviewedDemo(record,catalog))return false;
 const starter=typeof record.manifest.starter==='object'?record.manifest.starter.root:record.manifest.starter,prefix=starter==='.'?'':starter+'/',index=JSON.parse(await fs.promises.readFile(path.join(record.folder,'integrity.json'),'utf8'));
 const files=index.files.filter(f=>f.path.startsWith(prefix));if(!files.length)return false;
 for(const f of files){const file=path.join(folder,f.path.slice(prefix.length));try{
  if(await fs.promises.realpath(file)!==path.resolve(file)||(await fs.promises.stat(file)).size!==f.bytes)return false;
  const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))hash.update(chunk);
  if(hash.digest('hex')!==f.sha256)return false;
 }catch{return false;}}
 return true;
}
