import ctypes as C,ctypes.wintypes as W,json,subprocess,sys,time,threading,queue,os
from pathlib import Path
import socket
import importlib.util
def stop_owned_game(game, request_close, pump, grace=5.0, forced=1.5):
 start=time.perf_counter()
 if not game or game.poll() is not None:return {'forced':False,'ms':(time.perf_counter()-start)*1000}
 deadline=start+grace;close_sent=False
 while game.poll() is None and time.perf_counter()<deadline:
  if not close_sent:close_sent=request_close() is not False
  pump();time.sleep(.01)
 forced_stop=game.poll() is None
 if forced_stop:
  game.terminate()
  game.wait(timeout=forced)
 return {'forced':forced_stop,'ms':(time.perf_counter()-start)*1000}

_audio_spec=importlib.util.spec_from_file_location('preview_audio',Path(__file__).with_name('audio.py'));_audio_module=importlib.util.module_from_spec(_audio_spec);_audio_spec.loader.exec_module(_audio_module);audio=_audio_module.PreviewAudio()
U=C.windll.user32;U.SetProcessDpiAwarenessContext(C.c_void_p(-4))
U.CreateWindowExW.argtypes=[W.DWORD,W.LPCWSTR,W.LPCWSTR,W.DWORD,C.c_int,C.c_int,C.c_int,C.c_int,W.HWND,W.HMENU,W.HINSTANCE,C.c_void_p];U.CreateWindowExW.restype=W.HWND
U.SetWindowPos.argtypes=[W.HWND,W.HWND,C.c_int,C.c_int,C.c_int,C.c_int,W.UINT]
U.GetParent.argtypes=[W.HWND];U.GetParent.restype=W.HWND
U.GetWindowThreadProcessId.argtypes=[W.HWND,C.POINTER(W.DWORD)]
U.ShowWindowAsync.argtypes=[W.HWND,C.c_int];U.ShowWindowAsync.restype=W.BOOL
U.ShowWindow.argtypes=[W.HWND,C.c_int];U.SetFocus.argtypes=[W.HWND];U.GetDpiForWindow.argtypes=[W.HWND]
U.SetForegroundWindow.argtypes=[W.HWND];U.GetWindowRect.argtypes=[W.HWND,C.POINTER(W.RECT)]
U.SetParent.argtypes=[W.HWND,W.HWND];U.SetParent.restype=W.HWND
U.GetWindowLongPtrW.argtypes=[W.HWND,C.c_int];U.GetWindowLongPtrW.restype=C.c_ssize_t
U.SetWindowLongPtrW.argtypes=[W.HWND,C.c_int,C.c_ssize_t];U.SetWindowLongPtrW.restype=C.c_ssize_t
U.GetForegroundWindow.restype=W.HWND;U.IsWindowVisible.argtypes=[W.HWND]
U.IsWindow.argtypes=[W.HWND];U.GetWindow.argtypes=[W.HWND,W.UINT];U.GetWindow.restype=W.HWND
K=C.windll.kernel32
K.CreateEventW.argtypes=[C.c_void_p,W.BOOL,W.BOOL,W.LPCWSTR];K.CreateEventW.restype=W.HANDLE
K.SetEvent.argtypes=[W.HANDLE];K.CloseHandle.argtypes=[W.HANDLE]
U.MsgWaitForMultipleObjects.argtypes=[W.DWORD,C.POINTER(W.HANDLE),W.BOOL,W.DWORD,W.DWORD]
wake=K.CreateEventW(None,False,False,None)
if not wake:raise C.WinError()
wake_handles=(W.HANDLE*1)(wake)
U.GetClassNameW.argtypes=[W.HWND,W.LPWSTR,C.c_int]
U.SendMessageTimeoutW.argtypes=[W.HWND,W.UINT,W.WPARAM,W.LPARAM,W.UINT,W.UINT,C.POINTER(C.c_size_t)];U.SendMessageTimeoutW.restype=W.LPARAM
U.PostMessageW.argtypes=[W.HWND,W.UINT,W.WPARAM,W.LPARAM];U.DestroyWindow.argtypes=[W.HWND]
CB=C.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)
U.EnumChildWindows.argtypes=[W.HWND,CB,W.LPARAM];U.EnumWindows.argtypes=[CB,W.LPARAM]
U.ClientToScreen.argtypes=[W.HWND,C.POINTER(W.POINT)]
U.IsIconic.argtypes=[W.HWND]
class _JobBasic(C.Structure):_fields_=[('PerProcessUserTimeLimit',C.c_longlong),('PerJobUserTimeLimit',C.c_longlong),('LimitFlags',W.DWORD),('MinimumWorkingSetSize',C.c_size_t),('MaximumWorkingSetSize',C.c_size_t),('ActiveProcessLimit',W.DWORD),('Affinity',C.c_size_t),('PriorityClass',W.DWORD),('SchedulingClass',W.DWORD)]
class _JobIo(C.Structure):_fields_=[(n,C.c_ulonglong) for n in ('ReadOperationCount','WriteOperationCount','OtherOperationCount','ReadTransferCount','WriteTransferCount','OtherTransferCount')]
class _JobExtended(C.Structure):_fields_=[('Basic',_JobBasic),('Io',_JobIo),('ProcessMemoryLimit',C.c_size_t),('JobMemoryLimit',C.c_size_t),('PeakProcessMemoryUsed',C.c_size_t),('PeakJobMemoryUsed',C.c_size_t)]
def kill_with_bridge(process):
 # The game is bound to a job that dies with this bridge: however the bridge ends (stop, crash, being terminated by the host),
 # the game it started cannot outlive it. Only this one process is assigned; editors or other Godot instances are never touched.
 K.CreateJobObjectW.argtypes=[C.c_void_p,W.LPCWSTR];K.CreateJobObjectW.restype=W.HANDLE
 K.SetInformationJobObject.argtypes=[W.HANDLE,C.c_int,C.c_void_p,W.DWORD];K.AssignProcessToJobObject.argtypes=[W.HANDLE,W.HANDLE]
 job=K.CreateJobObjectW(None,None)
 if not job:raise C.WinError()
 info=_JobExtended();info.Basic.LimitFlags=0x2000
 if not K.SetInformationJobObject(job,9,C.byref(info),C.sizeof(info)):raise C.WinError()
 if not K.AssignProcessToJobObject(job,int(process._handle)):raise C.WinError()
 return job
