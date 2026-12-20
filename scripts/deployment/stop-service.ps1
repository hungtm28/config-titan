param([string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$service = Get-HeadendService $Root
if (-not $service) { throw 'HeadendStudio service is not installed.' }
if ($service.State -ne 'Stopped') {
    Microsoft.PowerShell.Management\Stop-Service -Name 'HeadendStudio' -ErrorAction Stop
    $controller = Get-Service -Name 'HeadendStudio' -ErrorAction Stop
    $controller.WaitForStatus([ServiceProcess.ServiceControllerStatus]::Stopped, [TimeSpan]::FromSeconds(60))
}
Write-Output 'HeadendStudio service stopped.'
