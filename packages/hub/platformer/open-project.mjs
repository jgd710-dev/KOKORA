import fs from 'node:fs';
import path from 'node:path';
import {preparedIdentity,toolkitId} from './service.mjs';
// Profile-specific identity import into the existing ProjectBindings. No second registry.
export async function openPlatformer(lifecycle,input){
 const {rootPath,canvasId}=input,name=lifecycle.name(input.name);
 if(!/^[a-zA-Z0-9_-]{8,64}$/.test(canvasId||''))throw Error('画布身份无效');
 const target=fs.realpathSync(rootPath),allowed=fs.realpathSync(path.join(lifecycle.root,'projects'));
 if(path.dirname(target)!==allowed||!fs.existsSync(path.join(target,'project.godot')))throw Error('请选择正式projects下的可信独立工程');
 const projectId=await preparedIdentity(target);if(!projectId)throw Error('工程未准备Platformer适配器');
 lifecycle.bindings.reload();
 if(lifecycle.bindings.items.some(p=>p.projectId===projectId||p.rootPath.toLowerCase()===target.toLowerCase()))throw Error('工程已登记，请使用现有入口');
 if(lifecycle.bindings.items.length>=50)throw Error('项目端口容量已满');
 const now=new Date().toISOString();
 lifecycle.bindings.save({projectId,name,rootPath:target,canvasId,executor:'opencode',executorSessionId:null,enabledToolkits:['godot-2d@0.1.0',toolkitId],status:'ACTIVE',creationId:projectId,createdAt:now,updatedAt:now});
 await lifecycle.initialize(projectId);return lifecycle.bindings.get(projectId);
}
