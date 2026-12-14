import {runtimeComponentMatches} from '../canvas/enemy-parameters.mjs';
import fs from 'node:fs';import path from 'node:path';import {hash} from '../../godot/config.mjs';import {packageId,packageVersion,packageKey} from './content.mjs';
import {originalSceneHash} from '../canvas/semantic-scene.mjs';
export const isBasic=p=>p?.enabledToolkits?.includes(packageKey);
export function reviewedBasic(){const f=new URL('./reviewed.json',import.meta.url);return fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):null;}
export function basicStarterId(p){
 const root=fs.realpathSync(p.rootPath),blank=path.join(root,'metroidvania-blank.json');
 if(fs.existsSync(blank)){const b=JSON.parse(fs.readFileSync(blank)),r=reviewedBasic(),pins=Object.fromEntries(Object.entries(r.immutableFiles).filter(([f])=>!f.startsWith('rooms/')&&f!=='metroidvania-basic.json'));if(b.packageId!==packageId||b.packageVersion!==packageVersion||b.initialization!=='BLANK'||JSON.stringify(b.runtimePins)!==JSON.stringify(pins))throw Error('空白工程来源不符');for(const[f,h]of Object.entries(pins)){const v=path.join(root,f);if(!fs.existsSync(v)||fs.realpathSync(v)!==v||!runtimeComponentMatches(f,h,v))throw Error('空白工程运行组件已变化');}return packageKey;}
 const file=path.join(root,'metroidvania-basic.json');if(!fs.existsSync(file))return null;
 const m=JSON.parse(fs.readFileSync(file)),r=reviewedBasic();if(!r||m.packageId!==packageId||m.packageVersion!==packageVersion)return null;
 for(const[f,h]of Object.entries(r.immutableFiles)){const v=path.join(root,f);if(!fs.existsSync(v)||fs.realpathSync(v)!==v||hash(v)!==h&&!(f.startsWith('rooms/')&&originalSceneHash(v)===h))throw Error('银河恶魔城 Starter 来源已变化');}
 return packageKey;
}
