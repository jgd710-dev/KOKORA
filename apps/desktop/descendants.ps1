param([string]$Ledger,[string]$Owner,[string]$ApplicationRoot)
$ErrorActionPreference='Stop'
$records=@(Get-Content -LiteralPath $Ledger | ForEach-Object {ConvertFrom-Json $_} | Where-Object {$_.owner -eq $Owner})
$all=@(Get-CimInstance Win32_Process)
$known=@{};$result=@()
foreach($r in $records){
 $live=$all | Where-Object {$_.ProcessId -eq $r.pid} | Select-Object -First 1
 if($live -and $live.ExecutablePath -eq $r.exe -and $live.CreationDate.ToUniversalTime().ToString('o') -eq $r.startedAt -and $live.CommandLine.Contains($r.token)){$known[[int]$live.ProcessId]=$live.CreationDate}
}
$allowed=@((Join-Path $ApplicationRoot 'runtime/node/node.exe'),(Join-Path $ApplicationRoot 'runtime/opencode/opencode.exe'))
do {
 $added=$false
 foreach($c in $all){
  if($known.ContainsKey([int]$c.ProcessId) -or -not $known.ContainsKey([int]$c.ParentProcessId)){continue}
  if($c.CreationDate -lt $known[[int]$c.ParentProcessId] -or $allowed -notcontains $c.ExecutablePath){continue}
  $known[[int]$c.ProcessId]=$c.CreationDate;$added=$true
  $result+=@{owner=$Owner;pid=$c.ProcessId;exe=$c.ExecutablePath;startedAt=$c.CreationDate.ToUniversalTime().ToString('o');token=$c.CommandLine}
 }
}while($added)
ConvertTo-Json -InputObject @($result) -Compress