U.GetClientRect.argtypes=[W.HWND,C.POINTER(W.RECT)]
HOOK=C.WINFUNCTYPE(None,W.HANDLE,W.DWORD,W.HWND,W.LONG,W.LONG,W.DWORD,W.DWORD)
U.SetWinEventHook.argtypes=[W.DWORD,W.DWORD,W.HMODULE,HOOK,W.DWORD,W.DWORD,W.DWORD];U.SetWinEventHook.restype=W.HANDLE
U.UnhookWinEvent.argtypes=[W.HANDLE]
DIAG=os.environ.get('KOKORA_R5_DIAG')=='1';COUNT={};LOOP={'last':0.0,'max':0.0,'n':0,'emit':0.0}
def measured_native(name):
 fn=getattr(U,name)
 def call(*args):
  began=time.perf_counter()
  if DIAG:COUNT[name]=COUNT.get(name,0)+1
  result=fn(*args)
  ms=(time.perf_counter()-began)*1000
  if ms>=20:emit(kind='p1-stage',stage='win32-call',api=name,durationMs=ms)
  return result
 return call
for _name in ['CreateWindowExW','SetWindowPos','SetParent','ShowWindow','DestroyWindow','SetFocus']:
 setattr(U,_name,measured_native(_name))
owner=0;requested=True;hook=None;owner_hooks=[];last_budget_visibility=None;last_base_sent=None;owner_pid=W.DWORD();aux_windows=set()
layout={'insetsCss':[21,141,21,151],'zoom':1.0};latest_layout={}
geometry_dirty=False;visibility_dirty=False;last_geometry=None;last_child_size=None
last_foreground=0;last_deferred_emit=0;zorder_pending=False;container_front_seen=0
native_event_at=0;geometry_source='initial';geometry_count=0
def mark_geometry(source):
 global geometry_dirty,native_event_at,geometry_source
 if not geometry_dirty:native_event_at=time.perf_counter()
 geometry_dirty=True;geometry_source=source
_placement_spec=importlib.util.spec_from_file_location('preview_placement',Path(__file__).with_name('placement.py'));placement=importlib.util.module_from_spec(_placement_spec);_placement_spec.loader.exec_module(placement)
web_widget=0;last_place_info=None
def web_rect():
 # Screen rect of the web contents (Chrome_RenderWidgetHostHWND, the largest visible one under the owner). The page's coordinates start here,
 # not at the owner's client origin (the Electron menu bar is inside the client area). Falls back to the client area if it is not found.
 global web_widget
 if not (web_widget and U.IsWindow(web_widget) and U.GetParent(web_widget)==owner):
  found=[]
  @CB
  def cb(h,_):
   n=C.create_unicode_buffer(64);U.GetClassNameW(h,n,64)
   if n.value=='Chrome_RenderWidgetHostHWND' and U.IsWindowVisible(h):
    r=W.RECT();U.GetWindowRect(h,C.byref(r));found.append(((r.right-r.left)*(r.bottom-r.top),int(h)))
   return True
  U.EnumChildWindows(owner,cb,0);web_widget=max(found)[1] if found else 0
 if web_widget:
  r=W.RECT();U.GetWindowRect(web_widget,C.byref(r))
  if r.right>r.left and r.bottom>r.top:return [r.left,r.top,r.right-r.left,r.bottom-r.top]
 r=W.RECT();U.GetClientRect(owner,C.byref(r));pt=W.POINT(0,0);U.ClientToScreen(owner,C.byref(pt));return [pt.x,pt.y,r.right,r.bottom]
