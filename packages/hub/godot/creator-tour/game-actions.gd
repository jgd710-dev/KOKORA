extends RefCounted
# Explicit game registration only. No script scanning, method names or code from IPC.
var entries: Dictionary = {}
var revision: int = 0
var snapshot: Array = []
var announce: Callable
var session_id: String
var scene_path: String
var id_pattern := RegEx.new()

func _init(session: String, scene: String, publish: Callable):
	session_id=session;scene_path=scene;announce=publish
	id_pattern.compile("^[a-z][a-z0-9_.-]{0,63}$")

func register_action(id: String, label: String, callback: Callable, available: Callable) -> bool:
	if not id_pattern.search(id) or label.is_empty() or label.length()>40 or not callback.is_valid() or not available.is_valid():return false
	if entries.size()>=32 and not entries.has(id):return false
	entries[id]={"label":label,"callback":callback,"available":available}
	sync()
	return true

func unregister_action(id: String):
	entries.erase(id);sync()

func sync(force: bool=false):
	var next: Array = []
	for id in entries.keys():
		var entry:Dictionary=entries[id]
		if not entry.callback.is_valid() or not entry.available.is_valid():
			entries.erase(id);continue
		var available=entry.available.call()
		next.append({"id":id,"label":entry.label,"enabled":available is bool and available})
	if not force and next==snapshot:return
	snapshot=next;revision+=1
	announce.call({"schemaVersion":1,"previewSession":session_id,"scenePath":scene_path,"revision":revision,"actions":snapshot.duplicate(true)})

func execute(id: String, expected_revision: int, session: String) -> Dictionary:
	sync()
	if session!=session_id or expected_revision!=revision:return {"ok":false,"message":"游戏操作清单已变化，请使用当前按钮，勿重复提交旧请求。"}
	if not entries.has(id):return {"ok":false,"message":"游戏未登记此操作。"}
	var entry:Dictionary=entries[id]
	if not entry.callback.is_valid() or not entry.available.is_valid() or entry.available.call()!=true:return {"ok":false,"message":"当前游戏状态下此操作不可用。"}
	entry.callback.call()
	sync()
	return {"ok":true,"message":entry.label+"操作已由游戏执行。","operationId":id}

func clear():
	entries.clear();sync(true)
