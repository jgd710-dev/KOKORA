import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { atomicJson, readJson } from "../../settings/ownership.mjs";
import { packageHome } from "../../registry/service.mjs";
import {
  survivorFacts,
  projectFile,
  hash,
  digest,
  sceneRef,
  packageKey,
} from "./catalog.mjs";
import {
  mutateDraft,
  draftContentHashInput,
  validateDraft,
} from "./draft-contract.mjs";
import {basicRevision} from "./revisions.mjs";
const packageId = "kokora.survivor.classic.basic",
  version = "0.1.0-candidate.2";
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
export function createSurvivor({ root, bindings, write = atomicJson }) {
  const packageDir = path.join(packageHome(root), packageId, version);
  function p(id) {
    const p = bindings.get(id);
    if (!p || (p.status && p.status !== "ACTIVE"))
      throw Error("当前项目不可编辑");
    return p;
  }
  const facts = (id) => survivorFacts(p(id), path.join(packageHome(root),packageId,basicRevision(p(id))?.version||version));
  function file(id, create = false) {
    const project = p(id),
      base = fs.realpathSync(project.rootPath),
      dir = path.join(base, ".kokora");
    if (create && !fs.existsSync(dir)) fs.mkdirSync(dir);
    if (fs.existsSync(dir) && fs.realpathSync(dir) !== dir)
      throw Error("草稿目录不是当前项目受控元数据");
    const target = path.join(dir, "arena-draft.json");
    if (fs.existsSync(target) && fs.realpathSync(target) !== target)
      throw Error("草稿文件身份无效");
    return target;
  }
  function load(id) {
    const f = file(id);
    if (!fs.existsSync(f)) return null;
    const s = readJson(f);
    if (
      s.schema !== "kokora.survivor-draft/1" ||
      s.projectId !== id ||
      s.canvasId !== p(id).canvasId ||
      s.coordinateSpaceId !== "draft_" + digest(id + sceneRef).slice(0, 24) ||
      s.sceneIdentity?.projectId !== id ||
      s.sceneIdentity?.containingSceneRef !== sceneRef ||
      s.sceneIdentity?.nodePath !== "Arena"
    )
      throw Error("草稿身份与当前项目不一致");
    return s;
  }
  function checked(id) {
    const f = facts(id),
      s = load(id);
    if (!s) throw Error("请从项目总览打开游戏画布");
    validateDraft(s, f.modules);
    return {
      facts: f,
      draft: s,
      conflict: s.baseEngineFingerprint !== f.baseFingerprint,
    };
  }
  function stamp(d) {
    d.previewFingerprint = digest(draftContentHashInput(d));
    return d;
  }
  function initial(id, f) {
    return stamp({
      schema: "kokora.survivor-draft/1",
      projectId: id,
      canvasId: p(id).canvasId,
      toolkit: f.toolkit,
      sceneRef,
      sceneIdentity: {
        projectId: id,
        containingSceneRef: sceneRef,
        nodePath: "Arena",
        sourceHash: f.sceneHash,
      },
      coordinateSpaceId: "draft_" + digest(id + sceneRef).slice(0, 24),
      mappingMode: "SCENE_DRAFT_2D",
      engineMapping: "GODOT_2D_LOCAL_REQUIRES_EXPLICIT_P5_APPLY",
      baseEngineFingerprint: f.baseFingerprint,
      baseSourceFiles: f.sourceFiles,
      width: f.width,
      height: f.height,
      grid: f.grid,
      placements: [],
      changes: [],
      undo: [],
      redo: [],
      revision: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      updatedBy: "manual-user",
      view: {
        surface: "overview",
        snap: true,
        showGrid: true,
        selection: [],
        viewport: { x: 330, y: 120, k: 0.8 },
      },
      previewKind: "TOOLKIT_EXAMPLE",
    });
  }
  function persist(id, s) {
    write(file(id, true), s);
    const actual = load(id);
    if (
      actual.revision !== s.revision ||
      actual.previewFingerprint !== s.previewFingerprint
    )
      throw Error("草稿落盘核对失败");
    return actual;
  }
  return {
    // Trusted Toolkit transitions share the same Draft owner and atomic acknowledgement.
    // This callback is never accepted from an HTTP payload.
    transition(id, revision, change) {
      const current=load(id);
      if(!current||current.revision!==revision)throw Error('草稿版本已变化，请刷新后继续');
      const next=change(structuredClone(current));
      if(next.projectId!==current.projectId||next.canvasId!==current.canvasId||next.coordinateSpaceId!==current.coordinateSpaceId||next.sceneRef!==current.sceneRef)throw Error('草稿转换不能更改工程身份');
      validateDraft(next,facts(id).modules);
      next.revision=current.revision+1;next.updatedAt=new Date().toISOString();stamp(next);
      return persist(id,next);
    },
    info(id) {
      const s = load(id);
      return { activated: !!s, projectId: id };
    },
    overview(id) {
      const f = facts(id),
        s = load(id);
      return {
        facts: f,
        draft: s,
        conflict: !!s && s.baseEngineFingerprint !== f.baseFingerprint,
      };
    },
    activate(id) {
      const f = facts(id),
        s = load(id);
      return {
        facts: f,
        draft: s || persist(id, initial(id, f)),
        conflict: !!s && s.baseEngineFingerprint !== f.baseFingerprint,
        saved: true,
      };
    },
    state(id) {
      return checked(id);
    },
    save(id, body) {
      const { facts: f, draft: d, conflict } = checked(id);
      if(['checking','write_dispatched','independent_reread'].includes(d.application?.phase))throw Error('当前正在应用，请等待真实结果后再编辑草稿');
      if (conflict) throw Error("场景发生外部修改，草稿未覆盖游戏；请核对来源");
      if (body.revision !== d.revision)
        throw Error("草稿已在其他窗口更新，请刷新后继续");
      if (
        Object.keys(body).some(
          (k) => !["revision", "command", "view"].includes(k),
        )
      )
        throw Error("草稿请求包含未授权字段");
      let next = d;
      if (body.command) {
        if (
          Object.keys(body.command).some(
            (k) => !["operation", "args"].includes(k),
          )
        )
          throw Error("草稿命令无效");
        if(body.command.operation==='LOCK'){
          const args=body.command.args;
          if(!args||Object.keys(args).some(k=>!['placementId','locked'].includes(k))||typeof args.locked!=='boolean'||!d.placements.some(p=>p.placementId===args.placementId))throw Error('锁定对象无效');
          next=structuredClone(d);next.lockedPlacementIds=[...new Set([...(d.lockedPlacementIds||[]).filter(id=>id!==args.placementId),...(args.locked?[args.placementId]:[])])];
        }else{
          if((d.lockedPlacementIds||[]).includes(body.command.args?.placementId))throw Error('对象已锁定，请先解锁');
          next = mutateDraft(d, f.modules, body.command, crypto.randomUUID());
        }
        next.previewKind = "DRAFT_UNAPPLIED";
      }
      if (body.view) {
        const v = body.view;
        if (
          Object.keys(v).some(
            (k) =>
              ![
                "surface",
                "selection",
                "viewport",
                "snap",
                "showGrid",
              ].includes(k),
          ) ||
          !["overview", "magic"].includes(v.surface) ||
          !Array.isArray(v.selection) ||
          v.selection.length > 64 ||
          v.selection.some((x) => typeof x !== "string" || x.length > 70) ||
          ![v.viewport?.x, v.viewport?.y, v.viewport?.k].every(
            Number.isFinite,
          ) ||
          v.viewport.k <= 0 ||
          v.viewport.k > 10 ||
          typeof v.snap !== "boolean" ||
          typeof v.showGrid !== "boolean"
        )
          throw Error("草稿视口无效");
        next.view = structuredClone(v);
      }
      // Free Starter review opens/resizes the existing Drawer. Persisting that
      // viewport must not expire a plan when no design command was submitted.
      // Real edits/locks still advance the revision; historical .2 is unchanged.
      if (body.command || f.toolkit !== 'kokora.survivor.classic.basic@0.1.0-candidate.3') next.revision++;
      next.updatedAt = new Date().toISOString();
      stamp(next);
      const saved = persist(id, next);
      return { draft: saved, saved: true, conflict: false, engineWrites: 0 };
    },
    asset(id, assetId) {
      const f = facts(id),
        a = f.assets.find((a) => a.assetId === assetId);
      if (!a?.previewRef) throw Error("此素材没有图片预览");
      return projectFile(p(id), a.previewRef);
    },
    thumbnail(id) {
      const { facts: f, draft: d, conflict } = checked(id);
      const img = (ref) =>
        "data:image/png;base64," +
        fs.readFileSync(projectFile(p(id), ref)).toString("base64");
      let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><defs><pattern id="ground" width="128" height="128" patternUnits="userSpaceOnUse"><rect width="128" height="128" fill="#1d3244"/><path d="M0 0H64V64H0ZM64 64H128V128H64Z" fill="#20384a"/></pattern></defs><rect width="960" height="540" fill="url(#ground)"/><circle cx="480" cy="270" r="214" fill="#244754" fill-opacity=".4" stroke="#65c8d0" stroke-opacity=".5"/>`;
      for (const placement of d.placements) {
        const m = f.modules.find((m) => m.moduleId === placement.moduleId),
          s = placement.scale || 1;
        if (m.role === "ground-region")
          svg += `<rect x="${placement.x}" y="${placement.y}" width="192" height="192" fill="url(#ground)" stroke="#739389" stroke-opacity=".3"/>`;
        else
          svg += `<image x="${placement.x}" y="${placement.y}" width="${m.bounds.width * s}" height="${m.bounds.height * s}" opacity=".58" href="${escape(img(m.previewRef))}"/>`;
      }
      svg += `<image x="${f.playerPosition.x - 24}" y="${f.playerPosition.y - 24}" width="48" height="48" href="${escape(img(f.assets.find((a) => a.assetId === "PLAYER-VISUAL").previewRef))}"/><rect width="960" height="36" fill="#16211de8"/><text x="16" y="24" font-family="sans-serif" font-size="16" fill="#dce8df">草稿预览 · 未应用${conflict ? " · 来源待核对" : ""} · 修订 ${d.revision}</text></svg>`;
      return { svg, revision: d.revision, fingerprint: d.previewFingerprint };
    },
  };
}
