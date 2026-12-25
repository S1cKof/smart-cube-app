# Runs the checks and updates the ready app in dist
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$exe = (Get-Item "$root\dist\*\*.exe" | Select-Object -First 1).FullName
$target = "$(Split-Path $exe)\resources\app"
if (Get-Process ([IO.Path]::GetFileNameWithoutExtension($exe)) -ErrorAction SilentlyContinue) { throw 'Close the app first' }
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
$code = 0
foreach ($test in 'ui', 'modes') {
  $p = Start-Process $exe "`"$root\test\$test.cjs`"" -PassThru -Wait -NoNewWindow
  if ($p.ExitCode -ne 0) { $code = $p.ExitCode }
}
Copy-Item "$root\app" $target -Recurse
$s = (New-Object -ComObject WScript.Shell).CreateShortcut("$root\Smart Cube.lnk")
$s.TargetPath = $exe; $s.WorkingDirectory = Split-Path $exe; $s.IconLocation = "$target\icon.ico"; $s.Save()
if ($code -ne 0) { throw "UI test failed: $code" }
'BUILD OK'
