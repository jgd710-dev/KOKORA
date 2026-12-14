extends RefCounted
## KOKORA terrain helper (TERRAIN-001): make a TileSet with a terrain from an atlas image, and paint a rectangle of terrain whose edges connect by themselves.
## Uses only Godot's built-in TileSet terrain system (no plugin). Typical use:
##   var tools = <this script>               # the imported script resource, loaded by your own script
##   var tileset = tools.make_tileset(atlas_texture, Vector2i(16, 16), "sides16")
##   layer.tile_set = tileset                 # layer is a TileMapLayer
##   tools.paint_rect(layer, Rect2i(0, 10, 20, 3))    # 20 wide, 3 high ground block, edges connect
## Every function reports problems with push_error("TERRAIN_...") and returns an empty result; nothing here changes project settings.

const SIDES16 := "sides16"   ## 4x4 atlas, 16 tiles; the tile at column x, row y shows the neighbours given by number n = y*4 + x: +1 = connects upward, +2 = right, +4 = down, +8 = left
const FILL := "fill"         ## every tile in the atlas is a full ground tile (variants); good for a plain repeating floor
const BIT_TOP := 1
const BIT_RIGHT := 2
const BIT_BOTTOM := 4
const BIT_LEFT := 8

## Build a TileSet with one terrain set (match sides) and one terrain (id 0) from `atlas`, cut into `tile_size` cells.
static func make_tileset(atlas: Texture2D, tile_size: Vector2i, layout: String = SIDES16, terrain_name: String = "ground", color: Color = Color(0.4, 0.6, 0.3)) -> TileSet:
	if atlas == null:
		push_error("TERRAIN_ATLAS_MISSING the atlas texture is null (was the image imported?)")
		return null
	if tile_size.x <= 0 or tile_size.y <= 0:
		push_error("TERRAIN_TILE_SIZE_INVALID tile_size must be positive")
		return null
	var columns: int = atlas.get_width() / tile_size.x
	var rows: int = atlas.get_height() / tile_size.y
	if columns < 1 or rows < 1:
		push_error("TERRAIN_ATLAS_TOO_SMALL the image is smaller than one tile")
		return null
	if layout == SIDES16 and (columns != 4 or rows != 4):
		push_error("TERRAIN_LAYOUT_MISMATCH sides16 needs a 4x4 atlas of tiles, this image has %dx%d tiles of %s" % [columns, rows, tile_size])
		return null
	if layout != SIDES16 and layout != FILL:
		push_error("TERRAIN_LAYOUT_UNKNOWN use \"sides16\" or \"fill\"")
		return null
	var tileset := TileSet.new()
	tileset.tile_size = tile_size
	tileset.add_terrain_set()
	tileset.set_terrain_set_mode(0, TileSet.TERRAIN_MODE_MATCH_SIDES)
	tileset.add_terrain(0)
	tileset.set_terrain_name(0, 0, terrain_name)
	tileset.set_terrain_color(0, 0, color)
	var source := TileSetAtlasSource.new()
	source.texture = atlas
	source.texture_region_size = tile_size
	tileset.add_source(source)
	for y in rows:
		for x in columns:
			var cell := Vector2i(x, y)
			source.create_tile(cell)
			var data: TileData = source.get_tile_data(cell, 0)
			data.terrain_set = 0
			data.terrain = 0
			var mask := 15 if layout == FILL else y * 4 + x
			data.set_terrain_peering_bit(TileSet.CELL_NEIGHBOR_TOP_SIDE, 0 if mask & BIT_TOP else -1)
			data.set_terrain_peering_bit(TileSet.CELL_NEIGHBOR_RIGHT_SIDE, 0 if mask & BIT_RIGHT else -1)
			data.set_terrain_peering_bit(TileSet.CELL_NEIGHBOR_BOTTOM_SIDE, 0 if mask & BIT_BOTTOM else -1)
			data.set_terrain_peering_bit(TileSet.CELL_NEIGHBOR_LEFT_SIDE, 0 if mask & BIT_LEFT else -1)
	tileset.set_meta("kokora_layout", layout)
	return tileset