def expected_rect():
 global last_place_info
 rect,last_place_info=placement.place(web_rect(),layout,U.GetDpiForWindow(owner)/96*layout.get('zoom',1.0))
 return rect
def child_responsive():
 # Bounded (25 ms) probe of the game's window thread; a stalled Godot makes a synchronous SetWindowPos of its parent block for the whole stall.
 return not child or bool(U.SendMessageTimeoutW(child,0,0,0,2,25,C.byref(C.c_size_t())))
def apply_geometry():
 global geometry_dirty,last_geometry,last_child_size,geometry_count,last_deferred_emit,last_base_sent
 if not container or not owner:return
 geometry_dirty=False
 if U.IsIconic(owner):sync_visibility();return
 start=time.perf_counter();target=expected_rect()
 if (target!=last_geometry or (child and target[2:]!=last_child_size)) and not child_responsive():
  # Keep the newest target (re-read on every retry) and let visibility/stop commands run now; the geometry is applied once the game answers again.
  geometry_dirty=True
  if time.perf_counter()-last_deferred_emit>=1:last_deferred_emit=time.perf_counter();emit(kind='geometry-deferred',reason='game-window-unresponsive',source=geometry_source)
  sync_visibility();return
 if target!=last_geometry:
  if not U.SetWindowPos(container,None,*target,0x214):raise C.WinError()
  last_geometry=target;geometry_count+=1
 if child and target[2:]!=last_child_size:
  # Cross-process resize is asynchronous: the game cannot block the owner tracking loop.
  U.SetWindowPos(child,None,0,0,*target[2:],0x4214);last_child_size=target[2:]
 bp=(last_place_info or {}).get('basePx')
 if game and game.poll() is None and control_port and bp and bp!=last_base_sent:
  control_socket.sendto(json.dumps({'action':'view-base','id':'view-base','token':config['controlToken'],'size':bp}).encode(),('127.0.0.1',control_port));last_base_sent=bp
 r=W.RECT();U.GetWindowRect(container,C.byref(r));actual=[r.left,r.top,r.right-r.left,r.bottom-r.top]
 info=last_place_info or {}
 # Post-placement check against the page's toolbar edge; a correction (container pushed below the toolbar) is always logged.
 if info.get('overlapPx'):emit(kind='geometry-overlap-corrected',overlapPx=info['overlapPx'],target=target,source=geometry_source)
 emit(kind='geometry',source=geometry_source,target=target,actual=actual,errorPx=max(abs(a-b) for a,b in zip(actual,target)),origin=info.get('origin'),scale=info.get('scale'),web=info.get('web'),
      eventToAppliedMs=(time.perf_counter()-native_event_at)*1000,applyMs=(time.perf_counter()-start)*1000,
      elapsedMs=(time.perf_counter()-t0)*1000,count=geometry_count)
 sync_visibility()
@HOOK
def owner_changed(h,event,hwnd,obj,childid,thread,stamp):
 global visibility_dirty
 if DIAG:COUNT['owner_event']=COUNT.get('owner_event',0)+1
 if hwnd==owner and obj==0:
  mark_geometry('win32-'+hex(event));visibility_dirty=True
def align(rect):
 pt=W.POINT(rect[0],rect[1]);U.ClientToScreen(owner,C.byref(pt));return [pt.x,pt.y,rect[2],rect[3]]
def hand_foreground_to_game(target):
 # The game window is a child of this process's container, so its thread is input-attached to this thread. When the user clicks into the game while
 # another app (the Hub) was in front, Windows makes the container the active window; from then on the game thread no longer reads its mouse input
 # (measured: IsHungAppWindow(game) is true, wheel/click/drag never arrive; the keyboard still works). Making the game window itself the foreground
 # window restores it, exactly as at start-up. SetForegroundWindow is a no-op for a thread in the same attached input queue, so it runs on a fresh
 # thread with its own queue. It only acts when the container is already in front (the user's own click), never to take focus from another app.
 time.sleep(0.05)
 try:
  if not U.IsWindow(target) or U.GetForegroundWindow()!=container:return
  ok=bool(U.SetForegroundWindow(target));emit(kind='foreground-to-game',ok=ok,elapsedMs=(time.perf_counter()-t0)*1000)
 except Exception as error:emit(kind='foreground-to-game-error',message=str(error)[:120])
