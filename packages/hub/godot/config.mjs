import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
export const toolkitId = "godot-2d@0.1.0";
export const configFile = process.env.KOKORA_GODOT_CONFIG||new URL("./runtime.local.json", import.meta.url);
export function config() {
  if (!fs.existsSync(configFile)) throw Error("尚未配置 Godot 程序和本地 MCP 路径");
  return JSON.parse(fs.readFileSync(configFile, "utf8"));
}
export const hash = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
export function treeHash(root) {
  const items = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, {withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (e.isSymbolicLink()) throw Error("Connector symlink not allowed");
      const file = path.join(dir,e.name);
      if (e.isDirectory()) walk(file);
      else items.push([path.relative(root,file).replaceAll("\\","/"),hash(file)]);
    }
  };
  walk(root);
  return crypto.createHash("sha256").update(JSON.stringify(items)).digest("hex");
}
export function verifyConfig() {
  const c = config();
  if (treeHash(path.join(c.mcpRoot,"build")) !== c.mcpBuildHash) throw Error("Godot MCP pin changed");
  if (treeHash(c.bridgeSource) !== c.bridgeSourceHash) throw Error("Godot Bridge source pin changed");
  return c;
}
export function installBridge(target) {
  const c = verifyConfig();
  const dest = path.join(target,"addons","godot_mcp_bridge");
  if (fs.existsSync(dest)) throw Error("Existing bridge preserved; explicit review required");
  fs.cpSync(c.bridgeSource,dest,{recursive:true,errorOnExist:true,force:false});
  fs.copyFileSync(path.join(c.mcpRoot,"LICENSE"),path.join(dest,"LICENSE"));
  const server = path.join(dest,"bridge_server.gd");
  let source = fs.readFileSync(server,"utf8").replaceAll("\r\n","\n");
  const marker = '\t\t"connected": true,';
  if (!source.includes(marker)) throw Error("Bridge status patch target missing");
  source = source.replace(marker, marker + '\n\t\t"project_root": ProjectSettings.globalize_path("res://"),\n\t\t"engine_version": Engine.get_version_info().string,\n\t\t"current_scene": EditorInterface.get_edited_scene_root().scene_file_path if EditorInterface.get_edited_scene_root() != null else "",\n\t\t"unsaved_scenes": Array(EditorInterface.get_unsaved_scenes()),');
  fs.writeFileSync(server,source);
  const inspector = path.join(dest,"handlers","inspector_handler.gd");
  source = fs.readFileSync(inspector,"utf8").replaceAll("\r\n","\n");
  const valueMarker = "\tvar old_value = node.get(prop_name)";
  if (!source.includes(valueMarker)) throw Error("Bridge Vector2 patch target missing");
  source = source.replace(valueMarker,valueMarker+'\n\t# Workbench: JSON cannot represent a native Vector2.\n\tif old_value is Vector2 and prop_value is Dictionary and prop_value.has("x") and prop_value.has("y"):\n\t\tprop_value = Vector2(float(prop_value.x), float(prop_value.y))');
  fs.writeFileSync(inspector,source);
  return {path:dest,patch:"status root/current scene/unsaved state; typed Vector2 conversion"};
}
