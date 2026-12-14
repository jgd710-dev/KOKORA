extends Button
var model: Node
var slot_index: int
var icon_view: TextureRect
var count_view: Label

func _ready() -> void:
	custom_minimum_size = Vector2(66, 66)
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	icon_view = TextureRect.new()
	icon_view.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	icon_view.offset_left = 14
	icon_view.offset_top = 10
	icon_view.offset_right = -14
	icon_view.offset_bottom = -14
	icon_view.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon_view.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon_view.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(icon_view)
	count_view = Label.new()
	count_view.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	count_view.offset_left = 4
	count_view.offset_top = 4
	count_view.offset_right = -7
	count_view.offset_bottom = -4
	count_view.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	count_view.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	count_view.mouse_filter = Control.MOUSE_FILTER_IGNORE
	count_view.add_theme_font_size_override("font_size", 13)
	add_child(count_view)
	pressed.connect(func(): model.select_slot(slot_index))
	gui_input.connect(func(event):
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_RIGHT and event.pressed:
			model.select_slot(slot_index)
			model.use_item(slot_index))
	refresh()

func refresh() -> void:
	if not is_instance_valid(icon_view):
		return
	var data: Dictionary = model.slots[slot_index]
	icon_view.texture = null if data.is_empty() else model.definitions[data.item_id].icon
	count_view.text = "" if data.is_empty() else str(data.count)
	tooltip_text = "Empty slot" if data.is_empty() else model.definitions[data.item_id].display_name + "\n" + model.definitions[data.item_id].description
	button_pressed = model.selected_slot == slot_index
	queue_redraw()

func _get_drag_data(_at: Vector2) -> Variant:
	if model.slots[slot_index].is_empty():
		return null
	model.select_slot(slot_index)
	var preview := TextureRect.new()
	preview.texture = model.definitions[model.slots[slot_index].item_id].icon
	preview.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	preview.custom_minimum_size = Vector2(42, 42)
	preview.size = Vector2(42, 42)
	preview.modulate.a = 0.85
	set_drag_preview(preview)
	return {"model_id": model.get_instance_id(), "slot": slot_index, "revision": model.revision}

func _can_drop_data(_at: Vector2, data: Variant) -> bool:
	return data is Dictionary and data.get("model_id") == model.get_instance_id() and data.get("revision") == model.revision and data.get("slot", -1) != slot_index

func _drop_data(at: Vector2, data: Variant) -> void:
	if _can_drop_data(at, data):
		model.move_item(data.slot, slot_index)