def sync_visibility():
 global last_budget_visibility,last_foreground,zorder_pending,visibility_dirty,container_front_seen
 if DIAG:COUNT['sync_visibility']=COUNT.get('sync_visibility',0)+1
 if not container or not owner:return
 fg=U.GetForegroundWindow();pid=W.DWORD();U.GetWindowThreadProcessId(fg,C.byref(pid))
 # Once per activation of the container by the user's click (not on every poll).
 if child and container and fg==container and int(fg)!=container_front_seen:
  container_front_seen=int(fg);threading.Thread(target=hand_foreground_to_game,args=(child,),daemon=True).start()
 elif fg!=container:container_front_seen=0
 # Auxiliary windows (the planner window) are other top-level windows of the Electron owner process; they count as the app being in front.
 aux_windows.intersection_update({h for h in aux_windows if U.IsWindow(h)})
 aux_front=bool(fg) and fg in aux_windows and pid.value==owner_pid.value
 allowed=fg==owner or fg==container or aux_front or (game and pid.value==game.pid)
 visible=requested and allowed and U.IsWindowVisible(owner) and not U.IsIconic(owner) and (not config.get('requireTourReady') or tour_ready.is_set())
 visibility_changed=bool(U.IsWindowVisible(container))!=bool(visible)
 if visibility_changed:
  U.ShowWindowAsync(container,4 if visible else 0)
  emit(kind='visibility',visible=bool(visible),foreground=int(fg or 0),elapsedMs=(time.perf_counter()-t0)*1000)
 if visible and (visibility_changed or zorder_pending or int(fg or 0)!=last_foreground):
  # Event-driven normal z-order only; never topmost and never steal activation.
  # The call is synchronous for this thread's own window: while the game is stalled it blocks until the game answers (44 s measured)
  # and takes stop/hide commands with it, so it is retried (visibility_dirty) once a bounded probe says the game answers again.
  if child_responsive():
   # Behind the auxiliary window that is in front, above everything else: the preview must never cover that window. Otherwise normal top order.
   # HWND_TOP is not enough: with the owner in front the container can stay under it (measured, with the pre-planner bridge too). Insert it directly above the owner.
   above=fg if aux_front else (U.GetWindow(owner,3) or None)
   if above!=container:U.SetWindowPos(container,above,0,0,0,0,0x4013)
   zorder_pending=False
  else:
   zorder_pending=True;visibility_dirty=True
 last_foreground=int(fg or 0)
 if game and game.poll() is None and control_port and last_budget_visibility!=bool(visible):
  control_socket.sendto(json.dumps({'action':'preview-visibility','id':'preview-visibility','token':config['controlToken'],'visible':bool(visible)}).encode(),('127.0.0.1',control_port))
  last_budget_visibility=bool(visible)
 if game and game.poll() is None:
  try:
   changed=audio.set_hidden(game.pid,not visible)
   if changed:emit(kind='audio',hidden=not bool(visible),sessions=changed,elapsedMs=(time.perf_counter()-t0)*1000)
  except Exception as e:emit(kind='audio-error',reason=str(e))
@HOOK
def foreground_changed(*args):
 global visibility_dirty
 if DIAG:COUNT['foreground_event']=COUNT.get('foreground_event',0)+1
 visibility_dirty=True
container=None;child=None;game=None;q=queue.Queue();out=Path(sys.argv[1]);config=json.loads((out/'config.json').read_text());t0=time.perf_counter();samples=[];ready=False;rendered=threading.Event();tour_ready=threading.Event();native_state={};last_trace=0;native_host=None;trace_file=None;control_port=None;needs_render_signal=config.get('requireRenderSignal',False);control_socket=socket.socket(socket.AF_INET,socket.SOCK_DGRAM)
bridge_wall_anchor=time.time()*1000-time.perf_counter()*1000
def emit(**d): print(json.dumps({**d,'bridgeMonoMs':time.perf_counter()*1000,'wallAnchorMs':bridge_wall_anchor,'correlationId':config.get('traceId')}),flush=True)
def windows(pid,parent=None):
 result=[]
 @CB
 def cb(h,_):
  p=W.DWORD();U.GetWindowThreadProcessId(h,C.byref(p))
  r=W.RECT();U.GetWindowRect(h,C.byref(r))
  if p.value==pid and U.IsWindowVisible(h) and r.right-r.left>100 and r.bottom-r.top>100:result.append(int(h))
  return True
 (U.EnumChildWindows(parent,cb,0) if parent else U.EnumWindows(cb,0));return result
def reader():
 for line in sys.stdin:
  try:
   c=json.loads(line)
   if c.get('action') in ['bounds','layout','view']:latest_layout['pending']=c
   else:q.put(c)
   K.SetEvent(wake)
  except Exception:pass
 q.put({'action':'stop'});K.SetEvent(wake)
