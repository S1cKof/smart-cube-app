# Asks Windows to exchange data with the cube more often (ThroughputOptimized).
# The request holds while this process is alive. It ends together with the app.
param([Parameter(Mandatory)][ValidatePattern('^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$')][string]$Mac, [int]$ParentId)
$ErrorActionPreference = 'Stop'
function Out-Event($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)) }
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Devices.Bluetooth.BluetoothLEDevice, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothLEPreferredConnectionParameters, Windows.Devices.Bluetooth, ContentType = WindowsRuntime]
  $asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
  $address = [Convert]::ToUInt64($Mac.Replace(':', ''), 16)
  $op = [Windows.Devices.Bluetooth.BluetoothLEDevice]::FromBluetoothAddressAsync($address)
  $task = $asTask.MakeGenericMethod([Windows.Devices.Bluetooth.BluetoothLEDevice]).Invoke($null, @($op))
  if (-not $task.Wait(8000)) { throw 'device lookup timeout' }
  $device = $task.Result
  if ($null -eq $device) { throw 'device not found' }
  $request = $device.RequestPreferredConnectionParameters([Windows.Devices.Bluetooth.BluetoothLEPreferredConnectionParameters]::ThroughputOptimized)
  Out-Event @{ request = "$($request.Status)"; connected = "$($device.ConnectionStatus)" }
  $last = ''
  while (Get-Process -Id $ParentId -ErrorAction SilentlyContinue) {
    $p = $device.GetConnectionParameters()
    $now = "$($p.ConnectionInterval)/$($p.ConnectionLatency)/$($p.LinkTimeout)"
    # Интервал в единицах по 1,25 мс
    if ($now -ne $last) { Out-Event @{ intervalMs = $p.ConnectionInterval * 1.25; latency = $p.ConnectionLatency; timeoutMs = $p.LinkTimeout * 10 }; $last = $now }
    Start-Sleep -Milliseconds 1000
  }
} catch { Out-Event @{ error = "$($_.Exception.Message)" }; exit 1 }
