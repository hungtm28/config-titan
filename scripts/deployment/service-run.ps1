param([Parameter(Mandatory = $true)][string]$Root)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$instanceLock = $null
try {
    Invoke-WrapperLogRotation $Root
    $lockPath = Join-Path $Root 'config\service\service-instance.lock'
    $instanceLock = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
    Assert-NoManualProcess $Root -KeepStale
    Import-RuntimeEnvironment (Join-Path $Root 'config\runtime.env')
    Assert-DeploymentStartupConfiguration -ServiceMode
    if (Test-DeploymentPortInUse) {
        throw 'Port 3000 is already in use.'
    }
    Assert-ApplicationJunction $Root
    $app = Join-Path $Root 'app'
    $node = Join-Path $app 'runtime\node.exe'
    if (-not (Test-Path -LiteralPath $node -PathType Leaf) -or
        -not (Test-Path -LiteralPath (Join-Path $app 'server.js') -PathType Leaf)) {
        throw 'Standalone server or portable Node is missing.'
    }
    Push-Location $app
    try {
        & $node (Join-Path $PSScriptRoot 'service-host.cjs') run $Root
        $code = $LASTEXITCODE
    }
    finally { Pop-Location }
    exit $code
}
catch {
    [Console]::Error.WriteLine('Service startup or execution failed; check configuration, permissions and port availability.')
    exit 1
}
finally {
    if ($instanceLock) { $instanceLock.Dispose() }
}
