import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {assetFile,animationFrameFile} from './assets/pool.mjs';
import {installedAnimationFrame} from './package-animation.mjs';
import {programFile} from './paths.mjs';
// Only registered package previews and registered asset IDs can resolve to files.
export function createHubMedia({root,packages,bindings,resolveAsset=assetFile}){
 return {package(id,version){return packages.preview(id,version);},
  asset(projectId,id){const p=bindings.get(projectId);return resolveAsset(p,id);},
  frame(projectId,sha){const p=bindings.get(projectId);try{return animationFrameFile(p,sha);}catch(e){if(!/FRAME_NOT_REGISTERED/.test(e.message))throw e;return installedAnimationFrame(packages,sha);}},
  design(name){if(!/^(welcome-art\.png|font-\d+\.woff2)$/.test(name))throw Error('HUB_MEDIA_NOT_REGISTERED');
   const home=programFile(root,'resources/hub-design/resources'),file=path.join(home,name);
   const manifest=JSON.parse(fs.readFileSync(programFile(root,'resources/hub-design/design-resources.json'),'utf8'));
   const record=manifest.find(r=>r.name===name);
   if(!record||fs.realpathSync(file).toLowerCase()!==file.toLowerCase()||crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==record.sha256)throw Error('HUB_MEDIA_SOURCE_CHANGED');return file;
  }};
}
