param([string]$Root, [switch]$SkipLock)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$lock = if ($SkipLock) { $null } else { Enter-DeploymentLock $Root }
try {
    $service = Get-HeadendService $Root
    if (-not $service) { throw 'HeadendStudio service is not installed.' }
    if ($service.State -ne 'Stopped') { throw 'HeadendStudio service is not stopped.' }
    Assert-NoManualProcess $Root
    Import-RuntimeEnvironment (Join-Path $Root 'config\runtime.env')
    Assert-DeploymentStartupConfiguration -ServiceMode
    if (Test-DeploymentPortInUse) {
        throw 'Port 3000 is already in use; service start refused.'
    }
    Set-ApplicationJunction $Root
    Microsoft.PowerShell.Management\Start-Service -Name 'HeadendStudio' -ErrorAction Stop
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        $listener = @(Get-NetTCPConnection -LocalAddress '127.0.0.1' -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue)
        if ($listener.Count -eq 1 -and (Test-HeadendProcess $Root ([int]$listener[0].OwningProcess))) {
            try {
                $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/' -TimeoutSec 2
                if ($response.StatusCode -eq 200) { $ready = $true; break }
            }
            catch { }
        }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) {
        & (Join-Path $PSScriptRoot 'stop-service.ps1') -Root $Root
        throw 'Service did not become healthy on its own localhost listener.'
    }
    Write-Output 'HeadendStudio service is healthy on 127.0.0.1:3000.'
}
finally {
    if ($lock) { $lock.ReleaseMutex(); $lock.Dispose() }
}
