extends SceneTree
# Shared media decoding; frame order/alpha remain unchanged.
func _initialize():
 var job=JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
 var result=[]
 for item in job.images:
  var image=Image.load_from_file(item.file)
  if image==null or image.get_width()>8192 or image.get_height()>8192:quit(1);return
  var cells=item.get("cells",[{"name":item.name,"rect":[0,0,image.get_width(),image.get_height()]}])
  for cell in cells:
   var r=cell.rect
   if r[0]<0 or r[1]<0 or r[2]<=0 or r[3]<=0 or r[0]+r[2]>image.get_width() or r[1]+r[3]>image.get_height():quit(1);return
   var frame=image.get_region(Rect2i(r[0],r[1],r[2],r[3]))
   var file=job.output+"/frame_"+str(result.size())+".png"
   if frame.save_png(file)!=OK:quit(1);return
   var box=frame.get_used_rect()
   result.append({"name":cell.name,"file":file,"size":[frame.get_width(),frame.get_height()],"bbox":[box.position.x,box.position.y,box.end.x,box.end.y],"alpha":frame.detect_alpha()!=Image.ALPHA_NONE,"sha256":FileAccess.get_sha256(file)})
 print("KOKORA_ANIMATION_IMAGES:",JSON.stringify(result))
 quit(0)
