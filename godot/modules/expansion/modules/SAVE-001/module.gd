extends PanelContainer
const CORE = preload("SaveManager.gd")
var store = CORE.new()
var counter: int = 0
var label: Label
func _ready() -> void:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 16)
	add_child(box)
	var title := Label.new()
	title.text = "LOCAL SAVE SLOTS"
	title.add_theme_font_size_override("font_size", 24)
	box.add_child(title)

	add_child(store)
	label = Label.new()
	box.add_child(label)
	for action in ["Increment", "Save slot 1", "Load slot 1"]:
		var button := Button.new()
		button.text = action
		button.pressed.connect(_action.bind(action))
		box.add_child(button)
	_refresh()
func _action(action: String) -> void:
	if action == "Increment": counter += 1
	if action == "Save slot 1": store.save_slot(1,{"counter":counter},"Module sample")
	if action == "Load slot 1":
		var result: Dictionary = store.load_slot(1)
		if result.get("ok",false): counter = int(result.state.get("counter",0))
	_refresh()
func _refresh() -> void:
	label.text = "VALUE  %d\nIndependent user:// slot storage" % counter
