import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs';
import nativeProcess from './windows-process.cjs';
const exec=promisify(execFile);
export async function inspect(pid){
 if(!Number.isInteger(pid)||pid<=0)return null;
 return nativeProcess.inspect(pid);
}
export const matches=nativeProcess.matches;
export const stopOwned=nativeProcess.stopOwned;
export function launch(exe,args,cwd,log){
  const out=fs.openSync(log+'.stdout','a'),err=fs.openSync(log+'.stderr','a');
  const child=spawn(exe,args,{cwd,detached:true,windowsHide:false,stdio:['ignore',out,err]});fs.closeSync(out);fs.closeSync(err);child.unref();return child;
}
export async function command(exe,args,cwd,log){
  const {stdout,stderr}=await exec(exe,args,{cwd,windowsHide:true,timeout:180000,maxBuffer:8*1024*1024}).catch(e=>{fs.writeFileSync(log,(e.stdout||'')+'\n'+(e.stderr||''));throw e;});
  fs.writeFileSync(log,stdout+'\n'+stderr);return {exitCode:0,log};
}

