// Seed public SDK dependencies only. Never read or overwrite provider configuration.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function seedPluginSdk(home,{configBase=process.env.XDG_CONFIG_HOME||path.join(os.homedir(),'.config')}={}){
 const source=path.join(home,'runtime/opencode-plugin-sdk'),manifestFile=path.join(source,'files.json');
 if(!fs.existsSync(manifestFile))throw Error('Offline plugin SDK missing');
 const raw=fs.readFileSync(manifestFile),digest=hash(raw),manifest=JSON.parse(raw),target=path.join(configBase,'opencode'),marker=path.join(target,'.kokora-sdk-owned.json');
 if(!fs.existsSync(marker)&&['package.json','node_modules','package-lock.json'].some(p=>fs.existsSync(path.join(target,p))))return {status:'EXISTING_RUNTIME_PRESERVED'};
 fs.mkdirSync(target,{recursive:true});
 if(fs.lstatSync(target).isSymbolicLink())throw Error('SDK config root link');
 if(fs.existsSync(marker)){if(JSON.parse(fs.readFileSync(marker,'utf8')).digest!==digest)throw Error('SDK ownership differs; existing files preserved');}
 else fs.writeFileSync(marker,JSON.stringify({version:'1.18.32',digest}),{flag:'wx'});
 let count=0;for(const item of manifest.files){
  if(count++%32===0)await new Promise(setImmediate);
  if(!item.path||item.path.startsWith('/')||item.path.includes('\\')||item.path.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe SDK path');
  const from=path.join(source,item.path),to=path.join(target,item.path),bytes=fs.readFileSync(from);if(hash(bytes)!==item.sha256||bytes.length!==item.bytes)throw Error('SDK distribution changed');
  let cursor=target;for(const part of item.path.split('/').slice(0,-1)){cursor=path.join(cursor,part);if(fs.existsSync(cursor)&&fs.lstatSync(cursor).isSymbolicLink())throw Error('SDK target link');}
  if(fs.existsSync(to)){if(fs.lstatSync(to).isSymbolicLink()||hash(fs.readFileSync(to))!==item.sha256)throw Error('SDK target changed; preserved');}
  else {fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,bytes,{flag:'wx'});}
 }
 return {status:'VERIFIED_OFFLINE_SDK',version:'1.18.32',files:manifest.files.length};
}
module.exports={seedPluginSdk};
