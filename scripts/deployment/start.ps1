param(
    [string]$Root,
    [string]$RuntimeEnvironmentPath,
    [switch]$SkipLock
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = if ($SkipLock) { $null } else { Enter-DeploymentLock $Root }
try {
if (Get-HeadendService $Root) {
    & (Join-Path $PSScriptRoot 'start-service.ps1') -Root $Root -SkipLock
    return
}
if (-not $RuntimeEnvironmentPath) {
    $RuntimeEnvironmentPath = Join-Path $Root 'config\runtime.env'
}
Import-RuntimeEnvironment $RuntimeEnvironmentPath
Assert-DeploymentStartupConfiguration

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

Set-ApplicationJunction $Root
$appPath = Join-Path $Root 'app'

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
