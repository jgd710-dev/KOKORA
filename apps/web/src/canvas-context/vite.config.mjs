// Compose the pinned host's original config without modifying any upstream file.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const own=fileURLToPath(new URL('../../../..',import.meta.url));
const installed=JSON.parse(fs.readFileSync(path.join(own,'packages/hub/runtime.local.json'),'utf8'));
const {loadConfigFromFile,mergeConfig}=await import(pathToFileURL(path.join(installed.frontendRoot,'node_modules/vite/dist/node/index.js')).href);
export default async env=>{
  const native=await loadConfigFromFile(env,path.join(installed.frontendRoot,'vite.config.ts'));
  if(!native)throw Error('Pinned frontend config missing');
  const bootstrap='/@fs/'+fileURLToPath(new URL('./bootstrap.mjs',import.meta.url)).replaceAll('\\','/');
  return mergeConfig(native.config,{resolve:{dedupe:['react','react-dom','react-router-dom','antd','streamdown']},server:{fs:{allow:[installed.frontendRoot,path.join(own,'integrations/canvas-context'),path.join(own,'integrations/hub'),path.join(own,'integrations/ui'),path.join(own,'integrations/input')],deny:['**/.env','**/.env.*','**/*.{crt,pem}','**/.git/**','**/runtime.local.json']}},plugins:[{
    name:'kokora-existing-canvas-storage',
    transformIndexHtml(html){return html.replace('src="/src/main.tsx"','src="'+bootstrap+'"');}
  }]});
};
