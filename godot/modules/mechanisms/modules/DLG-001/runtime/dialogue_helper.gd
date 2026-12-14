extends Node
## KOKORA helper for the Dialogue Manager plugin (optional, plain GDScript, no plugin source is touched).
## Walks one dialogue and prints every line, so a headless run can show the dialogue really works.
##   var helper = <this script>.new()
##   add_child(helper)
##   var lines = await helper.play(your_dialogue_resource, "start")   # the resource of a .dialogue file, loaded by your own script
## Prints: DLG_LINE <speaker>: <text>, DLG_CHOICE <index> <text>, DLG_END. Errors are printed as DLG_ERROR <reason>.
signal finished(lines: Array)

## choice_index: which response to take when a line has responses (0 = the first one). Out of range falls back to the last one.
func play(resource, cue: String = "start", choice_index: int = 0, extra_game_states: Array = []) -> Array:
	var said: Array = []
	var manager = get_node_or_null("/root/DialogueManager")
	if manager == null:
		printerr("DLG_ERROR autoload DialogueManager is missing: the Dialogue Manager plugin is not enabled or its autoload path is wrong")
		finished.emit(said)
		return said
	if resource == null:
		printerr("DLG_ERROR dialogue resource is null: the .dialogue file was not imported or the path is wrong")
		finished.emit(said)
		return said
	var next_cue: String = cue
	var guard := 0
	while guard < 500:
		guard += 1
		var line = await manager.get_next_dialogue_line(resource, next_cue, extra_game_states)
		if line == null:
			break
		print("DLG_LINE ", line.character, ": ", line.text)
		said.append({"character": line.character, "text": line.text})
		if line.responses.size() > 0:
			for i in line.responses.size():
				print("DLG_CHOICE ", i, " ", line.responses[i].text)
			var pick = clampi(choice_index, 0, line.responses.size() - 1)
			next_cue = line.responses[pick].next_id
		else:
			next_cue = line.next_id
	print("DLG_END")
	finished.emit(said)
	return said
