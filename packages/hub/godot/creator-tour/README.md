# Opt-in Godot creator-tour adapter

Project-owned integration, not a scene editor or automatic universal game conversion.
Copy bridge.gd and game-actions.gd into the authorized project at addons/kokora_creator_tour/.
Create a separate scene entry that inherits the game root. Preserve its normal main scene.
The game registers its real player, safe-reset Callable, actual input action IDs, identifiable nodes with authored stable IDs/resource paths, and existing operations. No methods or code arrive through IPC.
Use game-side overrides or an existing mode flag to suppress only combat damage/waves/results in this separate tour; do not pause the SceneTree. Keep original HUD and animation. Register bag only if a real bag exists.
configure(game, player, reset, input_actions); register_target(node,id,name,type,source,bounds); register_action(id,label,callback,available).
Registration identities must be authored/persistent within the scene, not Node instance IDs. Instance IDs here are only an in-memory lookup. Physics finds only registered objects; unknown clicks report uncertainty and world position.
Click picking uses Godot canvas transforms. Selection overlay is transient and follows the node. Lock/clear use existing R5 requests; scene and session checks remain in Electron.
Only current owned preview session credentials from environment enable UDP. Missing credentials disable IPC/input picking. World drawing/input remain inside Godot. All requests are asynchronous and bounded.
Normal gameplay launch remains unchanged. Third-party games require their own honest scene adapter; this cannot safely infer all enemy AI or respawn semantics.
