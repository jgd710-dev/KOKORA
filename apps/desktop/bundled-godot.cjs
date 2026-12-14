const fs=require('node:fs'),path=require('node:path');
function withBundledGodot(settings,home){
 if(settings.godot)return settings;
 const executable=path.join(home,'runtime/godot/Godot_v4.7.2-stable_win64.exe');
 return fs.existsSync(executable)?{...settings,godot:executable}:settings;
}
module.exports={withBundledGodot};
