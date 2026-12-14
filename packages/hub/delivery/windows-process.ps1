param([ValidateSet('inspect','stop')][string]$Action,[int]$GamePid,[string]$ExpectedExe,[string]$ExpectedStart,[string]$Token)
$ErrorActionPreference='Stop'
Add-Type @'
using System;using System.Runtime.InteropServices;
public static class KokoraGameProcess {
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
}
'@
function ReadOwned {
 $c=Get-CimInstance Win32_Process -Filter "ProcessId = $GamePid"
 if(-not $c){return $null}
 # A normal window close can end the owned game between the two read queries.
 $p=Get-Process -Id $GamePid -ErrorAction SilentlyContinue
 if(-not $p){return $null}
 return @{pid=$GamePid;exe=$c.ExecutablePath;startedAt=$c.CreationDate.ToUniversalTime().ToString('o');commandLine=$c.CommandLine;hasWindow=($p.MainWindowHandle -ne 0);handle=$p.MainWindowHandle.ToInt64()}
}
$v=ReadOwned
if($Action -eq 'inspect'){$v|ConvertTo-Json -Compress;exit}
if(-not $v){@{stopped=$true;alreadyExited=$true}|ConvertTo-Json -Compress;exit}
if($v.exe -ne $ExpectedExe -or $v.startedAt -ne $ExpectedStart -or -not $Token -or -not $v.commandLine.Contains($Token)){throw '游戏进程身份不匹配，不会停止未知进程'}
if($v.handle -ne 0){[void][KokoraGameProcess]::PostMessage([IntPtr]$v.handle,16,[IntPtr]::Zero,[IntPtr]::Zero)}
for($i=0;$i -lt 20;$i++){Start-Sleep -Milliseconds 200;if(-not (ReadOwned)){@{stopped=$true;method='window_close'}|ConvertTo-Json -Compress;exit}}
$again=ReadOwned
if($again.exe -ne $ExpectedExe -or $again.startedAt -ne $ExpectedStart -or -not $again.commandLine.Contains($Token)){throw '进程身份变化，不会强制停止'}
Stop-Process -Id $GamePid
@{stopped=$true;method='owned_process_termination'}|ConvertTo-Json -Compress
