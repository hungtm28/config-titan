param(
    [string]$Root,
    [Parameter(Mandatory = $true)][string]$SourcePath,
    [string]$ReleaseId = (Get-Date -Format 'yyyyMMdd-HHmmss')
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = Enter-DeploymentLock $Root
try {
& (Join-Path $PSScriptRoot 'stop.ps1') -Root $Root
$prepared = $false
try {
    & (Join-Path $PSScriptRoot 'deploy.ps1') -Root $Root -SourcePath $SourcePath -ReleaseId $ReleaseId
    $prepared = $true
    & (Join-Path $PSScriptRoot 'start.ps1') -Root $Root
}
catch {
    try {
        if ($prepared) {
            & (Join-Path $PSScriptRoot 'rollback.ps1') -Root $Root
        }
        else {
            & (Join-Path $PSScriptRoot 'start.ps1') -Root $Root
        }
    }
    catch {
        Write-Warning 'Automatic rollback could not restore a previous release; inspect release.json and logs.'
    }
    throw
}
}
finally {
    $deploymentLock.ReleaseMutex()
    $deploymentLock.Dispose()
}
