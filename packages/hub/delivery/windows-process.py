"""Windows process identity adapter. Bundled Python stdlib only; no PowerShell.
No environment is read and raw identity output must not be logged. Stop requires a matching
path, creation time and command token on the same held Windows process handle.
"""
import ctypes as c
from ctypes import wintypes as w
import datetime as dt
import json
import ntpath
import sys

k = c.WinDLL("kernel32", use_last_error=True)
u = c.WinDLL("user32", use_last_error=True)
n = c.WinDLL("ntdll")
HANDLE = w.HANDLE
k.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
k.OpenProcess.restype = HANDLE
k.CloseHandle.argtypes = [HANDLE]
k.QueryFullProcessImageNameW.argtypes = [HANDLE, w.DWORD, w.LPWSTR, c.POINTER(w.DWORD)]
k.GetProcessTimes.argtypes = [HANDLE] + [c.POINTER(w.FILETIME)] * 4
k.WaitForSingleObject.argtypes = [HANDLE, w.DWORD]
k.WaitForSingleObject.restype = w.DWORD
k.TerminateProcess.argtypes = [HANDLE, w.UINT]
k.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]
k.CreateToolhelp32Snapshot.restype = HANDLE
n.NtQueryInformationProcess.argtypes = [HANDLE, w.ULONG, c.c_void_p, w.ULONG, c.POINTER(w.ULONG)]
n.NtQueryInformationProcess.restype = w.LONG
class UNICODE_STRING(c.Structure):
    _fields_ = [("Length", w.USHORT), ("MaximumLength", w.USHORT), ("Buffer", c.c_void_p)]
class ENTRY(c.Structure):
    _fields_ = [("dwSize",w.DWORD),("cntUsage",w.DWORD),("pid",w.DWORD),
                ("heap",c.c_size_t),("module",w.DWORD),("threads",w.DWORD),
                ("parent",w.DWORD),("priority",w.LONG),("flags",w.DWORD),("name",w.WCHAR*260)]
k.Process32FirstW.argtypes = [HANDLE,c.POINTER(ENTRY)]
k.Process32NextW.argtypes = [HANDLE,c.POINTER(ENTRY)]
CALLBACK = c.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
u.EnumWindows.argtypes = [CALLBACK,w.LPARAM]
u.GetWindowThreadProcessId.argtypes = [w.HWND,c.POINTER(w.DWORD)]
u.IsWindowVisible.argtypes = [w.HWND]
u.GetWindow.argtypes = [w.HWND,w.UINT]
u.GetWindow.restype = w.HWND
u.PostMessageW.argtypes = [w.HWND,w.UINT,w.WPARAM,w.LPARAM]

def main_window(pid):
    found = []
    @CALLBACK
    def visit(hwnd, _):
        actual = w.DWORD()
        u.GetWindowThreadProcessId(hwnd,c.byref(actual))
        if actual.value == pid and u.IsWindowVisible(hwnd) and not u.GetWindow(hwnd,4):
            found.append(int(hwnd))
            return False
        return True
    u.EnumWindows(visit,0)
    return found[0] if found else 0

