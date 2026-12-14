import {isPlatformer} from './platformer/basic/scope.mjs';
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { ProjectBindings } from "./project/binding.mjs";
import { projectPorts } from "./project/ports.mjs";
import { verifyRuntime } from "./locked-runtime.mjs";
import {matchesStarter,starter} from './godot/starter.mjs';
import { isGodot } from "./godot/service.mjs";
import {worldCompatible} from './godot/world-service.mjs';
import {planningBounds} from '../executor-opencode/opencode/planning-facts.mjs';
import {supported as isMetroidvania} from './metroidvania/canvas/service.mjs';
import {workspaceRoot,runtimeConfigFile} from './paths.mjs';
export const root = workspaceRoot;
export const state = path.join(root, "work", "foundation-r4");
export const bindings = new ProjectBindings(path.join(state, "projects.json"));
const installed = JSON.parse(
  fs.readFileSync(runtimeConfigFile, "utf8"),
);
export const settings = installed;
export function locations(id) {
  const index = bindings.items.findIndex((p) => p.projectId === id);
  if (index < 0) throw new Error("Unknown project");
  return {
    dir: path.join(state, id),
    ...projectPorts(index),
  };
}
export function connection(id) {
  return JSON.parse(
    fs.readFileSync(
      path.join(
        locations(id).dir,
        "agent-profile",
        ".infinite-canvas",
        "canvas-agent.json",
      ),
      "utf8",
    ),
  );
}
function launch(key, exe, args, cwd, env) {
  const out = path.join(state, "processes");
  fs.mkdirSync(out, { recursive: true });
  const p = spawn(exe, args, {
    cwd,
    env: { ...process.env, ...env },
    windowsHide: true,
    detached: true,
    stdio: [
      "ignore",
      fs.openSync(path.join(out, key + ".out.log"), "a"),
      fs.openSync(path.join(out, key + ".err.log"), "a"),
    ],
  });
  p.unref();
  fs.writeFileSync(
    path.join(out, key + ".json"),
    JSON.stringify({ pid: p.pid, exe, args }),
  );
  return p.pid;
}
export function prepareProject(id) {
  const p = bindings.get(id),
    l = locations(id);
  fs.mkdirSync(l.dir, { recursive: true });
  const configDir = path.join(l.dir, "agent-profile", ".infinite-canvas");
  fs.mkdirSync(configDir, { recursive: true });
  const f = path.join(configDir, "canvas-agent.json");
  const config = fs.existsSync(f)
    ? JSON.parse(fs.readFileSync(f, "utf8"))
    : { token: crypto.randomBytes(18).toString("hex") };
  Object.assign(config, {
    url: "http://127.0.0.1:" + l.agentPort,
    origins: ["http://127.0.0.1:19300"],
    workspace: {
      workspacePath: p.rootPath,
      ...(p.executorSessionId ? { activeThreadId: p.executorSessionId } : {}),
    },
  });
  fs.writeFileSync(f, JSON.stringify(config, null, 2));
  const native = {
    autoupdate: false,
    share: "disabled",
    snapshot: false,
    lsp: false,
    formatter: false,
    plugin: [
      new URL("../executor-opencode/opencode/permission-guard.mjs", import.meta.url).href,
    ],
    permission: {
      "*": "ask",
      read: {
        "*": "allow",
        "*.env": "deny",
        "*.env.*": "deny",
        "*auth.json": "deny",
        "*credentials*": "deny",
      },
      glob: "allow",
      grep: "allow",
      list: "allow",
      edit: "allow",
      external_directory: "ask",
      bash: {
        "*": "ask",
        "npm run build": "allow",
        "npm run dev": "allow",
        "npm run preview": "allow",
        "npm.cmd run build": "allow",
        "npm.cmd run dev": "allow",
        "npm.cmd run preview": "allow",
      },
      task: "deny",
      webfetch: "ask",
      websearch: "ask",
      "infinite-canvas_canvas_get_selection": "allow",
      "infinite-canvas_canvas_get_state": "allow",
    },
    mcp: {
      "infinite-canvas": {
        type: "local",
        command: [
          installed.node,
          path.join(installed.agentRoot, "dist", "index.js"),
          "mcp",
        ],
        environment: { USERPROFILE: path.join(l.dir, "agent-profile") },
        enabled: true,
        timeout: 15000,
      },
    },
  };
  if(p.creatorModel==='generic'){
    // Registered Core tools reuse the canonical Draft; no Toolkit or shell discovery.
    native.mcp.creator={type:'local',command:[installed.node,fileURLToPath(new URL('./creator/mcp-adapter.mjs',import.meta.url))],environment:{WORKBENCH_PROJECT_ID:id},enabled:true,timeout:20000};
    native.permission['creator_*']='allow';
    native.permission.edit='deny';
    native.permission['infinite-canvas_*']='deny';
  }
  if (isGodot(p)) {
    native.permission.edit = "deny";
    if(matchesStarter(p)){
      native.permission.skill={"*":"deny",...Object.fromEntries(starter.skills.map(name=>[name,"allow"]))};
      native.agent={build:{steps:12}};
    }
    native.permission["godot_*"] = "allow";
    if(worldCompatible(p)){
      native.permission.bash='deny';native.permission.external_directory='deny';
      native.permission.webfetch='deny';native.permission.websearch='deny';
      native.permission['infinite-canvas_*']='deny';
      native.agent={build:{steps:6}};
    }
    native.mcp.godot = {
      type: "local",
      command: [installed.node, fileURLToPath(new URL("./godot/mcp-adapter.mjs", import.meta.url))],
      environment: { WORKBENCH_PROJECT_ID: id,...(worldCompatible(p)?{WORKBENCH_WORLD_DESIGN:'1'}:{}) },
      enabled: true,
      timeout: 45000,
    };
  }
  if(isPlatformer(p)){
    native.permission={'*':'deny',godot_platformer_propose_plan:'allow'};
    native.skills={paths:[path.join(root,'integrations/platformer/skills')]};
    native.agent={build:{steps:2}};
    native.mcp.godot.environment.WORKBENCH_PLATFORMER_PLAN='1';
  }
  const nativeFile=path.join(l.dir,'opencode.json'),taskFile=path.join(l.dir,'godot-task.json');
  if(isMetroidvania(p)){
    native.permission={'*':'deny',godot_metroidvania_propose_plan:'allow'};
    native.skills={paths:[path.join(root,'integrations/metroidvania/skills')]};
    // Native loop owns continuation; unchanged failures are stopped by the project plugin.
    native.agent={build:{},title:{disable:true},summary:{disable:true}};
    native.compaction={auto:false};
    native.provider={deepseek:{models:{'deepseek-flash':{options:{thinking:{type:'disabled'}}}}}};
    native.mcp.godot.environment.WORKBENCH_METROIDVANIA_PLAN='1';
  }
  if(fs.existsSync(taskFile)&&fs.existsSync(nativeFile)){
    const task=JSON.parse(fs.readFileSync(taskFile,'utf8')),frozen=task.metroidvaniaPlan?.frozen||task.platformerPlan?.frozen||task.arenaPlan?.frozen;
    if(frozen?.projectId===p.projectId&&frozen.rootPath===p.rootPath&&
       frozen.canvasId===p.canvasId&&frozen.sessionId===p.executorSessionId){
      const inherited=planningBounds(JSON.parse(fs.readFileSync(nativeFile,'utf8')),frozen.model);
      // Keep the same bound config read. Historical acceptance limits are not
      // current conversation settings; permissions/identity are never inherited here.
      if(isMetroidvania(p)){delete inherited.provider;delete inherited.agent;}
      Object.assign(native,inherited);
    }
  }
  if(isPlatformer(p))native.agent={build:{steps:2}};
  if(isMetroidvania(p))native.agent={build:{},title:{disable:true},summary:{disable:true}};
  fs.writeFileSync(
    path.join(l.dir, "opencode.json"),
    JSON.stringify(native, null, 2),
  );
}
async function waitReady(url) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Local runtime did not become ready: " + url);
}
export async function startProject(id, { newSession = false } = {}) {
  verifyRuntime(installed);
  prepareProject(id);
  const p = bindings.get(id),
    l = locations(id);
  launch(
    id + "-opencode",
    installed.opencode,
    [
      "serve",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(l.executorPort),
      ...(isPlatformer(p)||isMetroidvania(p)?[]:["--pure"]),
    ],
    p.rootPath,
    {
      OPENCODE_CONFIG: path.join(l.dir, "opencode.json"),
      OPENCODE_DISABLE_AUTOUPDATE: "true",
      WORKBENCH_TASK_DIR: l.dir,
      OPENCODE_DISABLE_DEFAULT_PLUGINS: "true",
    },
  );
  await waitReady("http://127.0.0.1:" + l.executorPort + "/global/health");
  if (newSession && !p.executorSessionId) {
    const r=await fetch('http://127.0.0.1:'+l.executorPort+'/session?directory='+encodeURIComponent(p.rootPath),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title:p.name})});
    if(!r.ok)throw Error('原生空会话创建失败');
    bindings.session(id,(await r.json()).id);
    prepareProject(id);
  }
  launch(
    id + "-agent",
    installed.node,
    [
      "--experimental-loader",
      new URL("../executor-opencode/opencode/loader.mjs", import.meta.url).href,
      path.join(installed.agentRoot, "dist", "index.js"),
    ],
    installed.agentRoot,
    {
      USERPROFILE: path.join(l.dir, "agent-profile"),
      PORT: String(l.agentPort),
      IC_AGENT_ROOT: installed.agentRoot,
      WORKBENCH_PROJECT_ID: id,
      WORKBENCH_OPENCODE_URL: "http://127.0.0.1:" + l.executorPort,
    },
  );
  await waitReady("http://127.0.0.1:" + l.agentPort + "/config");
}
if (process.argv[2] === "start") {
  verifyRuntime(installed);
  fs.mkdirSync(state, { recursive: true });
  for (const p of bindings.items)
    if ((p.status || "ACTIVE") === "ACTIVE" && fs.existsSync(path.join(locations(p.projectId).dir, "trusted")))
      await startProject(p.projectId);
  launch(
    "bridge",
    installed.node,
    [fileURLToPath(new URL("./preview/server.mjs", import.meta.url))],
    root,
    {},
  );
  launch(
    "frontend",
    installed.node,
    [
      path.join(
        installed.frontendRoot,
        "node_modules",
        "vite",
        "bin",
        "vite.js",
      ),
      "--host",
      "127.0.0.1",
      "--port",
      "19300",
      "--strictPort",
      "--config",
      fileURLToPath(new URL("../../apps/web/src/canvas-context/vite.config.mjs", import.meta.url)),
    ],
    installed.frontendRoot,
    {},
  );
  console.log(
    "Locked runtime started; no Provider credentials handled by integrations",
  );
  const refreshMarker=path.join(state,'settings-refresh-required');
  if(fs.existsSync(refreshMarker))fs.unlinkSync(refreshMarker);
}
