// Project-scoped, read-only projection of the exact installed Basic Starter.
// A PNG is not a gameplay module. Only the visual contracts below are placeable.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {basicRevision} from "./revisions.mjs";
export const packageKey = "kokora.survivor.classic.basic@0.1.0-candidate.2";
export const packageSourceHash =
  "db17fd752f6a17e548931ed07cf2960e1dcd7a452a8897f4d8ae10558bf3e5f1";
export const sceneRef = "res://scenes/main.tscn";
export const digest = (data) =>
  crypto.createHash("sha256").update(data).digest("hex");
export const hash = (file) => digest(fs.readFileSync(file));
export function projectFile(p, ref) {
  if (
    typeof ref !== "string" ||
    !/^res:\/\/[\w /().-]+$/.test(ref) ||
    ref.split("/").includes("..")
  )
    throw Error("资源身份无效");
  const base = fs.realpathSync(p.rootPath),
    file = fs.realpathSync(path.join(base, ref.slice(6))),
    rel = path.relative(base, file);
  if (
    rel.startsWith("..") ||
    path.isAbsolute(rel) ||
    !fs.statSync(file).isFile()
  )
    throw Error("资源超出当前项目");
  return file;
}
const json = (p, ref) =>
  JSON.parse(fs.readFileSync(projectFile(p, ref), "utf8"));
