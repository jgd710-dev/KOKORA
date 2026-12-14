import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {hash} from '../../godot/config.mjs';import {packageKey,packageId,packageVersion} from './scope.mjs';
export function reviewedBasic(){const f=fileURLToPath(new URL('./reviewed.json',import.meta.url));return fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):null;}
export function basicStarterId(p){
 const review=reviewedBasic(),root=fs.realpathSync(p.rootPath);if(!review||!fs.existsSync(path.join(root,'platformer-basic.json')))return null;
 const m=JSON.parse(fs.readFileSync(path.join(root,'platformer-basic.json')));if(m.packageId!==packageId||m.packageVersion!==packageVersion)return null;
 for(const[f,h]of Object.entries(review.immutableFiles)){const v=path.join(root,f);if(!fs.existsSync(v)||!fs.realpathSync(v).startsWith(root+path.sep)||hash(v)!==h)throw Error('Platformer Starter 来源已变化');}
 return packageKey;
}
