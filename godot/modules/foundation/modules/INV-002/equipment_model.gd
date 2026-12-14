extends "inventory_model.gd"
## Existing inventory model owns all quantities. This adapter adds two constrained
## equipment positions; accepted inventory_model.gd and the original grid stay unchanged.
signal equipment_changed(stats: Dictionary)
@export var bag_capacity: int = 12
const EQUIPMENT = ["weapon", "armor"]

func _ready() -> void:
	capacity = bag_capacity + EQUIPMENT.size()
	super._ready()
	changed.connect(func(): equipment_changed.emit(equipment_stats()))

func _accepts(data: Dictionary, index: int) -> bool:
	if index < 0 or index >= capacity: return false
	if data.is_empty() or index < bag_capacity: return true
	if data.get("count", 0) != 1 or not definitions.has(data.get("item_id", "")): return false
	return definitions[data.item_id].get("equipment_slot") == EQUIPMENT[index - bag_capacity]

func add_item(item_id: String, count: int) -> int:
	# Restrict the accepted stacking operation to bag slots, never auto-equip a pickup.
	if count <= 0 or not definitions.has(item_id): return maxi(count, 0)
	var remaining: int = count
	var limit: int = definitions[item_id].max_stack
	for i in bag_capacity:
		var slot: Dictionary = slots[i]
		if slot.get("item_id", "") == item_id:
			var take := mini(limit - int(slot.count), remaining)
			slot.count += take
			remaining -= take
	for i in bag_capacity:
		if remaining == 0: break
		if slots[i].is_empty():
			var take := mini(limit, remaining)
			slots[i] = {"item_id": item_id, "count": take}
			remaining -= take
	if remaining != count: _commit()
	return remaining

func move_item(from: int, to: int, count: int = -1) -> bool:
	if from < 0 or to < 0 or from >= slots.size() or to >= slots.size(): return false
	if not _accepts(slots[from], to): return false
	if not slots[to].is_empty() and slots[to].get("item_id") != slots[from].get("item_id") and not _accepts(slots[to], from): return false
	return super.move_item(from, to, count)

func restore_state(data: Dictionary) -> bool:
	if not data.get("slots") is Array or data.slots.size() != capacity: return false
	for i in capacity:
		if not data.slots[i] is Dictionary or not _accepts(data.slots[i], i): return false
	return super.restore_state(data)

func equipment_stats() -> Dictionary:
	var stats := {"attack": 0, "defense": 0}
	for i in range(bag_capacity, slots.size()):
		if slots[i].is_empty(): continue
		var definition: Resource = definitions[slots[i].item_id]
		stats.attack += int(definition.get("attack_bonus"))
		stats.defense += int(definition.get("defense_bonus"))
	return stats
