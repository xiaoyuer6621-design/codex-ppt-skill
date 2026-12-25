$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$src=$PSScriptRoot
$temp=Join-Path $env:RUNNER_TEMP 'GroupDeskBuild'
$stage=Join-Path $temp 'payload'
$web=Join-Path $stage 'web'
$exe=Join-Path $src 'GroupDesk-WorkBuddy.exe'
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$node=(Get-Command node.exe).Source
$ver=& $node -v
if($LASTEXITCODE -ne 0 -or $ver -notmatch '^v22\.'){throw "Node installation was not v22"}
Write-Host "Building GroupDesk with $ver"
& $node (Join-Path $src 'prepare.cjs') $stage
if($LASTEXITCODE -ne 0){throw 'Preparation failed'}
Copy-Item -LiteralPath $node -Destination (Join-Path $web 'node.exe')
$license=Join-Path (Split-Path $node) 'LICENSE'
if(Test-Path $license){Copy-Item $license "$stage\NODE-LICENSE.txt"}else{
  Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$ver/LICENSE" -OutFile "$stage\NODE-LICENSE.txt"
}
if((Get-Item "$stage\NODE-LICENSE.txt").Length -lt 900){throw 'Node license missing'}
Push-Location $web
try{
 foreach($s in @(Get-ChildItem -File -Include '*.cjs','*.js' -Path "$web\*")){
   & .\node.exe --check $s.FullName
   if($LASTEXITCODE -ne 0){throw 'JavaScript syntax check failed'}
 }
 foreach($script in @('check.cjs','check-workbuddy.cjs')){
   & .\node.exe $script
   if($LASTEXITCODE -ne 0){throw "Check failed $script"}
 }
 $parseErrors=$null
 $tokens=$null
 [void][System.Management.Automation.Language.Parser]::ParseFile("$web\windows.ps1",[ref]$tokens,[ref]$parseErrors)
 if($parseErrors.Count -gt 0){throw $parseErrors[0].Message}
}finally{Pop-Location}
$manifest=Join-Path $temp 'manifest.txt'
$zip=Join-Path $temp 'app.zip'
$entries=foreach($f in (Get-ChildItem $stage -File -Recurse | Sort-Object FullName)){
 $rel=[IO.Path]::GetRelativePath($stage,$f.FullName).Replace('\','/')
 (Get-FileHash $f.FullName -Algorithm SHA256).Hash.ToLowerInvariant()+' '+$rel
}
if($entries.Count -ne 14){throw 'Unexpected package file count'}
[IO.File]::WriteAllLines($manifest,[string[]]$entries,[Text.Encoding]::ASCII)
[IO.Compression.ZipFile]::CreateFromDirectory($stage,$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
Add-Type -AssemblyName System.Drawing
$ico=Join-Path $temp 'folder.ico'
$bitmap=[Drawing.Bitmap]::new(64,64)
$g=[Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode='AntiAlias'
$teal=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(17,102,87))
$g.FillEllipse($teal,0,0,64,64)
$g.FillRectangle([Drawing.Brushes]::White,13,21,38,26)
$g.FillRectangle([Drawing.Brushes]::White,13,16,15,8)
$pen=[Drawing.Pen]::new($teal,4)
$g.DrawLine($pen,22,33,29,40)
$g.DrawLine($pen,29,40,42,27)
$icon=[Drawing.Icon]::FromHandle($bitmap.GetHicon())
$str=[IO.File]::Create($ico)
try{$icon.Save($str)}finally{$str.Dispose();$g.Dispose();$bitmap.Dispose()}
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.IO.Compression.dll "/win32icon:$ico" "/resource:$zip,GroupDesk.Payload" "/resource:$manifest,GroupDesk.Manifest" "/out:$exe" "$src\Launcher.cs"
if($LASTEXITCODE -ne 0){throw 'C# compile failed'}
$size=(Get-Item -Path $exe).Length
if($size -lt 12MB -or $size -ge 95MB){throw 'Unexpected EXE size'}
$copyDir=Join-Path $temp '桌面 测试'
New-Item -ItemType Directory -Path $copyDir -Force | Out-Null
$test=Join-Path $copyDir '比赛助手 (1).exe'
Copy-Item $exe $test
& $node "$src\verify.cjs" $test
if($LASTEXITCODE -ne 0){throw 'Windows executable test failed'}
$sum=(Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
if($sum -ne (Get-FileHash $test -Algorithm SHA256).Hash.ToLowerInvariant()){throw 'Smoke-test file differs'}
[IO.File]::WriteAllText("$exe.sha256","$sum  GroupDesk-WorkBuddy.exe",[Text.Encoding]::ASCII)
Write-Host "VERIFIED bytes=$size sha256=$sum"
