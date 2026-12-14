extends "inventory_view.gd"
## A second layout over the original slot controls and model methods.
var stats_label: Label

func _build() -> void:
	if not model.has_method("equipment_stats"):
		push_error("INV-001 equipment layout requires equipment_model.gd")
		return
	for child in get_children():
		remove_child(child)
		child.queue_free()
	slot_controls.clear()
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	add_child(box)
	var title := Label.new()
	title.text = "INVENTORY + EQUIPMENT"
	title.add_theme_font_size_override("font_size", 20)
	box.add_child(title)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 22)
	box.add_child(row)
	grid = GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	row.add_child(grid)
	var gear := VBoxContainer.new()
	gear.custom_minimum_size.x = 148
	gear.add_theme_constant_override("separation", 8)
	row.add_child(gear)
	for i in model.capacity:
		var slot = SLOT.new()
		slot.model = model
		slot.slot_index = i
		slot.toggle_mode = true
		if i < model.bag_capacity:
			grid.add_child(slot)
		else:
			var label := Label.new()
			label.text = "WEAPON" if i == model.bag_capacity else "ARMOR"
			gear.add_child(label)
			gear.add_child(slot)
		slot_controls.append(slot)
	stats_label = Label.new()
	box.add_child(stats_label)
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

func refresh() -> void:
	super.refresh()
	if is_instance_valid(stats_label):
		var stats: Dictionary = model.equipment_stats()
		stats_label.text = "EQUIPPED   ATK +%d    DEF +%d" % [stats.attack, stats.defense]
