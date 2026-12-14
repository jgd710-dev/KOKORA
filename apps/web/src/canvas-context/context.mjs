export function normalizeSelection(selection) {
  return (selection?.nodes || []).map((n) => ({
    type: n.type,
    id: n.id,
    path: n.metadata?.projectPath || n.metadata?.filePath || null,
    mime: n.metadata?.mimeType || null,
    title: n.title || "",
    metadata: structuredClone(n.metadata?.godot ? {godot:n.metadata.godot,...(n.metadata.hierarchyScope?{hierarchyScope:n.metadata.hierarchyScope}:{})} : (n.metadata?.hierarchyState ? {hierarchyScope:{id:n.metadata.hierarchyState.active,profileHash:n.metadata.hierarchyState.profileHash}} : (n.metadata || {}))),
  }));
}
export function attachmentParts(attachments, model) {
  if (attachments.length && !model?.capabilities?.input?.image)
    throw new Error("当前 DeepSeek 模型视觉能力不可用；未切换 Provider");
  return attachments.map((a) => {
    if (
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
        a.dataUrl || "",
      )
    )
      throw new Error("Attachment requires actual image data");
    if (a.dataUrl.length > 10 * 1024 * 1024)
      throw new Error("Attachment too large");
    return {
      type: "file",
      mime: a.type || "image/png",
      filename: a.name || "canvas-image.png",
      url: a.dataUrl,
    };
  });
}
