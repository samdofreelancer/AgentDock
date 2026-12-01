$ErrorActionPreference = "Stop"

$exe = Join-Path $env:LOCALAPPDATA "Programs\ai.opencode.desktop\OpenCode.exe"
$port = 9222

if (-not (Test-Path -LiteralPath $exe)) {
  throw "OpenCode Desktop executable not found: $exe"
}

$mainProcesses = Get-CimInstance Win32_Process |
  Where-Object {
    $_.Name -eq "OpenCode.exe" -and
    $_.ExecutablePath -eq $exe -and
    $_.CommandLine -notmatch "--type="
  }

if ($mainProcesses) {
  Write-Host "OpenCode Desktop is already running (PID $($mainProcesses.ProcessId -join ', '))." -ForegroundColor Yellow
  Write-Host "Save your work, exit OpenCode Desktop completely, then run this script again."
  exit 2
}

$listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if ($listener) {
  throw "Port $port is already in use by PID $($listener.OwningProcess). Stop that process or change the port in this script."
}

Write-Host "Starting OpenCode Desktop with CDP on 127.0.0.1:$port ..."
Start-Process -FilePath $exe -ArgumentList @(
  "--remote-debugging-port=$port",
  "--remote-debugging-address=127.0.0.1"
) | Out-Null

$deadline = (Get-Date).AddSeconds(45)
do {
  Start-Sleep -Milliseconds 750
  try {
    $version = Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/version" -TimeoutSec 2
    if ($version.webSocketDebuggerUrl) {
      Write-Host "CDP is ready: $($version.Browser)" -ForegroundColor Green
      Write-Host "Run 'npm run desktop:inspect' from the AgentDock directory."
      exit 0
    }
  } catch {
    # Wait for Electron to finish starting.
  }
} while ((Get-Date) -lt $deadline)

throw "OpenCode started, but CDP did not become available on port $port. Check the app version's command-line handling and logs."
