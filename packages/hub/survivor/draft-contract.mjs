// Survivor-specific design projection; it never executes Godot, AI or Apply.
// Reuses the protected R7 instance edit contract and its scoped ChangeSet records.
import { editLayout } from "../godot/scene-layout-contract.mjs";
export function placementProblem(draft, modules, p) {
  const m = modules.find((m) => m.moduleId === p.moduleId);
  if (!m) return "素材尚未适配当前竞技场";
  const scale = p.scale ?? 1;
  if (
    !Number.isFinite(scale) ||
    (!m.allowScale && scale !== 1) ||
    scale < m.allowedScaleRange[0] ||
    scale > m.allowedScaleRange[1]
  )
    return "此对象不支持该视觉尺寸";
  if ((p.rotation && !m.allowRotate) || (p.mirror && !m.allowMirror))
    return "此对象不支持旋转或翻转";
  if (
    ![p.x, p.y].every(Number.isFinite) ||
    p.x < 0 ||
    p.y < 0 ||
    p.x + m.bounds.width * scale > draft.width ||
    p.y + m.bounds.height * scale > draft.height
  )
    return "对象占位超出竞技场";
  if (
    m.role === "ground-region" &&
    ((p.columns ?? 3) < 1 ||
      (p.columns ?? 3) > 3 ||
      (p.rows ?? 3) < 1 ||
      (p.rows ?? 3) > 3)
  )
    return "地面区域仅支持 1–3 行和列";
  return null;
}
export function validateDraft(draft, modules) {
  if (
    draft.mappingMode !== "SCENE_DRAFT_2D" ||
    draft.sceneRef !== "res://scenes/main.tscn" ||
    draft.width !== 960 ||
    draft.height !== 540 ||
    draft.placements.length > 64
  )
    throw Error("草稿身份或范围不受支持");
  const ids = new Set();
  for (const p of draft.placements) {
    if (!/^p_[a-zA-Z0-9_]{1,48}$/.test(p.placementId) || ids.has(p.placementId))
      throw Error("对象身份重复或无效");
    ids.add(p.placementId);
    const error = placementProblem(draft, modules, p);
    if (error) throw Error(error);
  }
  return draft;
}
const content = (d) => ({ placements: d.placements, changes: d.changes });
export function mutateDraft(source, modules, command, changeId) {
  const d = structuredClone(source),
    before = structuredClone(content(d));
  const operation = command.operation,
    args = command.args || {};
  if (operation === "UNDO" || operation === "REDO") {
    const from = operation === "UNDO" ? d.undo : d.redo,
      to = operation === "UNDO" ? d.redo : d.undo;
    if (!from.length) throw Error("没有可撤销的草稿编辑");
    to.push(before);
    Object.assign(d, from.pop());
    return validateDraft(d, modules);
  }
  if (operation === "APPEARANCE") {
    const p = d.placements.find((p) => p.placementId === args.placementId);
    if (!p) throw Error("草稿目标失效");
    if (Object.keys(args).some((k) => !["placementId", "scale"].includes(k)))
      throw Error("不允许修改玩法或未支持的外观");
    const after = { ...p, scale: args.scale };
    const error = placementProblem(d, modules, after);
    if (error) throw Error(error);
    Object.assign(p, after);
    d.changes.push({
      changeId,
      scopeId: d.coordinateSpaceId,
      projectId: d.projectId,
      sceneRef: d.sceneRef,
      coordinateSpaceId: d.coordinateSpaceId,
      targetId: p.placementId,
      moduleId: p.moduleId,
      operation: "DRAFT_VISUAL_TRANSFORM",
      before: before.placements.find((x) => x.placementId === p.placementId),
      after,
      sourceFingerprint: d.baseEngineFingerprint,
      status: "PENDING",
      gameImpact: "NONE_P4_DESIGN_ONLY",
    });
  } else {
    const allowed = [
      "ADD_INSTANCE",
      "MOVE_INSTANCE",
      "REMOVE_INSTANCE",
      "DUPLICATE_INSTANCE",
    ];
    if (!allowed.includes(operation)) throw Error("此草稿操作未实现");
    if (
      Object.keys(args).some(
        (k) =>
          !["placementId", "moduleId", "x", "y", "newPlacementId"].includes(k),
      )
    )
      throw Error("草稿操作包含未授权字段");
    const base = {
      projectId: d.projectId,
      sceneRef: d.sceneRef,
      coordinateSpaceId: d.coordinateSpaceId,
      mappingMode: "GODOT_2D_LOCAL",
      width: d.width,
      height: d.height,
      grid: d.grid,
      modules,
      sourceFingerprint: d.baseEngineFingerprint,
      placements: d.placements.map(({ placementId, moduleId, x, y }) => ({
        placementId,
        moduleId,
        x,
        y,
      })),
      changes: d.changes,
    };
    const next = editLayout(base, operation, args, changeId);
    d.placements = next.placements.map((p) => ({
      ...p,
      scale:
        d.placements.find((q) => q.placementId === p.placementId)?.scale ??
        (operation === "DUPLICATE_INSTANCE"
          ? d.placements.find((q) => q.placementId === args.placementId)?.scale
          : 1) ??
        1,
    }));
    d.changes = next.changes;
    for (const c of d.changes) c.gameImpact = "NONE_P4_DESIGN_ONLY";
  }
  validateDraft(d, modules);
  d.undo.push(before);
  d.undo = d.undo.slice(-40);
  d.redo = [];
  return d;
}
export function draftContentHashInput(d) {
  return JSON.stringify({
    projectId: d.projectId,
    sceneRef: d.sceneRef,
    baseEngineFingerprint: d.baseEngineFingerprint,
    placements: d.placements,
  });
}
