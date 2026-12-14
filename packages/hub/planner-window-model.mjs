import {withExecutionEfficiency} from './execution-efficiency.mjs';
// Display rules of the planner window, kept apart from the component so they can be tested without a browser.
export const STATUS_TEXT={not_started:'未开始',filled:'已填入',sent:'已发送',finished_success:'执行结束·成功',finished_failure:'执行结束·失败',accepted:'已验收'};
const CONTEXT_STATUS={included:['已带上','ok'],empty:['已读取，没有内容','ok'],baseline:['首次读取，无法对比变化','ok'],skipped:['没有带上','warn'],unavailable:['读取失败','warn'],'not-connected':['尚未接入','muted']};
// One line per context entry. skipped / unavailable / not-connected / truncated must be visible words, never only a colour.
export function contextLine(item){
  if(item.id==='images'&&item.status==='empty')return {text:'图片 · 本轮没有附图',tone:'muted'};
  const [word,tone]=CONTEXT_STATUS[item.status]||[String(item.status),'warn'];
  const parts=[item.label,word];
  if(Number.isFinite(item.count)&&['included','baseline'].includes(item.status))parts[1]+=`（${item.count}）`;
  if(item.truncated)parts.push('已截断，只带了一部分');
  if(item.note)parts.push(item.note);
  return {text:parts.join(' · '),tone:item.truncated&&tone==='ok'?'warn':tone};
}
export function contextSummary(items=[]){
  const ok=items.filter(i=>['included','baseline'].includes(i.status)).map(i=>i.label+(Number.isFinite(i.count)?' '+i.count:'')+(i.truncated?'（截断）':''));
  const missing=items.filter(i=>['skipped','unavailable','not-connected'].includes(i.status));
  return '已带上：'+(ok.join(' · ')||'无')+(missing.length?'　｜　未带上：'+missing.map(i=>i.label+({skipped:'（跳过）',unavailable:'（读取失败）','not-connected':'（未接入）'}[i.status])).join('、'):'');
}
const ERRORS={PLANNER_BUSY:'策划师正在回复上一条消息，请稍候。',PLANNER_TIMEOUT:'策划师回复超时，没有保存这条对话。可以重试。',PLANNER_CANCELLED:'已取消，这条消息没有保存。',PLANNER_INVALID_INPUT:'消息为空或超过长度限制。',MODEL_NOT_CONFIGURED:'还没有配置 AI 模型。请先在 AI 模型设置中选择并保存。',MODEL_NOT_FOUND:'所选模型已不可用，请在 AI 模型设置中重新选择。',AUTH_NOT_CONFIGURED:'所选模型服务商尚未配置凭据，未发送请求。',RUNTIME_OFFLINE:'AI 服务暂未就绪，请稍后重试。',PLANNER_EMPTY_RESPONSE:'策划师没有返回内容，可以重试。',PLANNER_DRAFT_NOT_FOUND:'这份草稿已经不存在，请刷新。',PLANNER_IMAGE_NOT_SUPPORTED:'当前模型不支持图片输入，这条消息没有发送。文字和图片都保留着：可以移除图片后重试，或在 AI 模型设置里换一个支持图片的模型。',PLANNER_IMAGE_TOO_LARGE:'有图片超过大小上限（10MB），这条消息没有发送。',PLANNER_IMAGE_INVALID:'有图片不是有效的 PNG、JPG 或 WebP，这条消息没有发送。',PLANNER_IMAGE_TOO_MANY:'每条消息最多 4 张图片。',PLANNER_ATTACHMENTS_FULL:'暂存的图片太多，请先发送或移除一些。',PLANNER_STATUS_TRANSITION_DENIED:'这一步现在不能执行这个操作。',PLANNER_USER_CONFIRMATION_REQUIRED:'需要你明确确认。',HUB_PROJECT_IDENTITY_MISMATCH:'工程已变化，请重新打开策划师窗口。'};
export const errorText=e=>ERRORS[e?.code||e?.message]||ERRORS[e?.message]||(e?.message?String(e.message).slice(0,200):'操作未完成。');
const RECEIPT={COMPOSER_NOT_EMPTY:'执行输入框里已有内容。',MAIN_WINDOW_NO_RECEIPT:'主窗口没有确认写入，步骤状态没有改变。请回到主窗口确认它仍在运行后重试。',MAIN_WINDOW_UNAVAILABLE:'主窗口不可用，没有写入执行输入框。',PROJECT_MISMATCH:'主窗口当前打开的是另一个工程，没有写入。请先切换到这个工程。',COMPOSER_UNAVAILABLE:'执行输入框还没有就绪（AI 服务准备中），没有写入。',COMPOSER_NOT_UPDATED:'写入后输入框没有显示新内容，步骤状态没有改变。',FILL_FAILED:'写入执行输入框失败，步骤状态没有改变。',FILL_TEXT_INVALID:'这一步的指令为空或过长，无法填入。'};
export const receiptText=r=>RECEIPT[r?.code]||'写入未完成，步骤状态没有改变。';
export function stepActions(t){
  const a=[];
  if(['not_started','finished_success','finished_failure'].includes(t.status))a.push('fill');
  if(t.status==='filled'){a.push('refill');a.push('link');}
  if(t.status==='sent'&&!t.link)a.push('link');
  if(t.status==='finished_success')a.push('accept');
  if(t.status==='accepted')a.push('reopen');
  return a;
}
export const turnLabel=t=>`${t.createdAt?new Date(t.createdAt).toLocaleString('zh-CN',{hour12:false}):'—'} · ${t.status==='running'?'执行中':t.label||t.status} · ${t.request}`;
// The order that matters: the step becomes "filled" only after the main window has confirmed the text is in the execution input box.
export async function fillThroughMain({desktop,projectId,task,mode='if-empty',markFilled}){
  if(!desktop?.fill)return {state:'failed',message:'当前环境没有执行输入框通道，无法填入。'};
  let receipt;
  try{receipt=await desktop.fill({projectId,text:withExecutionEfficiency(task.instruction),mode});}catch{return {state:'failed',message:receiptText({code:'MAIN_WINDOW_UNAVAILABLE'})};}
  if(receipt?.ok===true){await markFilled();return {state:'filled',receipt};}
  if(receipt?.code==='COMPOSER_NOT_EMPTY')return {state:'ask-replace',receipt};
  return {state:'failed',receipt,message:receiptText(receipt)};
}

// Images: same rules as the execution input box (png / jpeg / webp, data URL up to 10 MiB, here at most 4 per message).
export const IMAGE_LIMITS={max:4,types:['image/png','image/jpeg','image/webp'],dataUrlMax:10*1024*1024};
export function checkImageFile(file,already){
  if(!IMAGE_LIMITS.types.includes(file?.type))return 'PLANNER_IMAGE_INVALID';
  if(already>=IMAGE_LIMITS.max)return 'PLANNER_IMAGE_TOO_MANY';
  if(Math.ceil(file.size/3)*4+('data:'+file.type+';base64,').length>IMAGE_LIMITS.dataUrlMax)return 'PLANNER_IMAGE_TOO_LARGE';
  return null;
}
// Copies text for the "copy" button; never touches step status. Falls back to a hidden textarea when the async clipboard is refused.
export async function copyText(text,env=globalThis){
  try{await env.navigator.clipboard.writeText(text);return true;}catch{}
  try{
    const area=env.document.createElement('textarea');area.value=text;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';
    env.document.body.appendChild(area);area.select();const ok=env.document.execCommand('copy');area.remove();return !!ok;
  }catch{return false;}
}
