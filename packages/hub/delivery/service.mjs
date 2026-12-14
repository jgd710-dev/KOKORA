import fs from 'node:fs';
import {roomPreviewSnapshot} from '../metroidvania/canvas/room-preview.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {atomicJson,readJson,configGate} from '../../settings/ownership.mjs';
import {config,verifyConfig} from '../godot/config.mjs';
import {editorStatus} from '../godot/service.mjs';
import {hash,digest} from '../survivor/catalog.mjs';
import {supported,appliedVersion,runtimeSources,assertFrozen,verifyArtifacts,outputDirectory} from './contract.mjs';
import {inspect,matches,stopOwned,launch,command} from './process.mjs';
import {isBasic,packageId as platformerPackageId} from '../platformer/basic/scope.mjs';
import {appliedLevels} from '../platformer/basic/applied-levels.mjs';
import {isBasic as isMetroidvania} from '../metroidvania/basic/identity.mjs';
import {packageId as mvPackageId} from '../metroidvania/basic/content.mjs';
const preset=readJson(fileURLToPath(new URL('./windows-preset.json',import.meta.url)));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export function createDelivery({root,bindings,locations,survivor,apply,platformer,metroidvania,engine={editorStatus,config,verifyConfig},processes={inspect,matches,stopOwned,launch,command}}){
  const activeBuilds=new Set();let starting=false;
  function p(id){const p=bindings.get(id);if(!p||p.status!=='ACTIVE'||!supported(p))throw Error('此项目没有已验证的 Windows 游戏启动与导出合同');return p;}
  function file(id){return path.join(locations(id).dir,'delivery.json');}
  function load(id){return fs.existsSync(file(id))?readJson(file(id)):{projectId:id,play:{state:'IDLE'},build:null,events:[]};}
  function update(id,key,value){const d=load(id);d[key]=value;d.events.push({at:new Date().toISOString(),kind:key,state:value.state,id:value.playId||value.buildId,version:value.version,choice:value.choice,error:value.error,actor:value.actor});d.events=d.events.slice(-100);atomicJson(file(id),d);return value;}
  const stem=id=>isMetroidvania(p(id))?'MetroidvaniaBasic':isBasic(p(id))?'PlatformerBasic':'SurvivorBasic';
  const packageId=id=>isMetroidvania(p(id))?mvPackageId:isBasic(p(id))?platformerPackageId:'kokora.survivor.classic.basic';
  function version(id){
    const project=p(id);
    if(isMetroidvania(project)){
      const s=metroidvania.state(id),d=s.draft;if(['APPLYING','UNKNOWN','CONFLICT'].includes(d.application.state))throw Error('房间应用状态待核实，请先重新读取');
      const sources=runtimeSources(project.rootPath,true);return {projectId:id,canvasId:project.canvasId,sessionId:project.executorSessionId,rootPath:project.rootPath,sceneRef:'res://main.tscn',roomId:s.currentRoom,appliedRevision:d.engineRevision,engineFingerprint:d.baseFingerprint,sourceFingerprint:digest(JSON.stringify(sources)),draftRevision:d.revision,excludedDraft:s.pending,sources};
    }
    if(!isBasic(project))return appliedVersion(project,survivor.overview(id),runtimeSources(project.rootPath));
    const s=platformer.state(id),d=s.draft;if(['APPLYING','UNKNOWN','EXTERNAL_CHANGE'].includes(d.application.state))throw Error('关卡应用状态待核实，请先重新读取');
    const sources=runtimeSources(project.rootPath),scopes=appliedLevels(project);return {projectId:id,canvasId:project.canvasId,sessionId:project.executorSessionId,rootPath:project.rootPath,sceneRef:'res://scenes/main.tscn',levelId:s.level.id,appliedRevision:d.application.result?.revision??0,engineFingerprint:d.baseFingerprint,sourceFingerprint:digest(JSON.stringify({sources,scopes})),draftRevision:d.revision,excludedDraft:scopes.flatMap(v=>v.pending.map(id=>v.levelId+':'+id)),levelScopes:scopes,sources};
  }
  function same(id,v){const current=version(id);if(current.appliedRevision!==v.appliedRevision||current.engineFingerprint!==v.engineFingerprint||current.sessionId!==v.sessionId||current.canvasId!==v.canvasId)throw Error('项目或已应用版本已变化，请重新确认');assertFrozen(v.sources,current.sources);}
  async function editor(id){try{const s=await engine.editorStatus(p(id));if(s.unsaved_scenes?.length)throw Error('Godot 有未保存编辑，请先保存或取消再继续');if(s.is_playing)throw Error('编辑器已有游戏运行，请在原入口停止；不会接管');return s;}catch(e){if(e.message==='Not connected'||/请先在 Godot/.test(e.message))return {connected:false};throw e;}}
  async function choose(id,body){
    if(!['applied','apply'].includes(body.choice))throw Error('请明确选择游戏版本');
    let v=version(id);if(body.projectId!==v.projectId||body.canvasId!==v.canvasId||body.sessionId!==v.sessionId||body.draftRevision!==v.draftRevision||body.appliedRevision!==v.appliedRevision||body.fingerprint!==v.sourceFingerprint)throw Error('确认面板的工程或版本已变化，请重新打开');
    if(body.choice==='apply'&&v.excludedDraft.length){
      if(isBasic(p(id))&&v.levelScopes.some(s=>s.levelId!==v.levelId&&s.pending.length))throw Error('其他关卡仍有待应用草稿；请逐关应用，或明确选择已应用版本');
      const basic=isBasic(p(id)),mv=isMetroidvania(p(id)),result=await configGate(root,()=>mv?metroidvania.apply(id,{revision:v.draftRevision,room_id:v.roomId,mode:'all',ids:[]}):basic?platformer.apply(id,{revision:v.draftRevision,mode:'all',ids:[]}):apply.apply(id,{revision:v.draftRevision,mode:'all',ids:[]}));
      const confirmed=mv?result.draft?.application.result?.status==='APPLIED':basic?result.draft?.application.result?.status==='APPLIED'&&result.draft.application.result.observations.every(o=>o.result==='APPLIED'):result.result?.independentReread;
      if(!confirmed)throw Error('应用尚未完成独立核对，不会自动试玩或导出');
      v=version(id);if(v.excludedDraft.length)throw Error('仍有未应用修改，请明确处理后再继续');
    }
    return v;
  }
  async function playStatus(id){
    const d=load(id),r=d.play;if(!r?.process||!['STARTING','RUNNING','STOPPING'].includes(r.state))return r;
    const live=await processes.inspect(r.process.pid);
    if(!processes.matches(r.process,live))return update(id,'play',{...r,state:r.state==='STOPPING'?'STOPPED':live?'EXITED':'EXITED',endedAt:new Date().toISOString(),detail:live?'原进程已结束；同号新进程不被接管':'游戏已结束；没有完整玩法验收结论'});
    if(r.state==='STARTING'&&live.hasWindow)return update(id,'play',{...r,state:'RUNNING',windowConfirmedAt:new Date().toISOString()});return r;
  }
  async function status(id){
    p(id);let v,versionError;try{v=version(id);}catch(e){versionError=e.message;}const play=await playStatus(id),d=load(id);
    if(d.build&&['PREPARING','BUILDING','VERIFYING_ARTIFACTS'].includes(d.build.state)&&!activeBuilds.has(id)){d.build=update(id,'build',{...d.build,state:'BUILD_FAILED',error:'上次导出未取得最终确认，保留实际产物；不自动重试'});}
    return {projectId:id,version:v,versionError,play,build:d.build,events:d.events,playRequest:d.playRequest,preset:{name:preset.name,platform:preset.platform},defaultOutput:path.join(root,'work','exports'),packageReleaseStatus:'NOT_READY_FOR_RELEASE'};
  }
  async function anyPlay(){for(const project of bindings.items.filter(supported)){const r=await playStatus(project.projectId);if(['STARTING','RUNNING','STOPPING'].includes(r?.state))return r;}return null;}
  async function startPlay(id,body){
    if(starting)throw Error('游戏正在启动，请等待真实状态');starting=true;
    let r;
    try{
      if(await anyPlay())throw Error('已有工作台管理的游戏运行，请先停止');
      const v=await choose(id,body);await editor(id);same(id,v);const c=engine.verifyConfig();
      const detected=await processes.command(c.consoleExecutable,['--version'],p(id).rootPath,path.join(locations(id).dir,'play-version.log'));
      if(fs.readFileSync(detected.log,'utf8').trim()!==preset.engineVersion)throw Error('Godot 版本与锁定版本不一致');
      r=update(id,'play',{playId:crypto.randomUUID(),state:'STARTING',choice:body.choice,version:v,at:new Date().toISOString(),flowVerified:'NOT_RUN'});
      let runtimeRoot=p(id).rootPath;if(body.roomId){if(!isMetroidvania(p(id))||body.roomId!==v.roomId)throw Error('试玩房间与当前项目范围不一致');runtimeRoot=roomPreviewSnapshot(root,p(id),v,body.roomId,r.playId);const imported=await processes.command(c.consoleExecutable,['--headless','--editor','--import','--quit','--path',runtimeRoot],runtimeRoot,path.join(locations(id).dir,'room-preview-'+r.playId+'.log'));if(/SCRIPT ERROR|Parse Error|Failed loading resource/.test(fs.readFileSync(imported.log,'utf8')))throw Error('当前房间试玩快照导入失败');same(id,v);r=update(id,'play',{...r,previewRoom:body.roomId,runtimeRoot,saveIsolation:'EPHEMERAL_NAMESPACE'});}const log=path.join(locations(id).dir,'play-'+r.playId+'.log'),child=processes.launch(c.executable,['--path',runtimeRoot,'--log-file',log],runtimeRoot,log);
      let launchError;child.on('error',e=>{launchError=e;});child.on('exit',(code,signal)=>{const latest=load(id).play;if(latest?.playId===r.playId)update(id,'play',{...latest,state:latest.state==='STOPPING'?'STOPPED':code===0?'EXITED':'CRASHED',exitCode:code,signal,endedAt:new Date().toISOString()});});
      for(let n=0;n<10;n++){
        if(launchError)throw launchError;
        const live=await processes.inspect(child.pid);
        if(!live)throw Error('游戏进程在启动时退出，请检查启动日志');
        if(!r.process){r=update(id,'play',{...r,log,process:{pid:live.pid,exe:live.exe,startedAt:live.startedAt,token:log}});}
        if(live.hasWindow){same(id,v);return update(id,'play',{...r,state:'RUNNING',windowConfirmedAt:new Date().toISOString()});}
        await delay(350);
      }
      throw Error('游戏进程未出现可确认窗口，启动失败');
    }catch(e){if(r){if(r.process)try{await processes.stopOwned(r.process);}catch{}update(id,'play',{...r,state:'START_FAILED',error:e.message,endedAt:new Date().toISOString()});}throw e;}
    finally{starting=false;}
  }
  async function stopPlay(id){p(id);const r=await playStatus(id);if(!r.process||!['RUNNING','STARTING'].includes(r.state))throw Error('没有此项目受管理的试玩');update(id,'play',{...r,state:'STOPPING',actor:'user-stop-play'});const result=await processes.stopOwned(r.process);if(await processes.inspect(r.process.pid) && processes.matches(r.process,await processes.inspect(r.process.pid)))throw Error('游戏停止尚未确认');return update(id,'play',{...load(id).play,state:'STOPPED',stopResult:result,endedAt:new Date().toISOString()});}
  async function startBuild(id,body){
    if(activeBuilds.size)throw Error('已有构建正在执行');activeBuilds.add(id);
    let b;
    try{
      const v=await choose(id,body);await editor(id);if(await anyPlay())throw Error('请先停止工作台管理的试玩，再锁定导出版本');
      const c=engine.verifyConfig(),template=path.resolve(root,preset.templatePath);if(hash(template)!==preset.templateSha256)throw Error('Windows 导出模板版本指纹不匹配');
      const buildId=new Date().toISOString().replace(/[-:.TZ]/g,'')+'-'+crypto.randomUUID().slice(0,8);
      const defaultOutput=path.join(root,'work','exports');fs.mkdirSync(defaultOutput,{recursive:true});
      const out=outputDirectory(body.outputDirectory||defaultOutput,p(id).rootPath,buildId),snapshot=path.join(root,'work','delivery-builds',buildId,'source');
      b=update(id,'build',{buildId,state:'PREPARING',choice:body.choice,version:v,at:new Date().toISOString(),outputDirectory:out,snapshot,preset:preset.name,startSuccess:'NOT_RUN',flowVerified:'NOT_RUN'});
      await configGate(root,async()=>{
        same(id,v);fs.mkdirSync(snapshot,{recursive:true});
        for(const [rel,sha] of Object.entries(v.sources)){
          const from=path.join(p(id).rootPath,rel),to=path.join(snapshot,rel);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);if(hash(to)!==sha)throw Error('锁定版本复制期间源文件发生变化');
        }
        same(id,v);
        const cfg=path.join(snapshot,'project.godot'),text=fs.readFileSync(cfg,'utf8');
        fs.writeFileSync(cfg,text.replace(/\[editor_plugins\]\s*\n[\s\S]*?(?=\n\[|$)/,'[editor_plugins]\nenabled=PackedStringArray()\n'));
        fs.mkdirSync(out,{recursive:false});
        const quote=s=>JSON.stringify(s.replaceAll('\\','/'));
        fs.writeFileSync(path.join(snapshot,'export_presets.cfg'),`[preset.0]\nname="Windows 游戏"\nplatform="Windows Desktop"\nrunnable=true\nexport_filter="all_resources"\ninclude_filter="${isMetroidvania(p(id))?'content.json,visual-assets.json,MapData.txt':'config/*.json,audio/*'}"\nexclude_filter="${isMetroidvania(p(id))?'addons/MetroidvaniaSystem/EditorExtension/*,addons/MetroidvaniaSystem/Template/*':'addons/*'},.opencode/*,.kokora/*,.git/*,AGENTS.md,.kokora*"\nexport_path=${quote(path.join(out,stem(id)+'.exe'))}\nscript_export_mode=2\n[preset.0.options]\ncustom_template/release=${quote(template)}\nbinary_format/architecture="x86_64"\nbinary_format/embed_pck=false\ncodesign/enable=false\napplication/modify_resources=false\n`);
        b.snapshotProjectHash=hash(cfg);b=update(id,'build',{...b,state:'BUILDING'});
      });
      // Long build uses the frozen, filtered copy; Draft saves remain available.
      void (async()=>{
        try{
          await processes.command(c.consoleExecutable,['--headless','--path',snapshot,'--editor','--import'],snapshot,path.join(path.dirname(snapshot),'import.log'));
          await processes.command(c.consoleExecutable,['--headless','--path',snapshot,'--export-release',preset.name,path.join(out,stem(id)+'.exe')],snapshot,path.join(path.dirname(snapshot),'export.log'));
          b=update(id,'build',{...b,state:'VERIFYING_ARTIFACTS'});const artifacts=verifyArtifacts(out,stem(id));
          for(const name of ['GODOT-LICENSE.txt','GODOT-THIRD-PARTY.json','THIRD_PARTY_NOTICES.md','KNOWN_LIMITATIONS.md']){const binding=p(id).enabledToolkits.find(k=>k.startsWith(packageId(id)+'@'));const folder=path.join(root,'work/basic-package-r1/installed-packages',...binding.split('@'));const notice=name==='GODOT-LICENSE.txt'||name==='GODOT-THIRD-PARTY.json'?path.join(folder,'licenses',name):name==='THIRD_PARTY_NOTICES.md'?path.join(folder,'notices',name):path.join(folder,name);if(!fs.existsSync(notice))throw Error('发行来源说明缺失，保留构建产物但不标完整成功');fs.copyFileSync(notice,path.join(out,name));}
          const bindingKey=p(id).enabledToolkits.find(k=>k.startsWith(packageId(id)+'@'));const freeLicense=path.join(root,'work/basic-package-r1/installed-packages',...bindingKey.split('@'),'LICENSE.md');if(fs.existsSync(freeLicense))fs.copyFileSync(freeLicense,path.join(out,(isBasic(p(id))||isMetroidvania(p(id)))?'LOCAL-CANDIDATE-LICENSE.md':'KOKORA-FREE-TOOLKIT-LICENSE.md'));
          for(const name of ['THIRD_PARTY_LICENSES.md','LICENSE']){const from=path.join(p(id).rootPath,name);if(fs.existsSync(from))fs.copyFileSync(from,path.join(out,name));}
          b=update(id,'build',{...b,state:'BUILD_SUCCESS',artifacts,completedAt:new Date().toISOString()});
          atomicJson(path.join(out,'kokora-build.json'),{buildId,projectId:id,appliedRevision:v.appliedRevision,sourceFingerprint:v.sourceFingerprint,engineVersion:preset.engineVersion,artifacts:artifacts.map(({path,...a})=>a),excludedDraftCount:v.excludedDraft.length,packageReleaseStatus:'NOT_READY_FOR_RELEASE'});
        }catch(e){b=update(id,'build',{...b,state:'BUILD_FAILED',error:e.message,completedAt:new Date().toISOString()});}
        finally{activeBuilds.delete(id);}
      })();
      return b;
    }catch(e){activeBuilds.delete(id);if(b)update(id,'build',{...b,state:'BUILD_FAILED',error:e.message});throw e;}
  }
  return {status,startPlay,stopPlay,startBuild,playStatus,anyPlay,version,
    async requestPlay(id){
      const task=readJson(path.join(locations(id).dir,'godot-task.json')),result=readJson(path.join(locations(id).dir,'result.json')),v=version(id),f=task.arenaPlan?.frozen;
      if(task.cancelled||result.status!=='running'||result.turn!==task.turn||!f||f.projectId!==id||f.sessionId!==v.sessionId||f.canvasId!==v.canvasId||f.draftRevision!==v.draftRevision||f.engineFingerprint!==v.engineFingerprint)throw Error('AI 试玩请求的冻结工程或草稿已变化，未启动');
      const d=load(id);d.playRequest={requestId:crypto.randomUUID(),turn:task.turn,projectId:id,at:new Date().toISOString(),version:v};atomicJson(file(id),d);return {requested:true,message:'已请求同一产品试玩入口。用户将选择版本；未自动应用或启动游戏。'};
    },
    async ackPlayRequest(id,body){p(id);const d=load(id);if(d.playRequest?.requestId!==body.requestId)throw Error('试玩请求已失效');d.playRequest=null;atomicJson(file(id),d);return {acknowledged:true};},
    async startExport(id){
      if(starting||await anyPlay())throw Error('已有游戏正在运行或启动');starting=true;let r;
      try{
        p(id);const b=load(id).build;if(b?.state!=='BUILD_SUCCESS')throw Error('没有成功导出的 Windows 游戏');
        const files=verifyArtifacts(b.outputDirectory,stem(id));assertFrozen(b.artifacts,files);
        const exe=files.find(f=>f.name.endsWith('.exe')).path,log=path.join(locations(id).dir,'export-start-'+b.buildId+'.log');
        r=update(id,'play',{playId:crypto.randomUUID(),state:'STARTING',choice:'export-start-check',version:b.version,buildId:b.buildId,at:new Date().toISOString(),flowVerified:'NOT_RUN',log});
        const child=processes.launch(exe,['--log-file',log],b.outputDirectory,log);let error;child.on('error',e=>{error=e;});child.on('exit',(code,signal)=>{const latest=load(id).play;if(latest?.playId===r.playId)update(id,'play',{...latest,state:latest.state==='STOPPING'?'STOPPED':code===0?'EXITED':'CRASHED',exitCode:code,signal,endedAt:new Date().toISOString()});});
        for(let n=0;n<10;n++){
          if(error)throw error;const live=await processes.inspect(child.pid);if(!live)throw Error('独立游戏启动时退出，请核对游戏日志');
          if(!r.process)r=update(id,'play',{...r,process:{pid:live.pid,exe:live.exe,startedAt:live.startedAt,token:log}});
          if(live.hasWindow){await delay(800);const after=await processes.inspect(child.pid);if(!processes.matches(r.process,after)||!after.hasWindow)throw Error('独立游戏窗口未保持运行');
            const actualLog=[log,log+'.stderr'].filter(fs.existsSync).map(f=>fs.readFileSync(f,'utf8')).join('\n');if(/SCRIPT ERROR|Parse Error|Failed loading resource|FATAL/i.test(actualLog))throw Error('独立游戏日志存在实际加载或脚本错误');
            update(id,'build',{...b,startSuccess:'PASS',startEvidence:{pid:live.pid,log,artifacts:files,at:new Date().toISOString()},flowVerified:'NOT_RUN'});return update(id,'play',{...r,state:'RUNNING',windowConfirmedAt:new Date().toISOString()});}
          await delay(350);
        }throw Error('独立游戏未出现可确认窗口');
      }catch(e){if(r){if(r.process)try{await processes.stopOwned(r.process);}catch{}update(id,'play',{...r,state:'START_FAILED',error:e.message});}throw e;}finally{starting=false;}
    },
    async openOutput(id){const b=load(id).build;if(b?.state!=='BUILD_SUCCESS')throw Error('没有成功导出的目录');verifyArtifacts(b.outputDirectory,stem(id));const {spawn}=await import('node:child_process');spawn('explorer.exe',[b.outputDirectory],{detached:true,stdio:'ignore'}).unref();return {opened:true};},
  };
}
