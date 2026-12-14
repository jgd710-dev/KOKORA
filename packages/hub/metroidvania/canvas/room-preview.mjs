import fs from 'node:fs';import path from 'node:path';import {hash} from '../../godot/config.mjs';
// Ephemeral runtime snapshot, never a registered Project or Creator content owner.
export function roomPreviewSnapshot(root,p,version,roomId,playId){
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(playId))throw Error('试玩快照身份无效');
 const source=JSON.parse(fs.readFileSync(path.join(p.rootPath,'content.json'))),room=source.rooms[roomId],entry=room?.checkpoints.find(k=>room.entrances[k]);if(!room||!entry)throw Error('当前房间没有合法试玩起点');
 const folder=path.join(root,'work/room-previews',playId);if(fs.existsSync(folder))throw Error('试玩快照身份已存在');fs.mkdirSync(folder,{recursive:true});
 for(const [rel,pin]of Object.entries(version.sources)){if(rel.includes('..')||rel.includes('\\')||rel.includes(':')||path.isAbsolute(rel))throw Error('试玩资源路径无效');const f=path.join(p.rootPath,rel);if(hash(f)!==pin||fs.realpathSync(f).toLowerCase()!==f.toLowerCase())throw Error('试玩源文件已变化');const target=path.join(folder,rel);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(f,target,fs.constants.COPYFILE_EXCL);if(hash(target)!==pin)throw Error('试玩快照校验失败');}
 const clone=structuredClone(source);clone.start={room_id:roomId,entrance_id:entry};fs.writeFileSync(path.join(folder,'content.json'),JSON.stringify(clone,null,2));
 // Semantic presentation reads these verified raw files through Image/FileAccess.
 // Metadata-only audio must not make the disposable Room preview import gameplay.
 if(fs.existsSync(path.join(folder,'semantic-assets')))fs.writeFileSync(path.join(folder,'semantic-assets/.gdignore'),'');
 const file=path.join(folder,'project.godot'),text=fs.readFileSync(file,'utf8');if(!text.includes('config/custom_user_dir_name='))throw Error('试玩存档隔离配置缺失');fs.writeFileSync(file,text.replace(/config\/custom_user_dir_name="[^"]*"/,'config/custom_user_dir_name="KOKORA_RoomPreview_'+playId+'"'));
 return folder;
}
