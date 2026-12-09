param(
    [Parameter(Mandatory = $true)][string]$Root,
    [Parameter(Mandatory = $true)][string]$PackagePath
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$PackagePath = [IO.Path]::GetFullPath($PackagePath)
if (-not (Test-Path -LiteralPath $PackagePath -PathType Leaf)) {
    throw 'PackagePath must point to a standalone ZIP.'
}
$deploymentLock = Enter-DeploymentLock $Root
$temp = Join-Path ([IO.Path]::GetTempPath()) ("headend-deployment-scripts-{0}" -f [guid]::NewGuid().ToString('N'))
$backup = Join-Path $Root 'config\deployment-scripts-standalone-backup'
try {
    Expand-Archive -LiteralPath $PackagePath -DestinationPath $temp -Force
    $source = Join-Path $temp 'scripts\deployment'
    Sync-DeploymentScripts -Root $Root -SourceDirectory $source -BackupDirectory $backup
    Write-Output 'Deployment scripts synchronized from package. Runtime config and persistent data were not changed.'
}
catch {
    if (Test-Path -LiteralPath $backup) {
        Restore-DeploymentScripts -Root $Root -BackupDirectory $backup
    }
    throw
}
finally {
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
    $deploymentLock.ReleaseMutex()
    $deploymentLock.Dispose()
}

