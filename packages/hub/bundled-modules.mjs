// Built-in ZIPs use the ordinary trusted package installation transaction.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {compareVersions} from '../registry/version-order.mjs';import {applicationRoot} from './paths.mjs';import {createHub} from './service.mjs';import {configGate} from '../settings/ownership.mjs';
export async function initializeBundledModules({root,state,bindings,home=applicationRoot}){
 const dir=path.join(home,'godot/modules'),catalogFile=path.join(dir,'catalog.json');
 if(!fs.existsSync(catalogFile))return {status:'NOT_BUNDLED',packages:[]};
 const catalog=JSON.parse(fs.readFileSync(catalogFile,'utf8'));
 if(catalog.schema!==1||!Array.isArray(catalog.packages))throw Error('BUNDLED_MODULE_CATALOG_INVALID');
 return configGate(root,async()=>{const service=createHub({root,state,bindings}).packages,results=[];
  for(const entry of catalog.packages){
   if(!/^[\w.-]+\.zip$/.test(entry.file)||!/^kokora\.modules\.[\w.-]+$/.test(entry.packageId)||!/^[-\w.]+$/.test(entry.version)||!/^[a-f0-9]{64}$/.test(entry.sha256))throw Error('BUNDLED_MODULE_IDENTITY_INVALID');
   const versions=path.join(service.home,entry.packageId);let upgradeFrom=null;
   if(fs.existsSync(versions)){
    if(fs.lstatSync(versions).isSymbolicLink())throw Error('BUNDLED_MODULE_PATH_UNSAFE');
    const names=fs.readdirSync(versions);
    // same or newer version already installed: keep it untouched. Only OLDER versions are upgraded: the new version is installed next to them (nothing is removed or renamed; the module list uses the newest version of a package)
    if(names.some(v=>compareVersions(v,entry.version)>=0)){results.push({packageId:entry.packageId,status:'PRESERVED',versions:names});continue;}
    if(names.length)upgradeFrom=names;
   }
   const zip=path.join(dir,entry.file);if(fs.lstatSync(zip).isSymbolicLink())throw Error('BUNDLED_MODULE_PATH_UNSAFE');
   if(crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')!==entry.sha256)throw Error('BUNDLED_MODULE_HASH_MISMATCH');
   const checked=await service.preflight(fs.createReadStream(zip));
   try{if(checked.manifest.packageId!==entry.packageId||checked.manifest.packageVersion!==entry.version||checked.resourceContent?.resourceKind!=='modules'||checked.resourceContent.moduleCount!==entry.modules)throw Error('BUNDLED_MODULE_CONTENT_MISMATCH');
    await service.install(checked.token);results.push({packageId:entry.packageId,version:entry.version,status:upgradeFrom?'UPGRADED':'INSTALLED',...(upgradeFrom?{keptOlderVersions:upgradeFrom}:{})});
   }catch(error){await service.cancel(checked.token).catch(()=>{});throw error;}
  }return {status:'COMPLETE',packages:results};
 });
}
