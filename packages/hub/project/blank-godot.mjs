import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
export function blankGodotRequest(body){return body.creatorModel==='godot-blank'&&body.initialization==='blank'&&!body.packageKey;}
const blankMainFiles={
  'main.tscn':'[gd_scene load_steps=2 format=3]\n[ext_resource type="Script" path="res://main.gd" id="1"]\n[node name="Main" type="Node2D"]\nscript = ExtResource("1")\n',
  'main.gd':'extends Node2D\n\nfunc _ready() -> void:\n\tprint("KOKORA_BLANK_READY")\n',
};
export function isInitialBlankMain(folder,ref){
 if(ref!=='res://main.tscn')return false;
 return Object.entries(blankMainFiles).every(([name,text])=>{const file=path.resolve(folder,name);try{return fs.realpathSync(file).toLowerCase()===file.toLowerCase()&&fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')===text;}catch{return false;}});
}
export function writeBlankGodot(folder,{name,projectId}){
 const files={
  'project.godot':`config_version=5\n[application]\nconfig/name=${JSON.stringify(name)}\nrun/main_scene="res://main.tscn"\n[display]\nwindow/size/viewport_width=1200\nwindow/size/viewport_height=800\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n`,
  ...blankMainFiles,
 };
 fs.mkdirSync(folder);for(const [ref,bytes]of Object.entries(files))fs.writeFileSync(path.join(folder,ref),bytes,{flag:'wx'});
 return {kind:'BLANK_GODOT',schema:'kokora.godot-blank/1',projectId,files:Object.keys(files),hashes:Object.fromEntries(Object.entries(files).map(([ref,bytes])=>[ref,hash(bytes)]))};
}
export function blankGodotMatches(folder,source){return source.kind==='BLANK_GODOT'&&source.files.every(ref=>['project.godot','main.tscn','main.gd'].includes(ref)&&fs.existsSync(path.join(folder,ref))&&hash(fs.readFileSync(path.join(folder,ref)))===source.hashes[ref]);}
