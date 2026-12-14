extends RefCounted
# Discover an explicitly provided project capability, never a game/level name.
# Missing capability is rejected before adding the scene (before _ready/gameplay).
var provider
func prepare(target):
	var packed=load(target)
	if not packed is PackedScene:return null
	var scene=packed.instantiate()
	var factories=[]
	if scene.has_method("create_kokora_tour_adapter"):factories.append(scene)
	for node in scene.find_children("*","Node",true,false):
		if node.has_method("create_kokora_tour_adapter"):factories.append(node)
	if factories.is_empty():
		provider=StandardProject.new()
		return scene
	if factories.size()!=1:
		scene.free();return null
	provider=factories[0].create_kokora_tour_adapter()
	if not provider or not provider.has_method("enter") or not provider.has_method("reset"):
		scene.free();return null
	return scene
func enter(game,core):return provider.enter(game,core)
func reset(game,player,origin):return provider.reset(game,player,origin)
func register_actions(roster,game,core):
	if provider.has_method("register_actions"):provider.register_actions(roster,game,core)
func ui_open(game):return provider.ui_open(game) if provider.has_method("ui_open") else false
func selection_node(game,node):return provider.selection_node(game,node) if provider.has_method("selection_node") else node
func visual_targets(game):return provider.visual_targets(game) if provider.has_method("visual_targets") else []
func observe(game,player):return provider.observe(game,player) if provider.has_method("observe") else {}
func tick(game,dt):
	if provider.has_method("tick"):provider.tick(game,dt)

