extends PanelContainer
const MANAGER = preload("quest_manager.gd")
var manager = MANAGER.new()
var current
var label: Label
signal progress_changed(progress: float)
func _ready() -> void:
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 16)
	add_child(box)
	var title := Label.new()
	title.text = "QUEST JOURNAL"
	title.add_theme_font_size_override("font_size", 24)
	box.add_child(title)

	label = Label.new()
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size = Vector2(470,90)
	box.add_child(label)
	var button := Button.new()
	button.text = "Complete current objective"
	button.pressed.connect(complete_current)
	box.add_child(button)
	current = manager.add_quest("Find the signal", "Reach the outpost and inspect its beacon.")
	current.set_accepted()
	current.quest_completed.connect(func(_quest): _refresh())
	_refresh()
func complete_current() -> void:
	current.set_completed()
	_refresh()
func _refresh() -> void:
	label.text = current.get_title() + "\n" + current.get_description() + "\n" + ("COMPLETED" if current.is_completed() else "IN PROGRESS")
	progress_changed.emit(manager.get_progress())
func export_state() -> Array[Dictionary]:
	return manager.get_data().duplicate(true)
func restore_state(data: Array[Dictionary]) -> void:
	manager.set_data(data)
	current = manager.get_quest(0)
	_refresh()
