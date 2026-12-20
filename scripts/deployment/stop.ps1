param([string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
if (Get-HeadendService $Root) {
    & (Join-Path $PSScriptRoot 'stop-service.ps1') -Root $Root
    return
}
$pidPath = Join-Path $Root 'config\headend-studio.pid'
if (-not (Test-Path -LiteralPath $pidPath -PathType Leaf)) {
    Write-Output 'Headend Studio is not registered as running.'
    return
}
$processId = [int](Get-Content -LiteralPath $pidPath -Raw)
$process = Get-Process -Id $processId -ErrorAction SilentlyContinue
if ($process -and -not (Test-HeadendProcess $Root $processId)) {
    throw "PID file $processId does not identify this Headend Studio deployment; refusing to stop it."
}
if ($process) {
    Stop-Process -Id $processId -ErrorAction Stop
    Wait-Process -Id $processId -Timeout 30 -ErrorAction SilentlyContinue
}
Remove-Item -LiteralPath $pidPath -Force
Write-Output "Stopped registered Headend Studio PID $processId."
