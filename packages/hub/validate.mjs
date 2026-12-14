// One fixed engine command. No shell interpolation or configurable executable.
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {godotExecutable} from './access.mjs';
const root=fs.realpathSync(process.argv[2]);
if(!fs.existsSync(path.join(root,'project.godot')))throw Error('HUB_GODOT_PROJECT_REQUIRED');
const consoleExe=godotExecutable.replace('_win64.exe','_win64_console.exe');
const result=spawnSync(consoleExe,['--headless','--editor','--path',root,'--import','--quit'],{cwd:root,windowsHide:true,timeout:30000,encoding:'utf8'});
process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
if(result.error||result.status!==0||/SCRIPT ERROR:|ERROR:/.test((result.stdout||'')+(result.stderr||'')))throw Error('HUB_GODOT_VALIDATION_FAILED');
