import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {projectPorts} from './ports.mjs';
import {matchesStarter,starterIdFor} from '../godot/starter.mjs';
export const toolkit = Object.freeze({ id: 'ui-web', version: '0.1.1', template: 'synera-static', files: ['index.html','reference.png'] });
export class Lifecycle {
  constructor({root,state,bindings,busy=async()=>false,initialize}) { Object.assign(this,{root,state,bindings,busy,initialize}); }
  sourceFor(file) {
    if(file==='reference.png')return path.join(this.root,'projects','synera-web',file);
    return path.join(this.root,'integrations','ui-web','templates',toolkit.template,toolkit.version,file);
  }
  template() {
    const source=path.join(this.root,'integrations','ui-web','templates',toolkit.template,toolkit.version);
    const hashes=JSON.parse(fs.readFileSync(path.join(source,'integrity.json'),'utf8'));
    for(const file of toolkit.files){
      const actual=crypto.createHash('sha256').update(fs.readFileSync(this.sourceFor(file))).digest('hex');
      if(actual!==hashes[file])throw Error('版本化模板原件校验失败: '+file);
    }
    return {...toolkit, readOnly:true, source, referenceSource:path.join(this.root,'projects','synera-web','reference.png'), hashes};
  }
  name(n) { if(typeof n!=='string'||!n.trim()||n.trim().length>80)throw Error('名称须为1–80个字符');return n.trim(); }
  stage({name,rootPath,operationId}) {
    name=this.name(name);
    if(!/^[a-zA-Z0-9_-]{8,64}$/.test(operationId||''))throw Error('无效创建标识');
    const ledger=path.join(this.state,'creation-'+operationId+'.json');
    if(fs.existsSync(ledger)){const r=JSON.parse(fs.readFileSync(ledger,'utf8'));if(r.name!==name||path.resolve(r.rootPath)!==path.resolve(rootPath||''))throw Error('同一创建标识不能更换项目');return r;}
    const parent=path.dirname(path.resolve(rootPath||''));
    const allowed=fs.realpathSync(path.join(this.root,'projects'));
    if(!path.isAbsolute(rootPath||'')||fs.realpathSync(parent)!==allowed)throw Error('本轮保存位置须为正式projects目录内的新子目录');
    const leaf=path.basename(rootPath);
    if(/[<>:"|?*]/.test(leaf)||/[. ]$/.test(leaf)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(leaf))throw Error('无效Windows目录名');
    this.bindings.reload();
    if(this.bindings.items.length>=10)throw Error('当前固定端口组合只支持10个登记项目；请先评审端口分配，不能覆盖已有实例');
    if(this.bindings.items.some(p=>p.name===name))throw Error('项目显示名称已存在');
    const template=this.template(), id='web-'+crypto.randomUUID();
    // mkdir without recursive rejects every existing target, including an empty one.
    fs.mkdirSync(rootPath);
    const record={projectId:id,name,rootPath:fs.realpathSync(rootPath),operationId,template,status:'STAGING'};
    fs.writeFileSync(ledger,JSON.stringify(record));
    try {
      for(const file of toolkit.files)fs.copyFileSync(this.sourceFor(file),path.join(rootPath,file),fs.constants.COPYFILE_EXCL);
      for(const file of toolkit.files)if(crypto.createHash('sha256').update(fs.readFileSync(path.join(rootPath,file))).digest('hex')!==template.hashes[file])throw Error('模板复制校验失败');
      if(JSON.stringify(this.template().hashes)!==JSON.stringify(template.hashes))throw Error('模板来源发生变化');
      record.status='STAGED';fs.writeFileSync(ledger,JSON.stringify(record));return record;
    } catch(e){record.status='INCOMPLETE';record.error=e.message;fs.writeFileSync(ledger,JSON.stringify(record));throw Error('创建未完成，文件保留：'+e.message);}
  }
  async finish({operationId,canvasId}) {
    const ledger=path.join(this.state,'creation-'+operationId+'.json');
    if(!/^[a-zA-Z0-9_-]{8,64}$/.test(operationId||'')||!/^[a-zA-Z0-9_-]{8,64}$/.test(canvasId||''))throw Error('无效项目或画布标识');
    const r=JSON.parse(fs.readFileSync(ledger,'utf8'));
    if(r.status!=='STAGED'&&r.status!=='REGISTERED')throw Error('项目复制尚未完成');
    this.bindings.reload();
    const old=this.bindings.items.find(p=>p.creationId===operationId);
    if(old){if(old.canvasId!==canvasId)throw Error('重复创建不能更换画布');if(!old.executorSessionId)await this.initialize(old.projectId);return this.bindings.get(old.projectId);}
    const now=new Date().toISOString();
    this.bindings.save({projectId:r.projectId,name:r.name,rootPath:r.rootPath,canvasId,executor:'opencode',executorSessionId:null,enabledToolkits:[r.template.id+'@'+r.template.version],status:'ACTIVE',creationId:operationId,createdAt:now,updatedAt:now});
    r.status='REGISTERED';fs.writeFileSync(ledger,JSON.stringify(r));
    await this.initialize(r.projectId);
    return this.bindings.get(r.projectId);
  }
  async change(id,{action,name}) {
    const p=this.bindings.get(id),status=p.status||'ACTIVE';
    if(await this.busy(p))throw Error('项目仍有活动任务，先停止或等待完成');
    if(action==='rename') {
      if(status!=='ACTIVE')throw Error('请先恢复为进行中');
      name=this.name(name);this.bindings.reload();
      if(this.bindings.items.some(x=>x.projectId!==id&&x.name===name))throw Error('项目显示名称已存在');
      return this.bindings.mutate(id,{name});
    }
    const transitions={archive:['ACTIVE','ARCHIVED'],unarchive:['ARCHIVED','ACTIVE'],trash:['ACTIVE','TRASHED'],restore:['TRASHED','ACTIVE']};
    const t=transitions[action];if(!t||t[0]!==status)throw Error('无效生命周期操作');
    return this.bindings.mutate(id,{status:t[1]});
  }
  async openGodot({name,rootPath,canvasId,packageKey}) {
    name=this.name(name);
    if(!/^[a-zA-Z0-9_-]{8,64}$/.test(canvasId||""))throw Error("Invalid Canvas ID");
    const target=fs.realpathSync(rootPath), allowed=fs.realpathSync(path.join(this.root,"projects"));
    if(path.dirname(target)!==allowed || !fs.existsSync(path.join(target,"project.godot")))throw Error("本轮请选择正式 projects 下的独立可信 Godot 工程");
    this.bindings.reload();
    const old=this.bindings.items.find(p=>p.rootPath.toLowerCase()===target.toLowerCase());
    if(old)throw Error("工程已登记，请使用现有入口");
    projectPorts(this.bindings.items.length);
    const now=new Date().toISOString(),id="godot-"+crypto.randomUUID();
    const p=this.bindings.save({projectId:id,name,rootPath:target,canvasId,executor:"opencode",executorSessionId:null,enabledToolkits:["godot-2d@0.1.0",...(packageKey?[packageKey]:matchesStarter({rootPath:target})?[starterIdFor({rootPath:target})]:[])],status:"ACTIVE",creationId:id,createdAt:now,updatedAt:now});
    await this.initialize(p.projectId);
    return this.bindings.get(id);
  }
}
