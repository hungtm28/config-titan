param([string]$Root, [switch]$SkipLock)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = if ($SkipLock) { $null } else { Enter-DeploymentLock $Root }
try {
$manifest = Get-DeploymentManifest $Root
if (-not $manifest -or -not $manifest.previous) {
    throw 'No previous release is available for rollback.'
}
$previousPath = Join-Path $Root "releases\$($manifest.previous)"
Assert-SafeReleasePath $Root $previousPath
if (-not (Test-Path -LiteralPath $previousPath -PathType Container)) {
    throw 'The previous release directory is missing.'
}
if (-not (Test-Path -LiteralPath (Join-Path $previousPath '.next') -PathType Container)) {
    throw 'The previous release does not contain a production build.'
}
$serviceMode = [bool](Get-HeadendService $Root)
& (Join-Path $PSScriptRoot 'stop.ps1') -Root $Root
$failed = [string]$manifest.current
$previous = [string]$manifest.previous
$backup = Join-Path $Root 'config\rollback-scripts-backup'
$scriptsChanged = $false
try {
    Set-DeploymentManifest -Root $Root -Current $previous -Previous $failed
    $previousScripts = Join-Path $previousPath 'scripts\deployment'
    if (-not $serviceMode -and (Test-Path -LiteralPath $previousScripts -PathType Container)) {
        $scriptsChanged = $true
        Sync-DeploymentScripts -Root $Root -SourceDirectory $previousScripts -BackupDirectory $backup
    }
    & (Join-Path $Root 'scripts\deployment\start.ps1') -Root $Root -SkipLock
}
catch {
    try {
        if ($scriptsChanged -and (Test-Path -LiteralPath $backup -PathType Container)) {
            Restore-DeploymentScripts -Root $Root -BackupDirectory $backup
        }
        Set-DeploymentManifest -Root $Root -Current $failed -Previous $previous
        & (Join-Path $Root 'scripts\deployment\start.ps1') -Root $Root -SkipLock
    }
    catch { Write-Warning 'Rollback recovery failed; inspect the service and logs.' }
    throw
}
Write-Output "Rolled back from $failed to $previous."
}
finally {
    if ($deploymentLock) {
        $deploymentLock.ReleaseMutex()
        $deploymentLock.Dispose()
    }
}
