$ErrorActionPreference='Stop'
function Check-Node([string]$f) {
  node --no-warnings $f
  if($LASTEXITCODE -ne 0) { throw "Test failed - $f" }
}
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /platform:x64 /codepage:65001 /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Security.dll /out:ContestDesk.exe Launcher.cs
if($LASTEXITCODE -ne 0){throw 'C# compilation failed'}
Check-Node tests/feishu.cjs
Check-Node tests/browser.cjs
$env:CONTEST_TEST='1'
Check-Node tests/logic.cjs
Check-Node tests/ai.cjs
