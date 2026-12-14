import fs from "node:fs";
import path from "node:path";
const fields = [
  "projectId",
  "name",
  "rootPath",
  "canvasId",
  "executor",
  "executorSessionId",
  "enabledToolkits",
  "createdAt",
  "updatedAt",
  "lastOpenedAt",
  "status",
  "creationId",
  "creatorModel",
];
export class ProjectBindings {
  constructor(file) {
    this.file = file;
    this.items = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : [];
  }
  reload() {
    if (fs.existsSync(this.file))
      this.items = JSON.parse(fs.readFileSync(this.file, "utf8"));
  }
  get(id) {
    this.reload();
    const p = this.items.find((p) => p.projectId === id);
    if (!p) throw new Error("Unknown project");
    return Object.freeze({ ...p });
  }
  mutate(id, patch) {
    return this.withLock(() => {
      const current=this.get(id);
      return this.saveLocked({ ...current, ...patch, updatedAt: new Date().toISOString() });
    });
  }
  save(value) {
    return this.withLock(() => this.saveLocked(value));
  }
  withLock(action) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const lock = this.file + ".lock";
    let descriptor;
    try{descriptor=fs.openSync(lock,'wx');}catch(e){if(e.code==='EEXIST')throw Error('PROJECT_METADATA_BUSY');throw e;}
    try {
      return action();
    } finally {
      try{fs.unlinkSync(lock);}finally{fs.closeSync(descriptor);}
    }
  }
  saveLocked(value) {
    this.reload();
    if (Object.keys(value).some((k) => !fields.includes(k)))
      throw new Error("Unexpected project metadata");
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(value.projectId || "") ||
      !value.name ||
      !value.canvasId ||
      value.executor !== "opencode" ||
      !Array.isArray(value.enabledToolkits)
      || (value.status && !["ACTIVE", "ARCHIVED", "TRASHED"].includes(value.status))
      || (value.creatorModel && !['generic','godot-blank'].includes(value.creatorModel))
    )
      throw new Error("Invalid project binding");
    if (
      !path.isAbsolute(value.rootPath) ||
      fs.realpathSync(value.rootPath) !== path.resolve(value.rootPath)
    )
      throw new Error("Project root must be a real absolute directory");
    const p = Object.fromEntries(fields.map((k) => [k, value[k]]));
    const i = this.items.findIndex((x) => x.projectId === p.projectId);
    if (i < 0) this.items.push(p);
    else this.items[i] = p;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file + ".tmp", JSON.stringify(this.items, null, 2));
    fs.renameSync(this.file + ".tmp", this.file);
    return this.get(p.projectId);
  }
  session(id, sessionId) {
    return this.mutate(id, {
      executorSessionId: sessionId,
    });
  }
}
export function freezeTask(binding, sessionId) {
  if (!sessionId) throw new Error("Session required");
  return Object.freeze({
    projectId: binding.projectId,
    rootPath: binding.rootPath,
    canvasId: binding.canvasId,
    sessionId,
  });
}
