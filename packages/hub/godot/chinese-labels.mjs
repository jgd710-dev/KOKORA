export function gameLabel(value=''){
  const exact={'R5 World':'世界地图','工程连接':'项目','Door':'门 / 出口','Enemy Spawn':'敌人出生点','Player Spawn':'玩家出生点','HUD':'状态界面','Room A1 HUD 引用':'房间 A1 状态界面引用'};
  return exact[value]||value.replace(/^Area\s+/,'区域 ').replace(/^Room\s+/,'房间 ');
}