threading.Thread(target=reader,daemon=True).start()
if '--native-host' in sys.argv:q.put({'action':'start','nativeHost':True,'mode':'win32-manual','rect':[20,90,1000,600]})
try:
 while True:
  msg=W.MSG()
  while U.PeekMessageW(C.byref(msg),None,0,0,1):U.TranslateMessage(C.byref(msg));U.DispatchMessageW(C.byref(msg))
  if DIAG:
   _n=time.perf_counter()
   if LOOP['last']:LOOP['max']=max(LOOP['max'],(_n-LOOP['last'])*1000)
   LOOP['last']=_n;LOOP['n']+=1
   if _n-LOOP['emit']>=1:
    emit(kind='diag',loops=LOOP['n'],maxLoopGapMs=LOOP['max'],counts=dict(COUNT),wall=time.time(),fg=int(U.GetForegroundWindow() or 0),container=int(container or 0),child=int(child or 0));COUNT.clear();LOOP['n']=0;LOOP['max']=0.0;LOOP['emit']=_n
  newest=latest_layout.pop('pending',None)
  if newest is not None:
   if newest.get('layout'):layout=newest['layout']
   if 'visible' in newest:requested=bool(newest['visible'])
   mark_geometry('latest-view')
  if geometry_dirty and container:apply_geometry()
  if visibility_dirty:
   visibility_dirty=False;sync_visibility()
  try:cmd=q.get_nowait()
  except queue.Empty:cmd=None
  if cmd:
   a=cmd['action'];begin=time.perf_counter()
   if a not in ['start','bounds','layout','foreground','hide','show','stop','reset','locate-mode','mark-position','target-clear','target-lock','game-action','aux-windows','view-mode','view-camera-reset','view-shot','edit-allow','edit-op','edit-collect','edit-inspect','edit-commit','edit-lock','edit-select-instance','tray-set','tray-preview','tray-placed','tray-prefs']:continue
   if a=='start':
    if game:raise RuntimeError('Already running')
    parent=int(cmd.get('parent',0));owner=parent;rect=cmd.get('rect',[0,0,960,540]);layout=cmd.get('layout',layout)
    if cmd.get('nativeHost'):
     native_host=U.CreateWindowExW(0,'STATIC','A - Win32 native host / 30 second visibility',0x16CF0000,60,60,1100,850,None,None,None,None);parent=int(native_host);rect=[20,90,1000,600];U.ShowWindow(native_host,5);U.SetForegroundWindow(native_host)
    trace_file=out/(cmd.get('mode','embedded')+'-window-trace.jsonl');trace_file.write_text('')
    args=[config['godot'],'--path',config['project'],'--resolution',str(rect[2])+'x'+str(rect[3]),'--log-file',str(out/'godot.log'),'--max-fps',str(config.get('previewMaxFps',30))]
    if parent:
     # A cross-process Electron owner implicitly joins input queues. A stalled
     # Godot window then blocks Electron restore/focus (captured by WCT).
     # Keep the same tool container and Godot child; own visibility/z-order via
     # existing WinEvents, without topmost windows or activation stealing.
     container=U.CreateWindowExW(0x80,'STATIC','B - borderless native preview',0x86000000,*align(rect),None,None,None,None)
     if not container:raise C.WinError()
     # One initial sibling-order placement, not topmost and not a periodic repair.
     hook=U.SetWinEventHook(3,3,None,foreground_changed,0,0,0)
     owner_pid=W.DWORD();U.GetWindowThreadProcessId(owner,C.byref(owner_pid))
     for lo,hi in [(0x800B,0x800B),(0xA,0xB),(0x16,0x17),(0x8002,0x8003)]:
      h=U.SetWinEventHook(lo,hi,None,owner_changed,owner_pid.value,0,0)
      if not h:raise C.WinError()
      owner_hooks.append(h)
     if not hook:raise C.WinError()
     mark_geometry('start');apply_geometry()
     args+=['--wid',str(int(container))]
    args+=config.get('entryArgs',[])
    env={k:v for k,v in os.environ.items() if not any(s in k.upper() for s in ['KEY','TOKEN','SECRET','CREDENTIAL','PASSWORD'])};env['APPDATA']=str(out/'User/Roaming');env['LOCALAPPDATA']=str(out/'User/Local')
    for k in ['APPDATA','LOCALAPPDATA']:Path(env[k]).mkdir(parents=True,exist_ok=True)
    env['KOKORA_R5_PREVIEW_SESSION']=config['previewSession'];env['KOKORA_R42_CONTROL_TOKEN']=config['controlToken'];env['KOKORA_R42_TEST_SNAPSHOTS']=os.environ.get('KOKORA_R42_TEST_SNAPSHOTS','0')
    emit(kind='engine-argument-order',engineOptionsBeforeUserDelimiter=('--' not in args or args.index('--wid')<args.index('--')) if parent else True)
    emit(kind='p1-stage',stage='before-godot-create');t0=time.perf_counter();game=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf8',errors='replace',env=env,creationflags=subprocess.CREATE_NO_WINDOW)
    try:game_job=kill_with_bridge(game);emit(kind='game-job',bound=True,pid=game.pid)
    except OSError as error:emit(kind='game-job',bound=False,pid=game.pid,reason=str(error)[:120])
    def logs():
     with (out/(cmd_mode+'.log')).open('w',encoding='utf8') as f:
      for line in game.stdout:
       f.write(line);f.flush()
       if DIAG and (line.startswith('R5_TARGET') or line.startswith('R5_DIAG')):emit(kind='diag-line',head=line[:60],bytes=len(line),wall=time.time())
       if line.startswith('R5_TARGET ') and len(line)<=4096:
        try:emit(kind='target',value=json.loads(line[len('R5_TARGET '):]))
        except (ValueError,TypeError):emit(kind='target-error',message='对象定位消息格式无效。')
       if line.startswith('R5_TARGET_CLEARED '):emit(kind='target-cleared')
       if line.startswith('P4A_TRAY_EVENT ') and len(line)<=4096:
        try:emit(kind='tray-event',value=json.loads(line[len('P4A_TRAY_EVENT '):]))
        except Exception:pass
       if line.startswith('R6_EDIT_STATE ') and len(line)<=16384:
        try:emit(kind='edit-state',value=json.loads(line[len('R6_EDIT_STATE '):]))
        except (ValueError,TypeError):pass
       if line.startswith('R5_TARGET_NOTICE '):
        try:emit(kind='target-error',message=str(json.loads(line[len('R5_TARGET_NOTICE '):]).get('message',''))[:500])
        except (ValueError,TypeError):pass
       if line.startswith('R71_GAME_ACTIONS ') and len(line)<=8192:
        try:emit(kind='game-actions',value=json.loads(line[len('R71_GAME_ACTIONS '):]))
        except (ValueError,TypeError):emit(kind='actions-error',message='游戏操作清单格式无效。')
       if line.startswith('P1_GAME_STAGE '):
        try:
         value=json.loads(line[len('P1_GAME_STAGE '):]);emit(kind='p1-stage',stage='godot-stage',value=value)
         if value.get('stage')=='first-draw':rendered.set();K.SetEvent(wake)
        except (ValueError,TypeError):pass
       if line.startswith('CREATOR_TOUR_READY '):
        try:
         value=json.loads(line[len('CREATOR_TOUR_READY '):])
         if value.get('scene')==config.get('expectedTourScene'):
          tour_ready.set();globals()['visibility_dirty']=True;K.SetEvent(wake);emit(kind='tour-ready',scene=value['scene'])
        except (ValueError,TypeError):pass
       if line.startswith('CREATOR_TOUR_FAILED '):
        try:emit(kind='tour-failed',code=str(json.loads(line[len('CREATOR_TOUR_FAILED '):]).get('code','CREATOR_TOUR_FAILED'))[:100])
        except (ValueError,TypeError):pass
       if line.startswith('R42_CONTROL_READY '):
        try:
         candidate_data=json.loads(line[len('R42_CONTROL_READY '):]);candidate=candidate_data['port']
         if isinstance(candidate,int) and 1<=candidate<=65535:
          globals()['control_port']=candidate;globals()['last_base_sent']=None;globals()['needs_render_signal']=config.get('requireRenderSignal',False) or candidate_data.get('firstDrawSignal') is True;globals()['visibility_dirty']=True;K.SetEvent(wake);emit(kind='control-ready',supported=True)
        except (ValueError,KeyError,TypeError):pass
       if line.startswith('R42_CONTROL_RESULT '):
        try:emit(kind='control-result',**json.loads(line[len('R42_CONTROL_RESULT '):]))
        except (ValueError,TypeError):pass
       if line.startswith('R42_HEARTBEAT '):
        try:emit(kind='heartbeat',value=json.loads(line[len('R42_HEARTBEAT '):]))
        except (ValueError,TypeError):pass
       if line.startswith('POC_SAMPLE '):
        try:native_state.update(json.loads(line[11:]))
        except Exception:pass
       if line.startswith('POC_FIRST_DRAW'):rendered.set()
       if line.startswith('POC_'):emit(kind='game',line=line.strip(),elapsedMs=(time.perf_counter()-t0)*1000)
    cmd_mode=cmd.get('mode','embedded');threading.Thread(target=logs,daemon=True).start();emit(kind='spawn',pid=game.pid,ms=(time.perf_counter()-t0)*1000,container=int(container or 0))
   elif a=='bounds' and container:
    mark_geometry('bounds')
   elif a=='hide' and container:requested=False;sync_visibility()
   elif a=='show' and container:requested=True;mark_geometry('show');apply_geometry()
   elif a=='foreground':sync_visibility()
   elif a=='aux-windows':
    # Only live windows of the owner's own process are accepted; anything else is reported and ignored.
    accepted=set();rejected=[]
    for value in (cmd.get('hwnds') or [])[:8]:
     try:h=int(value);p=W.DWORD()
     except (TypeError,ValueError):rejected.append(str(value)[:20]);continue
     if h>0 and owner and U.IsWindow(h):
      U.GetWindowThreadProcessId(h,C.byref(p))
      if p.value==owner_pid.value:accepted.add(h);continue
     rejected.append(h)
    aux_windows.clear();aux_windows.update(accepted);visibility_dirty=True;emit(kind='aux-windows',hwnds=sorted(accepted),rejected=rejected)
   elif a=='focus' and child:U.SetForegroundWindow(int(cmd.get('parent',0)) or child);U.SetFocus(child)
   elif a=='input' and child:
    target=int(cmd.get('parent',0)) or child;U.SetForegroundWindow(target);time.sleep(.1)
    fg=U.GetForegroundWindow();p=W.DWORD();U.GetWindowThreadProcessId(fg,C.byref(p));expected=W.DWORD();U.GetWindowThreadProcessId(target,C.byref(expected))
    if p.value!=expected.value:emit(kind='input-blocked',reason='Test window is not foreground; no global input sent')
    else:
     r=W.RECT();U.GetWindowRect(child,C.byref(r));U.SetCursorPos((r.left+r.right)//2,(r.top+r.bottom)//2);U.mouse_event(2,0,0,0,0);U.mouse_event(4,0,0,0,0)
     vk=int(cmd['vk']);U.keybd_event(vk,0,0,0);time.sleep(min(float(cmd.get('duration',.3)),1));U.keybd_event(vk,0,2,0)
   elif a=='screenshot' and child:
    target=int(cmd.get('parent',0)) or child;p=W.DWORD();U.GetWindowThreadProcessId(U.GetForegroundWindow(),C.byref(p));expected=W.DWORD();U.GetWindowThreadProcessId(target,C.byref(expected))
    native_pid=W.DWORD()
    if native_host:U.GetWindowThreadProcessId(native_host,C.byref(native_pid))
    if p.value not in [expected.value,game.pid,native_pid.value] and U.GetForegroundWindow()!=container:emit(kind='screenshot-blocked',reason='Test window occluded');continue
    r=W.RECT();U.GetWindowRect(child,C.byref(r));dest=str(out/(cmd.get('mode','embedded')+'.png')).replace("'","''")
    script=f"Add-Type -AssemblyName System.Drawing;$b=New-Object System.Drawing.Bitmap({r.right-r.left},{r.bottom-r.top});$g=[System.Drawing.Graphics]::FromImage($b);$g.CopyFromScreen({r.left},{r.top},0,0,$b.Size);$b.Save('{dest}',[System.Drawing.Imaging.ImageFormat]::Png);$g.Dispose();$b.Dispose()"
    subprocess.run(['powershell.exe','-NoProfile','-Command',script],check=True,creationflags=subprocess.CREATE_NO_WINDOW)
   elif a=='probe':
    def rect_of(h):
     r=W.RECT();U.GetWindowRect(h,C.byref(r));return [r.left,r.top,r.right-r.left,r.bottom-r.top]
    emit(kind='probe',id=cmd['id'],target=expected_rect(),actual=rect_of(container),child=rect_of(child) if child else None,
         visible=bool(U.IsWindowVisible(container)),minimized=bool(U.IsIconic(owner)),pid=game.pid,
         foreground=int(U.GetForegroundWindow() or 0),elapsedMs=(time.perf_counter()-t0)*1000)
   elif a in ['tray-set','tray-preview','tray-placed','tray-prefs']:
    # P4a: the Hub's tray content / previews / placement answers. One UDP packet per message, so the size is checked here and never cut.
    body=json.dumps({'action':a,'id':cmd['id'],'token':config['controlToken'],**{k:v for k,v in cmd.items() if k not in ('action','id','token')}}).encode()
    if not control_port or not game or game.poll() is not None:emit(kind='control-result',id=cmd['id'],result={'ok':False,'message':'当前场景未接入该控制功能。'})
    elif len(body)>60000:emit(kind='control-result',id=cmd['id'],result={'ok':False,'code':'TRAY_MESSAGE_TOO_LARGE','message':'建造栏数据超过单个数据包上限，未发送。'})
    else:control_socket.sendto(body,('127.0.0.1',control_port))
   elif a in ['reset','locate-mode','mark-position','target-clear','target-lock','game-action','view-mode','view-camera-reset','view-shot','edit-allow','edit-op','edit-collect','edit-inspect','edit-commit','edit-lock','edit-select-instance']:
    if not control_port or not game or game.poll() is not None:emit(kind='control-result',id=cmd['id'],result={'ok':False,'message':{'reset':'当前场景未提供安全复位接口，可重启预览。','locate-mode':'当前场景未接入对象定位，未启用选取。','mark-position':'当前场景未提供玩家位置桥，未生成标记。'}.get(a,'当前场景未接入该控制功能。')})
    else:control_socket.sendto(json.dumps({'action':a,'id':cmd['id'],'token':config['controlToken'],**({'enabled':cmd['enabled']} if a in ['locate-mode','target-lock','view-mode'] else {}),**({'overlay':cmd.get('overlay') is True} if a=='view-shot' else {}),**({k:cmd[k] for k in ['path','ok','canDelete','canFlip','reason','op','fp','enabled'] if k in cmd} if a.startswith('edit-') else {}),**({k:cmd[k] for k in ['operationId','previewSession','actionsRevision']} if a=='game-action' else {})}).encode(),('127.0.0.1',control_port))
   elif a=='stop':break
   emit(kind='ack',action=a,ms=(time.perf_counter()-begin)*1000)
  if game and not ready:
   found=(windows(game.pid,container) or windows(game.pid)) if container else windows(game.pid)
   if found:
    candidate=found[0];answer=C.c_size_t();responds=bool(U.SendMessageTimeoutW(candidate,0,0,0,2,25,C.byref(answer)))
    if not responds or (needs_render_signal and not rendered.is_set()):
     U.MsgWaitForMultipleObjects(1,wake_handles,False,16,0x4ff);continue
    child=candidate;style=U.GetWindowLongPtrW(child,-16)
    if container and not(style&0x40000000):
     U.SetWindowLongPtrW(child,-16,(style&~0x80C40000)|0x50000000);U.SetParent(child,container);U.SetWindowPos(child,None,0,0,*expected_rect()[2:],0x4034)
    mark_geometry('game-ready');apply_geometry()
    native_state['native_hwnd']=str(child)
    ready=True;emit(kind='window',hwnd=child,parent=int(U.GetParent(child) or 0),container=int(container or 0),childStyle=bool(U.GetWindowLongPtrW(child,-16)&0x40000000),dpi=U.GetDpiForWindow(child),elapsedMs=(time.perf_counter()-t0)*1000)
  if game and os.environ.get('KOKORA_DIAGNOSTICS')!='0' and time.perf_counter()-last_trace>=1:
   last_trace=time.perf_counter()
   def info(h):
    if not h:return None
    r=W.RECT();U.GetWindowRect(h,C.byref(r));cl=C.create_unicode_buffer(256);U.GetClassNameW(h,cl,256)
    return {'hwnd':int(h),'valid':bool(U.IsWindow(h)),'parent':int(U.GetParent(h) or 0),'visible':bool(U.IsWindowVisible(h)),'style':hex(U.GetWindowLongPtrW(h,-16)&0xffffffff),'rect':[r.left,r.top,r.right,r.bottom],'dpi':U.GetDpiForWindow(h),'class':cl.value,'previousSibling':int(U.GetWindow(h,3) or 0)}
   event={'elapsedMs':(time.perf_counter()-t0)*1000,'renderer':dict(native_state),'selected':info(child),'actual':info(int(native_state.get('native_hwnd',0))),'container':info(container),'host':info(parent),'foreground':int(U.GetForegroundWindow() or 0),'windowsHungHint':bool(U.IsHungAppWindow(child)) if child else None,'queueDepth':q.qsize()}
   try:
    if trace_file.stat().st_size>4*1024*1024:
     previous=trace_file.with_suffix('.jsonl.previous');previous.unlink(missing_ok=True);trace_file.replace(previous)
    with trace_file.open('a',encoding='utf8') as f:f.write(json.dumps(event)+'\n')
   except OSError:pass # Diagnostic I/O must not stop gameplay or cleanup.
  if native_host and not U.IsWindow(native_host):break
  if game and game.poll() is not None:emit(kind='game-exit',code=game.returncode);break
  if q.empty() and not latest_layout:
   U.MsgWaitForMultipleObjects(1,wake_handles,False,16 if game and not ready else 100,0x4ff)
finally:
 stop_failed=False
 def close_owned_window():
  targets=[child] if child and U.IsWindow(child) else windows(game.pid,container) or windows(game.pid)
  if targets:U.PostMessageW(targets[0],0x10,0,0);return True
  return False
 def pump_stop_messages():
  msg=W.MSG()
  while U.PeekMessageW(C.byref(msg),None,0,0,1):U.TranslateMessage(C.byref(msg));U.DispatchMessageW(C.byref(msg))
 try:
  result=stop_owned_game(game,close_owned_window,pump_stop_messages)
  emit(kind='owned-stop-complete',pid=game.pid if game else None,**result)
 except (subprocess.TimeoutExpired,OSError) as error:
  stop_failed=True;emit(kind='stop-failed',code='LIVE_PREVIEW_STOP_TIMEOUT' if isinstance(error,subprocess.TimeoutExpired) else 'LIVE_PREVIEW_STOP_FAILED',pid=game.pid if game else None)
 for h in owner_hooks:U.UnhookWinEvent(h)
 if hook:U.UnhookWinEvent(hook)
 if container:U.DestroyWindow(container)
 if native_host:U.DestroyWindow(native_host)
 control_socket.close();audio.close();K.CloseHandle(wake)
 emit(kind='stopped',exitCode=game.returncode if game else None,cleanupFailed=stop_failed)
 if stop_failed:sys.exit(2)
