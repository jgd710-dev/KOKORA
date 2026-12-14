$ErrorActionPreference='Stop'
# Ask verified KOKORA desktop controllers to exit normally. Never kill processes.
$roots=@(Get-CimInstance Win32_Process -Filter "Name='KOKORA.exe'" | Where-Object {$_.CommandLine -notmatch '--type='})
foreach($root in $roots){
 if(-not $root.ExecutablePath){exit 2}
 $folder=Split-Path $root.ExecutablePath
 if(-not (Test-Path -LiteralPath (Join-Path $folder 'kokora-application.marker')) -or -not (Test-Path -LiteralPath (Join-Path $folder 'resources/application/runtime-integrity.json'))){exit 2}
 $p=Get-Process -Id $root.ProcessId -ErrorAction SilentlyContinue
 if($p){[void]$p.CloseMainWindow()}
}
$end=[DateTime]::UtcNow.AddSeconds(50)
do{
 $remaining=@()
 foreach($root in $roots){
  $now=Get-CimInstance Win32_Process -Filter ('ProcessId='+$root.ProcessId)
  if($now -and $now.ExecutablePath -eq $root.ExecutablePath -and $now.CreationDate -eq $root.CreationDate){$remaining+=$now}
 }
 if(-not $remaining.Count){
  $background=@(Get-CimInstance Win32_Process | Where-Object {
   if($_.ExecutablePath -match '^(.*)[\\/]resources[\\/]application[\\/]runtime[\\/](node[\\/]node|opencode[\\/]opencode)\.exe$'){
    Test-Path -LiteralPath (Join-Path $Matches[1] 'kokora-application.marker')
   }else{$false}
  })
  if($background.Count){exit 4}
  exit 0
 }
 Start-Sleep -Milliseconds 300
}while([DateTime]::UtcNow -lt $end)
exit 3
