param(
    [string]$Root,
    [string]$SourcePath,
    [string]$PackagePath,
    [string]$ReleaseId = (Get-Date -Format 'yyyyMMdd-HHmmss')
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = Enter-DeploymentLock $Root
try {
& (Join-Path $PSScriptRoot 'stop.ps1') -Root $Root
$prepared = $false
$scriptsChanged = $false
$scriptBackup = Join-Path $Root ("config\deployment-scripts-backup-" + $ReleaseId)
try {
    $deployArguments = @{
        Root = $Root
        ReleaseId = $ReleaseId
        SkipLock = $true
    }
    if ($SourcePath) { $deployArguments.SourcePath = $SourcePath }
    if ($PackagePath) { $deployArguments.PackagePath = $PackagePath }
    & (Join-Path $PSScriptRoot 'deploy.ps1') @deployArguments
    $prepared = $true
    $manifest = Get-DeploymentManifest $Root
    $releaseScripts = Join-Path $Root "releases\$($manifest.current)\scripts\deployment"
    $scriptsChanged = $true
    Sync-DeploymentScripts -Root $Root -SourceDirectory $releaseScripts -BackupDirectory $scriptBackup
    & (Join-Path $Root 'scripts\deployment\start.ps1') -Root $Root -SkipLock
}
catch {
    try {
        if ($scriptsChanged -and (Test-Path -LiteralPath $scriptBackup -PathType Container)) {
            Restore-DeploymentScripts -Root $Root -BackupDirectory $scriptBackup
        }
        if ($prepared) {
            & (Join-Path $Root 'scripts\deployment\rollback.ps1') -Root $Root -SkipLock
        }
        else {
            & (Join-Path $Root 'scripts\deployment\start.ps1') -Root $Root -SkipLock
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
