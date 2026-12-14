// One creation adapter, one existing ProjectBindings registry, one native Canvas/session.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  atomicJson,
  readJson,
  validateDirectory,
} from "../../settings/ownership.mjs";
import { projectPorts } from "./ports.mjs";
import {blankDraft} from '../creator/service.mjs';
import {blankGodotRequest,writeBlankGodot,blankGodotMatches} from './blank-godot.mjs';
import { starterIdFor } from "../godot/starter.mjs";
import {basicStarterId} from '../platformer/basic/identity.mjs';
import {basicStarterId as metroidvaniaStarterId} from '../metroidvania/basic/identity.mjs';
const sourceStarterId=p=>metroidvaniaStarterId(p)||basicStarterId(p)||starterIdFor(p);
export function createProjects({
  root,
  state,
  bindings,
  packages,
  lifecycle,
  engine,
  prepareProject = async () => null,
  finalizePreparation = async r => r.preparation,
  blankTemplates = {},
}) {
  const active=new Set(),cancelRequests=new Set(),earlyCancel=new Set();
  const checkCancelled=id=>{if(cancelRequests.has(id))throw Error('CREATE_CANCELLED');};
  async function tracked(body,work){ledger(body.operationId);if(earlyCancel.delete(body.operationId))throw Error("CREATE_CANCELLED");if(active.has(body.operationId))throw Error('OPERATION_CONFLICT');active.add(body.operationId);try{return await work();}finally{active.delete(body.operationId);cancelRequests.delete(body.operationId);}}
  const ledger = (id) => {
    if (!/^[\w-]{8,64}$/.test(id || "")) throw Error("INVALID_OPERATION");
    return path.join(state, "creation-" + id + ".json");
  };
  const copyMatches=async(record,folder,packageKey,initialization,projectId)=>{
    if(initialization==='core')return packages.coreCopyMatches?await packages.coreCopyMatches(record,folder,projectId):false;
    try{if(sourceStarterId({rootPath:folder})===packageKey)return true;}catch{}
    return packages.demoCopyMatchesAsync?await packages.demoCopyMatchesAsync(record,folder)===true:packages.demoCopyMatches?.(record,folder)===true;
  };
  function name(value) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > 80)
      throw Error("INVALID_NAME");
    return value.trim();
  }
  function destination(value) {
    if (typeof value !== "string" || !path.isAbsolute(value))
      throw Error("INVALID_DIRECTORY");
    const dir = path.resolve(value),
      leaf = path.basename(dir),
      parent = path.dirname(dir);
    if (
      /[<>:"|?*\x00-\x1f]/.test(leaf) ||
      /[. ]$/.test(leaf) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(leaf)
    )
      throw Error("INVALID_DIRECTORY_NAME");
    if (fs.existsSync(dir)) throw Error("TARGET_EXISTS");
    if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory())
      throw Error("INVALID_DIRECTORY");
    if (fs.realpathSync(parent) !== parent) throw Error("INVALID_DIRECTORY");
    validateDirectory(parent);
    return dir;
  }
  async function catalog() {
    const web = lifecycle.template();
    return {
      defaultProjectsRoot:
        readJson(path.join(root, "packages/hub/runtime.local.json"))
          .defaultProjectsRoot || path.join(root, "projects"),
      packages: (await packages.list({metadataOnly:true})).filter((p) => p.creatable).map(p=>({...p,initializationModes:p.initializationModes||[{id:'starter',name:'示例 Starter'},...(blankTemplates[p.key]?[{id:'blank',name:blankTemplates[p.key].name}]:[])]})),
      web: {
        id: web.id,
        version: web.version,
        name: "SYNERA 网页 Starter",
        preview: "/project-create/web-preview",
      },
      engine: await engine(),
    };
  }
  async function stageWork(body) {
    const stageStartedAt=Date.now();
    const generic=body.creatorModel==='generic';
    const godotBlank=blankGodotRequest(body);
    if(body.creatorModel==='godot-blank'&&!godotBlank)throw Error('INITIALIZATION_CONFLICT');
    if(generic&&body.packageKey)throw Error('INITIALIZATION_CONFLICT');
    const f = ledger(body.operationId),
      display = name(body.name),
      requested = path.resolve(body.rootPath || "");
    if (fs.existsSync(f)) {
      const old = readJson(f);
      if (
        old.name !== display ||
        old.rootPath !== requested ||
        old.packageKey !== (godotBlank?'godot-blank':generic?'generic':body.packageKey || "ui-web") ||
        (old.initialization||'starter') !== (body.initialization||old.initialization||'starter')
      )
        throw Error("OPERATION_CONFLICT");
      return old;
    }
    const dest = destination(body.rootPath);
    const initialization=body.initialization||packages.defaultInitialization?.(body.packageKey)||'starter';
    if(!['starter','blank','core'].includes(initialization)||initialization==='core'&&packages.defaultInitialization?.(body.packageKey)!=='core'||generic&&initialization!=='blank'||initialization==='blank'&&!generic&&!godotBlank&&!blankTemplates[body.packageKey])throw Error('INITIALIZATION_UNSUPPORTED');
    bindings.reload();
    projectPorts(bindings.items.length);
    if (bindings.items.some((p) => p.name === display))
      throw Error("NAME_EXISTS");
    checkCancelled(body.operationId);
    let source, packageRecord, toolkits;
    if(godotBlank){source={kind:'BLANK_GODOT',schema:'kokora.godot-blank/1'};toolkits=[];}
    else if(generic){source={kind:'CORE_BLANK',schema:'kokora.creator/1'};toolkits=[];}
    else if (body.packageKey) {
      const at = body.packageKey.lastIndexOf("@");
      packageRecord = await packages.verify(
        packages.record(
          body.packageKey.slice(0, at),
          body.packageKey.slice(at + 1),
        ),
      );
      checkCancelled(body.operationId);
      if (!packages.summary(packageRecord).creatable)
        throw Error("STARTER_INCOMPATIBLE");
      source = {
        packageId: packageRecord.manifest.packageId,
        packageVersion: packageRecord.manifest.packageVersion,
        packageSourceIdentity: packageRecord.receipt.zipHash,
        starter: packageRecord.manifest.starter?.root||packageRecord.manifest.starter||'.',
      };
      toolkits = ["godot-2d@0.1.0", body.packageKey];
    } else {
      source = lifecycle.template();
      toolkits = [source.id + "@" + source.version];
    }
    const projectId =
        (generic?'creator-':godotBlank||body.packageKey ? "godot-" : "web-") + crypto.randomUUID(),
      temp = path.join(
        path.dirname(dest),
        ".kokora-create-" + body.operationId,
      );
    if (fs.existsSync(temp)) throw Error("STAGING_CONFLICT");
    const record = {
      projectId,
      name: display,
      rootPath: dest,
      operationId: body.operationId,
      packageKey: godotBlank?'godot-blank':generic?'generic':body.packageKey || "ui-web",
      ...(generic||godotBlank?{creatorModel:body.creatorModel}:{}),
      initialization,
      source,
      toolkits,
      temp,
      status: "STAGING",
      phase:initialization==='core'?'CORE_COPY':'DEMO_COPY',startedAt:new Date(stageStartedAt).toISOString(),timings:[{phase:"VERIFY_AND_DESTINATION",ms:Date.now()-stageStartedAt}],
    };
    atomicJson(f, record);
    try {
      if(godotBlank){source=writeBlankGodot(temp,{name:display,projectId});record.source=source;}
      else if(generic){fs.mkdirSync(temp);atomicJson(path.join(temp,'content.json'),blankDraft(projectId));}
      else if (packageRecord) {
        if(initialization==='core'){record.core=await packages.createCore(packageRecord,temp,projectId);source.coreProfileId=record.core.profileId;source.coreProfileHash=record.core.recipeFingerprint;}
        else if(initialization==='blank'){
          await blankTemplates[body.packageKey].create(packageRecord,temp,record);
          const content=readJson(path.join(temp,'content.json'));
          record.blankInitialResources=Object.fromEntries(['content.json','MapData.txt',...Object.values(content.rooms).map(r=>r.scene.replace('res://',''))].map(f=>[f,crypto.createHash('sha256').update(fs.readFileSync(path.join(temp,f))).digest('hex')]));
        }else await packages.run("create", packageRecord.folder, temp);
        if (!await copyMatches(packageRecord,temp,body.packageKey,initialization,projectId)) throw Error("STARTER_INCOMPATIBLE");
        atomicJson(path.join(temp, ".kokora-package.json"), source);
      } else {
        fs.mkdirSync(temp);
        for (const file of source.files)
          fs.copyFileSync(
            lifecycle.sourceFor(file),
            path.join(temp, file),
            fs.constants.COPYFILE_EXCL,
          );
        for (const file of source.files)
          if (
            crypto
              .createHash("sha256")
              .update(fs.readFileSync(path.join(temp, file)))
              .digest("hex") !== source.hashes[file]
          )
            throw Error("TEMPLATE_CHANGED");
        if (
          JSON.stringify(lifecycle.template().hashes) !==
          JSON.stringify(source.hashes)
        )
          throw Error("TEMPLATE_CHANGED");
      }
      checkCancelled(body.operationId);
      record.timings.push({phase:initialization==='core'?'CORE_COPY':'DEMO_COPY',ms:Date.now()-stageStartedAt-record.timings[0].ms});
      record.phase="COPY_READY";record.status = "STAGED";
      atomicJson(f, record);
      return record;
    } catch (e) {
      await cleanup(record);
      fs.unlinkSync(f);
      throw e;
    }
  }
  async function cleanup(r) {
    if (
      path.dirname(r.temp) !== path.dirname(r.rootPath) ||
      path.basename(r.temp) !== ".kokora-create-" + r.operationId
    )
      throw Error("STAGING_IDENTITY_INVALID");
    if (fs.existsSync(r.temp)) await fs.promises.rm(r.temp, { recursive: true });
  }
  async function finishWork(body) {
    const f = ledger(body.operationId),
      r = readJson(f);
    if (!/^[\w-]{8,64}$/.test(body.canvasId || ""))
      throw Error("INVALID_CANVAS");
    checkCancelled(body.operationId);
    bindings.reload();
    const old = bindings.items.find((p) => p.creationId === body.operationId);
    if (old) {
      if (old.canvasId !== body.canvasId) throw Error("OPERATION_CONFLICT");
      try {
        const resumedAt=Date.now();r.phase="NATIVE_SESSION";atomicJson(f,r);
        if (!old.executorSessionId) await lifecycle.initialize(old.projectId);
        // A binding can exist before final preparation completes. Never turn a failed finalizer into READY.
        r.preparation=await finalizePreparation(r);
        checkCancelled(body.operationId);
        r.timings=[...(r.timings||[]),{phase:"RESUME_NATIVE_AND_FINALIZE",ms:Date.now()-resumedAt}];
        r.phase="READY";r.failedPhase=null;r.status="REGISTERED";r.initializationError=null;atomicJson(f,r);
        return {...bindings.get(old.projectId),source:r.source};
      }catch(e){
        r.failedPhase=r.phase;r.phase="FAILED";r.status="INITIALIZATION_INCOMPLETE";
        r.initializationError=String(e.message||e);atomicJson(f,r);throw Error("CREATE_RESUME_REQUIRED");
      }
    }
    if (
      !["STAGED", "FILES_CREATED", "INITIALIZATION_INCOMPLETE"].includes(
        r.status,
      )
    )
      throw Error("CREATE_NOT_STAGED");
    if (r.canvasId && r.canvasId !== body.canvasId)
      throw Error("OPERATION_CONFLICT");
    projectPorts(bindings.items.length);
    if(r.creatorModel==='godot-blank'&&r.status==='STAGED'&&!blankGodotMatches(r.temp,r.source))throw Error('STARTER_CHANGED');
    if (r.packageKey !== "ui-web" && r.packageKey !== 'generic' && r.packageKey !== 'godot-blank') {
      const at = r.packageKey.lastIndexOf("@");
      const installed = await packages.verify(
        packages.record(r.packageKey.slice(0, at), r.packageKey.slice(at + 1)),
      );
      if (
        !packages.summary(installed).creatable ||
        installed.receipt.zipHash !== r.source.packageSourceIdentity
      )
        throw Error("STARTER_INCOMPATIBLE");
      if (
        !await copyMatches(installed,r.status === "STAGED" ? r.temp : r.rootPath,r.packageKey,r.initialization,r.projectId)
      )
        throw Error("STARTER_CHANGED");
    }
    checkCancelled(body.operationId);
    if (r.status === "STAGED") {
      destination(r.rootPath);
      r.canvasId = body.canvasId;
      atomicJson(f, r);
      fs.renameSync(r.temp, r.rootPath);
      r.status = "FILES_CREATED";
      atomicJson(f, r);
    } else if (fs.realpathSync(r.rootPath) !== r.rootPath)
      throw Error("INVALID_DIRECTORY");
    if (r.packageKey === "ui-web")
      for (const file of r.source.files)
        if (
          crypto
            .createHash("sha256")
            .update(fs.readFileSync(path.join(r.rootPath, file)))
            .digest("hex") !== r.source.hashes[file]
        )
          throw Error("TEMPLATE_CHANGED");
    const now = new Date().toISOString();
    try {
      // Toolkit preparation happens only for this unpublished creation copy.
      // Existing registered projects and their Draft baselines are never rebased.
      r.phase="GODOT_IMPORT";const prepareAt=Date.now();atomicJson(f,r);
      checkCancelled(body.operationId);
      r.preparation = r.creatorModel==='generic'?null:await prepareProject(r);
      if(r.creatorModel==='generic'){const file=path.join(r.rootPath,'content.json'),d=readJson(file);if(d.projectId!==r.projectId||d.schema!=='kokora.creator/1'||d.canvasId&&d.canvasId!==body.canvasId)throw Error('CREATOR_IDENTITY_MISMATCH');d.canvasId=body.canvasId;atomicJson(file,d);}
      checkCancelled(body.operationId);
      r.timings=[...(r.timings||[]),{phase:"GODOT_IMPORT",ms:Date.now()-prepareAt}];r.phase="PROJECT_REGISTRATION";
      atomicJson(f, r);
      bindings.save({
        projectId: r.projectId,
        name: r.name,
        rootPath: r.rootPath,
        canvasId: body.canvasId,
        executor: "opencode",
        executorSessionId: null,
        enabledToolkits: r.toolkits,
        ...(r.creatorModel?{creatorModel:r.creatorModel}:{}),
        status: "ACTIVE",
        creationId: r.operationId,
        createdAt: now,
        updatedAt: now,
      });
      r.phase="NATIVE_SESSION";const nativeAt=Date.now();atomicJson(f,r);
      await lifecycle.initialize(r.projectId);
      r.preparation=await finalizePreparation(r);
      checkCancelled(body.operationId);
      r.timings.push({phase:"NATIVE_SESSION",ms:Date.now()-nativeAt});r.phase="READY";
      r.phase="READY";r.failedPhase=null;r.status = "REGISTERED";
      r.initializationError = null;
      atomicJson(f, r);
      return { ...bindings.get(r.projectId), source: r.source };
    } catch (e) {
      r.failedPhase=r.phase;r.phase="FAILED";
      r.status = "INITIALIZATION_INCOMPLETE";
      r.initializationError = String(e.message || e);
      r.initializationFailures = [...(r.initializationFailures || []), {at:new Date().toISOString(),error:r.initializationError}];
      atomicJson(f, r);
      throw Error("CREATE_RESUME_REQUIRED");
    }
  }
  async function cancel(id) {
    const f = ledger(id);
    if(active.has(id)){cancelRequests.add(id);return {cancelling:true,message:'取消已请求；正在完成当前安全步骤。已创建的工程会保留，可稍后继续准备。'};}
    if (!fs.existsSync(f)){earlyCancel.add(id);while(earlyCancel.size>40)earlyCancel.delete(earlyCancel.values().next().value);return {cancelled:true};}
    const r = readJson(f);
    if (r.status !== "STAGED") throw Error("CREATE_RESUME_REQUIRED");
    await cleanup(r);
    fs.unlinkSync(f);
    return { cancelled: true };
  }
  function overview(id) {
    const p = bindings.get(id),
      f = p.creationId && ledger(p.creationId);
    return f && fs.existsSync(f)
      ? { project: p, source: readJson(f).source }
      : null;
  }
  return { catalog, stage:body=>tracked(body,()=>stageWork(body)), finish:body=>tracked(body,()=>finishWork(body)), cancel, cancelling:id=>cancelRequests.has(id), overview };
}
