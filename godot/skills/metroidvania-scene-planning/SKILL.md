---
name: metroidvania-scene-planning
description: Plan current-room creator edits for the registered Metroidvania Classic Basic profile through its typed MCP proposal tool.
---
# Metroidvania current-room planning

Profile `kokora.metroidvania.classic.basic@0.1.0-adapter.1`. Dispatched Tool/Profile schema is authoritative; this is not a second API specification.

Room is a finite local scene; Entrance trigger and safe landing are different objects. Connection has an explicit adjacent-room direction and landing guard. Checkpoint and preserve use stable IDs. Room count/names are data, not a fixed four-room assumption.

Supported abilities are DOUBLE_JUMP and SLIDE only. Knowledge of grappling/dash does not enable them. Gates require real high-ledge/low-clearance geometry and a valid connection. Do not put the sole ability pickup behind its own gate.

Use only dispatched creator modules and Adapter operations. Platform is top-left geometry; marker positions need the dispatched support offset. Background/foreground/parallax have no collision/support meaning. Never edit scripts, files, runtime acquired abilities, current checkpoint, HP, explored map or player Save.

Use each module's own property schema. PLATFORM accepts size only, never label; put human-readable explanation in the plan summary or operation reason. New object_id must equal module.instance_id and be globally unique; room_id must match the current room. Use real stable IDs for geometry references, and the dispatched entrance-key convention for connection targets.

Use the dispatched precomputed height interval without rounding its upper bound upward. Height difference is lower standing-surface top Y minus target platform top Y in pixels, evaluated after all proposed operations. It is not sprite height, camera position or Room-top distance. The interval is the existing Validator's geometric envelope, not a proof of movement reachability: actual jump timing, horizontal approach and ability acquisition still require a real input journey. Do not infer a generic double-jump height by multiplying a single jump or invent a safety tolerance.

For ordinary conversation, explanation, error analysis or ambiguous design discussion, reply normally or ask a necessary question; do not call a Creator tool or change the project. Only a clear request to change current game content uses the proposal tool once. SCENE_EDIT is a preview, never a Draft or Apply. A requested change with missing scope may require CLARIFY with one necessary question; unsupported requested gameplay requires REFUSE without operations. Do not retry rejected/unknown work.

Example: a reward ledge requiring double jump needs a real support platform whose height difference exceeds the single-jump maximum but remains within the supported double-jump bound; keep protected entrances/checkpoints intact. This local height check does not prove a complete playable route.
