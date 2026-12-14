"""Windows Core Audio session mute, strictly for this bridge's Godot child PID.
No master/device volume changes; the original per-session mute is restored.
"""
import ctypes as C,ctypes.wintypes as W,uuid
H=C.c_long;P=C.c_void_p
class GUID(C.Structure):
 _fields_=[('data',C.c_ubyte*16)]
def guid(value):return GUID.from_buffer_copy(uuid.UUID(value).bytes_le)
def invoke(pointer,index,types,*args):
 table=C.cast(pointer,C.POINTER(C.POINTER(P))).contents
 result=C.WINFUNCTYPE(H,P,*types)(table[index])(pointer,*args)
 if result<0:raise OSError('CORE_AUDIO_'+hex(result&0xffffffff))
 return result
def release(pointer):
 if pointer:invoke(pointer,2,[])
class PreviewAudio:
 def __init__(self):
  self.original={};self.applied=None
  self.ole=C.OleDLL('ole32');self.ole.CoInitializeEx.argtypes=[P,W.DWORD];self.ole.CoInitializeEx.restype=H
  self.initialized=self.ole.CoInitializeEx(None,2) in (0,1)
  self.ole.CoCreateInstance.argtypes=[C.POINTER(GUID),P,W.DWORD,C.POINTER(GUID),C.POINTER(P)];self.ole.CoCreateInstance.restype=H
  self.ole.CoTaskMemFree.argtypes=[P]
 def sessions(self,pid,hidden=None):
  refs=[];observed=[]
  try:
   enum=P();cls=guid('bcde0395-e52f-467c-8e3d-c4579291692e');iid=guid('a95664d2-9614-4f35-a746-de8db63617e6')
   result=self.ole.CoCreateInstance(C.byref(cls),None,1,C.byref(iid),C.byref(enum))
   if result<0:raise OSError('CORE_AUDIO_ENUM_'+hex(result&0xffffffff))
   refs.append(enum);device=P();invoke(enum,4,[C.c_int,C.c_int,C.POINTER(P)],0,1,C.byref(device));refs.append(device)
   manager=P();iid=guid('77aa99a0-1bd6-484f-8bc7-2c654c9a9b6f');invoke(device,3,[C.POINTER(GUID),W.DWORD,P,C.POINTER(P)],C.byref(iid),1,None,C.byref(manager));refs.append(manager)
   sessions=P();invoke(manager,5,[C.POINTER(P)],C.byref(sessions));refs.append(sessions)
   count=C.c_int();invoke(sessions,3,[C.POINTER(C.c_int)],C.byref(count))
   for i in range(count.value):
    local=[]
    try:
     control=P();invoke(sessions,4,[C.c_int,C.POINTER(P)],i,C.byref(control));local.append(control)
     control2=P();iid=guid('bfb7ff88-7239-4fc9-8fa2-07c950be9c6d');invoke(control,0,[C.POINTER(GUID),C.POINTER(P)],C.byref(iid),C.byref(control2));local.append(control2)
     actual=W.DWORD();single_process=invoke(control2,14,[C.POINTER(W.DWORD)],C.byref(actual))
     if single_process!=0 or actual.value!=pid:continue
     identifier=P();invoke(control2,13,[C.POINTER(P)],C.byref(identifier))
     try:key=C.wstring_at(identifier)
     finally:self.ole.CoTaskMemFree(identifier)
     volume=P();iid=guid('87ce5498-68d6-44e5-9215-6da47ef883d8');invoke(control,0,[C.POINTER(GUID),C.POINTER(P)],C.byref(iid),C.byref(volume));local.append(volume)
     muted=W.BOOL();invoke(volume,6,[C.POINTER(W.BOOL)],C.byref(muted));before=bool(muted.value)
     if hidden is not None:
      if hidden:
       if key not in self.original:self.original[key]=before
       desired=True
      else:desired=self.original.get(key,before)
      if desired!=before:invoke(volume,5,[W.BOOL,P],desired,None)
      invoke(volume,6,[C.POINTER(W.BOOL)],C.byref(muted))
      if not hidden:self.original.pop(key,None)
     observed.append({'pid':pid,'muted':bool(muted.value)})
    finally:
     for ptr in reversed(local):release(ptr)
   return observed
  finally:
   for ptr in reversed(refs):release(ptr)
 def set_hidden(self,pid,hidden):
  if self.applied==(pid,hidden):return None
  found=self.sessions(pid,hidden)
  if found:self.applied=(pid,hidden)
  return found
 def close(self):
  if self.initialized:self.ole.CoUninitialize()