def command_line(handle):
    size = w.ULONG()
    n.NtQueryInformationProcess(handle,60,None,0,c.byref(size))
    if not 0 < size.value <= 1024*1024:
        raise RuntimeError("PROCESS_COMMAND_LINE_UNAVAILABLE")
    buf = c.create_string_buffer(size.value)
    status = n.NtQueryInformationProcess(handle,60,buf,len(buf),c.byref(size))
    if status != 0:
        raise RuntimeError("PROCESS_COMMAND_LINE_UNAVAILABLE")
    value = UNICODE_STRING.from_buffer(buf)
    address = value.Buffer or 0
    if value.Length % 2 or address < c.addressof(buf) or address + value.Length > c.addressof(buf) + len(buf):
        raise RuntimeError("PROCESS_COMMAND_LINE_INVALID")
    return c.wstring_at(address,value.Length//2)

def open_process(pid, terminate=False):
    if not isinstance(pid,int) or pid <= 0:
        raise RuntimeError("PROCESS_ID_INVALID")
    handle = k.OpenProcess(0x1000 | 0x100000 | (1 if terminate else 0),False,pid)
    if not handle:
        error = c.get_last_error()
        if error == 87:
            return None
        # Access denied: the PID belongs to a process of another user / the system (e.g. a reused PID). KOKORA's own children always open.
        if error == 5:
            raise RuntimeError("PROCESS_ACCESS_DENIED")
        raise RuntimeError("PROCESS_IDENTITY_UNREADABLE")
    return handle

def read_handle(handle,pid):
    if k.WaitForSingleObject(handle,0) == 0:
        return None
    length = w.DWORD(32768)
    image = c.create_unicode_buffer(length.value)
    times = [w.FILETIME() for _ in range(4)]
    if not k.QueryFullProcessImageNameW(handle,0,image,c.byref(length)) or not k.GetProcessTimes(handle,*[c.byref(x) for x in times]):
        if k.WaitForSingleObject(handle,0) == 0:
            return None
        raise RuntimeError("PROCESS_IDENTITY_UNREADABLE")
    ticks = (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime
    # Match existing CIM/.NET ledgers: microsecond precision, seven ISO digits.
    stamp = dt.datetime(1601,1,1,tzinfo=dt.timezone.utc) + dt.timedelta(microseconds=ticks//10)
    text = stamp.strftime("%Y-%m-%dT%H:%M:%S.") + ("%06d0Z" % stamp.microsecond)
    cmd = command_line(handle)
    hwnd = main_window(pid)
    return dict(pid=pid,exe=image.value,startedAt=text,commandLine=cmd,hasWindow=bool(hwnd),handle=hwnd)

def inspect(pid):
    handle = open_process(pid)
    if not handle:
        return None
    try:
        return read_handle(handle,pid)
    finally:
        k.CloseHandle(handle)

def snapshot():
    handle = k.CreateToolhelp32Snapshot(2,0)
    if handle == c.c_void_p(-1).value:
        raise RuntimeError("PROCESS_SNAPSHOT_FAILED")
    result = []
    try:
        entry = ENTRY()
        entry.dwSize = c.sizeof(entry)
        if not k.Process32FirstW(handle,c.byref(entry)):
            raise RuntimeError("PROCESS_SNAPSHOT_FAILED")
        while True:
            if entry.name.lower() in ("node.exe","opencode.exe","kokora.exe"):
                try:
                    item = inspect(entry.pid)
                except RuntimeError:
                    item = dict(pid=entry.pid,error="PROCESS_IDENTITY_UNREADABLE")
                if item:
                    item.update(parentPid=entry.parent,name=entry.name)
                    result.append(item)
            if not k.Process32NextW(handle,c.byref(entry)):
                if c.get_last_error() != 18:
                    raise RuntimeError("PROCESS_SNAPSHOT_FAILED")
                break
        return result
    finally:
        k.CloseHandle(handle)

def same(record,live):
    return (live is not None and live["pid"] == record["pid"] and
            ntpath.normcase(ntpath.abspath(live["exe"])) == ntpath.normcase(ntpath.abspath(record["exe"])) and
            live["startedAt"] == record["startedAt"] and bool(record.get("token")) and
            record["token"] in live["commandLine"])

def stop(record):
    pid = record["pid"]
    handle = open_process(pid,True)
    if not handle:
        return dict(stopped=True,alreadyExited=True)
    try:
        live = read_handle(handle,pid)
        if live is None:
            return dict(stopped=True,alreadyExited=True)
        if not same(record,live):
            raise RuntimeError("PROCESS_IDENTITY_MISMATCH")
        if live["handle"]:
            u.PostMessageW(live["handle"],16,0,0)
        if k.WaitForSingleObject(handle,4000) == 0:
            return dict(stopped=True,method="window_close")
        if not same(record,read_handle(handle,pid)):
            raise RuntimeError("PROCESS_IDENTITY_CHANGED")
        if not k.TerminateProcess(handle,1) or k.WaitForSingleObject(handle,5000) != 0:
            raise RuntimeError("OWNED_PROCESS_STOP_FAILED")
        return dict(stopped=True,method="owned_process_termination")
    finally:
        k.CloseHandle(handle)

if __name__ == "__main__":
    try:
        action = sys.argv[1]
        value = inspect(int(sys.argv[2])) if action == "inspect" else snapshot() if action == "snapshot" else stop(json.load(sys.stdin)) if action == "stop" else None
        if action not in ("inspect","snapshot","stop"):
            raise RuntimeError("PROCESS_ACTION_INVALID")
        print(json.dumps(value,ensure_ascii=True,separators=(",",":")))
    except Exception as error:
        # No raw command lines, environment variables or traceback in error output.
        sys.stderr.write(str(error) if isinstance(error,RuntimeError) else "WINDOWS_PROCESS_CHECK_FAILED")
        sys.exit(1)

