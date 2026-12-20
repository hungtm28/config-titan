param(
    [string]$OutputDirectory,
    [string]$NodePath = (Get-Command node.exe -ErrorAction Stop).Source,
    [Parameter(Mandatory = $true)][string]$WinSWPath,
    [Parameter(Mandatory = $true)][string]$WinSWLicensePath,
    [string]$PackageSuffix = '',
    [switch]$SkipTests
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repository 'artifacts' }
$packageJson = Get-Content -LiteralPath (Join-Path $repository 'package.json') -Raw | ConvertFrom-Json
$version = [string]$packageJson.version
$packageName = "HeadendStudio-v$version-win-x64$PackageSuffix.zip"
$OutputDirectory = [IO.Path]::GetFullPath($OutputDirectory)
$staging = Join-Path ([IO.Path]::GetTempPath()) ("headend-standalone-{0}" -f [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $staging 'payload'

if (-not (Test-Path -LiteralPath $NodePath -PathType Leaf)) {
    throw 'NodePath must point to a Windows x64 node.exe.'
}
& (Join-Path $PSScriptRoot 'verify-winsw.ps1') -Path $WinSWPath
if (-not (Test-Path -LiteralPath $WinSWLicensePath -PathType Leaf)) {
    throw 'The WinSW license file is required.'
}
$nodeVersion = & $NodePath --version
if ($nodeVersion -ne 'v26.14.0') {
    throw "Portable Node runtime must be v26.14.0 for this package; found $nodeVersion."
}
$nodePlatform = & $NodePath -p "process.platform+'-'+process.arch"
if ($nodePlatform -ne 'win32-x64') {
    throw "Portable Node runtime must target win32-x64; found $nodePlatform."
}

New-Item -ItemType Directory -Path $payload -Force | Out-Null
try {
    Push-Location $repository
    try {
        if (-not $SkipTests) {
            & npm.cmd run typecheck
            if ($LASTEXITCODE -ne 0) { throw 'Typecheck failed.' }
            & npm.cmd run test:regression
            if ($LASTEXITCODE -ne 0) { throw 'Regression tests failed.' }
            & npm.cmd run test:templates
            if ($LASTEXITCODE -ne 0) { throw 'Template tests failed.' }
        }
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Standalone build failed.' }
    }
    finally {
        Pop-Location
    }

    $standalone = Join-Path $repository '.next\standalone'
    if (-not (Test-Path -LiteralPath (Join-Path $standalone 'server.js') -PathType Leaf)) {
        throw 'Next standalone server.js was not generated.'
    }
    & robocopy $standalone $payload /E /R:2 /W:1 /XD 'data' 'logs' /XF '.env.local' 'runtime.env' '*.log' | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Standalone copy failed with robocopy code $LASTEXITCODE." }
    New-Item -ItemType Directory -Path (Join-Path $payload '.next\static') -Force | Out-Null
    & robocopy (Join-Path $repository '.next\static') (Join-Path $payload '.next\static') /E /R:2 /W:1 | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Static asset copy failed with robocopy code $LASTEXITCODE." }
    & robocopy (Join-Path $repository 'public') (Join-Path $payload 'public') /E /R:2 /W:1 /XD 'uploads' /XF '*.env*' '*.log' '*.xlsx' | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Public asset copy failed with robocopy code $LASTEXITCODE." }

    New-Item -ItemType Directory -Path (Join-Path $payload 'runtime') -Force | Out-Null
    Copy-Item -LiteralPath $NodePath -Destination (Join-Path $payload 'runtime\node.exe') -Force
    $nodeLicense = Join-Path (Split-Path $NodePath -Parent) 'LICENSE'
    if (Test-Path -LiteralPath $nodeLicense -PathType Leaf) {
        Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $payload 'runtime\NODE-LICENSE') -Force
    }
    "Node.js $nodeVersion; verified on win32-x64." | Set-Content (Join-Path $payload 'runtime\README.txt') -Encoding UTF8

    foreach ($directory in @('scripts\deployment', 'config')) {
        New-Item -ItemType Directory -Path (Join-Path $staging $directory) -Force | Out-Null
    }
    & robocopy (Join-Path $repository 'scripts\deployment') (Join-Path $staging 'scripts\deployment') /E /R:2 /W:1 /XF 'package.ps1' | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Deployment script copy failed.' }
    Copy-Item -LiteralPath (Join-Path $repository 'config\runtime.env.example') -Destination (Join-Path $staging 'config\runtime.env.example')
    Copy-Item -LiteralPath (Join-Path $repository 'config\titan-live-monitoring.example.json') -Destination (Join-Path $staging 'config\titan-live-monitoring.example.json')
    New-Item -ItemType Directory -Path (Join-Path $staging 'winsw') -Force | Out-Null
    Copy-Item -LiteralPath $WinSWPath -Destination (Join-Path $staging 'winsw\WinSW-x64.exe')
    Copy-Item -LiteralPath $WinSWLicensePath -Destination (Join-Path $staging 'winsw\LICENSE.txt')
    New-Item -ItemType Directory -Path (Join-Path $staging 'docs') -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $repository 'docs\WINDOWS_SERVER_DEPLOYMENT.md') -Destination (Join-Path $staging 'docs\WINDOWS_SERVER_DEPLOYMENT.md')
    Copy-Item -LiteralPath (Join-Path $repository 'docs\WINDOWS_SERVICE_DEPLOYMENT.md') -Destination (Join-Path $staging 'docs\WINDOWS_SERVICE_DEPLOYMENT.md')

    @'
@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deployment\start.ps1" -Root "E:\HeadendStudio"
'@ | Set-Content -LiteralPath (Join-Path $staging 'Start Headend Studio.cmd') -Encoding ASCII
    @'
@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deployment\stop.ps1" -Root "E:\HeadendStudio"
'@ | Set-Content -LiteralPath (Join-Path $staging 'Stop Headend Studio.cmd') -Encoding ASCII
    @'
[InternetShortcut]
URL=http://127.0.0.1:3000/
'@ | Set-Content -LiteralPath (Join-Path $staging 'Open Headend Studio.url') -Encoding ASCII
    @'
@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\deployment\sync-scripts.ps1" -Root "E:\HeadendStudio" -PackagePath "%~1"
'@ | Set-Content -LiteralPath (Join-Path $staging 'Update Deployment Scripts.cmd') -Encoding ASCII

    $manifest = [ordered]@{
        schemaVersion = 1
        appVersion = $version
        packageSuffix = $PackageSuffix
        nodeVersion = $nodeVersion
        platform = 'win-x64'
        realPollingDefault = $false
        standalone = $true
        buildCommit = (& git -C $repository rev-parse HEAD)
        sourceModified = [bool](& git -C $repository status --porcelain)
        winswVersion = '2.14.2'
        winswSha256 = '77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448'
    }
    $manifest | ConvertTo-Json | Set-Content (Join-Path $staging 'package-manifest.json') -Encoding UTF8

    New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
    $archive = Join-Path $OutputDirectory $packageName
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive -Force }
    Compress-Archive -Path (Join-Path $staging '*') -DestinationPath $archive -CompressionLevel Optimal
    $hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    $scriptsPackageName = "HeadendStudio-v$version-win-x64-deployment-scripts$PackageSuffix.zip"
    $scriptsArchive = Join-Path $OutputDirectory $scriptsPackageName
    $scriptsStaging = Join-Path $staging 'deployment-scripts-package'
    New-Item -ItemType Directory -Path (Join-Path $scriptsStaging 'scripts') -Force | Out-Null
    & robocopy (Join-Path $staging 'scripts') (Join-Path $scriptsStaging 'scripts') /E /R:2 /W:1 /XF 'package.ps1' | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Script-only package copy failed.' }
    Copy-Item -LiteralPath (Join-Path $staging 'Update Deployment Scripts.cmd') -Destination $scriptsStaging
    if (Test-Path -LiteralPath $scriptsArchive) { Remove-Item -LiteralPath $scriptsArchive -Force }
    Compress-Archive -Path (Join-Path $scriptsStaging '*') -DestinationPath $scriptsArchive -CompressionLevel Optimal
    $scriptsHash = (Get-FileHash -LiteralPath $scriptsArchive -Algorithm SHA256).Hash.ToLowerInvariant()
    [ordered]@{
        package = $archive
        bytes = (Get-Item -LiteralPath $archive).Length
        sha256 = $hash
        nodeVersion = $nodeVersion
        packageName = $packageName
        scriptsPackage = $scriptsArchive
        scriptsBytes = (Get-Item -LiteralPath $scriptsArchive).Length
        scriptsSha256 = $scriptsHash
    } | ConvertTo-Json
}
finally {
    Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
}

