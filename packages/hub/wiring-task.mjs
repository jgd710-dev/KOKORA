// P4a: the task text behind "让 AI 接线". Pure. The user can edit every "用途说明" line before sending; what the user writes wins over the hint.
export const HINT_LABEL={hazard:'陷阱 / 危险物',interactable:'可交互物件',spring:'弹簧',checkpoint:'检查点',exit:'出口',platform:'平台',breakable:'可破坏物',collectible:'收集物',collision:'带碰撞的地形'};
const hintText=h=>HINT_LABEL[h]?HINT_LABEL[h]+'（'+h+'）':(h||'未标注');
// items: [{name,position:[x,y],asset,hint,scene?}]
export function wiringTaskText(items,{scene}={}){
  const list=(items||[]).slice(0,60);
  if(!list.length)return '';
  const rows=list.map((it,i)=>{
    const pos=Array.isArray(it.position)?it.position.map(n=>Math.round(Number(n)*10)/10).join(', '):'未知';
    return (i+1)+'. 节点 '+it.name+'（素材 '+(it.asset||'未记录')+'，位置 '+pos+'，提示类型：'+hintText(it.hint)+'）\n   ✎ 用途说明：这个物件看起来像'+(HINT_LABEL[it.hint]||it.hint||'某种物件')+'，请接线。';
  });
  return ['本关'+(scene?'（'+scene+'）':'')+'有 '+list.length+' 个物件刚从建造栏放置，目前只有外观，还没有机制。请按下面的说明为它们接线。',
    '',
    '物件清单（带 ✎ 的“用途说明”可以直接改写；以我写的用途为准，提示类型只是根据素材名的猜测，不是限制）：',
    ...rows,
    '',
    '要求：',
    '- 优先复用本工具包已有的机制（mechanism.gd 及相关脚本）为物件接线，不要无故重写机制代码。这是偏好，不是限制：现有机制满足不了我想要的效果时，你可以自行编写必要的代码。',
    '- 接线完成后，先对照我写的用途运行验证，确认效果后，再把该节点的 kokora_wiring 元数据从 pending 改为 done；不要仅凭自己的判断清除标记。',
    '- 除非我另有说明，不要移动这些物件的位置。'].join('\n');
}
