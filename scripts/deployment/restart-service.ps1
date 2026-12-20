param([string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$lock = Enter-DeploymentLock $Root
try {
    & (Join-Path $PSScriptRoot 'stop-service.ps1') -Root $Root
    & (Join-Path $PSScriptRoot 'start-service.ps1') -Root $Root -SkipLock
}
finally { $lock.ReleaseMutex(); $lock.Dispose() }