## Fill `rect` (in cell coordinates) with terrain; neighbouring cells of the same terrain, also from earlier calls, are connected. Returns the painted cells.
static func paint_rect(layer: TileMapLayer, rect: Rect2i, terrain_set: int = 0, terrain: int = 0) -> Array[Vector2i]:
	var cells: Array[Vector2i] = []
	if layer == null or layer.tile_set == null:
		push_error("TERRAIN_NO_TILESET set layer.tile_set (from make_tileset) before painting")
		return cells
	if layer.tile_set.get_terrain_sets_count() <= terrain_set:
		push_error("TERRAIN_NO_TERRAIN_SET the TileSet has no terrain set %d" % terrain_set)
		return cells
	for y in range(rect.position.y, rect.end.y):
		for x in range(rect.position.x, rect.end.x):
			cells.append(Vector2i(x, y))
	if layer.tile_set.get_meta("kokora_layout", "") == FILL:
		# a plain repeating floor has no edge tiles to choose between: place the atlas tiles directly, varied but stable per cell
		var source := layer.tile_set.get_source(layer.tile_set.get_source_id(0)) as TileSetAtlasSource
		var count := source.get_tiles_count()
		for c in cells:
			var pick: int = absi(hash(c)) % count
			layer.set_cell(c, layer.tile_set.get_source_id(0), source.get_tile_id(pick))
		return cells
	layer.set_cells_terrain_connect(cells, terrain_set, terrain)
	return cells

## A horizontal strip of ground (a platform or a floor): from column `from_x` to `to_x` (both included), top row `y`, `thickness` rows.
static func paint_strip(layer: TileMapLayer, from_x: int, to_x: int, y: int, thickness: int = 1) -> Array[Vector2i]:
	return paint_rect(layer, Rect2i(from_x, y, to_x - from_x + 1, thickness))

## Remove the terrain from `rect` and let the neighbours reconnect.
static func erase_rect(layer: TileMapLayer, rect: Rect2i) -> void:
	for y in range(rect.position.y, rect.end.y):
		for x in range(rect.position.x, rect.end.x):
			layer.erase_cell(Vector2i(x, y))
	if layer.tile_set != null and layer.tile_set.get_meta("kokora_layout", "") == FILL:
		return
	var around: Array[Vector2i] = []
	for y in range(rect.position.y - 1, rect.end.y + 1):
		for x in range(rect.position.x - 1, rect.end.x + 1):
			var c := Vector2i(x, y)
			if layer.get_cell_source_id(c) != -1:
				around.append(c)
	if not around.is_empty():
		# Measured on Godot 4.7.2: asking the cells next to the hole to reconnect in place leaves the one on the left with its old connection.
		# Taking those cells out and painting them again gives the right result, so do that.
		for c in around:
			layer.erase_cell(c)
		layer.set_cells_terrain_connect(around, 0, 0)

## For checks: which sides of the tile at `cell` connect to a neighbour (sides16 atlases only): a number made of BIT_TOP=1, BIT_RIGHT=2, BIT_BOTTOM=4, BIT_LEFT=8. -1 for an empty cell.
static func connection_mask(layer: TileMapLayer, cell: Vector2i) -> int:
	if layer.get_cell_source_id(cell) == -1:
		return -1
	var atlas := layer.get_cell_atlas_coords(cell)
	return atlas.y * 4 + atlas.x

## For checks: print the painted area as a grid of connection numbers (one line per row, "." for empty). Prints "TERRAIN_GRID <row>" lines.
static func print_grid(layer: TileMapLayer, rect: Rect2i) -> Array:
	var rows: Array = []
	for y in range(rect.position.y, rect.end.y):
		var parts: PackedStringArray = []
		for x in range(rect.position.x, rect.end.x):
			var m := connection_mask(layer, Vector2i(x, y))
			parts.append("." if m < 0 else "%x" % m)
		rows.append(" ".join(parts))
		print("TERRAIN_GRID ", " ".join(parts))
	return rows
