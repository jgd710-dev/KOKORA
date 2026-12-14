param([ValidateSet('folder','godot')][string]$Kind, [string]$InitialPath)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
if ($Kind -eq 'folder') {
  $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description = '选择项目保存位置'
  $dialog.ShowNewFolderButton = $false
  if ($InitialPath -and (Test-Path -LiteralPath $InitialPath -PathType Container)) { $dialog.SelectedPath = $InitialPath }
} else {
  $dialog = New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Title = '选择本机 Godot 程序'
  $dialog.Filter = 'Godot executable (Godot*.exe)|Godot*.exe'
  $dialog.CheckFileExists = $true
}
try {
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    if ($Kind -eq 'folder') { Write-Output $dialog.SelectedPath } else { Write-Output $dialog.FileName }
  }
} finally { $dialog.Dispose() }
