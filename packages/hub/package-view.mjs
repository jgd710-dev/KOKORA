import {gameplayView} from './toolkit-gameplay.mjs';
// Read-only enrichment of the existing installation index, never a second index.
import fs from 'node:fs';import path from 'node:path';
const documents=['QUICK_START.md','KNOWN_LIMITATIONS.md','LICENSE.md'];
// Real display name of a Skill: first-level heading, then a frontmatter title, then a frontmatter name that is not merely an ID (contains CJK). null = only the technical ID is known.
export function skillTitle(file){
 try{
  const t=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''),fm=/^---\r?\n([\s\S]*?)\r?\n---/.exec(t),body=fm?t.slice(fm[0].length):t;
  const h=/^#[ \t]+(.+?)[ \t]*$/m.exec(body);if(h&&h[1].length<=60)return h[1];
  if(fm)for(const key of ['title','name']){const m=new RegExp('^'+key+':[ \t]*["\']?(.+?)["\']?[ \t]*$','m').exec(fm[1]);if(m&&/[\u3400-\u9fff]/.test(m[1])&&m[1].length<=60)return m[1];}
 }catch{}
 return null;
}
export function packageView(packages,p){
 const r=packages.record(p.packageId,p.version),m=r.manifest,starter=typeof m.starter==='object'?m.starter.root:m.starter||'.';
 const skills=(m.skills||[]).map(s=>{const ref=s.ref||path.join(starter,'.opencode','skills',s.id,'SKILL.md');const document=fs.existsSync(path.join(r.folder,ref))?ref:null;return {id:s.id,document,title:document?skillTitle(path.join(r.folder,ref)):null};});
 const gameplay=gameplayView(r);
 // New templates may omit the legacy script inventory. Only verified source evidence supplies that display index.
 const describedRefs=m.schemaVersion==='0.2.0'?[...new Set((gameplay.features||[]).filter(f=>f.evidenceVerified).flatMap(f=>f.evidence.filter(e=>e.kind==='source').map(e=>e.ref)))]:[];
 const mechanics=Array.isArray(m.mechanics)?m.mechanics.map(entry=>({id:typeof entry?.id==='string'?entry.id:null,ref:typeof entry?.ref==='string'?entry.ref:null})):describedRefs.map(ref=>({id:ref,ref}));
 return {creation:{framework:false,frameworkReason:(m.schemaVersion==='0.2.0'||p.defaultInitialization==='core')?'默认新建可玩的起始场景；Core为内部基础，不另设模式选择。':'当前安装包没有登记独立基础玩法框架。',demo:!!p.creatable},
  mechanicsCount:mechanics.length,mechanics,gameplay,dependencies:m.dependencies||m.requires?.map(d=>({id:d.packageId,version:d.version}))||[],skills,
  documents:[...documents.filter(f=>fs.existsSync(path.join(r.folder,f))),...JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8')).files.map(f=>f.path).filter(ref=>ref.startsWith(starter+'/Docs/')&&ref.endsWith('.md'))],
  assetDependencyStatus:m.requires?.length?'创建时校验并装配已安装的精确版本依赖；缺失时明确失败，不静默安装。':'素材随工具包提供；清单未登记独立依赖素材包。'};
}
export async function packageDocument(packages,{packageKey,document}){
 const p=(await packages.list({packageKey})).find(p=>p.key===packageKey);if(!p)throw Error('HUB_TOOLKIT_REQUIRED');
 const view=packageView(packages,p),allowed=[...view.documents,...view.skills.map(s=>s.document).filter(Boolean)];
 if(!allowed.includes(document))throw Error('HUB_DOCUMENT_NOT_REGISTERED');
 const r=packages.record(p.packageId,p.version),file=path.resolve(r.folder,document),rel=path.relative(r.folder,fs.realpathSync(file));
 if(rel.startsWith('..')||path.isAbsolute(rel)||fs.statSync(file).size>128000)throw Error('HUB_DOCUMENT_NOT_REGISTERED');
 return {title:path.basename(document)==='SKILL.md'?path.basename(path.dirname(document)):document,text:fs.readFileSync(file,'utf8')};
}
