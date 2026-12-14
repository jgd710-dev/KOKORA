import fs from 'node:fs';import crypto from 'node:crypto';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
export const semanticScript=()=>fs.readFileSync(new URL('./semantic-layer.gd',import.meta.url),'utf8');
const ext='[ext_resource type="Script" path="res://kokora-semantic-layer.gd" id="kokora_semantic"]';
const child='\n[node name="KokoraSemanticVisuals" type="Node" parent="."]\nscript = ExtResource("kokora_semantic")\n';
export function semanticScene(text){if(text.includes('id="kokora_semantic"'))return text;return text.replace(/load_steps=(\d+)/,(_,n)=>'load_steps='+(Number(n)+1)).replace(/(\[node name=)/,ext+'\n$1')+child;}
export function originalScene(text){if(!text.endsWith(child)||!text.includes(ext+'\n'))return null;return text.slice(0,-child.length).replace(ext+'\n','').replace(/load_steps=(\d+)/,(_,n)=>'load_steps='+(Number(n)-1));}
export function originalSceneHash(file){const text=originalScene(fs.readFileSync(file,'utf8'));return text===null?null:hash(text);}
export const semanticScriptHash=()=>hash(semanticScript());
// Exact verified STEP4 predecessor remains readable; the explicit Apply writes the current version.
export const semanticScriptMatches=file=>['43b9654c428190b58088fd8f733efa0ebd34355495c4df60b9dfe94b4e0b094b','97d89cdbcfeacc8cc19e4bf2607622c42980f3bc405966048c1a9c1aeeebdde2',semanticScriptHash()].includes(hash(fs.readFileSync(file)));
