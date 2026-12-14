// Optional separate model for the AI planner, same provider as the executor model only.
// Stored by itself in <state>/planner-model.json ({schema:1,model:"provider/model"}): no credentials, and the executor's model, global config and credential storage are never touched.
// No file (or an empty choice) = follow the executor model, exactly as before.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
export const PLANNER_MODEL_FILE='planner-model.json';
const SHAPE=/^[\w.-]+\/.+$/;
const file=state=>path.join(state,PLANNER_MODEL_FILE);
export function readPlannerModelChoice(state){
 try{const v=JSON.parse(fs.readFileSync(file(state),'utf8'));return v&&v.schema===1&&typeof v.model==='string'&&SHAPE.test(v.model)?v.model:null;}catch{return null;}
}
export function writePlannerModelChoice(state,model){
 if(!model){try{fs.unlinkSync(file(state));}catch(e){if(e.code!=='ENOENT')throw e;}return null;}
 if(typeof model!=='string'||!SHAPE.test(model))throw Error('PLANNER_MODEL_INVALID');
 const temp=file(state)+'.'+crypto.randomUUID()+'.tmp';
 try{fs.mkdirSync(state,{recursive:true});fs.writeFileSync(temp,JSON.stringify({schema:1,model},null,2),{flag:'wx'});fs.renameSync(temp,file(state));}finally{try{fs.unlinkSync(temp);}catch{}}
 return model;
}
export const PLANNER_MODEL_FALLBACK_NOTE='策划师选择的模型当前不可用，这次已改用执行模型。可在设置 → AI 模型里重新选择。';
// Picks the model for one planner call. `catalog` is the native /provider listing, `defaultModel` the executor's "provider/model".
// choice absent -> the executor model (errors exactly as before). choice present -> it, only when it is the executor's provider and exists and its provider is connected; otherwise the executor model plus a note.
export function resolvePlannerModel({choice,catalog,defaultModel,splitModel,requireConfiguredModel}){
 const base=()=>requireConfiguredModel(catalog,splitModel(defaultModel));
 if(!choice)return {model:base(),note:null};
 try{
  const wanted=splitModel(choice),def=splitModel(defaultModel);
  if(wanted.providerID!==def.providerID)throw Error('PLANNER_MODEL_OTHER_PROVIDER');
  return {model:requireConfiguredModel(catalog,wanted),note:null};
 }catch{return {model:base(),note:PLANNER_MODEL_FALLBACK_NOTE};}
}
