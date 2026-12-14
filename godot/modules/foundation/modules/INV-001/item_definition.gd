extends Resource
@export var item_id: String = ""
@export var display_name: String = ""
@export_multiline var description: String = ""
@export var icon: Texture2D
@export_range(1, 999) var max_stack: int = 20
@export var consumable: bool = false
