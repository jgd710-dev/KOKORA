// Bounded adapter for the audited existing template, not a generic file runtime.
import fs from "node:fs";
import path from "node:path";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";
import {config,hash} from "./config.mjs";
const exec=promisify(execFile);
export const profile=JSON.parse(fs.readFileSync(new URL("./survivor-template.json",import.meta.url)));
export function verifySurvivor(p) {
  for(const [relative,digest] of Object.entries(profile.pins)) {
    const f=path.join(p.rootPath,relative),rel=path.relative(fs.realpathSync(p.rootPath),fs.realpathSync(f));
    const accepted=Array.isArray(digest)?digest:[digest];
    if(rel.startsWith("..")||path.isAbsolute(rel)||!accepted.includes(hash(f)))throw Error("Survivor template structure changed; audit required: "+relative);
  }
  const file=path.join(p.rootPath,profile.balanceRef.slice(6));
  if(fs.realpathSync(file)!==path.resolve(file))throw Error("Balance symlink not allowed");
  return file;
}
export function validateParameter(key,value,before) {
  const limits={"player.move_speed":["Player",1,1.5],"spawn.start_interval":["Spawner",0.9,1]};
  const rule=limits[key];if(!rule||!Number.isFinite(value)||!Number.isFinite(before)||before<=0||value<=0||value<before*rule[1]||value>before*rule[2])throw Error("Parameter outside this bounded acceptance scope");
  return rule[0];
}
export function matchesSurvivor(p) {
  try {verifySurvivor(p);return true;}catch{return false;}
}
export async function engineBalance(p,args=[]) {
  verifySurvivor(p);
  const {stdout}=await exec(config().consoleExecutable,["--headless","--path",p.rootPath,"--script",fileURLToPath(new URL("./survivor-data.gd",import.meta.url)),"--",...args],{windowsHide:true,timeout:20000,maxBuffer:128*1024});
  const line=stdout.split(/\r?\n/).find(x=>x.startsWith("SURVIVOR_DATA:"));
  if(!line)throw Error("Missing engine balance evidence");
  const data=JSON.parse(line.slice(14));
  if(data.error||path.resolve(data.projectRoot)!==path.resolve(p.rootPath))throw Error(data.error||"Balance root mismatch");
  return {...data,projectId:p.projectId,kind:"shared_data",consumers:["Player.setup", "Spawner.setup"],sceneRef:profile.sceneRef};
}
