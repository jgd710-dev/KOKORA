// One disposable worker indexes metadata only; exact media serving still verifies its source.
import {workerData,parentPort} from 'node:worker_threads';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {installedMaterials} from './materials.mjs';
import {wavEquivalenceProofs} from './material-series.mjs';
const {record,pack,cache}=workerData;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function stamp(){const index=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'));return hash(JSON.stringify(['kokora-material-metadata/2',record.folder,...['manifest.json','integrity.json','.kokora-install.json',...index.files.map(f=>f.path)].map(ref=>{const file=path.resolve(record.folder,ref),rel=path.relative(record.folder,file);if(rel.startsWith('..')||path.isAbsolute(rel)||fs.realpathSync(file).toLowerCase()!==file.toLowerCase())throw Error('PATH_ESCAPE');const s=fs.statSync(file);return [ref,s.size,s.mtimeMs,s.ctimeMs];})]));}
try{const started=Date.now(),signature=stamp();let assets,equivalenceProofs,hit=false;
 try{const old=JSON.parse(fs.readFileSync(cache,'utf8'));if(old.schema==='kokora-material-metadata/2'&&old.signature===signature&&Array.isArray(old.assets)){assets=old.assets;equivalenceProofs=old.equivalenceProofs||[];hit=true;}}catch{}
 if(!assets){const packages={record:(id,version)=>{if(id!==pack.packageId||version!==pack.version)throw Error('INDEX_IDENTITY_MISMATCH');return record;}};assets=installedMaterials(packages,[pack]);equivalenceProofs=wavEquivalenceProofs(record,assets);if(stamp()!==signature)throw Error('PACKAGE_CHANGED_DURING_INDEX');fs.mkdirSync(path.dirname(cache),{recursive:true});const temp=cache+'.tmp';fs.writeFileSync(temp,JSON.stringify({schema:'kokora-material-metadata/2',signature,assets,equivalenceProofs}));fs.renameSync(temp,cache);}
 parentPort.postMessage({ok:true,assets,equivalenceProofs,cacheHit:hit,elapsedMs:Date.now()-started,count:assets.length});
}catch(e){parentPort.postMessage({ok:false,error:e.message});}
