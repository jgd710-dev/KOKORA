// Settings adapters reuse native owners; this module never stores credentials.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {isTaskStateFile, readTaskState, saveTaskState,isAppliedBaselineFile,saveAppliedBaseline} from '../hub/godot/task-state.mjs';
import {workspaceRoot} from '../hub/paths.mjs';
export const root = workspaceRoot;
export function atomicJson(file, value, options) {
  if (isTaskStateFile(file)) return saveTaskState(file, value);
  if (isAppliedBaselineFile(file)) return saveAppliedBaseline(file,value,options);
  const temp = file + "." + crypto.randomUUID() + ".tmp";
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { flag: "wx" });
    fs.renameSync(temp, file);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}
export function readJson(file) {
  if (isTaskStateFile(file)||isAppliedBaselineFile(file)) return readTaskState(file);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
export async function configGate(base, operation, { task = false } = {}) {
  const dir = path.join(base, "work", "foundation-r4");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "settings-operation.lock");
  if (task && fs.existsSync(path.join(dir, "settings-refresh-required")))
    throw Error("SETTINGS_REFRESH_REQUIRED");
  let fd;
  try {
    fd = fs.openSync(file, "wx");
  } catch {
    throw Error("CONFIG_BUSY");
  }
  try {
    return await operation();
  } finally {
    try{fs.unlinkSync(file);}finally{fs.closeSync(fd);}
  }
}
export function validateDirectory(value) {
  if (
    typeof value !== "string" ||
    !path.isAbsolute(value) ||
    !fs.existsSync(value) ||
    !fs.statSync(value).isDirectory()
  )
    throw Error("INVALID_DIRECTORY");
  const resolved = fs.realpathSync(value);
  const probe = path.join(
    resolved,
    ".kokora-write-check-" + crypto.randomUUID(),
  );
  let created = false;
  try {
    fs.writeFileSync(probe, "", { flag: "wx" });
    created = true;
  } finally {
    if (created) fs.unlinkSync(probe);
  }
  return resolved;
}
export function splitModel(value) {
  if (typeof value !== "string" || !/^[\w.-]+\/.+/.test(value))
    throw Error("MODEL_NOT_CONFIGURED");
  const i = value.indexOf("/");
  return { providerID: value.slice(0, i), modelID: value.slice(i + 1) };
}
export function classifyModelError(error) {
  const status = error?.status || error?.statusCode || error?.data?.statusCode;
  const msg = String(
    error?.data?.message || error?.message || error?.name || "",
  ).toLowerCase();
  if (status === 401 || status === 403 || /auth|api.?key|credential/.test(msg))
    return "AUTH_FAILED";
  if (
    status === 429 ||
    status === 503 ||
    /capacity|rate.?limit|overload/.test(msg)
  )
    return "PROVIDER_CAPACITY_BLOCKED";
  if (status === 404 || /model.*(not found|does not exist)/.test(msg))
    return "MODEL_NOT_FOUND";
  if (/image|tool.*support|capability/.test(msg)) return "CAPABILITY_MISMATCH";
  if (/network|fetch|timeout|connect|abort/.test(msg)) return "NETWORK_FAILED";
  return "PROVIDER_ERROR";
}