export function survivorFacts(p, packageDir) {
  const revision=basicRevision(p);
  if (!revision || !p?.enabledToolkits.includes(revision.key)) throw Error("当前Starter版本未登记");
  const packageKey=revision.key;
  const receipt = json(p, "res://.kokora-package.json");
  if (
    receipt.packageId !== "kokora.survivor.classic.basic" ||
    receipt.packageVersion !== revision.version ||
    receipt.packageSourceIdentity !== revision.zipHash
  )
    throw Error("Starter 来源与项目绑定不一致");
  const main = fs.readFileSync(projectFile(p, sceneRef), "utf8"),
    arena = fs.readFileSync(
      projectFile(p, "res://scripts/arena_visual.gd"),
      "utf8",
    );
  if (
    !main.includes('[node name="Arena"') ||
    !main.includes("res://scripts/arena_visual.gd") ||
    !arena.includes("Rect2(0, 0, 960, 540)")
  )
    throw Error("当前 Arena 不在已支持的视觉合同内");
  const balance = json(p, "res://config/game_balance.json"),
    enemies = json(p, "res://config/enemies.json"),
    weapons = json(p, "res://config/weapons.json");
  const modules = [],
    assets = [];
  function asset(
    id,
    name,
    category,
    ref,
    {
      role = "appearance",
      module = null,
      consumer = null,
      sourceHash = null,
    } = {},
  ) {
    const file = projectFile(p, ref),
      sha256 = hash(file),
      a = {
        assetId: id,
        displayName: name,
        category,
        role,
        resourceRef: ref,
        previewRef: ref.endsWith(".png") ? ref : null,
        sourceHash: sourceHash || sha256,
        projectHash: sha256,
        toolkit: packageKey,
        theme: "Survivor Classic",
        source: "当前已安装工具包",
        projectUsable: true,
        previewable: ref.endsWith(".png"),
        adapted: !!module,
        status: module ? "ADAPTED" : "PENDING_ADAPTATION",
        engineBinding: consumer
          ? {
              status: "ENGINE_BOUND",
              consumer,
              resourceRef: ref,
              evidence: revision.version === '0.1.0-candidate.3'
                ? 'Exact Free Starter .3 source/script binding; draft placements require explicit Apply and separate play evidence'
                : "Candidate.2 existing engine evidence; no new draft placement applied",
            }
          : { status: "NOT_ENGINE_BOUND" },
        moduleRef: module?.moduleId || null,
        sceneApplicability: [sceneRef],
      };
    if (module) {
      module = {
        ...module,
        assetId: id,
        sourceHash: a.sourceHash,
        projectHash: sha256,
        previewRef: a.previewRef,
        allowedScenes: [sceneRef],
        layer: "environment",
        pivot: { x: 0, y: 0 },
        allowMirror: false,
        allowRotate: false,
        gameplayEffect: "NONE",
        enginePlacementStatus: "NOT_ENGINE_BOUND",
        futureBinding: {
          containingSceneRef: sceneRef,
          parentNodePath: "Arena",
          resourceRef: ref,
          adapterStatus: "P5_NOT_IMPLEMENTED",
        },
      };
      modules.push(module);
    }
    assets.push(a);
    return a;
  }
  // The finite ground region is one design object, not nine independently managed tiles.
  // Its low-contrast colors and cell size come from the existing Arena draw script.
  const colors = [...arena.matchAll(/Color\("(20384a|1d3244|172536)"\)/g)].map(
    (m) => "#" + m[1],
  );
  const ground = asset(
    "ARENA-GROUND-REGION",
    "竞技场地面区域",
    "ground",
    "res://scripts/arena_visual.gd",
    {
      role: "ground-region",
      consumer: "Arena → SurvivorArenaVisual._draw",
      module: {
        moduleId: "arena-ground-region",
        displayName: "地面区域 · 3×3",
        role: "ground-region",
        bounds: { width: 192, height: 192 },
        allowScale: false,
        allowUniformScale: false,
        allowedScaleRange: [1, 1],
        cellSize: 64,
        columns: 3,
        rows: 3,
        colors,
      },
    },
  );
  ground.previewable = true;
  ground.previewStyle = { colors, columns: 3, rows: 3 };
  const edgeRefs = [
    ...arena.matchAll(
      /preload\("(res:\/\/assets\/kenney\/topdown\/PNG\/Tiles\/tile_\d+\.png)"\)/g,
    ),
  ].map((m) => m[1]);
  for (const [i, ref] of edgeRefs.entries())
    asset("ARENA-EDGE-" + (i + 1), "边缘装饰 " + (i + 1), "decoration", ref, {
      role: "noninteractive-decoration",
      consumer: "Arena → _add_edge_props → runtime Sprite2D; no collision",
      module: {
        moduleId: "arena-edge-" + (i + 1),
        displayName: "边缘装饰 " + (i + 1),
        role: "decoration",
        bounds: { width: 64, height: 64 },
        allowScale: true,
        allowUniformScale: true,
        allowedScaleRange: [0.75, 1.25],
      },
    });
  const visual = fs.readFileSync(
    projectFile(p, "res://scripts/character_visual.gd"),
    "utf8",
  );
  const playerTexture =
    /const PLAYER_TEXTURE\s*=\s*preload\("([^"]+)"\)/.exec(visual)?.[1] ||
    "res://assets/kenney/survivor1_stand.png";
  asset("PLAYER-VISUAL", "主角外观", "player", playerTexture, {
    role: "player-definition",
    consumer: "Player → scripts/character_visual.gd",
  });
  for (const [key, label] of [
    ["normal", "普通敌人"],
    ["fast", "快速敌人"],
    ["tank", "坦克敌人"],
    ["boss", "Boss"],
  ]) {
    const ref = new RegExp('"' + key + '":.*?preload\\("([^"]+)"\\)').exec(
      visual,
    )?.[1];
    if (ref)
      asset("ENEMY-" + key.toUpperCase(), label, "enemy", ref, {
        role: "dynamic-enemy-definition",
        consumer: "Spawner → enemy.gd → character_visual.gd (" + key + ")",
      });
  }
  const manifest = JSON.parse(
      fs.readFileSync(path.join(packageDir, "manifest.json"), "utf8"),
    ),
    provenance = JSON.parse(
      fs.readFileSync(path.join(packageDir, "provenance/assets.json"), "utf8"),
    );
  const actualScripts = fs
    .readdirSync(path.join(p.rootPath, "scripts"))
    .filter((n) => n.endsWith(".gd"))
    .map((n) => ({
      name: n,
      text: fs.readFileSync(projectFile(p, "res://scripts/" + n), "utf8"),
    }));
  for (const [i, a] of manifest.assets.entries()) {
    const prov = provenance.find((v) => v.output === a.ref),
      category = a.id.startsWith("SB-WPN")
        ? "weapon"
        : a.id.startsWith("SB-DROP")
          ? "pickup"
          : a.id === "SB-ENV-02"
            ? "decoration"
            : "ground";
    const ref = "res://" + a.ref.slice(8),
      consumers = actualScripts
        .filter((s) => s.text.includes(ref))
        .map((s) => s.name);
    asset(
      a.id + ":" + path.basename(a.ref),
      {
        weapon: "武器视觉",
        pickup: "经验掉落外观",
        ground: "有限地面贴花",
        decoration: "环境候选",
      }[category] +
        " " +
        (i + 1),
      category,
      ref,
      {
        role: prov?.role || "appearance",
        consumer: consumers.length ? consumers.join(" / ") : null,
        sourceHash: prov?.sourceHash,
      },
    );
  }
  const presentation = fs.readFileSync(
      projectFile(p, "res://scripts/presentation_controller.gd"),
      "utf8",
    ),
    hud = fs.readFileSync(projectFile(p, "res://scripts/hud.gd"), "utf8");
  for (const ref of new Set(
    [
      ...presentation.matchAll(
        /(?:preload|load)\("(res:\/\/assets\/[^"\n]+\.png)"\)/g,
      ),
      ...hud.matchAll(/(?:preload|load)\("(res:\/\/assets\/[^"\n]+\.png)"\)/g),
    ].map((m) => m[1]),
  ))
    if (!assets.some((a) => a.resourceRef === ref))
      asset(
        "UI-FX:" + path.basename(ref),
        path.basename(ref).replace(".png", ""),
        "ui-fx",
        ref,
        {
          consumer: "hud.gd / presentation_controller.gd",
          role: "ui-or-fx-definition",
        },
      );
  const uiRoot = /const ROOT := "([^"]+)"/.exec(hud)?.[1];
  if (uiRoot)
    for (const match of hud.matchAll(/ROOT \+ "([\w_-]+\.png)"/g))
      asset(
        "UI:" + match[1],
        "界面 · " +
          {
            panel_grey_blue: "HUD 面板",
            minimap_icon_star_yellow: "经验徽章",
            minimap_icon_exclamation_red: "Boss 提示",
            panel_grey_red: "失败面板",
          }[match[1].replace(".png", "")],
        "ui-fx",
        uiRoot + match[1],
        { consumer: "HUD → hud.gd", role: "ui-definition" },
      );
  const refs = [
    sceneRef,
    "res://project.godot",
    "res://config/game_balance.json",
    "res://config/enemies.json",
    "res://config/weapons.json",
    "res://scripts/arena_visual.gd",
    "res://scripts/player.gd",
    "res://scripts/game.gd",
    "res://scripts/spawner.gd",
    ...assets.map((a) => a.resourceRef),
  ];
  const sourceFiles = Object.fromEntries(
    [...new Set(refs)].sort().map((ref) => [ref, hash(projectFile(p, ref))]),
  );
  const baseFingerprint = digest(JSON.stringify(sourceFiles));
  const groups = [
    {
      id: "arena",
      name: "竞技场",
      summary: "当前主场景 · 960 × 540",
      kind: "场景",
      refs: [sceneRef, "res://scripts/arena_visual.gd"],
      nodePath: "Arena",
    },
    {
      id: "player",
      name: "主角",
      summary: `移动速度 ${balance.player.move_speed} · 生命 ${balance.player.max_health}`,
      kind: "真实角色",
      refs: ["res://scripts/player.gd", "res://config/game_balance.json"],
      nodePath: "Player",
      facts: balance.player,
      assetId: "PLAYER-VISUAL",
    },
    {
      id: "enemies",
      name: "敌人",
      summary: Object.values(enemies)
        .map((v) => v.display_name)
        .join(" / "),
      kind: "动态生成定义",
      refs: [
        "res://config/enemies.json",
        "res://scripts/spawner.gd",
        "res://scripts/enemy.gd",
      ],
      nodePath: "Spawner",
      facts: enemies,
    },
    {
      id: "weapons",
      name: "武器",
      summary: Object.values(weapons)
        .map((v) => v.display_name)
        .join(" / "),
      kind: "共享配置",
      refs: ["res://config/weapons.json", "res://scripts/weapon_controller.gd"],
      nodePath: "Player/WeaponController",
      facts: weapons,
    },
    {
      id: "growth",
      name: "成长与胜负",
      summary: "经验 · 升级 · 三选一 · 胜利 / 失败 / 重开",
      kind: "游戏流程",
      refs: [
        "res://scripts/game.gd",
        "res://scripts/experience_gem.gd",
        "res://scripts/upgrade_panel.gd",
      ],
      nodePath: ".",
      facts: {
        bossTime: balance.boss_time,
        sessionLength: balance.session_length,
      },
    },
    {
      id: "interface",
      name: "界面与声音",
      summary: "HUD · Boss 界面 · 音频表现",
      kind: "表现系统",
      refs: [
        "res://scripts/hud.gd",
        "res://scripts/presentation_controller.gd",
      ],
      nodePath: "HUD",
    },
  ];
  const playerPosition =
    /\[node name="Player"[^\]]*\][\s\S]*?position = Vector2\((\d+), (\d+)\)/.exec(
      main,
    );
  return {
    projectId: p.projectId,
    toolkit: packageKey,
    canvasId: p.canvasId,
    sceneRef,
    sceneHash: sourceFiles[sceneRef],
    baseFingerprint,
    sourceFiles,
    width: 960,
    height: 540,
    grid: 16,
    modules,
    assets,
    groups,
    playerPosition: {
      x: Number(playerPosition?.[1] || 480),
      y: Number(playerPosition?.[2] || 270),
    },
    balance,
    enemies,
    weapons,
  };
}
