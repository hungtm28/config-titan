param([string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$service = Get-HeadendService $Root
if (-not $service) { Write-Output 'HeadendStudio service is not installed.'; exit 1 }
$service | Select-Object Name, DisplayName, State, StartMode, StartName, ProcessId
