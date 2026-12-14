import http from "node:http";
import {sendFile} from './file-response.mjs';
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { Lifecycle } from "../project/lifecycle.mjs";
import { sourceZip } from "../../../apps/web/src/ui-web/source-export.mjs";
import {route as godotRoute} from "../godot/service.mjs";
import {createSettings} from '../../settings/service.mjs';
import {createPackages} from '../../registry/service.mjs';
import {createProjects} from '../project/create.mjs';
import {createCoreCreator} from '../creator/service.mjs';
import {creatorToolService} from '../creator/tool-service.mjs';
import {basicProjectPreparation} from '../survivor/prepare-project.mjs';
import {basicPlatformerPreparation} from '../platformer/basic/prepare.mjs';
import {basicMetroidvaniaPreparation} from '../metroidvania/basic/prepare.mjs';
import {blankTemplate} from '../metroidvania/basic/blank.mjs';
import {packageKey as metroidvaniaPackageKey} from '../metroidvania/basic/content.mjs';
import {createSurvivor} from '../survivor/service.mjs';
import {createArenaPlans} from '../survivor/plan-service.mjs';
import {createArenaApply} from '../survivor/apply-service.mjs';
import {createDelivery} from '../delivery/service.mjs';
import {createPlatformer} from '../platformer/service.mjs';
import {createCanvasFamily,openMetroidvania} from '../metroidvania/canvas/service.mjs';
import {openPlatformer} from '../platformer/open-project.mjs';
import {createPlatformerPlans} from '../platformer/plan-service.mjs';
import {createMetroidvaniaPlans} from '../metroidvania/plan-service.mjs';
import {createInput} from '../input/service.mjs';
import {createCanonicalCanvases,fingerprint as canvasFingerprint,canvasSaveError} from '../../../apps/web/src/canvas-context/canonical.mjs';
import {configGate,readJson} from '../../settings/ownership.mjs';
import {
  root,
  state,
  bindings,
  locations,
  connection,
  settings,
  startProject,
} from "../runtime.mjs";
const origin = "http://127.0.0.1:19300";
const preferences = createSettings({root,state,bindings,locations});
const lifecycle = new Lifecycle({root,state,bindings,
  busy: async (p) => {
    const f=path.join(locations(p.projectId).dir,'result.json');
    if(fs.existsSync(f)&&JSON.parse(fs.readFileSync(f,'utf8')).status==='running')return true;
    try {const status=await fetch('http://127.0.0.1:'+locations(p.projectId).executorPort+'/session/status',{signal:AbortSignal.timeout(1500)}).then(r=>r.json());return Object.values(status).some(s=>s.type!=='idle');}catch {return false;}
  },
  initialize: async (id) => {
    const p=bindings.get(id),l=locations(id);
    fs.mkdirSync(l.dir,{recursive:true});fs.writeFileSync(path.join(l.dir,'trusted'),new Date().toISOString());
    await startProject(id,{newSession:true});
  }
});
const engine=async()=>{try{const c=readJson(path.join(root,'packages/hub/godot/runtime.local.json'));return{...(await preferences.detectGodot(c.consoleExecutable)),status:'AVAILABLE'};}catch{return{status:'UNAVAILABLE'};}};
const packages=createPackages({root,state,bindings,engine});
const prepareSurvivor=basicProjectPreparation({root,state}),preparePlatformer=basicPlatformerPreparation({root,state}),prepareMetroidvania=basicMetroidvaniaPreparation({state});
const creator=createProjects({root,state,bindings,packages,lifecycle,engine,blankTemplates:{[metroidvaniaPackageKey]:blankTemplate},prepareProject:async r=>(await prepareMetroidvania(r))||(await preparePlatformer(r))||(await prepareSurvivor(r))});
const survivor=createSurvivor({root,bindings});
const arenaPlans=createArenaPlans({survivor,bindings,locations});
const arenaApply=createArenaApply({survivor,bindings,locations});
const platformer=createPlatformer({bindings});
const metroidvania=createCanvasFamily({bindings});
const metroidvaniaPlans=createMetroidvaniaPlans({family:metroidvania,bindings,locations});
const delivery=createDelivery({root,bindings,locations,survivor,apply:arenaApply,platformer,metroidvania});
const platformerPlans=createPlatformerPlans({platformer,bindings,locations});
const inputControls=createInput({bindings,isBusy:p=>lifecycle.busy(p)});
const canonicalCanvases=createCanonicalCanvases({bindings});
const coreCreator=createCoreCreator({bindings});
http
  .createServer(async (req, res) => {
    try {
      if (req.headers.origin && req.headers.origin !== origin) {
        res.writeHead(403);
        return res.end();
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Headers", "content-type");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.setHeader("Cache-Control", "no-store");
      if (req.method === "OPTIONS") {
        res.writeHead(204);
        return res.end();
      }
      const u = new URL(req.url, "http://127.0.0.1:19350"),
        parts = u.pathname.split("/").filter(Boolean),
        id = parts[1];
      const json = (v) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(v));
      };
      if(u.pathname==='/creator-style.css'){res.setHeader('Content-Type','text/css');return sendFile(path.join(root,'packages/hub/creator/style.css'),res);}
      if(parts[0]==='creator'){
        const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
        const localMedia=req.method==='GET'&&action==='asset'&&['same-site','same-origin'].includes(req.headers['sec-fetch-site']);
        if(req.headers.origin!==origin&&!localMedia){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          if(req.method==='GET'&&action==='state')return json(coreCreator.state(projectId));
          if(req.method==='GET'&&action==='asset'){const file=coreCreator.asset(projectId,decodeURIComponent(parts[3]||''));res.setHeader('Content-Type',({'.png':'image/png','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.flac':'audio/flac'})[path.extname(file)]||'application/octet-stream');return sendFile(file,res);}
          if(req.method!=='POST')throw Error('CREATOR_INVALID_ROUTE');let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>(action==='import-assets'?24*1024*1024:128*1024))throw Error('请求过大');}const body=JSON.parse(text||'{}');
          return json(await configGate(root,()=>{
            if(action==='canvas-bind'){const p=coreCreator.state(projectId).project,old=canonicalCanvases.read(projectId);if(old)return{canvasId:old.canvasId,preserved:true};if(body.payload?.id!==p.canvasId||body.payload.chatSessions?.length||body.payload.activeChatId!==null)throw Error('CANVAS_PRIVATE_SESSION');const r=canonicalCanvases.preserve(projectId,body.payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:canvasFingerprint(body.payload)});return{canvasId:r.canvasId,preserved:true};}
            if(['tool-state','tool-assets','tool-edit'].includes(action))return creatorToolService(coreCreator)[action](projectId,body);
            if(!['save','view','import-assets','asset-type'].includes(action))throw Error('CREATOR_INVALID_ROUTE');return coreCreator[action](projectId,body);
          }));
        }catch(e){res.statusCode=409;return json({error:e.message});}
      }
      if(parts[0]==='canonical-canvas'){
        if(req.headers.origin!==origin){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          if(req.method==='GET'&&parts.length===1)return json(canonicalCanvases.list());
          if(req.method!=='POST'||parts.length!==2)throw Error('CANVAS_INVALID_ROUTE');
          let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>17*1024*1024)throw Error('CANVAS_TOO_LARGE');}
          return json(await configGate(root,()=>canonicalCanvases.save(decodeURIComponent(parts[1]),JSON.parse(body))));
        }catch(e){res.statusCode=409;return json(canvasSaveError(e));}
      }
      if(parts[0]==='input'){
        if(req.headers.origin!==origin){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
        try{
          if(req.method==='GET'){
            if(action==='info')return json(inputControls.info(projectId));
            if(action==='state')return json(await inputControls.snapshot(projectId));
          }
          if(req.method!=='POST')throw Error('此操作需要明确提交');
          let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8192)throw Error('控制请求过大');}
          const value=JSON.parse(body||'{}');
          return json(await configGate(root,async()=>{
            if(action==='attach')return inputControls.attach(projectId);
            if(action==='set')return inputControls.set(projectId,value);
            if(action==='restore')return inputControls.restore(projectId,value);
            throw Error('此操作未实现');
          }));
        }catch(e){res.statusCode=400;return json({error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'控制操作未确认；配置不会自动重写，请重新读取。'});}
      }
      if(u.pathname==='/metroidvania-style.css'){res.setHeader('Content-Type','text/css');return sendFile(path.join(root,'packages/hub/metroidvania/canvas/style.css'),res);}
      if(parts[0]==='metroidvania'){
        const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
        if(req.headers.origin!==origin&&!(req.method==='GET'&&['asset','room-preview'].includes(action))){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          if(req.method==='GET'&&action==='room-preview'){res.setHeader('Content-Type','image/png');return sendFile(metroidvania.previewImage(projectId,u.searchParams.get('key')),res);}
          if(req.method==='GET'){if(action==='plan-preview')return json(metroidvaniaPlans.preview(projectId));if(action==='state')return json(metroidvania.state(projectId));if(action==='readback')return json(await metroidvania.readback(projectId));if(action==='asset'){const file=metroidvania.asset(projectId,u.searchParams.get('key'));res.setHeader('Content-Type',({'.wav':'audio/wav','.ogg':'audio/ogg','.mp3':'audio/mpeg','.flac':'audio/flac'})[path.extname(file)]||'image/png');return sendFile(file,res);}}
          if(req.method!=='POST')throw Error('此操作需要明确提交');let text='';for await(const chunk of req){text+=chunk;if(Buffer.byteLength(text)>(action==='import-assets'?24*1024*1024:action==='import-asset'?12*1024*1024:128*1024))throw Error('请求过大');}const body=JSON.parse(text||'{}');
          // Summary is read-only and validates its own frozen identities. It must not compete
          // with the configuration/write lock held by an independent Creator readback.
          if(action==='plan-status')return json(await metroidvaniaPlans.status(projectId));
          if(action==='refresh-previews')return json(await metroidvania.refreshPreviews(projectId,body));
          return json(await configGate(root,async()=>{
            if(action==='canvas-bind'){
              const p=bindings.get(projectId);if(!p.enabledToolkits?.some(k=>k.startsWith('kokora.metroidvania.classic.basic@')))throw Error('Family identity mismatch');
              const old=canonicalCanvases.read(projectId);if(old)return {canvasId:old.canvasId,preserved:true};
              if(body.payload?.id!==p.canvasId||body.payload.chatSessions?.length||body.payload.activeChatId!==null)throw Error('Canvas identity or private session requires review');
              const {fingerprint}=await import('../../../apps/web/src/canvas-context/canonical.mjs');
              const r=canonicalCanvases.preserve(projectId,body.payload,{sourceProfile:'KOKORA_NATIVE_NEW_PROJECT',originalFingerprint:fingerprint(body.payload)});return {canvasId:r.canvasId,preserved:true};
            }
            if(action==='plan-context')return metroidvaniaPlans.context(projectId,body);
            if(action==='plan-propose')return metroidvaniaPlans.propose(projectId,body.plan);
            if(action==='plan-decide')return metroidvaniaPlans.decide(projectId,body);
            if(action==='plan-revalidate')return metroidvaniaPlans.revalidate(projectId);
            if(action==='placement-preview')return metroidvania.placementPreview(projectId,body);
            if(action==='import-assets')return metroidvania.importAssets(projectId,body);
            if(action==='asset-type')return metroidvania.assetType(projectId,body);
            if(action==='import-asset')return metroidvania.importAsset(projectId,body);
            if(action==='define-asset')return metroidvania.defineAsset(projectId,body);
            if(action==='room-visual')return metroidvania.roomVisual(projectId,body);
            if(!['activate','view','save','apply','reconcile'].includes(action))throw Error('此操作未实现');return metroidvania[action](projectId,body);
          }));
        }catch(e){res.statusCode=409;return json({error:e.code||e.message});}
      }
      if(u.pathname==='/platformer-style.css'){res.setHeader('Content-Type','text/css');return sendFile(path.join(root,'packages/hub/platformer/style.css'),res);}
      if(parts[0]==='platformer'){
        const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
        if(req.headers.origin!==origin&&!(req.method==='GET'&&action==='asset')){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          if(req.method==='GET'){
            if(action==='info')return json(platformer.info(projectId));
            if(action==='state')return json(platformer.state(projectId));
            if(action==='plan-preview')return json(platformerPlans.preview(projectId));
            if(action==='asset'){res.setHeader('Content-Type','image/png');return sendFile(platformer.asset(projectId,u.searchParams.get('ref')),res);}
          }
          if(req.method!=='POST')throw Error('此操作需要明确提交');
          let bytes='';for await(const chunk of req){bytes+=chunk;if(Buffer.byteLength(bytes)>32768)throw Error('草稿请求过大');}
          const body=JSON.parse(bytes||'{}');
          return json(await configGate(root,async()=>{
            if(action==='activate')return platformer.activate(projectId);
            if(action==='level'){
              if(await lifecycle.busy(bindings.get(projectId))||await delivery.anyPlay())throw Error('请先结束当前任务或试玩，再切换关卡');
              return platformer.selectLevel(projectId,body);
            }
            if(action==='save')return platformer.save(projectId,body);
            if(action==='apply')return platformer.apply(projectId,body);
            if(action==='reconcile')return platformer.reconcile(projectId,body);
            if(action==='plan-context')return platformerPlans.context(projectId);
            if(action==='plan-propose')return platformerPlans.propose(projectId,body.plan);
            if(action==='plan-decide')return platformerPlans.decide(projectId,body);
            if(action==='plan-revalidate')return platformerPlans.revalidate(projectId);
            throw Error('此操作未实现');
          }));
        }catch(e){res.statusCode=400;return json({error:/^[\u3400-\u9fff]/.test(e.message)?e.message:'草稿操作未完成，修改已保留。',detail:e.code||'VALIDATION_FAILED'});}
      }
      if(parts[0]==='delivery'){
        if(req.headers.origin!==origin){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
          if(req.method==='GET'&&action==='status')return json(await delivery.status(projectId));
          if(req.method!=='POST')throw Error('游戏动作需要明确提交');
          let bytes='';for await(const chunk of req){bytes+=chunk;if(bytes.length>16384)throw Error('请求过大');}
          const body=JSON.parse(bytes||'{}');
          if(action==='play')return json(await delivery.startPlay(projectId,body));
          if(action==='stop-play')return json(await delivery.stopPlay(projectId));
          if(action==='build')return json(await delivery.startBuild(projectId,body));
          if(action==='start-export')return json(await delivery.startExport(projectId));
          if(action==='open-output')return json(await delivery.openOutput(projectId));
          if(action==='request-play')return json(await delivery.requestPlay(projectId));
          if(action==='ack-play-request')return json(await delivery.ackPlayRequest(projectId,body));
          throw Error('游戏动作未实现');
        }catch(e){res.statusCode=400;return json({error:e.message});}
      }
      if(u.pathname==='/survivor-style.css'){res.setHeader('Content-Type','text/css');return sendFile(path.join(root,'packages/hub/survivor/style.css'),res);}
      if(parts[0]==='survivor'){
        if(req.headers.origin!==origin&&!(req.method==='GET'&&['asset','thumbnail'].includes(parts[2]))){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          const projectId=decodeURIComponent(parts[1]||''),action=parts[2];
          if(req.method==='GET'){
            if(action==='info')return json(survivor.info(projectId));
            if(action==='overview')return json(survivor.overview(projectId));
            if(action==='state')return json(survivor.state(projectId));
            if(action==='plan-preview')return json(arenaPlans.preview(projectId));
            if(action==='asset'){res.setHeader('Content-Type','image/png');return sendFile(survivor.asset(projectId,u.searchParams.get('id')),res);}
            if(action==='thumbnail'){const v=survivor.thumbnail(projectId);res.setHeader('Content-Type','image/svg+xml');res.setHeader('X-Draft-Fingerprint',v.fingerprint);return res.end(v.svg);}
          }
          if(req.method!=='POST'){res.statusCode=405;return json({error:'METHOD_NOT_ALLOWED'});}
          let bytes='',length=0;for await(const chunk of req){length+=chunk.length;if(length>16384)throw Error('草稿请求过大');bytes+=chunk;}
          const body=JSON.parse(bytes||'{}');
          return json(await configGate(root,async()=>{if(action==='activate')return survivor.activate(projectId);if(action==='save')return survivor.save(projectId,body);if(action==='plan-context')return arenaPlans.context(projectId);if(action==='plan-propose')return arenaPlans.propose(projectId,body.plan);if(action==='plan-decide')return arenaPlans.decide(projectId,body);if(action==='apply'){if(await delivery.anyPlay())throw Error('请先停止受管理的试玩，再应用草稿');return arenaApply.apply(projectId,body);}if(action==='reconcile')return arenaApply.reconcile(projectId,body);throw Error('此操作未实现');}));
        }catch(e){res.statusCode=400;let applied=false;try{applied=survivor.state(decodeURIComponent(parts[1])).draft.application?.phase==='needs_reconciliation';}catch{}
          return json({error:applied?'文件已写入或状态待核对；不会自动回滚或重试。请查看更改并核对场景。':/^(草稿|当前|仅支持|Starter|ScenePlan|方案|操作|竞技场|场景|资源|素材|对象|此|不|请|地面|写入)/.test(e.message)?e.message:'操作未完成；请查看开发者详情后继续'});}
      }
      if(parts[0]==='packages'||parts[0]==='project-create'){
        if(req.method==='GET'&&parts[0]==='packages'&&parts[1]==='preview'){
          res.setHeader('Content-Type','image/png');return sendFile(packages.preview(decodeURIComponent(parts[2]),decodeURIComponent(parts[3])),res);
        }
        if(req.method==='GET'&&u.pathname==='/project-create/web-preview'){res.setHeader('Content-Type','image/png');return sendFile(lifecycle.sourceFor('reference.png'),res);}
        if(req.headers.origin!==origin){res.statusCode=403;return json({error:'UNTRUSTED_ORIGIN'});}
        try{
          if(req.method==='GET'){
            if(parts[0]==='packages'&&parts.length===1)return json(await packages.list());
            if(parts[0]==='packages'&&parts[1]==='detail')return json(await packages.detail(decodeURIComponent(parts[2]),decodeURIComponent(parts[3])));
            if(parts[1]==='catalog')return json(await creator.catalog());
            if(parts[1]==='overview')return json({...creator.overview(parts[2]),engine:await engine()});
          }
          if(req.method!=='POST'){res.statusCode=405;return json({error:'METHOD_NOT_ALLOWED'});}
          const chunks=[];let length=0;for await(const chunk of req){length+=chunk.length;if(length>(parts[1]==='preflight'?64*1024*1024:16384))throw Error('SIZE_LIMIT');chunks.push(chunk);}
          const bytes=Buffer.concat(chunks);if(parts[0]==='packages'&&parts[1]==='preflight')return json(await packages.preflight(bytes));
          const body=JSON.parse(bytes.toString()||'{}');
          return json(await configGate(root,async()=>{
            if(parts[0]==='packages'){
              if(parts[1]==='install')return packages.install(body.token);
              if(parts[1]==='cancel'){packages.cancel(body.token);return{cancelled:true};}
            }else{
              if(parts[1]==='stage')return creator.stage(body);
              if(parts[1]==='finish')return creator.finish(body);
              if(parts[1]==='cancel')return creator.cancel(body.operationId);
            }
            throw Error('UNKNOWN_ACTION');
          }));
        }catch(e){res.statusCode=400;return json({error:/^[A-Z_]+$/.test(e.message)?e.message:'CREATE_OR_INSTALL_FAILED'});}
      }
      if(parts[0]==='settings') {
        if(req.headers.origin!==origin){res.writeHead(403);return res.end();}
        try {
          if(req.method==='GET'&&parts.length===1)return json(await preferences.snapshot(u.searchParams.get('projectId')));
          if(req.method!=='POST'){res.writeHead(405);return res.end();}
          let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>16384)throw Error('REQUEST_TOO_LARGE');}
          return json(await preferences.action(parts[1],JSON.parse(body||'{}')));
        } catch(e) {
          res.statusCode=400;
          const code=/^[A-Z_]+$/.test(e.message)?e.message:'SETTINGS_OPERATION_FAILED';
          return json({error:code});
        }
      }
      if (u.pathname === "/ui/style.css") {
        res.setHeader("Content-Type", "text/css; charset=utf-8");
        return res.end(fs.readFileSync(path.join(root, "integrations", "ui", "style.css")));
      }
      if (parts[0] === "ui" && parts[1] === "files") {
        const project = bindings.get(parts[2]);
        const files = fs.readdirSync(project.rootPath, { withFileTypes: true })
          .filter((entry) => !entry.name.startsWith(".") && !/auth|credential|secret|key/i.test(entry.name))
          .slice(0, 100).map((entry) => ({ name: entry.name, directory: entry.isDirectory() }));
        return json(files);
      }
      if (u.pathname === '/template') return json(lifecycle.template());
      if (parts[0] === "godot") {
        let text="";for await(const chunk of req){text+=chunk;if(text.length>32768)throw Error("Request too large");}
        const p=bindings.get(id);
        // P6 owns standalone games. Keep the frozen engine adapter unchanged;
        // reject writes at the existing product route while any owned game runs.
        const writeActions=['set-and-save','survivor-set','starter-script','survivor-dash','basic-tank','scene-apply'];
        if(writeActions.includes(parts[2])&&await delivery.anyPlay())throw Error('请先停止受管理的试玩，再修改游戏文件');
        const owned=parts[2]==='status'?await delivery.playStatus(id):null;
        const scopedJson=parts[2]==='status'?v=>json({...v,is_playing:v.is_playing||['STARTING','RUNNING','STOPPING'].includes(owned?.state),ownedPlay:owned?.playId,observedFrom:'live_editor_and_owned_play_process'}):json;
        return await godotRoute({req,res,parts,p,dir:locations(id).dir,json:scopedJson,body:text?JSON.parse(text):{}});
      }
      if (parts[0] === 'lifecycle' && req.method === 'POST') {
        if(req.headers.origin!==origin)throw Error('Untrusted lifecycle origin');
        let body='';for await(const chunk of req){body+=chunk;if(body.length>8192)throw Error('Request too large');}
        const data=JSON.parse(body);
        if(parts[1]==='stage')return json(lifecycle.stage(data));
        if(parts[1]==='finish')return json(await lifecycle.finish(data));
        if(parts[1]==='godot-existing')return json(await (fs.existsSync(path.join(data.rootPath||'','metroidvania-adapter.json'))?openMetroidvania(lifecycle,data):fs.existsSync(path.join(data.rootPath||'','platformer-adapter.json'))?openPlatformer(lifecycle,data):lifecycle.openGodot(data)));
        return json(await lifecycle.change(parts[1],data));
      }
      if (u.pathname === "/projects") {
        bindings.reload();
        return json(bindings.items.map(p=>({...p,displayName:p.name,enabledToolkit:p.enabledToolkits}))); // read-only aliases; one canonical stored name/version list
      }
      if (parts[0] === 'ui-web' && parts[1] === 'export' && req.method === 'GET') {
        if (req.headers.origin !== origin) throw Error('Untrusted export origin');
        const p=bindings.get(parts[2]);
        if ((p.status||'ACTIVE') !== 'ACTIVE' || !p.enabledToolkits?.some(v=>v==='ui-web@0.1.0'||v==='ui-web@0.1.1')) throw Error('Active UI/Web project required');
        if (await lifecycle.busy(p)) throw Error('请等待当前 AI 任务结束后导出源码');
        const {bytes}=sourceZip(p.rootPath,settings.frontendRoot);
        res.setHeader('Content-Type','application/zip');
        res.setHeader('Content-Disposition',`attachment; filename="${p.projectId}.zip"`);
        res.setHeader('Content-Length',String(bytes.length));
        return res.end(bytes);
      }
      if (parts[0] === 'ui-web' && parts[1] === 'open-folder' && req.method === 'POST') {
        if (req.headers.origin !== origin) throw Error('Untrusted folder origin');
        const p=bindings.get(parts[2]);
        if ((p.status||'ACTIVE') !== 'ACTIVE' || !p.enabledToolkits?.some(v=>v==='ui-web@0.1.0'||v==='ui-web@0.1.1')) throw Error('Active UI/Web project required');
        const folder=fs.realpathSync(p.rootPath);
        const explorer=spawn('explorer.exe',[folder],{detached:true,windowsHide:false,stdio:'ignore'});
        await new Promise((resolve,reject)=>{explorer.once('spawn',resolve);explorer.once('error',reject);});
        explorer.unref();
        return json({opened:true,projectId:p.projectId});
      }
      if (parts[0] === "result") {
        const f = path.join(locations(id).dir, "result.json");
        return json(
          fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null,
        );
      }
      if (parts[0] === "trust" && req.method === "GET")
        return json({
          trusted: fs.existsSync(path.join(locations(id).dir, "trusted")),
        });
      if (parts[0] === "trust" && req.method === "POST") {
        if (req.headers.origin !== origin) {
          res.writeHead(403);
          return res.end();
        }
        const l = locations(id);
        fs.mkdirSync(l.dir, { recursive: true });
        const f = path.join(l.dir, "trusted");
        if (!fs.existsSync(f)) {
          fs.writeFileSync(f, new Date().toISOString());
          await startProject(id);
        }
        return json({ trusted: true });
      }
      if (parts[0] === "open") {
        const p = bindings.get(id);
        if ((p.status || 'ACTIVE') !== 'ACTIVE') throw Error('先从工作空间恢复项目');
        try {await fetch('http://127.0.0.1:'+locations(id).agentPort+'/config',{signal:AbortSignal.timeout(1000)});} catch {await startProject(id);}
        const
          c = connection(id);
        res.writeHead(302, {
          Location:
            origin +
            "/canvas/" +
            encodeURIComponent(p.canvasId) + (u.searchParams.get('overview')==='1'?'?overview=1':'') +
            "#" +
            new URLSearchParams({ agentUrl: c.url, agentToken: c.token }),
        });
        return res.end();
      }
      if (parts[0] === "plugin") {
        res.setHeader("Content-Type", "text/javascript");
        return res.end(
          fs.readFileSync(
            path.join(
              root,
              "integrations",
              "canvas-context",
              "dist",
              "workbench-connection.js",
            ),
          ),
        );
      }
      if (parts[0] === "preview") {
        const p = bindings.get(id),
          relative =
            decodeURIComponent(parts.slice(2).join("/")) || "index.html",
          file = path.resolve(p.rootPath, relative),
          rel = path.relative(p.rootPath, file);
        if (
          rel.startsWith("..") ||
          path.isAbsolute(rel) ||
          /(^|[\\/])\.|auth|credential|secret|provider/i.test(relative)
        )
          throw new Error("Preview path not allowed");
        const real = fs.realpathSync(file);
        if (!real.startsWith(fs.realpathSync(p.rootPath) + path.sep))
          throw new Error("Preview outside root");
        res.setHeader(
          "Content-Type",
          {
            ".html": "text/html",
            ".css": "text/css",
            ".js": "text/javascript",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".txt": "text/plain",
          }[path.extname(file)] || "application/octet-stream",
        );
        return sendFile(file,res);
      }
      res.writeHead(404);
      res.end("Not found");
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
  })
  .listen(19350, "127.0.0.1");
