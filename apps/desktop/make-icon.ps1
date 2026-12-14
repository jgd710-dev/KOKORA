$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$assets=Join-Path $PSScriptRoot 'assets'
function RoundRect([float]$x,[float]$y,[float]$w,[float]$h,[float]$r){
 $p=New-Object System.Drawing.Drawing2D.GraphicsPath
 $d=$r*2;$p.AddArc($x,$y,$d,$d,180,90);$p.AddArc($x+$w-$d,$y,$d,$d,270,90);$p.AddArc($x+$w-$d,$y+$h-$d,$d,$d,0,90);$p.AddArc($x,$y+$h-$d,$d,$d,90,90);$p.CloseFigure();return ,$p
}
$bitmap=New-Object System.Drawing.Bitmap 512,512
$g=[System.Drawing.Graphics]::FromImage($bitmap);$g.SmoothingMode='AntiAlias';$g.Clear([System.Drawing.Color]::Transparent)
$bg=New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.Point]::new(30,30)),([System.Drawing.Point]::new(480,480)),([System.Drawing.ColorTranslator]::FromHtml('#1c2636')),([System.Drawing.ColorTranslator]::FromHtml('#090e16'))
$shape=RoundRect 16 16 480 480 106;$g.FillPath($bg,$shape);$shape.Dispose();$bg.Dispose()
$border=New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(170,200,177,139)),3
$shape=RoundRect 24 24 464 464 98;$g.DrawPath($border,$shape);$shape.Dispose();$border.Dispose()
$gold=New-Object System.Drawing.Drawing2D.LinearGradientBrush ([System.Drawing.Point]::new(145,124)),([System.Drawing.Point]::new(383,388)),([System.Drawing.ColorTranslator]::FromHtml('#f8dfb7')),([System.Drawing.ColorTranslator]::FromHtml('#8d7350'))
$points=@(@(145,124),@(196,124),@(196,243),@(307,124),@(375,124),@(263,246),@(383,388),@(312,388),@(196,252),@(196,388),@(145,388)) | ForEach-Object {[System.Drawing.PointF]::new($_[0],$_[1])}
$g.FillPolygon($gold,[System.Drawing.PointF[]]$points);$gold.Dispose()
$teal=New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#71d7cc'))
$points=@(@(359,94),@(376,111),@(359,128),@(342,111)) | ForEach-Object {[System.Drawing.PointF]::new($_[0],$_[1])};$g.FillPolygon($teal,[System.Drawing.PointF[]]$points);$teal.Dispose();$g.Dispose()
$bitmap.Save((Join-Path $assets 'kokora.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$images=@();foreach($size in @(16,24,32,48,64,128,256)){$small=New-Object System.Drawing.Bitmap $size,$size;$graphics=[System.Drawing.Graphics]::FromImage($small);$graphics.InterpolationMode='HighQualityBicubic';$graphics.DrawImage($bitmap,0,0,$size,$size);$graphics.Dispose();$stream=New-Object System.IO.MemoryStream;$small.Save($stream,[System.Drawing.Imaging.ImageFormat]::Png);$images+=,@{size=$size;bytes=$stream.ToArray()};$stream.Dispose();$small.Dispose()}
$stream=[System.IO.File]::Open((Join-Path $assets 'kokora.ico'),[System.IO.FileMode]::Create)
$writer=New-Object System.IO.BinaryWriter $stream;$writer.Write([uint16]0);$writer.Write([uint16]1);$writer.Write([uint16]$images.Count);$offset=6+16*$images.Count
foreach($image in $images){$size=if($image.size -eq 256){0}else{$image.size};$writer.Write([byte]$size);$writer.Write([byte]$size);$writer.Write([byte]0);$writer.Write([byte]0);$writer.Write([uint16]1);$writer.Write([uint16]32);$writer.Write([uint32]$image.bytes.Length);$writer.Write([uint32]$offset);$offset+=$image.bytes.Length}
foreach($image in $images){$writer.Write([byte[]]$image.bytes)};$writer.Dispose();$bitmap.Dispose()
Write-Output 'KOKORA SVG / PNG / 7-size ICO generated'
