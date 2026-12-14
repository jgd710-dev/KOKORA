param([string]$LedgerDirectory,[int]$ControllerPid)
$ErrorActionPreference='Stop'
$all=@(Get-CimInstance Win32_Process)
$instances=@()
if(-not (Test-Path -LiteralPath $LedgerDirectory)){ConvertTo-Json -InputObject @() -Compress;exit}
foreach($file in Get-ChildItem -LiteralPath $LedgerDirectory -Filter 'processes-*.jsonl' -File){
 if($file.Name -notmatch '^processes-([0-9a-f-]{36})\.jsonl$'){continue}
 $owner=$Matches[1]
 try{$records=@(Get-Content -LiteralPath $file.FullName | Where-Object {$_} | ForEach-Object {ConvertFrom-Json $_} | Where-Object {$_.owner -eq $owner})}catch{continue}
 $seed=$records | Where-Object {$_.exe -match '[\\/]resources[\\/]application[\\/]runtime[\\/](node[\\/]node|opencode[\\/]opencode)\.exe$'} | Select-Object -First 1
 if(-not $seed){continue}
 $application=[IO.Path]::GetFullPath((Join-Path (Split-Path $seed.exe) '../..'))
 $install=[IO.Path]::GetFullPath((Join-Path $application '../..'))
 if(-not (Test-Path -LiteralPath (Join-Path $install 'kokora-application.marker'))){continue}
 $desktop=Join-Path $install 'KOKORA.exe'
 $allowed=@((Join-Path $application 'runtime/node/node.exe'),(Join-Path $application 'runtime/opencode/opencode.exe'))
 $known=@{};$liveRecords=@()
 foreach($r in $records){
  if($allowed -notcontains $r.exe -or -not $r.token){continue}
  $p=$all|Where-Object {$_.ProcessId -eq $r.pid}|Select-Object -First 1
  if($p -and $p.ExecutablePath -eq $r.exe -and $p.CreationDate.ToUniversalTime().ToString('o') -eq $r.startedAt -and $p.CommandLine.Contains($r.token) -and -not $known.ContainsKey([int]$p.ProcessId)){
   $known[[int]$p.ProcessId]=$p.CreationDate;$liveRecords+=$r
  }
 }
 if(-not $liveRecords.Count){continue}
 do{
  $added=$false
  foreach($p in $all){
   if($known.ContainsKey([int]$p.ProcessId) -or -not $known.ContainsKey([int]$p.ParentProcessId)){continue}
   if($allowed -notcontains $p.ExecutablePath -or $p.CreationDate -lt $known[[int]$p.ParentProcessId]){continue}
   $known[[int]$p.ProcessId]=$p.CreationDate;$added=$true
   $liveRecords+=@{owner=$owner;pid=$p.ProcessId;exe=$p.ExecutablePath;startedAt=$p.CreationDate.ToUniversalTime().ToString('o');token=$p.CommandLine}
  }
 }while($added)
 $roots=@($all|Where-Object {$_.ProcessId -ne $ControllerPid -and $_.ExecutablePath -eq $desktop -and $_.CommandLine -notmatch '--type='})
 $instances+=@{owner=$owner;ledger=$file.FullName;applicationRoot=$application;controllerAlive=($roots.Count -gt 0);records=@($liveRecords)}
}
ConvertTo-Json -InputObject @($instances) -Depth 6 -Compress
