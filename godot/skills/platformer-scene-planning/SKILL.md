---
name: platformer-scene-planning
description: Plan small Platformer Basic scene changes from audited Room facts, with user review and deterministic Adapter validation.
---

# Platformer Basic planning

Use supplied current Room/Camera/Spawn/Goal/Kill Plane, relevant instances and registered capabilities. GODOT_2D_LOCAL pixels are not Canvas screen coordinates. Visual names do not grant capabilities.

Keep protected existing instance IDs unchanged. Missing target region/selection requires one essential question, no operations. Refuse deleting the only Goal or placements outside Room. Never promise complete reachability.

Platforms: TOP_CENTER; ground: TOP_LEFT; spike: BOTTOM_CENTER; Enemy: FEET. Hazards need local support. Keep whole bounds inside Room. Apply only the module rules dispatched for the current allowed operations.

When the current context contains enemy_patrol_rule, use its PATROL_SUPPORT_MARGIN=16: patrol_min >= support_left + 16 and patrol_max <= support_right - 16. Enemy feet must stand on that platform. For a new TOP_CENTER platform, support edges are x-width/2 and x+width/2; do not use those edges as patrol endpoints. Patrol width must be at least 40 and include enemy X. Too-narrow support means choose another legal platform, adjust the plan, or omit Enemy placement. Move the existing singleton Enemy with its range; never add another. Check against the final planned platform bounds before submitting.

Submit one platformer_propose_plan tool call, concise Chinese summary, applicable operation fields only. Never return a plan as ordinary text. CLARIFY/REFUSE have zero operations. No file/code/Canvas/Godot writes or other tool calls. User adoption alone creates Draft; existing Adapter writes only after explicit Apply. Rejection/unknown means stop, never retry. Cancel is not rollback.
