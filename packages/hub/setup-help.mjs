export const setupPreferenceKey='kokora-first-use:v1';
export const deepseekBalanceURL='https://platform.deepseek.com/balance';
export const godotHelp={version:'4.7.2',links:[
 ['下载 Godot（Windows）','https://godotengine.org/download/windows/'],
 ['Godot 官方文档','https://docs.godotengine.org/en/stable/']
],copy:'Windows 安装版随附已验证的 Godot 4.7.2 和 Windows 导出模板，默认自动定位，无需另行下载或配置环境变量。也可在引擎设置中选择同版本本地标准版；不将最新版自动视为兼容，GDScript 工程无需 .NET。'};
export function providerHelp(id){
 if(id==='deepseek')return {copy:'在 DeepSeek 官方平台注册／登录，申请 API Key，查看余额并按需充值；已有可用额度不需要再次充值。实名认证等要求由官方决定。返回此处粘贴 Key，保存后选择模型。',links:[
  ['DeepSeek API 平台','https://platform.deepseek.com/'],['查看余额／按需充值',deepseekBalanceURL],['DeepSeek API 文档','https://api-docs.deepseek.com/']
 ]};
 if(id==='openai')return {copy:'注册／登录 OpenAI API 平台，创建 API Key，按账号资格、模型权限和实际需要配置计费，再返回此处粘贴 Key 并保存模型。ChatGPT 订阅与 OpenAI API 分开计费，KOKORA 不提供免费 OpenAI API 额度。注册、付款和区域可用性由官方决定，不保证所有地区可用。',links:[
  ['OpenAI API 平台','https://platform.openai.com/'],['创建 OpenAI API Key','https://platform.openai.com/api-keys'],['OpenAI API 计费设置','https://platform.openai.com/settings/organization/billing/overview']
 ]};
 return {copy:'使用当前原生运行时实际提供的服务商和模型；凭据与计费要求以该服务商官方说明为准。',links:[]};
}
export const setupPrivacy='KOKORA 工作台免费；AI 模型 API 由用户自行配置，部分服务可能收费。KOKORA 不代办注册、充值或支付，只接收你主动填写的 Key；请勿把 Key 发到 AI 聊天框。';
export function setupState(settings,engine,{hasGame=false,started=false}={}){
 const model=settings?.ai?.model||'',id=model.split('/')[0];
 const aiReady=!!model&&settings.ai.providers.some(p=>p.id===id&&p.configured);
 const engineReady=engine?.status==='AVAILABLE'&&engine.version==='4.7.2';
 return {aiReady,engineReady,complete:aiReady&&engineReady,offer:!!settings&&!(aiReady&&engineReady)&&(started||(!hasGame&&!model))};
}
export function readSetupPreference(storage){try{return JSON.parse(storage.getItem(setupPreferenceKey)||'{}');}catch{return {};}}
export function saveSetupPreference(storage,value){try{storage.setItem(setupPreferenceKey,JSON.stringify(value));return true;}catch{return false;}}
export const deepseekBalanceMessage='DeepSeek API 余额不足，请前往官方平台查看余额或按需充值。已产生的游戏工程修改不会自动撤销，请先检查当前成果。';

// Use existing catalog capability facts for an initial suggestion, never a whitelist.
export function preferredModel(provider,selected=''){
 if(!provider)return '';
 const prefix=provider.id+'/';
 const saved=selected.startsWith(prefix)?selected.slice(prefix.length):'';
 return provider.models.some(m=>m.id===saved)?saved:
   provider.models.find(m=>m.declared?.text&&m.declared?.tool_call)?.id||provider.models[0]?.id||'';
}
