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
Copy-Item -Path server.js,layout.js,local.js,date-filter.js,engine.js,collector.js,feishu.js,analyzer.js,index.html,ui.js,package.json,package-lock.json -Destination $app
Copy-Item node_modules "$app\node_modules" -Recurse
Copy-Item README.md "$dest\使用说明.txt"
$issues=@()
foreach ($file in 'layout','date-filter','evidence','local','schedule','logic','browser','feishu','ai'){
  try {Check-Node "tests/$file.cjs"}catch{$issues+=$file}
}
if($issues.Count -gt 0){throw "Failed checks - $issues"}
