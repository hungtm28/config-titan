param(
    [string]$Root,
    [Parameter(Mandatory = $true)][string]$SourcePath,
    [string]$ReleaseId = (Get-Date -Format 'yyyyMMdd-HHmmss'),
    [switch]$SkipInstall,
    [switch]$SkipBuild
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
Assert-ReleaseId $ReleaseId
$SourcePath = [System.IO.Path]::GetFullPath($SourcePath)
if (-not (Test-Path -LiteralPath (Join-Path $SourcePath 'package.json') -PathType Leaf)) {
    throw 'SourcePath must point to a Headend Studio checkout or clean release source.'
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

$exclude = @('.git', '.next', 'node_modules', '.env.local', '.env.*.local')
& robocopy $SourcePath $tempPath /E /R:2 /W:1 /XD $exclude /XF '.env.local' '.env.development.local' '.env.production.local' '*.log' | Out-Null
if ($LASTEXITCODE -ge 8) {
    throw "Release copy failed with robocopy exit code $LASTEXITCODE."
}

try {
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
catch {
    Remove-Item -LiteralPath $tempPath -Recurse -Force -ErrorAction SilentlyContinue
    throw
}

Move-Item -LiteralPath $tempPath -Destination $releasePath
Set-DeploymentManifest -Root $Root -Current $ReleaseId -Previous $previous

Write-Output "Prepared release $ReleaseId."
Write-Output 'Run stop.ps1, switch/apply the release, then start.ps1 after configuration review.'
