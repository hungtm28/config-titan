param([string]$Root, [switch]$ApproveUninstallation)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
if (-not $ApproveUninstallation) { throw 'Specify -ApproveUninstallation to remove the service registration.' }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Service uninstallation requires an elevated Administrator session.'
}
$lock = Enter-DeploymentLock $Root
try {
    if (-not (Get-HeadendService $Root)) { throw 'HeadendStudio service is not installed.' }
    & (Join-Path $PSScriptRoot 'stop-service.ps1') -Root $Root
    $wrapper = Join-Path $Root 'service\HeadendStudio.exe'
    & (Join-Path $PSScriptRoot 'verify-winsw.ps1') -Path $wrapper
    & $wrapper uninstall
    if ($LASTEXITCODE -ne 0) { throw 'WinSW service uninstallation failed.' }
    Write-Output 'Service uninstalled; configuration and data were preserved.'
}
finally { $lock.ReleaseMutex(); $lock.Dispose() }
