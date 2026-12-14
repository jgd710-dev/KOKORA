extends PanelContainer
const CORE = preload("stats_component_lite.gd")
const DEFINITION = preload("stat_definition_lite.gd")
var stats = CORE.new()
var values: Label
var bonus: bool = false
func _ready() -> void:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 16)
	add_child(box)
	var title := Label.new()
	title.text = "CHARACTER ATTRIBUTES"
	title.add_theme_font_size_override("font_size", 24)
	box.add_child(title)

	for entry in [["health",100],["attack",15],["defense",8],["speed",240]]:
		var definition = DEFINITION.new()
		definition.id = entry[0]
		definition.base_value = entry[1]
		stats.definitions.append(definition)
	add_child(stats)
	values = Label.new()
	box.add_child(values)
	var button := Button.new()
	button.text = "Toggle attack modifier (+5, +20%)"
	button.pressed.connect(toggle_bonus)
	box.add_child(button)
	stats.stat_changed.connect(func(_id,_value): _refresh())
	_refresh()
func toggle_bonus() -> void:
	bonus = not bonus
	if bonus:
		stats.add_modifier({"stat":"attack","op":"flat","amount":5,"source_id":"sample"})
		stats.add_modifier({"stat":"attack","op":"percent_add","amount":20,"source_id":"sample"})
	else: stats.remove_modifier("sample")
func _refresh() -> void:
	values.text = ""
	for id in ["health","attack","defense","speed"]: values.text += "%s    %.1f\n" % [id.to_upper(),stats.get_stat(id)]
