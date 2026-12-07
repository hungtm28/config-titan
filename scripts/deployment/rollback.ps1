param([string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
& (Join-Path $PSScriptRoot 'stop.ps1') -Root $Root
$manifest = Get-DeploymentManifest $Root
if (-not $manifest -or -not $manifest.previous) {
    throw 'No previous release is available for rollback.'
}
$previousPath = Join-Path $Root "releases\$($manifest.previous)"
Assert-SafeReleasePath $Root $previousPath
if (-not (Test-Path -LiteralPath $previousPath -PathType Container)) {
    throw 'The previous release directory is missing.'
}
$failed = [string]$manifest.current
$previous = [string]$manifest.previous
Set-DeploymentManifest -Root $Root -Current $previous -Previous $failed
& (Join-Path $PSScriptRoot 'start.ps1') -Root $Root
Write-Output "Rolled back from $failed to $previous."
