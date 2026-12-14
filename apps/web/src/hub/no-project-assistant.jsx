import React from 'react';
import './no-project.css';
// Shown INSTEAD of the native AI panel while the current binding is not a Godot project (first install, welcome session). It is display only: no native session, no MCP, no request, nothing to send.
// The AI stays bound to a project; the native panel mounts exactly as before once a real project is selected. The disabled field carries contenteditable="false" so it inherits the native composer's position and styling.
export const NO_PROJECT_HINT='当前还没有工程，请先新建游戏，之后 AI 就可以为您服务。';
export function NoProjectAssistant(){
  return <div className="hub-native hub-native-empty" aria-label="AI 会话（暂无工程）" data-no-project="">
    <div className="hub-empty-thread" role="status"><strong>任务与会话</strong><p>{NO_PROJECT_HINT}</p></div>
    <div className="hub-empty-composer">
      <textarea contentEditable="false" disabled readOnly rows={1} aria-disabled="true" aria-label="AI 输入框（需要先新建游戏）" placeholder={NO_PROJECT_HINT}/>
      <button type="button" disabled aria-label="发送">发送</button>
    </div>
  </div>;
}
