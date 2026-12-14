// The task text behind "自定义用途" (docs/DESIGN-ASSET-PURPOSE-REGISTRY.md). Pure and free of Node modules: the page and the tests both use it.
// The user's purpose is carried verbatim and wins; the rest is the contract the Hub checks afterwards (the scene, its two metadata lines, a real run). Nothing here limits what the AI may build.
export const CUSTOM_DIR='Custom';
// assets: [{name,key,ref?}] - key is the tray identity of the card; purpose: the user's own words.
export function purposeTaskText({assets,purpose}={}){
  const list=(assets||[]).filter(a=>a&&a.key).slice(0,6),text=String(purpose||'').trim();
  if(!list.length||!text)return '';
  const rows=list.map((a,i)=>(i+1)+'. 素材「'+(a.name||a.key)+'」'+(a.ref?'（'+a.ref+'）':'')+'\n   标记：metadata/kokora_purpose_key = "'+a.key+'"');
  return ['我想把下面的素材做成可重复放置的“自定义积木”。',
    '',
    '素材：',
    ...rows,
    '',
    '✎ 用途（以我写的为准）：'+text,
    '',
    '要求：',
    '- 为每个素材在 res://'+CUSTOM_DIR+'/ 下写一个预制场景（.tscn）：外观、碰撞和行为都放在这个场景里，之后每次放置的就是它。种类和写法不限，现有机制可以复用，也可以自己写代码。',
    '- 场景根节点写两行元数据：上面给出的 metadata/kokora_purpose_key，以及 metadata/kokora_about = "一句话说明这个积木做什么"（不超过 60 字，不含引号和反斜杠）。',
    '- 做完后用 hub_godot_check 运行这个场景（或主场景），并让场景或检查脚本打印明确的通过或失败行；运行必须在你最后一次修改该场景之后。',
    '- 不要自己写 .kokora 里的任何文件；是否登记由 Hub 根据场景文件和运行记录判断。验证没通过就如实说明缺什么。',
    '- 不要改动场景里已放置的对象，除非我另有说明。'].join('\n');
}
