Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

function Resolve-DeploymentRoot {
    param([string]$Root)
    if ([string]::IsNullOrWhiteSpace($Root)) {
        $Root = $env:HEADEND_DEPLOYMENT_ROOT
    }
    if ([string]::IsNullOrWhiteSpace($Root)) {
        $Root = 'E:\HeadendStudio'
    }
    return [System.IO.Path]::GetFullPath($Root)
}

function Import-RuntimeEnvironment {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Runtime environment file is missing: $Path"
    }
    $lineNumber = 0
    foreach ($line in Get-Content -LiteralPath $Path) {
        $lineNumber += 1
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#')) {
            continue
        }
        $separator = $trimmed.IndexOf('=')
        if ($separator -lt 1) {
            throw "Invalid runtime environment line $lineNumber."
        }
        $name = $trimmed.Substring(0, $separator).Trim()
        $value = $trimmed.Substring($separator + 1).Trim()
        if ($name -notmatch '^[A-Z][A-Z0-9_]*$') {
            throw "Invalid runtime environment name at line $lineNumber."
        }
        [Environment]::SetEnvironmentVariable($name, $value, 'Process')
    }
}

function Get-DeploymentManifest {
    param([string]$Root)
    $path = Join-Path $Root 'config\release.json'
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        return $null
    }
    return Get-Content -LiteralPath $path -Raw | ConvertFrom-Json
}

function Set-DeploymentManifest {
    param(
        [string]$Root,
        [string]$Current,
        [string]$Previous
    )
    $path = Join-Path $Root 'config\release.json'
    [ordered]@{
        current = $Current
        previous = $Previous
        updatedAt = [DateTime]::UtcNow.ToString('o')
    } | ConvertTo-Json | Set-Content -LiteralPath $path -Encoding UTF8
}

function Assert-SafeReleasePath {
    param([string]$Root, [string]$ReleasePath)
    $fullRoot = [System.IO.Path]::GetFullPath((Join-Path $Root 'releases'))
    $fullPath = [System.IO.Path]::GetFullPath($ReleasePath)
    if (-not $fullPath.StartsWith($fullRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Release path must be a child of the configured releases directory.'
    }
}

function Assert-ReleaseId {
    param([string]$ReleaseId)
    if ($ReleaseId -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
        throw 'ReleaseId must contain only letters, digits, dots, underscores and dashes.'
    }

    function Test-HeadendProcess {
        param([string]$Root, [int]$ProcessId)
        $process = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
        if (-not $process -or $process.Name -ne 'node.exe' -or -not $process.CommandLine) {
            return $false
        }
        $expected = [System.IO.Path]::GetFullPath((Join-Path $Root 'app\node_modules\next\dist\bin\next'))
        return $process.CommandLine.IndexOf($expected, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
            $process.CommandLine.IndexOf(' start ', [StringComparison]::OrdinalIgnoreCase) -ge 0
    }

    function Enter-DeploymentLock {
        param([string]$Root)
        $bytes = [Text.Encoding]::UTF8.GetBytes(([IO.Path]::GetFullPath($Root)).ToLowerInvariant())
        $hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-', '')
        $mutex = [Threading.Mutex]::new($false, "Global\HeadendStudioDeployment-$hash")
        if (-not $mutex.WaitOne(0)) {
            $mutex.Dispose()
            throw 'Another Headend Studio start/update operation is already running for this deployment root.'
        }
        return $mutex
    }
}
