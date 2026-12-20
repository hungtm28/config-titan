param(
    [Parameter(Mandatory = $true)][string]$PackagePath,
    [Parameter(Mandatory = $true)][string]$Root
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
if (Test-Path -LiteralPath $Root) { throw 'Smoke test root must not exist.' }
if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Port 3000 is in use; smoke test refused.'
}
foreach ($name in [Environment]::GetEnvironmentVariables('Process').Keys) {
    if ($name -match '^(HEADEND_|GOOGLE_|NEXT_PUBLIC_|NODE_OPTIONS$|NODE_PATH$)') {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
}
$unpacked = "$Root-package"
if (Test-Path -LiteralPath $unpacked) { throw 'Smoke extraction directory must not exist.' }
Expand-Archive -LiteralPath $PackagePath -DestinationPath $unpacked
$scripts = Join-Path $unpacked 'scripts\deployment'
& (Join-Path $scripts 'deploy.ps1') -Root $Root -PackagePath $PackagePath -ReleaseId 'smoke'
& (Join-Path $scripts 'sync-scripts.ps1') -Root $Root -PackagePath $PackagePath
$rootScripts = Join-Path $Root 'scripts\deployment'
New-Item -ItemType Directory -Path (Join-Path $Root 'config\service') -Force | Out-Null
$serviceScript = Join-Path $rootScripts 'service-run.ps1'
$ps = (Get-Command powershell.exe -ErrorAction Stop).Source
& $ps -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $serviceScript -Root $Root
if ($LASTEXITCODE -eq 0) { throw 'Missing runtime configuration was accepted.' }

$runtime = @'
NODE_ENV=production
HOSTNAME=127.0.0.1
PORT=3000
HEADEND_MONITORING_REAL_POLLING_ENABLED=0
HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS=hn-transcoder-191
HEADEND_TITAN_LIVE_TLS_VERIFY=1
HEADEND_DEVICE_INVENTORY_SYNTHETIC=1
'@
$runtime | Set-Content -LiteralPath (Join-Path $Root 'config\runtime.env') -Encoding ASCII
& (Join-Path $rootScripts 'start.ps1') -Root $Root
$marker = Join-Path $Root 'data\smoke-marker.txt'
'synthetic' | Set-Content -LiteralPath $marker -Encoding ASCII
& (Join-Path $rootScripts 'update.ps1') -Root $Root -PackagePath $PackagePath -ReleaseId 'smoke-update'
if ((Get-Content -LiteralPath $marker -Raw).Trim() -ne 'synthetic') { throw 'Update changed persistent data.' }
& (Join-Path $rootScripts 'rollback.ps1') -Root $Root
$manifest = Get-Content -LiteralPath (Join-Path $Root 'config\release.json') -Raw | ConvertFrom-Json
if ($manifest.current -ne 'smoke' -or (Get-Content -LiteralPath $marker -Raw).Trim() -ne 'synthetic') {
    throw 'Rollback did not restore the previous release and data.'
}
$bad = "$Root-invalid"
$badZip = "$Root-invalid.zip"
New-Item -ItemType Directory -Path (Join-Path $bad 'payload\.next'), (Join-Path $bad 'payload\runtime'), (Join-Path $bad 'scripts') -Force | Out-Null
'process.exit(1);' | Set-Content -LiteralPath (Join-Path $bad 'payload\server.js') -Encoding ASCII
'synthetic' | Set-Content -LiteralPath (Join-Path $bad 'payload\.next\marker') -Encoding ASCII
Copy-Item -LiteralPath (Join-Path $Root 'app\runtime\node.exe') -Destination (Join-Path $bad 'payload\runtime\node.exe')
Copy-Item -LiteralPath $rootScripts -Destination (Join-Path $bad 'scripts\deployment') -Recurse
Compress-Archive -Path (Join-Path $bad '*') -DestinationPath $badZip
$rejected = $false
try {
    & (Join-Path $rootScripts 'update.ps1') -Root $Root -PackagePath $badZip -ReleaseId 'smoke-failed'
}
catch { $rejected = $true }
if (-not $rejected) { throw 'Failed startup update was accepted.' }
$manifest = Get-Content -LiteralPath (Join-Path $Root 'config\release.json') -Raw | ConvertFrom-Json
if ($manifest.current -ne 'smoke' -or (Get-Content -LiteralPath $marker -Raw).Trim() -ne 'synthetic') {
    throw 'Failed update did not restore the prior release and data.'
}
$health = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 5
if ($health.StatusCode -ne 200) { throw 'Failed update did not restore a healthy listener.' }
& (Join-Path $rootScripts 'stop.ps1') -Root $Root

$runner = $null
try {
    $args = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', "`"$serviceScript`"", '-Root', "`"$Root`"")
    $runner = Start-Process -FilePath $ps -ArgumentList $args -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $Root 'logs\smoke-service.out') `
        -RedirectStandardError (Join-Path $Root 'logs\smoke-service.err')
    $null = $runner.Handle
    $ready = $false
    for ($i = 0; $i -lt 100; $i++) {
        if ($runner.HasExited) { throw 'Service runner exited before becoming healthy.' }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 2
            if ($response.StatusCode -eq 200) { $ready = $true; break }
        }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if (-not $ready) { throw 'Service runner did not become healthy.' }
    & $ps -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $serviceScript -Root $Root
    if ($LASTEXITCODE -eq 0) { throw 'Duplicate service runner was accepted.' }
    & (Join-Path $rootScripts 'service-stop-process.ps1') -Root $Root
    if (-not $runner.WaitForExit(45000)) { throw 'Service runner shutdown timed out.' }
    if ($runner.ExitCode -ne 0) { throw "Service runner did not stop gracefully (exit $($runner.ExitCode))." }
    if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) {
        throw 'Listener remained after service runner shutdown.'
    }
    $runner = $null
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 3000)
    try {
        $listener.Start()
        & $ps -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $serviceScript -Root $Root
        if ($LASTEXITCODE -eq 0) { throw 'Port conflict was accepted.' }
    }
    finally { $listener.Stop() }
    Write-Output 'Extracted standalone manual and service-run smoke tests passed.'
}
finally {
    if ($runner) {
        $runner.Refresh()
        if (-not $runner.HasExited) {
            & (Join-Path $rootScripts 'service-stop-process.ps1') -Root $Root
            Wait-Process -Id $runner.Id -Timeout 45 -ErrorAction Stop
        }
    }
}
