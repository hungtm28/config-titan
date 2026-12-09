param(
    [string]$Root,
    [string]$SourcePath,
    [string]$PackagePath,
    [string]$ReleaseId = (Get-Date -Format 'yyyyMMdd-HHmmss'),
    [switch]$SkipInstall,
    [switch]$SkipBuild,
    [switch]$SkipLock
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
$deploymentLock = if ($SkipLock) { $null } else { Enter-DeploymentLock $Root }
try {
Assert-ReleaseId $ReleaseId
if (-not $SourcePath -and -not $PackagePath) {
    throw 'Provide either SourcePath or PackagePath.'
}
if ($SourcePath -and $PackagePath) {
    throw 'Provide only one deployment mode: SourcePath or PackagePath.'
}
$SourcePath = if ($SourcePath) { [System.IO.Path]::GetFullPath($SourcePath) } else { $null }
$PackagePath = if ($PackagePath) { [System.IO.Path]::GetFullPath($PackagePath) } else { $null }
if ($SourcePath -and -not (Test-Path -LiteralPath (Join-Path $SourcePath 'package.json') -PathType Leaf)) {
    throw 'SourcePath must point to a Headend Studio checkout or clean release source.'
}
if ($PackagePath -and -not (Test-Path -LiteralPath $PackagePath -PathType Leaf)) {
    throw 'PackagePath must point to a Headend Studio ZIP release.'
}

foreach ($directory in @('app', 'releases', 'data', 'config', 'logs')) {
    New-Item -ItemType Directory -Path (Join-Path $Root $directory) -Force | Out-Null
}

$releasePath = Join-Path $Root "releases\$ReleaseId"
Assert-SafeReleasePath $Root $releasePath
if (Test-Path -LiteralPath $releasePath) {
    throw "Release already exists: $ReleaseId"
}

$manifest = Get-DeploymentManifest $Root
$previous = if ($manifest) { [string]$manifest.current } else { '' }
$tempPath = "$releasePath.installing"
if (Test-Path -LiteralPath $tempPath) {
    Remove-Item -LiteralPath $tempPath -Recurse -Force
}
New-Item -ItemType Directory -Path $tempPath -Force | Out-Null

try {
    if ($PackagePath) {
        Expand-Archive -LiteralPath $PackagePath -DestinationPath $tempPath -Force
        $payload = Join-Path $tempPath 'payload'
        if (-not (Test-Path -LiteralPath (Join-Path $payload 'server.js') -PathType Leaf)) {
            throw 'Package is missing payload/server.js.'
        }
        Get-ChildItem -LiteralPath $payload -Force | Move-Item -Destination $tempPath
        Remove-Item -LiteralPath $payload -Recurse -Force
    }
    else {
        $exclude = @('.git', '.next', 'node_modules', '.env.local', '.env.*.local')
        & robocopy $SourcePath $tempPath /E /R:2 /W:1 /XD $exclude /XF '.env.local' '.env.development.local' '.env.production.local' '*.log' | Out-Null
        if ($LASTEXITCODE -ge 8) {
            throw "Release copy failed with robocopy exit code $LASTEXITCODE."
        }
        Push-Location $tempPath
        try {
            if (-not $SkipInstall) {
                & npm.cmd ci
                if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
            }
            if (-not $SkipBuild) {
                & npm.cmd run build
                if ($LASTEXITCODE -ne 0) { throw "Production build failed." }
            }
        }
        finally {
            Pop-Location
        }
    }
}
catch {
    Remove-Item -LiteralPath $tempPath -Recurse -Force -ErrorAction SilentlyContinue
    throw
}

Move-Item -LiteralPath $tempPath -Destination $releasePath

if ($PackagePath) {
$packageScripts = if (Test-Path -LiteralPath (Join-Path $releasePath 'scripts\deployment') -PathType Container) {
    Join-Path $releasePath 'scripts\deployment'
} else {
    $null
}
if (-not $packageScripts) {
    throw 'Prepared standalone release does not contain synchronization scripts.'
}
}
Set-DeploymentManifest -Root $Root -Current $ReleaseId -Previous $previous

Write-Output "Prepared release $ReleaseId."
Write-Output 'Run stop.ps1, switch/apply the release, then start.ps1 after configuration review.'
}
finally {
    if ($deploymentLock) {
        $deploymentLock.ReleaseMutex()
        $deploymentLock.Dispose()
    }
}
