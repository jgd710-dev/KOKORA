// Read-only presentation of an already verified package; no release approval.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {runtimeSources} from '../hub/delivery/contract.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
export function verifiedPreview(root,folder,manifest){
  try{
    const free=manifest.packageVersion==='0.1.0-candidate.3';
    const dir=free?path.join(folder,'thumbnails'):path.join(root,'work/release-closure-r1'),proof=read(path.join(dir,free?'windows-proof.json':'package-preview.json'));
    if(proof.packageId!==manifest.packageId||proof.packageVersion!==manifest.packageVersion||
       proof.manifestSha256!==hash(fs.readFileSync(path.join(folder,'manifest.json')))||
       proof.engineFingerprint!==hash(JSON.stringify(runtimeSources(path.join(folder,manifest.starter))))||
       proof.scene!=='res://scenes/main.tscn'||!proof.captureTime||proof.source!=='WINDOWS_EXPORTED_GAME')return null;
    const file=path.join(dir,free?'free-starter-windows.png':'package-preview.png');
    if(hash(fs.readFileSync(file))!==proof.imageSha256)return null;
    return {file,proof};
  }catch{return null;}
}
export function contentFacts(root,folder,m){
  const integrity=read(path.join(folder,'integrity.json')),assets=read(path.join(folder,'provenance/assets.json'));
  const screenshot=verifiedPreview(root,folder,m);
  const free=m.packageVersion==='0.1.0-candidate.3';
  return {
    bytes:integrity.files.reduce((n,f)=>n+fs.statSync(path.join(folder,f.path)).size,0),
    files:integrity.files.length,
    aiCandidateFiles:assets.length,
    visuals:free?'玩家、普通/快速/坦克敌人与Boss使用获批静态角色；四武器、XP与竞技场保留现有素材。无完整角色动画承诺。':'玩家、三类普通敌人和Boss使用Kenney占位素材；AI静态图仅为本地候选。没有角色动作帧集，不提供Idle/Walk/Attack动画资产承诺。',
    release:free?'免费体验工具包；自有内容采用KOKORA FREE TOOLKIT LICENSE，第三方保留原许可。允许制作并商业发行自己的游戏。不是收费完整版或KOKORA Public Beta。':'最终美术审批、AI素材工具包再分发依据、自有源码/Skill/程序音效发行许可待确认；不可作为正式可售包。',
    audio:free?'4项CC0来源音频与4项KOKORA自有程序音效；人工逐项试听未执行。':'4项CC0来源音频与4项程序生成占位音效；人工听感验收未执行，程序音效发行许可待确认。',
    aiExample:'在竞技场魔法画布中：“添加一块地面装饰，不修改玩法。”AI生成预览，采纳为草稿后，由你明确应用到游戏。',
    windows:free?'Windows独立EXE＋PCK；游戏无需Key或工作台。实际玩法验收见随包QA，启动不等于完整玩法通过。':'支持Windows独立EXE＋PCK导出；构建、独立启动、完整玩法验收分别记录。当前P6构建Win已验，Loss与Loss后重开未验证。',
    previewLabel:screenshot?'当前候选原版 · Windows独立游戏实拍':'工具包示例图 · 捕获版本待核实',
    previewEvidence:screenshot?.proof??null,
  };
}
