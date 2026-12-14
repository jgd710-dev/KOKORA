extends Node
signal changed
signal item_used(item_id: String, count: int)
signal selection_changed(slot: int)

@export var capacity: int = 12
var definitions: Dictionary = {}
var slots: Array = []
var selected_slot: int = -1
var revision: int = 0

func _ready() -> void:
	if slots.is_empty():
		for i in capacity:
			slots.append({})

func register_item(definition: Resource) -> void:
	if definition != null and not definition.item_id.is_empty():
		definitions[definition.item_id] = definition

func _commit() -> void:
	revision += 1
	changed.emit()

func add_item(item_id: String, count: int) -> int:
	if count <= 0 or not definitions.has(item_id):
		return maxi(0, count)
	var remaining: int = count
	var limit: int = definitions[item_id].max_stack
	for slot in slots:
		if slot.get("item_id", "") == item_id:
			var take: int = mini(limit - slot.count, remaining)
			slot.count += take
			remaining -= take
	for i in slots.size():
		if remaining <= 0:
			break
		if slots[i].is_empty():
			var take: int = mini(limit, remaining)
			slots[i] = {"item_id": item_id, "count": take}
			remaining -= take
	if remaining != count:
		_commit()
	return remaining

func select_slot(index: int) -> bool:
	if index < 0 or index >= slots.size():
		return false
	selected_slot = index
	selection_changed.emit(index)
	return true

func use_item(index: int, count: int = 1) -> bool:
	if index < 0 or index >= slots.size() or count <= 0 or slots[index].is_empty():
		return false
	var slot: Dictionary = slots[index]
	var id: String = slot.item_id
	if slot.count < count or not definitions[id].consumable:
		return false
	slot.count -= count
	if slot.count == 0:
		slots[index] = {}
	_commit()
	item_used.emit(id, count)
	return true

func move_item(from: int, to: int, count: int = -1) -> bool:
	if from < 0 or to < 0 or from >= slots.size() or to >= slots.size() or from == to or slots[from].is_empty():
		return false
	var source: Dictionary = slots[from]
	var amount: int = source.count if count == -1 else count
	if amount <= 0 or amount > source.count:
		return false
	var target: Dictionary = slots[to]
	if target.is_empty():
		slots[to] = {"item_id": source.item_id, "count": amount}
		source.count -= amount
	elif target.item_id == source.item_id:
		var take: int = mini(amount, definitions[source.item_id].max_stack - target.count)
		if take == 0:
			return false
		target.count += take
		source.count -= take
	elif amount == source.count:
		slots[from] = target
		slots[to] = source
	else:
		return false
	if source.count == 0:
		slots[from] = {}
	_commit()
	return true

func export_state() -> Dictionary:
	return {"schema": 1, "capacity": capacity, "slots": slots.duplicate(true)}

func restore_state(data: Dictionary) -> bool:
	if data.get("schema") != 1 or data.get("capacity") != capacity or not data.get("slots") is Array or data.slots.size() != capacity:
		return false
	var restored: Array = []
	for slot in data.slots:
		if not slot is Dictionary:
			return false
		if not slot.is_empty():
			var id: String = slot.get("item_id", "")
			if not (slot.get("count") is int or slot.get("count") is float):
				return false
			var count: float = float(slot.get("count", -1))
			if not definitions.has(id) or count != floor(count) or count < 1 or count > definitions[id].max_stack:
				return false
			restored.append({"item_id": id, "count": int(count)})
		else:
			restored.append({})
	slots = restored
	_commit()
	return true
