extends SceneTree
# Read-only native presentation of the applied Room. No menu, player save or input journey.
class PreviewGame extends Node2D:
	var registry
	var world
	var abilities
	var player=Node2D.new()
	var room
	var playing=false
	var transitioning=false
	var completed=false
	var connection
	var checkpoints
func _initialize():
	render.call_deferred()
func render():
	var args=OS.get_cmdline_user_args()
	var job=JSON.parse_string(FileAccess.get_file_as_string(args[0]))
	if ProjectSettings.globalize_path("res://").simplify_path()!=String(job.project_root).replace("\\","/").simplify_path():
		quit(2);return
	var viewport=SubViewport.new()
	viewport.size=Vector2i(1280,720)
	viewport.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	viewport.disable_3d=true
	root.add_child(viewport)
	var game=PreviewGame.new()
	game.process_mode=Node.PROCESS_MODE_DISABLED
	game.registry=load("res://registry.gd").new()
	game.world=load("res://world_state.gd").new(game.registry.content.start)
	game.abilities=load("res://ability_state.gd").new(game.world)
	viewport.add_child(game)
	game.player.visible=false
	game.add_child(game.player)
	var data=game.registry.room(job.room_id)
	var packed=load(data.scene)
	game.room=packed.instantiate()
	if game.room.room_id!=job.room_id:
		quit(3);return
	game.room.self_modulate.a=0 # omit Runtime's diagnostic Room outline only
	game.add_child(game.room)
	var visual=load("res://visual-layer.gd").new()
	game.add_child(visual)
	await process_frame
	await process_frame
	visual.attach_room()
	if game.room.has_node("KokoraSemanticVisuals"):
		game.room.get_node("KokoraSemanticVisuals")._process(0)
	hide_labels(game.room)
	var bounds=Rect2(game.registry.vec(data.bounds[0]),game.registry.vec(data.bounds[1]))
	viewport.canvas_transform=Transform2D(0,Vector2(1280,720)/bounds.size,0,-bounds.position*Vector2(1280,720)/bounds.size)
	await process_frame
	await RenderingServer.frame_post_draw
	var image=viewport.get_texture().get_image()
	image.resize(480,270,Image.INTERPOLATE_LANCZOS)
	if image.save_png(job.output)!=OK:
		quit(4);return
	print("KOKORA_ROOM_PREVIEW:"+JSON.stringify({"room_id":job.room_id,"size":[480,270],"native_scene":data.scene,"player_save_read":false,"labels":false,"ui":false}))
	quit(0)
func hide_labels(node):
	if node is Control or node is CanvasLayer:node.hide()
	for child in node.get_children():hide_labels(child)