class StandardProject extends RefCounted:
	# Structural discovery for standard project copies. No package IDs, scene lists or hashes.
	# Games may expose a richer project provider or register actual game operations.
	var actor
	var root_node
	var frozen=[]
	func has_property(object,key):
		for property in object.get_property_list():
			if property.name==key:return true
		return false
	func value(object,key,fallback=null):return object.get(key) if has_property(object,key) else fallback
	func nodes(root):return [root]+root.find_children("*","Node",true,false)
	func player_in(root):
		for key in ["player","hero"]:
			var p=value(root,key)
			if is_instance_valid(p) and p is Node2D and root.is_ancestor_of(p):return p
		var found=[]
		for n in nodes(root):
			if n.is_in_group("kokora_player") or n.is_in_group("player"):found.append(n)
		if found.size()==1:return found[0]
		for n in nodes(root):
			var p=value(n,"player")
			if is_instance_valid(p) and p is CharacterBody2D and root.is_ancestor_of(p) and not found.has(p):found.append(p)
		# CTRL-002 (top-down controller module) characters: a CharacterBody2D with the module's input interface. The module's own scene sets no group,
		# so a scene built from the module was reported as "no operable character". Duck-typed on the module interface, not a name or path whitelist.
		if found.is_empty():
			for n in nodes(root):
				if n is CharacterBody2D and n.has_method("set_input_vector") and has_property(n,"read_input"):found.append(n)
		# Generic structural rule (no scene/package/name whitelist of games): a scripted CharacterBody2D that reads input or has a move-style method AND is named like a
		# player (Player/Hero/MainCharacter). Exactly one candidate is used; several are never guessed - they are reported so the user can be told why.
		if found.is_empty():
			var ambiguous=[]
			for n in nodes(root):
				if n is CharacterBody2D and is_player_named(n) and reads_input(n):ambiguous.append(n)
			if ambiguous.size()==1:return ambiguous[0]
			if ambiguous.size()>1:
				var names=[]
				for n in ambiguous:names.append(str(root.get_path_to(n)))
				candidates=names
		return found[0] if found.size()==1 else null
	var candidates=[]
	func is_player_named(n):
		var name_text=str(n.name).to_lower()
		return name_text.contains("player") or name_text.contains("hero") or name_text.contains("maincharacter") or name_text.contains("main_character")
	func reads_input(n):
		var script=n.get_script()
		if script==null:return false
		for method in ["set_input_vector","set_move_input","set_direction","move","handle_input","_input","_unhandled_input"]:
			if n.has_method(method):return true
		var source=str(script.source_code) if script is Script else ""
		return source.contains("Input.")
	func enter(game,_core):
		root_node=game
		# Existing project startup interfaces run once, before the first gameplay frame.
		if game.has_method("start_new") and value(game,"game_started")==false:game.start_new(20261013)
		if game.has_method("start_game") and value(game,"state")!=null:game.start_game()
		actor=player_in(game)
		var has_actor=is_instance_valid(actor)
		if has_property(game,"started"):game.set("started",true)
		if has_actor and has_property(actor,"controls_enabled"):actor.set("controls_enabled",true)
		if has_actor and has_property(actor,"active"):actor.set("active",true)
		# Freeze autonomous world simulation, not SceneTree, player or actual Control UI.
		# Player-owned animation/weapons keep their original process and input methods.
		game.set_process(false)
		if not has_actor or actor.is_physics_processing():game.set_physics_process(false)
		for n in nodes(game):
			if n==game or (has_actor and (n==actor or actor.is_ancestor_of(n) or n.is_ancestor_of(actor))):continue
			if n is Control or n is CanvasLayer:continue
			var parent=n.get_parent();var in_ui=false
			while parent!=null and parent!=game:
				if parent is Control or parent is CanvasLayer:in_ui=true;break
				parent=parent.get_parent()
			if in_ui:continue
			if n is Area2D:n.monitoring=false
			if n is Timer:n.paused=true
			if n is AnimationPlayer:n.pause()
			if n.get_script()!=null:
				n.set_process(false);n.set_physics_process(false);frozen.append(n)
			if n is CharacterBody2D:
				n.velocity=Vector2.ZERO;n.collision_layer=0;n.collision_mask=0
				for area in n.find_children("*","Area2D",true,false):area.monitoring=false;area.monitorable=false
			for key in ["ai_enabled","brain_enabled"]:
				if has_property(n,key):n.set(key,false)
		game.get_tree().paused=false
		if not has_actor and candidates.size()>1:return {"ok":true,"viewOnly":true,"player":null,"notice":"找到多个可能的主角（"+"、".join(PackedStringArray(candidates))+"），无法确定操作哪一个，已进入创作模式。请让 AI 只给真正的主角加入 player 分组。"}
		if not has_actor:return {"ok":true,"viewOnly":true,"player":null,"notice":"此场景没有可操作的角色，已进入创作模式"}
		return {"ok":true,"player":actor}
	func reset(_game,player,origin):
		if player.has_method("reset_kokora_tour_position"):player.reset_kokora_tour_position(origin)
		else:
			player.global_position=origin
			if player is CharacterBody2D:player.velocity=Vector2.ZERO
		return {"ok":true,"message":"已返回真实巡览起点，已有背包与装备数据保留。"}
	func register_actions(roster,game,core):
		for node in nodes(game):
			if node.has_method("register_kokora_actions"):node.register_kokora_actions(roster,core)
	func ui_open(game):
		for node in nodes(game):
			if node.has_method("kokora_ui_open") and node.kokora_ui_open():return true
		return false
	func selection_node(game,node):
		if node==actor or node is CharacterBody2D:return node
		var current=node
		while current!=game and current.get_parent()!=game:
			if current.get_script()!=null and current is Node2D:return current
			current=current.get_parent()
		return node
	func visual_targets(game):
		var result=[]
		for node in nodes(game):
			if node is CharacterBody2D or (node is Node2D and node.has_meta("kokora_target_id")):result.append(node)
		return result
	func observe(game,player):
		var ui=[]
		for n in nodes(game):
			if n is CanvasLayer and n.get_child_count()>0:ui.append(str(n.name))
		return {"provider":"project-structural","health":value(player,"health",value(player,"hp")) if is_instance_valid(player) else null,"frozenSimulationNodes":frozen.size(),"existingUI":ui,"uiCapabilities":"UNDECLARED_BY_PROJECT"}
	