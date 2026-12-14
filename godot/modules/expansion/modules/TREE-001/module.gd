extends "worldmap_view.gd"
const GRAPH = preload("worldmap_graph.gd")
const DATA = preload("worldmap_node_data.gd")
const STYLE = preload("wordmap_style.gd")
const ICON = preload("node.svg")
const LINE = preload("line.svg")
signal node_activated(id: StringName)
func _ready() -> void:
	auto_minsize = false
	initial_node = 0
	var graph = GRAPH.new()
	graph.name = "Graph"
	for i in 5:
		var data = DATA.new()
		data.id = StringName("node_" + str(i))
		data.name = "Skill " + str(i+1)
		data.texture = ICON
		graph.node_datas.append(data)
		graph.node_positions.append(Vector2(55+i*105,160+(-65 if i%2 else 65)))
		if i > 0:
			graph.connection_nodes.append(Vector2i(i-1,i))
			graph.connection_costs.append(Vector2.ONE)
	for i in 5: graph._add_new_node_control()
	for setting in ["style_active","style_can_activate","style_inactive"]:
		var style = STYLE.new()
		style.icon_modulate = Color(0.4,0.95,0.7) if setting == "style_active" else Color(0.7,0.8,1) if setting == "style_can_activate" else Color(0.35,0.4,0.5)
		style.straight_tex = LINE
		style.straight_tex_region = Rect2(0,0,8,2)
		set(setting,style)
	initial_item = graph
	add_child(graph)
	super._ready()
	node_gui_input.connect(_activate)
func _activate(event: InputEvent,path: NodePath,index: int,data: Resource) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and can_activate(path,index):
		set_node_state(path,index,1)
		node_activated.emit(data.id)
