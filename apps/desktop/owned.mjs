import fs from 'node:fs';
import path from 'node:path';
import nativeProcess from '../../packages/hub/delivery/windows-process.cjs';
export function recordDesktopProcess(pid,exe,args){
 if(!process.env.KOKORA_DESKTOP_OWNER)return;
 const live=nativeProcess.inspectSync(pid);
 if(!live||path.resolve(live.exe).toLowerCase()!==path.resolve(exe).toLowerCase())throw Error('DESKTOP_PROCESS_OWNER_UNKNOWN');
 const token=args[0]==='serve'?'--port '+args[args.indexOf('--port')+1]:args.find(a=>/\.(mjs|js)$/.test(a))||args[0];
 if(!live.commandLine.includes(token))throw Error('DESKTOP_PROCESS_OWNER_UNKNOWN');
 fs.appendFileSync(process.env.KOKORA_DESKTOP_PROCESS_LEDGER,JSON.stringify({owner:process.env.KOKORA_DESKTOP_OWNER,pid,exe:live.exe,startedAt:live.startedAt,token})+'\n');
}
