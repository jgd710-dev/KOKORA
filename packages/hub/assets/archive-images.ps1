param([Parameter(Mandatory=$true)][string]$Archive,[Parameter(Mandatory=$true)][string]$Output)
# Shared bounded media archive extraction, independent of Gameplay.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$s4Zip=[System.IO.Compression.ZipFile]::OpenRead($Archive)
try {
 if($s4Zip.Entries.Count -gt 512){throw 'Animation archive has too many entries'}
 $s4Total=0L;$s4Rows=@()
 foreach($s4Entry in $s4Zip.Entries){
  $s4Name=$s4Entry.FullName.Replace('\','/')
  if($s4Name.StartsWith('/') -or $s4Name -match '(^|/)\.\.(/|$)|:' -or $s4Entry.Length -gt 8388608){throw 'Unsafe archive entry'}
  $s4Total+=$s4Entry.Length
  if($s4Total -gt 67108864){throw 'Animation archive uncompressed limit exceeded'}
  if(-not $s4Name.ToLower().EndsWith('.png')){continue}
  $s4Stream=$s4Entry.Open();$s4Memory=New-Object System.IO.MemoryStream
  try{$s4Stream.CopyTo($s4Memory);$s4Bytes=$s4Memory.ToArray()}finally{$s4Stream.Dispose();$s4Memory.Dispose()}
  if($s4Bytes.Length -lt 24 -or [BitConverter]::ToString($s4Bytes,0,8) -ne '89-50-4E-47-0D-0A-1A-0A'){throw 'Archive PNG signature invalid'}
  $s4Sha=[System.Security.Cryptography.SHA256]::Create()
  try{$s4Hash=([BitConverter]::ToString($s4Sha.ComputeHash($s4Bytes))).Replace('-','').ToLower()}finally{$s4Sha.Dispose()}
  $s4Target=Join-Path $Output ($s4Hash+'.png')
  if(-not (Test-Path -LiteralPath $s4Target)){[System.IO.File]::WriteAllBytes($s4Target,$s4Bytes)}
  $s4Rows+=@{name=$s4Name;file=$s4Target}
 }
 if($s4Rows.Count -eq 0 -or $s4Rows.Count -gt 256){throw 'Archive requires 1-256 PNG frames'}
 ConvertTo-Json -InputObject $s4Rows -Compress
} finally {$s4Zip.Dispose()}
