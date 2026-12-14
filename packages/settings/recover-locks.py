"""One-shot Windows recovery of exactly two empty legacy lock files. No tasks are retried."""
import ctypes, json, pathlib, sys
from ctypes import wintypes as w
k=ctypes.WinDLL('kernel32',use_last_error=True)
k.CreateFileW.argtypes=[w.LPCWSTR,w.DWORD,w.DWORD,ctypes.c_void_p,w.DWORD,w.DWORD,w.HANDLE];k.CreateFileW.restype=w.HANDLE
k.GetFileAttributesW.argtypes=[w.LPCWSTR];k.GetFileAttributesW.restype=w.DWORD
k.GetFileSizeEx.argtypes=[w.HANDLE,ctypes.POINTER(ctypes.c_longlong)];k.GetFileSizeEx.restype=w.BOOL
k.SetFileInformationByHandle.argtypes=[w.HANDLE,ctypes.c_int,ctypes.c_void_p,w.DWORD];k.SetFileInformationByHandle.restype=w.BOOL
k.CloseHandle.argtypes=[w.HANDLE];k.CloseHandle.restype=w.BOOL
base=pathlib.Path(sys.argv[1]).absolute();state=base/'work'/'foundation-r4';rows=[]
class Disposition(ctypes.Structure):_fields_=[('delete',ctypes.c_ubyte)]
for name in ['projects.json.lock','settings-operation.lock']:
    file=state/name
    if not file.exists():rows.append({'file':name,'state':'ABSENT'});continue
    if state.resolve()!=state or file.is_symlink() or k.GetFileAttributesW(str(file))&0x410:
        rows.append({'file':name,'state':'UNSAFE_PRESERVED'});continue
    handle=k.CreateFileW(str(file),0x80000000|0x10000,0,None,3,0x00200000|0x80,None)
    if handle==ctypes.c_void_p(-1).value:
        code=ctypes.get_last_error();rows.append({'file':name,'state':'ACTIVE_PRESERVED' if code==32 else 'BLOCKED_PRESERVED','win32':code});continue
    try:
        size=ctypes.c_longlong()
        if not k.GetFileSizeEx(handle,ctypes.byref(size)) or size.value!=0:
            rows.append({'file':name,'state':'UNKNOWN_CONTENT_PRESERVED'});continue
        info=Disposition(1)
        if not k.SetFileInformationByHandle(handle,4,ctypes.byref(info),ctypes.sizeof(info)):
            rows.append({'file':name,'state':'BLOCKED_PRESERVED','win32':ctypes.get_last_error()});continue
        rows.append({'file':name,'state':'RECOVERED','proof':'exclusive Windows handle; empty known lock; delete-on-handle-close'})
    finally:k.CloseHandle(handle)
print(json.dumps({'schemaVersion':1,'locks':rows}))
