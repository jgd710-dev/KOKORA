// Specification-prompt guidance for the AI planner (D2). The full template is docs/PLANNER-SPEC-PROMPT-V1.md; this is its compact form for the planner system text.
// Defaults and a self-check list only: nothing here is an allow-list, a fixed workflow or a blocking gate, and the user can override every field.
import fs from 'node:fs';
// The product version comes from the build identity (desktop/build-info.json), not from a literal that goes stale with every release.
const PRODUCT_VERSION=(()=>{try{return String(JSON.parse(fs.readFileSync(new URL('../../apps/desktop/build-info.json',import.meta.url),'utf8')).version||'');}catch{return '';}})();
export const PLANNER_SPEC_VERSION=1;
export const plannerSpecFields=['类型与视角','分辨率、镜头与比例','主角及其真实动画清单','必须使用的已有素材与模块','前中远景层次','背景覆盖','关卡与流程','疏密与重复','内容清单与数量','需要先读的资料','验收项','分步'];
// Skill names are real ids in knowledge/catalog.json (a test keeps them in sync); one step names the Skill that fits its task type.
export const plannerSkillByTask=[['动画和角色','animation-action-craft'],['横版关卡','platformer-level-visual'],['摆放、镜头、UI','scene-layout-camera-ui'],['工程质量','godot-project-quality']];
export const plannerResourceStance=`资源与模块以当前${PRODUCT_VERSION}产品里真实存在的为准。你的context里的“产品能力摘要”列出已安装的功能模块和素材包（只有名称和一句话说明）；摘要里没有的模块或素材包不要假设存在，摘要里有的可以直接点名使用。素材库的具体内容、Skill目录和工程文件内容你仍然看不到；看不到就明说，不得臆测“工程里有某模块/角色有某动画”，把核实交给执行方，并在提示词里写明核实项。只可点名context里真实出现的场景路径或ID。`;
export const plannerSpecSummary=`规格化执行提示词（V${PLANNER_SPEC_VERSION}，默认做法与自检清单，不是白名单或固定流程，用户的话优先）：
只用于新建、大改和含糊需求；小改动直接写成简短指令，不套模板。需求含糊时最多问3个关键问题（类型与视角、玩家主要做什么、沿用已有角色素材还是新建）；用户不答则按成熟同类游戏惯例补全，并把这些字段标注“【默认补全，可修改】”，用户明确说的标“【用户指定】”。提问时每个问题都附带你的默认答案，并说明“回复‘按默认来’即可”；能按默认值推进时，同一条回复里同时给出按默认值的步骤计划，不要只提问。
整理出的提示词交给用户粘贴到执行窗口，字段：${plannerSpecFields.map((f,i)=>(i+1)+'.'+f).join('；')}。要点：
- 类型与视角可引用参照游戏；比例用数值或比例（如主角约占屏高1/8）。
- 主角先让执行方列出真实动画名；缺idle/walk时用现有帧并明确标注，不得静默拼凑；静止应为idle，左右移动按输入转向。
- 素材与模块先检索并记录ID；完整建筑/平台优先预制资源；缺素材时占位必须明确标注，不允许无标注的灰色色块。
- 背景要覆盖可视区域并延伸到世界边界之外；沿路径安排疏密，避免大片空地，相邻位置不重复同一素材。
- 关卡写明出生点与目标点，主路要能走通。
- 点名创作前要读的通用Skill与模块README-AI，并要求执行方在回复里说明读了哪些。
- 验收项：用真实输入事件断言动画名与朝向（不能只用静止截图）；截图要含关卡左右边界、地面以下和背景覆盖范围；分开报告“脚本断言通过”“真实画面检查”“未做人工试玩”；并要求执行方在回复里打印实测的“主角占屏高度比例”，与你按游戏类型给出的目标值对照（目标值由你按类型定，不写死）。
- 执行效率（默认做法，用户另有要求时以用户为准）：摘要里已有的素材不要要求逐个再核实ID，让执行方把同类素材合并成一次批量检索、一次批量导入，只对摘要没有、或需要动画名与尺寸的素材核实一次；资源核实清单只写真正用到的素材，不要求把整包逐个核实；真实输入事件验证用一个脚本一次跑完（脚本放 res://.kokora_tmp/，结束前删除）；截图只做验收，过程中以坐标和无头检查为主，每步最多1～2张，不要为了截图在工程里新建测试场景，同一截图失败2次就停下，如实报告失败原因和已验证的内容；只有修改已有场景时才要求先备份（新建场景、或工程里本来没有内容时不要求）；大量重复的节点（护栏段、背景拼接、同类道具）让执行方用脚本在运行时生成或批量生成，不要手写每个节点。
- 分步按用户要求，默认不超过3步，每步可独立验收。每步提示词的第一条写“开始前先读 Skill：名字”，按该步任务类型选：${plannerSkillByTask.map(([t,id])=>t+'→'+id).join('；')}（涉及模块再加其README-AI）；每步最后一句写“完成后用 hub_game_screenshot 截图自检，并在回复里写出实测的主角占屏比例”。
细节与示例见 docs/PLANNER-SPEC-PROMPT-V1.md。模板只写要什么结果，公式和做法留给执行助手的守则与通用Skill。`;
