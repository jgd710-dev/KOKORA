import fs from "node:fs";
import {createPlannerAI} from "../hub/planner-ai.mjs";
import {readPlannerModelChoice,writePlannerModelChoice} from "../hub/planner-model.mjs";
import {createPlannerSession} from "../hub/planner-session.mjs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import {
  atomicJson,
  readJson,
  configGate,
  validateDirectory,
  splitModel,
  classifyModelError,
} from "./ownership.mjs";
import { editorStatus, isGodot } from "../hub/godot/service.mjs";
import {packageHome,createPackages} from '../registry/service.mjs';
import {runtimeConfigFile,godotConfigFile} from '../hub/paths.mjs';
import {projectActive,ownedRuntime} from '../hub/project-operation.mjs';
import {inspect} from '../hub/delivery/process.mjs';
const execute = promisify(execFile);
export function createSettings({ root, state, bindings, locations, restartNative, activity=projectActive }) {
  let pickerOpen = false;
  const runtimeFile = process.env.KOKORA_DESKTOP_OWNER?runtimeConfigFile:path.join(root, "packages/hub/runtime.local.json");
  const godotFile = process.env.KOKORA_DESKTOP_OWNER?godotConfigFile:path.join(root, "packages/hub/godot/runtime.local.json");
  const maintenance = path.join(state, "settings-refresh-required");
  const markRefresh = () =>
    fs.writeFileSync(maintenance, new Date().toISOString());
  const clearRefresh = () => {
    if (fs.existsSync(maintenance)) fs.unlinkSync(maintenance);
  };
  const projects = () => {
    bindings.reload();
    return bindings.items;
  };
  const endpoint = (p) =>
    "http://127.0.0.1:" + locations(p.projectId).executorPort;
  async function native(p, route, method = "GET", body, timeout = 10000, signal) {
    const r = await fetch(endpoint(p) + route, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
    });
    if (!r.ok) {
      const e = Error("NATIVE_REQUEST_FAILED");
      e.status = r.status;
      throw e;
    }
    return r.json();
  }
  async function available() {
    for (const p of projects()) {
      if ((p.status || "ACTIVE") !== "ACTIVE") continue;
      try {
        // The first native request can finish initialization after the UI is ready.
        // Do not report an otherwise healthy runtime offline after only 1.2 seconds.
        await native(p, "/global/health", "GET", undefined, 5000);
        return p;
      } catch {}
    }
    throw Error("RUNTIME_OFFLINE");
  }
  async function restartExecutor(p) {
    // A registered runtime mode may reload its own scoped config; the native
    // model/credential owner and all existing safety checks stay in this service.
    if(restartNative&&await restartNative(p))return;
    const file = path.join(state, "processes", p.projectId + "-opencode.json");
    const record = readJson(file),
      config = readJson(runtimeFile);
    if (record.exe !== config.opencode || !Number.isInteger(record.pid))
      throw Error("RUNTIME_IDENTITY_MISMATCH");
    const { stdout } = await execute(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `Get-CimInstance Win32_Process -Filter "ProcessId = ${record.pid}" | Select-Object ExecutablePath,CommandLine | ConvertTo-Json -Compress`,
      ],
      { windowsHide: true },
    );
    const actual = JSON.parse(stdout),
      norm = (x) => x.replaceAll("\\", "/").toLowerCase();
    if (
      norm(actual.ExecutablePath) !== norm(record.exe) ||
      !actual.CommandLine.includes(String(locations(p.projectId).executorPort))
    )
      throw Error("RUNTIME_IDENTITY_MISMATCH");
    await native(p, "/global/dispose", "POST");
    process.kill(record.pid);
    const l = locations(p.projectId),
      logs = path.join(state, "processes", p.projectId + "-opencode");
    const out = fs.openSync(logs + ".out.log", "a"),
      err = fs.openSync(logs + ".err.log", "a");
    const child = spawn(record.exe, record.args, {
      cwd: p.rootPath,
      windowsHide: true,
      detached: true,
      env: {
        ...process.env,
        OPENCODE_CONFIG: path.join(l.dir, "opencode.json"),
        OPENCODE_DISABLE_AUTOUPDATE: "true",
      },
      stdio: ["ignore", out, err],
    });
    child.unref();
    fs.closeSync(out);
    fs.closeSync(err);
    atomicJson(file, { ...record, pid: child.pid });
    for (let i = 0; i < 60; i++) {
      try {
        await native(p, "/global/health", "GET", undefined, 1000);
        return;
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
    throw Error("RUNTIME_RESTART_FAILED");
  }
  async function idle() {
    for (const p of projects()) {
      const l = locations(p.projectId),
        result = path.join(l.dir, "result.json");
      if(fs.existsSync(path.join(l.dir,'hub/opencode.process.json'))){
        try{if(await activity(locations,p))throw Error('ACTIVE_TASK');}
        catch(e){if(e.message==='ACTIVE_TASK')throw e;throw Error('ACTIVITY_UNKNOWN');}
        continue;
      }
      if (fs.existsSync(result) && readJson(result).status === "running")
        throw Error("ACTIVE_TASK");
      if (
        (p.status || "ACTIVE") !== "ACTIVE" ||
        !fs.existsSync(path.join(l.dir, "trusted")) &&
        !fs.existsSync(path.join(l.dir, "hub/opencode.process.json"))
      )
        continue;
      // Fail closed: a trusted runtime with unknown activity cannot change credentials.
      let status;
      try {
        status = await native(
          p,
          "/session/status?directory=" + encodeURIComponent(p.rootPath),
          "GET",
          undefined,
          2500,
        );
      } catch {
        throw Error("ACTIVITY_UNKNOWN");
      }
      if (Object.values(status).some((s) => s.type !== "idle"))
        throw Error("ACTIVE_TASK");
    }
  }
  async function runtimeLive(p){
    const file=path.join(locations(p.projectId).dir,'hub/opencode.process.json');
    if(!fs.existsSync(file))return true; // Existing legacy trusted-runtime path is unchanged.
    const record=readJson(file);
    if(!Number.isInteger(record.pid)||!record.exe||!Array.isArray(record.args))throw Error('RUNTIME_IDENTITY_MISMATCH');
    // P0: a reused PID (another program, or one this user cannot open) is not this project's runtime: nothing to restart. Throwing here
    // left the saved key's status UNKNOWN after every save on a machine with stale runtime records. Same rule as projectActive.
    return !!await ownedRuntime(record,inspect);
  }
  async function detectGodot(executable) {
    if (
      typeof executable !== "string" ||
      !path.isAbsolute(executable) ||
      !/^Godot.*\.exe$/i.test(path.basename(executable)) ||
      !fs.existsSync(executable) ||
      !fs.statSync(executable).isFile()
    )
      throw Error("INVALID_GODOT");
    const { stdout } = await execute(executable, ["--version"], {
      timeout: 10000,
      windowsHide: true,
      maxBuffer: 4096,
    });
    const version = stdout.trim();
    if (!/^\d+\.\d+.*\.(stable|beta|rc|dev)\./.test(version))
      throw Error("INVALID_GODOT");
    return { executable: fs.realpathSync(executable), version };
  }
  async function snapshot(projectId) {
    const p = await available(),
      global = await native(p, "/global/config");
    const catalog = await native(
      p,
      "/provider?directory=" + encodeURIComponent(p.rootPath),
    );
    const effective = await native(
      p,
      "/config?directory=" + encodeURIComponent(p.rootPath),
    );
    const health = await native(p, "/global/health");
    const current = projects().find((x) => x.projectId === projectId);
    const g = readJson(godotFile);
    let godot;
    try {
      godot = {
        ...(await detectGodot(g.consoleExecutable)),
        configuredExecutable: g.executable,
        status: "AVAILABLE",
      };
    } catch {
      godot = {
        configuredExecutable: g.executable,
        status: "DETECTION_FAILED",
      };
    }
    let build = "UNKNOWN";
    try {
      build = (
        await execute(
          "git",
          [
            "-c",
            "safe.directory=" + root.replaceAll("\\", "/"),
            "rev-parse",
            "HEAD",
          ],
          { cwd: root, windowsHide: true },
        )
      ).stdout.trim();
    } catch {}
    const selectedProvider = (global.model || effective.model || "").split(
      "/",
    )[0];
    const providers = catalog.all
      .filter(
        // New users must be able to choose a supported BYOK provider before
        // connecting it. Preserve all existing connected/selected providers.
        (x) => ["deepseek", "openai"].includes(x.id) ||
          catalog.connected.includes(x.id) || x.id === selectedProvider,
      )
      .map((x) => ({
        id: x.id,
        name: x.name,
        configured: catalog.connected.includes(x.id),
        credential: {status:fs.existsSync(maintenance)?'UNKNOWN':catalog.connected.includes(x.id)?'CONFIGURED':'NOT_CONFIGURED',
          source:catalog.connected.includes(x.id)&&['api','env','config','custom'].includes(x.source)?x.source:null},
        models: Object.values(x.models).map((m) => ({
          id: m.id,
          name: m.name,
          declared: {
            text: !!m.capabilities?.input?.text,
            tool_call: !!m.capabilities?.toolcall,
            image_input: !!m.capabilities?.input?.image,
          },
        })),
      }));
    let mcp = { status: "NOT_CHECKED" };
    if (current)
      try {
        const status = await native(
          current,
          "/mcp?directory=" + encodeURIComponent(current.rootPath),
        );
        mcp = Object.fromEntries(
          Object.entries(status).map(([k, v]) => [k, { status: v.status }]),
        );
      } catch {
        mcp = { status: "UNAVAILABLE" };
      }
    let bridge = { status: "NOT_APPLICABLE" };
    if (current && isGodot(current))
      try {
        const s = await editorStatus(current);
        bridge = {
          status: s.connected ? "CONNECTED" : "DISCONNECTED",
          projectMatched: s.projectMatched === true,
        };
      } catch {
        bridge = { status: "UNAVAILABLE" };
      }
    return {
      general: {
        defaultProjectsRoot:
          readJson(runtimeFile).defaultProjectsRoot ||
          path.join(root, "projects"),
        creatorConsumer: "PROJECT_CREATE",
      },
      ai: {
        model: global.model || effective.model,
        owner: "OpenCode native global config",
        migrationRequired: !global.model,
        plannerModel: readPlannerModelChoice(state),
        providers,
        verification: "NOT_VERIFIED_CURRENT_CONFIG",
        refreshRequired: fs.existsSync(maintenance),
      },
      godot,
      toolkit: {
        installLocation: packageHome(root),
        editable: false,
        versions: current?.enabledToolkits || [],
        defaultInstallSetting: "NOT_IMPLEMENTED",
      },
      diagnostics: {
        build,
        openCodeVersion: health.version,
        godotVersion: godot.version || null,
        adapter: "Canvas Agent 0.6.0 / owned OpenCode facade",
        mcp,
        bridge,
        scope: current
          ? {
              projectId: current.projectId,
              canvasId: current.canvasId,
              sessionId: current.executorSessionId,
            }
          : null,
      },
    };
  }
  async function choose(kind) {
    if (!["folder", "godot"].includes(kind)) throw Error("INVALID_PICKER");
    if (pickerOpen) throw Error("PICKER_BUSY");
    pickerOpen = true;
    try {
      const { stdout } = await execute(
        "powershell.exe",
        [
          "-NoProfile",
          "-STA",
          "-File",
          fileURLToPath(new URL("./picker.ps1", import.meta.url)),
          "-Kind",
          kind,
          "-InitialPath",
          kind === "folder"
            ? readJson(runtimeFile).defaultProjectsRoot ||
              path.join(root, "projects")
            : readJson(godotFile).executable || "",
        ],
        { windowsHide: true, timeout: 600000, maxBuffer: 8192 },
      );
      return { path: stdout.trim() || null };
    } catch (error) {
      throw Error(error.killed ? "PICKER_TIMEOUT" : "PICKER_FAILED");
    } finally {
      pickerOpen = false;
    }
  }
  async function action(name, body) {
    if (name === "pick") return choose(body.kind);
    if (name === "detect-godot") return detectGodot(body.path);
    return configGate(root, async () => {
      if (name === "planner-model") {
        // Separate planner choice (same provider as the executor model). Never touches the native global config or credentials.
        if (body.model === "" || body.model == null) { writePlannerModelChoice(state, null); return { saved: true, plannerModel: null }; }
        const p = await available(),
          global = await native(p, "/global/config"),
          catalog = await native(p, "/provider?directory=" + encodeURIComponent(p.rootPath)),
          chosen = splitModel(body.model),
          executor = splitModel(global.model || (await native(p, "/config?directory=" + encodeURIComponent(p.rootPath))).model);
        if (chosen.providerID !== executor.providerID) throw Error("PLANNER_MODEL_OTHER_PROVIDER");
        const model = catalog.all.find((x) => x.id === chosen.providerID)?.models[chosen.modelID];
        if (!model) throw Error("MODEL_NOT_FOUND");
        if (!model.capabilities?.input?.text) throw Error("CAPABILITY_MISMATCH");
        writePlannerModelChoice(state, body.model);
        return { saved: true, plannerModel: body.model };
      }
      if (name === "general") {
        const next = validateDirectory(body.path),
          old = readJson(runtimeFile);
        atomicJson(runtimeFile, { ...old, defaultProjectsRoot: next });
        return { saved: true, path: next, creatorConsumer: "PROJECT_CREATE" };
      }
      await idle();
      if (name === "godot") {
        const old = readJson(godotFile),
          selected = await detectGodot(body.path);
        const gui = selected.executable.replace(/_console\.exe$/i, ".exe");
        const consoleExe = gui.replace(/\.exe$/i, "_console.exe");
        const consoleResult = await detectGodot(consoleExe),
          guiResult = await detectGodot(gui);
        if (
          consoleResult.version !== old.expectedVersion ||
          guiResult.version !== old.expectedVersion
        )
          throw Error("GODOT_VERSION_INCOMPATIBLE");
        atomicJson(godotFile, {
          ...old,
          executable: gui,
          consoleExecutable: consoleExe,
        });
        return { saved: true, version: selected.version };
      }
      const p = await available();
      if (name === "model") {
        const chosen = splitModel(body.model),
          catalog = await native(
            p,
            "/provider?directory=" + encodeURIComponent(p.rootPath),
          );
        const provider = catalog.all.find((x) => x.id === chosen.providerID),
          model = provider?.models[chosen.modelID];
        if (!model) throw Error("MODEL_NOT_FOUND");
        if (!catalog.connected.includes(chosen.providerID))
          throw Error("AUTH_NOT_CONFIGURED");
        if (!model.capabilities?.input?.text || !model.capabilities?.toolcall)
          throw Error("CAPABILITY_MISMATCH");
        // Native global config is the only model authority. Per-project permission/MCP remain untouched.
        const oldGlobal = await native(p, "/global/config");
        const oldEffective = await native(
          p,
          "/config?directory=" + encodeURIComponent(p.rootPath),
        );
        const backups = [];
        try {
          markRefresh();
          await native(p, "/global/config", "PATCH", {
            model: body.model,
            small_model: body.model,
          });
          for (const project of projects()) {
            const file = path.join(
              locations(project.projectId).dir,
              "opencode.json",
            );
            if (!fs.existsSync(file)) continue;
            const old = readJson(file);
            backups.push({ file, old });
            const next = { ...old };
            delete next.model;
            delete next.small_model;
            delete next.enabled_providers;
            atomicJson(file, next);
          }
          for (const project of projects()) {
            if (
              (project.status || "ACTIVE") !== "ACTIVE" ||
              !(fs.existsSync(path.join(locations(project.projectId).dir, "trusted")) || fs.existsSync(path.join(locations(project.projectId).dir, "hub/opencode.process.json")))
            )
              continue;
            if(!await runtimeLive(project))continue;
            // 1.18.32 global config survives instance/global dispose. Restart only identified idle executor.
            if (
              oldGlobal.model !== body.model ||
              oldGlobal.small_model !== body.model ||
              backups.some(
                (x) =>
                  "model" in x.old ||
                  "small_model" in x.old ||
                  "enabled_providers" in x.old,
              )
            )
              await restartExecutor(project);
            const actual = await native(
              project,
              "/config?directory=" + encodeURIComponent(project.rootPath),
            );
            if (actual.model !== body.model) {
              console.warn(
                "Settings model readback mismatch",
                project.projectId,
                actual.model || "unset",
                body.model,
              );
              throw Error("CONFIG_CONFLICT");
            }
          }
          const check = await native(p, "/global/config");
          if (check.model !== body.model) throw Error("SAVE_READBACK_FAILED");
          clearRefresh();
        } catch (e) {
          try {
            for (const { file, old } of backups) atomicJson(file, old);
            await native(p, "/global/config", "PATCH", {
              model: oldGlobal.model || oldEffective.model,
              small_model:
                oldGlobal.small_model ||
                oldEffective.small_model ||
                oldEffective.model,
            });
            for (const project of projects())
              if (
                (project.status || "ACTIVE") === "ACTIVE" &&
                (fs.existsSync(path.join(locations(project.projectId).dir, "trusted")) || fs.existsSync(path.join(locations(project.projectId).dir, "hub/opencode.process.json")))
              ) {
                if(await runtimeLive(project))await restartExecutor(project);
              }
            clearRefresh();
          } catch {
            throw Error("SETTINGS_REFRESH_REQUIRED");
          }
          throw e;
        }
        return { saved: true, model: body.model, verified: false };
      }
      if (name === "credential") {
        if (!/^[\w.-]+$/.test(body.provider || ""))
          throw Error("INVALID_PROVIDER");
        if (
          body.remove !== true &&
          (typeof body.key !== "string" ||
            body.key.length < 8 ||
            body.key.length > 8192)
        )
          throw Error("INVALID_CREDENTIAL");
        markRefresh();
        try {
          await native(
            p,
            "/auth/" + encodeURIComponent(body.provider),
            body.remove ? "DELETE" : "PUT",
            body.remove ? undefined : { type: "api", key: body.key },
          );
        } catch {
          body.key = "";
          throw Error("SETTINGS_REFRESH_REQUIRED");
        }
        body.key = "";
        let refreshRequired = false;
        for (const project of projects())
          if (
            (project.status || "ACTIVE") === "ACTIVE" &&
            (project.projectId===p.projectId || fs.existsSync(path.join(locations(project.projectId).dir, "trusted")) || fs.existsSync(path.join(locations(project.projectId).dir, "hub/opencode.process.json")))
          )
            try {
              if(await runtimeLive(project))await restartExecutor(project);
            } catch {
              refreshRequired = true;
            }
        let credential={status:'UNKNOWN',source:null};
        if(!refreshRequired)try{
          const c=await native(p,'/provider?directory='+encodeURIComponent(p.rootPath));
          const provider=c.all.find(x=>x.id===body.provider),configured=c.connected.includes(body.provider);
          credential={status:configured?'CONFIGURED':'NOT_CONFIGURED',source:configured&&['api','env','config','custom'].includes(provider?.source)?provider.source:null};
          if(body.remove&&configured&&credential.source==='api')refreshRequired=true;
          if(!body.remove&&!configured)refreshRequired=true;
        }catch{refreshRequired=true;}
        if (!refreshRequired) clearRefresh();
        return { saved: true, removed:body.remove===true, verified: false, refreshRequired,credential };
      }
      if (name === "test") {
        if (fs.existsSync(maintenance))
          throw Error("SETTINGS_REFRESH_REQUIRED");
        if (body.confirmCost !== true)
          throw Error("COST_CONFIRMATION_REQUIRED");
        const config = await native(p, "/global/config"),
          model = splitModel(config.model);
        // Isolated native diagnostic session, no project content or tools; never binds a Canvas.
        const dir = path.join(root, "work/settings-model-check");
        fs.mkdirSync(dir, { recursive: true });
        const query = "?directory=" + encodeURIComponent(dir);
        let session;
        try {
          session = await native(p, "/session" + query, "POST", {
            title: "KOKORA explicit connection check",
            permission: [{ permission: "*", pattern: "*", action: "deny" }],
          });
          const response = await native(
            p,
            "/session/" + session.id + "/message" + query,
            "POST",
            {
              model,
              system:
                "Connection check only. Reply OK. Never use any tools or read any files.",
              tools: {},
              parts: [{ type: "text", text: "Reply OK only." }],
            },
            60000,
          );
          if (response.info?.error)
            return {
              status: classifyModelError(response.info.error),
              retry: 0,
            };
          const text = response.parts
            ?.filter((x) => x.type === "text")
            .map((x) => x.text)
            .join("");
          return {
            status: text ? "AUTH_SUCCESS" : "PROVIDER_ERROR",
            provider: model.providerID,
            model: model.modelID,
            textVerified: !!text,
            tool_call: "NOT_TESTED",
            image_input: "NOT_VERIFIED_CURRENT_CONFIG",
            cost: response.info?.cost ?? null,
            tokens: response.info?.tokens ?? null,
            retry: 0,
          };
        } catch (e) {
          if (session)
            try {
              await native(
                p,
                "/session/" + session.id + "/abort" + query,
                "POST",
              );
            } catch {}
          return { status: classifyModelError(e), retry: 0 };
        }
      }
      throw Error("UNKNOWN_SETTING");
    });
  }
  return { snapshot, action, idle, detectGodot, plannerGenerate:createPlannerAI({state,bindings,available,native}), planner:createPlannerSession({state,bindings,locations,available,native,activity,packages:createPackages({root,state,bindings,engine:async()=>({})})}) };
}
