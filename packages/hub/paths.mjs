// Desktop packaging separates immutable program files from the existing workspace.
// Without desktop environment variables every historical path is unchanged.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const applicationRoot=path.resolve(fileURLToPath(new URL('../',import.meta.url)));
export const workspaceRoot=process.env.KOKORA_WORKSPACE_ROOT?path.resolve(process.env.KOKORA_WORKSPACE_ROOT):applicationRoot;
export const runtimeConfigFile=process.env.KOKORA_RUNTIME_CONFIG||path.join(applicationRoot,'packages/hub/runtime.local.json');
export const godotConfigFile=process.env.KOKORA_GODOT_CONFIG||path.join(applicationRoot,'packages/hub/godot/runtime.local.json');
export const programFile=(legacyRoot,relative)=>path.join(process.env.KOKORA_DESKTOP_OWNER?applicationRoot:legacyRoot,relative);
