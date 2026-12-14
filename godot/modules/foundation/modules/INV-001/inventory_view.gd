extends PanelContainer
const SLOT = preload("inventory_slot.gd")
var model: Node
var slot_controls: Array = []
var detail: Label
var use_button: Button
var grid: GridContainer

func bind(inventory: Node) -> void:
	if is_instance_valid(model):
		model.changed.disconnect(refresh)
		model.selection_changed.disconnect(_selection)
	model = inventory
	if is_node_ready():
		_build()

func _ready() -> void:
	if is_instance_valid(model):
		_build()

func _build() -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()
	slot_controls.clear()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	add_child(box)
	var title := Label.new()
	title.text = "INVENTORY / INV-001"
	title.add_theme_font_size_override("font_size", 20)
	box.add_child(title)
	var hint := Label.new()
	hint.text = "Click to select  /  Drag to move"
	box.add_child(hint)
	grid = GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	box.add_child(grid)
	for i in model.slots.size():
		var slot = SLOT.new()
		slot.model = model
		slot.slot_index = i
		slot.toggle_mode = true
		grid.add_child(slot)
		slot_controls.append(slot)
	detail = Label.new()
	detail.custom_minimum_size = Vector2(280, 62)
	detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(detail)
	use_button = Button.new()
	use_button.text = "Use selected item"
	use_button.pressed.connect(func(): model.use_item(model.selected_slot))
	box.add_child(use_button)
	model.changed.connect(refresh)
	model.selection_changed.connect(_selection)
	refresh()

func _selection(_index: int) -> void:
	refresh()

func refresh() -> void:
	for slot in slot_controls:
		slot.refresh()
	if not is_instance_valid(detail):
		return
	var index: int = model.selected_slot
	var data: Dictionary = {} if index < 0 else model.slots[index]
	if data.is_empty():
		detail.text = "Select an item. Right-click also uses it."
		use_button.disabled = true
	else:
		var definition: Resource = model.definitions[data.item_id]
		detail.text = definition.display_name + "  x" + str(data.count) + "\n" + definition.description
		use_button.disabled = not definition.consumable
