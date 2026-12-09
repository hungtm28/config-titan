param(
    [string]$Root,
    [string]$RuntimeEnvironmentPath,
    [switch]$SkipLock
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = if ($SkipLock) { $null } else { Enter-DeploymentLock $Root }
try {
if (-not $RuntimeEnvironmentPath) {
    $RuntimeEnvironmentPath = Join-Path $Root 'config\runtime.env'
}
Import-RuntimeEnvironment $RuntimeEnvironmentPath

$monitoringConfigurationValid = $true
try {
    Assert-MonitoringStartupConfiguration
}
catch {
    if ($env:HEADEND_TITAN_LIVE_CONFIG_PATH -and
        $env:HEADEND_MONITORING_REAL_POLLING_ENABLED -eq '1') {
        $monitoringConfigurationValid = $false
        $env:HEADEND_MONITORING_REAL_POLLING_ENABLED = '0'
        Write-Warning ("Monitoring disabled for this start because multi-device configuration is invalid: {0}" -f $_.Exception.Message)
    }
    else {
        throw
    }
}
if ($monitoringConfigurationValid -and $env:HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS -ne 'hn-transcoder-191') {
    throw 'TITAN Live allowlist must contain only hn-transcoder-191.'
}
if ($monitoringConfigurationValid -and $env:HEADEND_TITAN_LIVE_TLS_VERIFY -ne '1') {
    throw 'TITAN Live TLS verification must remain enabled.'
}
if ($env:HOSTNAME -ne '127.0.0.1' -and $env:HOSTNAME -ne 'localhost') {
    throw 'Deployment preparation permits loopback binding only.'
}

$pidPath = Join-Path $Root 'config\headend-studio.pid'
if (Test-Path -LiteralPath $pidPath) {
    $oldPid = [int](Get-Content -LiteralPath $pidPath -Raw)
    if (Test-HeadendProcess $Root $oldPid) {
        throw "An application process is already registered as PID $oldPid."
    }
    if (Get-Process -Id $oldPid -ErrorAction SilentlyContinue) {
        throw "PID file $oldPid does not identify this Headend Studio deployment."
    }
    Remove-Item -LiteralPath $pidPath -Force
}

$manifest = Get-DeploymentManifest $Root
if (-not $manifest -or -not $manifest.current) {
    throw 'No prepared current release exists.'
}
$releasePath = Join-Path $Root "releases\$($manifest.current)"
Assert-SafeReleasePath $Root $releasePath
if (-not (Test-Path -LiteralPath (Join-Path $releasePath '.next') -PathType Container)) {
    throw 'Current release has no production build.'
}

$appPath = Join-Path $Root 'app'
if (Test-Path -LiteralPath $appPath) {
    $item = Get-Item -LiteralPath $appPath -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        cmd.exe /c "rmdir `"$appPath`"" | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Failed to remove the application junction.' }
    }
    elseif ($item.PSIsContainer -and -not (Get-ChildItem -LiteralPath $appPath -Force | Select-Object -First 1)) {
        Remove-Item -LiteralPath $appPath -Force
    }
    else {
        throw 'The app path must be empty or a release junction.'
    }
}
cmd.exe /c "mklink /J `"$appPath`" `"$releasePath`"" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Failed to create application junction.' }

$logPath = Join-Path $Root "logs\headend-studio-$(Get-Date -Format 'yyyyMMdd').log"
$standaloneServer = Join-Path $appPath 'server.js'
$portableNode = Join-Path $appPath 'runtime\node.exe'
if (Test-Path -LiteralPath $standaloneServer -PathType Leaf) {
    if (-not (Test-Path -LiteralPath $portableNode -PathType Leaf)) {
        throw 'Standalone release is missing its portable Node runtime.'
    }
    $node = $portableNode
    $arguments = @($standaloneServer)
}
else {
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $arguments = @((Join-Path $appPath 'node_modules\next\dist\bin\next'), 'start', '-H', $env:HOSTNAME, '-p', $env:PORT)
}
$arguments += @()
$process = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $appPath `
    -RedirectStandardOutput $logPath -RedirectStandardError "$logPath.error" -PassThru -WindowStyle Hidden
$process.Id | Set-Content -LiteralPath $pidPath -Encoding ASCII
Start-Sleep -Seconds 2
if ($process.HasExited) {
    Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
    throw 'Headend Studio exited during startup. Inspect the server log.'
}
$ready = $false
for ($attempt = 0; $attempt -lt 20; $attempt += 1) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri "http://$($env:HOSTNAME):$($env:PORT)/" -TimeoutSec 2
        if ($response.StatusCode -eq 200) {
            $ready = $true
            break
        }
    }
    catch {
        Start-Sleep -Milliseconds 500
    }
}
if (-not $ready) {
    Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $pidPath -Force -ErrorAction SilentlyContinue
    throw 'Headend Studio did not become healthy on its configured localhost address.'
}
Write-Output "Started Headend Studio PID $($process.Id) on $($env:HOSTNAME):$($env:PORT)."
}
finally {
    if ($deploymentLock) {
        $deploymentLock.ReleaseMutex()
        $deploymentLock.Dispose()
    }
}
