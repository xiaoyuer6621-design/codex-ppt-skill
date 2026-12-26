$ErrorActionPreference='Stop'
$env:CONTEST_TEST='1'
function Check-Node([string]$f) {
  node --no-warnings $f
  if($LASTEXITCODE -ne 0) { throw "Test failed - $f" }
}
$work=$pwd.Path
$dest=Join-Path $work 'dist\ContestDesk'
$app=Join-Path $dest app
New-Item -ItemType Directory -Path $app -Force | Out-Null
New-Item -ItemType Directory -Path out -Force | Out-Null
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Security.dll /out:"$dest\ContestDesk.exe" Launcher.cs
if($LASTEXITCODE -ne 0){throw 'C# compilation failed'}
$node=(Get-Command node).Source
Copy-Item $node $app
$nodeLicense=Join-Path (Split-Path $node) LICENSE
if(Test-Path $nodeLicense){Copy-Item $nodeLicense "$app\NODE-LICENSE.txt"}else{
 $ver=node -v
 Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$ver/LICENSE" -OutFile "$app\NODE-LICENSE.txt"
}
Copy-Item -Path server.js,drive-session.js,drive-auth.js,public-search.js,public-title.js,layout.js,conversation.js,rolling.js,viewport.js,surface.js,embedded.js,inner-feed.js,panel.js,pictures.js,preview.js,materials.js,history.js,needs.js,staff.js,red-clock.js,day.js,day-guard.js,local.js,date-filter.js,engine.js,collector.js,feishu.js,analyzer.js,index.html,ui.js,package.json,package-lock.json -Destination $app
Copy-Item node_modules "$app\node_modules" -Recurse
# Ship only the digit model used by the local header reader. Keep notices and licenses.
$models=Join-Path $app 'node_modules\@tesseract.js-data\eng'
if(!(Test-Path "$models\4.0.0_best_int\eng.traineddata.gz")){throw 'English OCR data missing'}
if(Test-Path "$models\4.0.0\eng.traineddata.gz"){Remove-Item -LiteralPath "$models\4.0.0\eng.traineddata.gz"}
Copy-Item README.md "$dest\使用说明.txt"
$cases=@('driveauth233','identity233','session233','datehint232','defer232','title232','search232','pipeline232','browser','integration','switch','round','day','widechat','roll228','drive231','images231','iframe230','innerfeed230','frameorigin230','surface229','embedded229','shadowhits229','focusmode','left228','bubble228','compactcard','analysis227','paintstamp','overwide','clockreader','dayreal','realpanel','rescue','inner','wheel','selected','scrollpanel','history','references','names','picture','notice','slowhistory','guard','preview','download','current','layers','staff','needs','layout','date-filter','evidence','local','schedule','logic','feishu','ai','material')
$results=$cases | ForEach-Object -Parallel {
  $name=$_
  Set-Location $using:work
  Write-Host ("Running "+$name)
  $output=& node --no-warnings ("tests/"+$name+".cjs") 2>&1
  $code=$LASTEXITCODE
  [PSCustomObject]@{Name=$name;Code=$code;Log=($output | Out-String)}
} -ThrottleLimit 3
foreach($item in $results) {
 Write-Host ("Test "+$item.Name+" exit "+$item.Code)
 Write-Host $item.Log
}
$issues=@($results | Where-Object { $_.Code -ne 0 } | ForEach-Object { $_.Name })
if($results.Count -ne $cases.Count -or $issues.Count -gt 0){throw "Failed checks - $issues"}
Remove-Item Env:CONTEST_TEST
function Test-Desktop([string]$loc) {
  $file=Join-Path $loc 'ContestDesk.exe'
  $p=Start-Process -FilePath $file -ArgumentList '--test' -PassThru
  if(!$p.WaitForExit(100000)){$p.Kill();throw 'Desktop test timed out'}
  Get-Content "$env:LOCALAPPDATA\ContestDesk\startup.log" -Tail 28 -Encoding UTF8
  if($p.ExitCode -ne 0){throw "Desktop check failed - $($p.ExitCode)"}
}
Test-Desktop $dest
$zip=Join-Path $work "out\ContestDesk-Win64.zip"
[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $work dist),$zip,[IO.Compression.CompressionLevel]::Optimal,$false)
if((Get-Item $zip).Length -ge 100MB){throw 'Archive too large'}
$clean=Join-Path $env:RUNNER_TEMP '解压 确认'
[IO.Compression.ZipFile]::ExtractToDirectory($zip,$clean)
Test-Desktop (Join-Path $clean ContestDesk)
$portable=Join-Path $clean 'ContestDesk\ContestDesk.exe'
$desk=Start-Process -FilePath $portable -ArgumentList '--auto' -PassThru
try{
 Start-Sleep -Seconds 5
 if($desk.HasExited){throw 'Tray launcher exited early'}
 $nodeChild=Get-CimInstance Win32_Process -Filter "ParentProcessId = $($desk.Id) AND Name='node.exe'"
 if(!$nodeChild){throw 'Background service is missing'}
 $port=(Get-NetTCPConnection -State Listen -OwningProcess $nodeChild.ProcessId | Where-Object LocalAddress -eq '127.0.0.1' | Select-Object -First 1).LocalPort
 if(!$port){throw 'Background service not listening'}
 $page=Invoke-WebRequest "http://127.0.0.1:$port/"
 if($page.StatusCode -ne 200 -or !$page.Content.Contains('Contest') -and !$page.Content.Contains('ui.js')){throw 'Background dashboard not reachable'}
 Write-Host 'PASS original tray startup and loopback interface without test flag'
}finally{if(!$desk.HasExited){$desk.Kill()}}
$sum=(Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
"$sum  ContestDesk-Win64.zip" | Set-Content out\SHA256SUMS.txt -Encoding ascii
Write-Host "Portable ZIP verified $sum"
