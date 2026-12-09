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
        $trimmed = $line.TrimStart()
        if (-not $trimmed -or $trimmed.StartsWith('#')) {
            continue
        }
        $separator = $trimmed.IndexOf('=')
        if ($separator -lt 1) {
            throw "Invalid runtime environment line $lineNumber."
        }
        $name = $trimmed.Substring(0, $separator).Trim()
        $value = $trimmed.Substring($separator + 1)
        if (($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        if ($name -notmatch '^[A-Z][A-Z0-9_]*$') {
            throw "Invalid runtime environment name at line $lineNumber."
        }
        [Environment]::SetEnvironmentVariable($name, $value, 'Process')
    }
}

function Resolve-InventoryManagementAddress {
    param(
        [object]$Device,
        [string]$ControlSubnet
    )
    $addressProperty = $Device.PSObject.Properties['managementAddress']
    $address = if ($null -ne $addressProperty) { [string]$addressProperty.Value } else { '' }
    if (-not [string]::IsNullOrWhiteSpace($address)) {
        return $address
    }
    $suffixProperty = $Device.PSObject.Properties['managementSuffix']
    if ($null -eq $suffixProperty) {
        return $null
    }
    $suffix = 0
    if (-not [int]::TryParse([string]$suffixProperty.Value, [ref]$suffix) -or $suffix -lt 1 -or $suffix -gt 254) {
        throw 'Invalid inventory managementSuffix.'
    }
    if ([string]::IsNullOrWhiteSpace($ControlSubnet)) {
        throw 'Inventory managementSuffix requires a control subnet.'
    }
    $parts = $ControlSubnet -split '/'
    if (@($parts).Count -ne 2 -or $parts[1] -ne '24') {
        throw 'Invalid inventory control subnet.'
    }
    $octets = $parts[0].Split('.')
    if (@($octets).Count -ne 4) {
        throw 'Invalid inventory control subnet.'
    }
    foreach ($octet in $octets) {
        $value = 0
        if (-not [int]::TryParse($octet, [ref]$value) -or $value -lt 0 -or $value -gt 255) {
            throw 'Invalid inventory control subnet.'
        }
    }
    return "$($octets[0]).$($octets[1]).$($octets[2]).$suffix"
}

function Assert-MonitoringStartupConfiguration {
    $taskConcurrency = if ($env:HEADEND_MONITORING_CONCURRENCY) { [int]$env:HEADEND_MONITORING_CONCURRENCY } else { 1 }
    $httpConcurrency = if ($env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY) { [int]$env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY } else { 1 }
    $allowedConcurrency = @(1, 4, 8, 12, 16)
    if ($taskConcurrency -notin $allowedConcurrency -or $httpConcurrency -notin $allowedConcurrency) {
        throw 'TITAN monitoring task and HTTP concurrency must be one of 1, 4, 8, 12, 16.'
    }
    if ($httpConcurrency -gt $taskConcurrency) {
        throw 'TITAN monitoring HTTP concurrency cannot exceed task concurrency.'
    }
    if (($taskConcurrency -gt 1 -or $httpConcurrency -gt 1) -and
        $env:HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED -ne '1') {
        throw 'Multi-device rollout approval is required for TITAN monitoring concurrency above 1.'
    }
    $enabled = $env:HEADEND_MONITORING_REAL_POLLING_ENABLED
    if ($enabled -notin @('0', '1')) {
        throw 'HEADEND_MONITORING_REAL_POLLING_ENABLED must be 0 or 1.'
    }
    if ($enabled -eq '0') {
        return
    }
    if ($env:HEADEND_TITAN_LIVE_CONFIG_PATH) {
        $configPath = [IO.Path]::GetFullPath($env:HEADEND_TITAN_LIVE_CONFIG_PATH)
        $publicPath = [IO.Path]::GetFullPath((Join-Path (Get-Location) 'public'))
        if (-not (Test-Path -LiteralPath $configPath -PathType Leaf) -or
            (Get-Item -LiteralPath $configPath).Length -gt 1048576 -or
            $configPath.StartsWith($publicPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
            throw 'TITAN Live private configuration must be a regular file under 1 MiB and outside public.'
        }
        try {
            $rawConfig = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8
            $document = $rawConfig.TrimStart([char]0xFEFF) | ConvertFrom-Json
        }
        catch {
            throw 'TITAN Live private configuration is invalid JSON or unsupported UTF-8.'
        }
        if ([int]$document.schemaVersion -ne 1 -or -not $document.devices -or @($document.devices).Count -lt 1) {
            throw 'TITAN Live private configuration must use schemaVersion 1 and contain devices.'
        }
        $inventoryPath = $env:HEADEND_DEVICE_INVENTORY_PATH
        if (-not $inventoryPath -or -not (Test-Path -LiteralPath $inventoryPath -PathType Leaf)) {
            throw 'Multi-device registration requires a private inventory file.'
        }
        $inventory = (Get-Content -LiteralPath $inventoryPath -Raw -Encoding UTF8).TrimStart([char]0xFEFF) | ConvertFrom-Json
        $inventoryById = @{}
        foreach ($inventoryDevice in @($inventory.devices)) {
            $inventoryById[[string]$inventoryDevice.id] = $inventoryDevice
        }
        $seenIds = @{}
        $validCount = 0
        foreach ($device in @($document.devices)) {
            $deviceId = [string]$device.deviceId
            if ([string]::IsNullOrWhiteSpace($deviceId) -or $seenIds.ContainsKey($deviceId)) {
                throw 'Multi-device registration contains a missing or duplicate deviceId.'
            }
            $seenIds[$deviceId] = $true
            if (-not $device.approved -or -not $device.enabled) { continue }
            if (-not $inventoryById.ContainsKey($deviceId)) {
                throw "Approved device $deviceId is missing from private inventory."
            }
            $inventoryDevice = $inventoryById[$deviceId]
            if ([string]$inventoryDevice.productFamily -ne 'TITAN Live') {
                throw "Approved device $deviceId has an incompatible inventory product family."
            }
            $providerCompatible = (
                [string]$inventoryDevice.monitoringProvider -eq 'titan-live' -or
                ([string]$inventoryDevice.site -eq 'HN' -and [string]$inventoryDevice.monitoringProvider -eq 'pilot-hn') -or
                ([string]$inventoryDevice.site -eq 'HCM' -and [string]$inventoryDevice.monitoringProvider -eq 'pilot-hcm')
            )
            if (-not $providerCompatible) {
                throw "Approved device $deviceId has an incompatible inventory monitoring provider."
            }
            $managementAddress = Resolve-InventoryManagementAddress $inventoryDevice $env:HEADEND_DEVICE_CONTROL_SUBNET
            if ([string]::IsNullOrWhiteSpace($managementAddress)) {
                throw "Approved device $deviceId has no inventory management address."
            }
            $usernameReference = [string]$device.credentialRef.username
            $passwordReference = [string]$device.credentialRef.password
            if ($usernameReference -notmatch '^[A-Z][A-Z0-9_]*$' -or
                $passwordReference -notmatch '^[A-Z][A-Z0-9_]*$' -or
                [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($usernameReference, 'Process')) -or
                [string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($passwordReference, 'Process'))) {
                throw "Approved device $deviceId has a missing credential reference."
            }
            $tlsVerifyProperty = $device.PSObject.Properties['tlsVerify']
            $defaultTlsProperty = $document.defaults.PSObject.Properties['tlsVerify']
            $tlsVerify = if ($null -ne $tlsVerifyProperty) { $tlsVerifyProperty.Value } elseif ($null -ne $defaultTlsProperty) { $defaultTlsProperty.Value } else { $true }
            if ($tlsVerify -eq $false) {
                throw "Approved device $deviceId disables TLS verification."
            }
            $protocolProperty = $inventoryDevice.PSObject.Properties['managementProtocol']
            $protocol = if ($null -ne $protocolProperty) { [string]$protocolProperty.Value } else { '' }
            if ([string]::IsNullOrWhiteSpace($protocol)) {
                $portProperty = $inventoryDevice.PSObject.Properties['managementPort']
                $protocol = if ($null -ne $portProperty -and [int]$portProperty.Value -eq 443) { 'https' } else { 'http' }
            }
            if ($protocol -eq 'http' -and -not $device.allowInsecureHttp) {
                throw "Approved device $deviceId requires explicit internal HTTP approval."
            }
            if ($protocol -notin @('http', 'https')) {
                throw "Approved device $deviceId has an unsupported management protocol."
            }
            $validCount += 1
        }
        if ($validCount -lt 1) {
            throw 'Multi-device registration has no approved and enabled valid device.'
        }
        return
    }
    $required = @(
        'HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED',
        'HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS',
        'HEADEND_TITAN_LIVE_BASE_URL',
        'HEADEND_TITAN_LIVE_USERNAME',
        'HEADEND_TITAN_LIVE_PASSWORD',
        'HEADEND_TITAN_LIVE_ROLE',
        'HEADEND_TITAN_LIVE_TLS_VERIFY'
    )
    foreach ($name in $required) {
        if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name, 'Process'))) {
            throw "Real TITAN monitoring requires $name."
        }
    }
    if ($env:HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED -ne '1') {
        throw 'Real TITAN monitoring requires HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED=1.'
    }
    if ($env:HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS -ne 'hn-transcoder-191') {
        throw 'Real TITAN monitoring allowlist must contain only hn-transcoder-191.'
    }
    if ($env:HEADEND_TITAN_LIVE_ROLE -ne 'Monitoring') {
        throw 'Real TITAN monitoring requires the read-only Monitoring role.'
    }
    if ($env:HEADEND_TITAN_LIVE_TLS_VERIFY -ne '1') {
        throw 'TITAN Live TLS verification must remain enabled.'
    }
    if ($taskConcurrency -gt 1 -or $httpConcurrency -gt 1) {
        throw 'Legacy single-device TITAN registration only supports concurrency 1.'
    }
    $url = $null
    if (-not [Uri]::TryCreate($env:HEADEND_TITAN_LIVE_BASE_URL, [UriKind]::Absolute, [ref]$url) -or
        $url.Scheme -notin @('http', 'https') -or
        $url.UserInfo -or $url.Query -or $url.Fragment -or
        ($url.AbsolutePath -and $url.AbsolutePath -ne '/')) {
        throw 'TITAN Live base URL must be an explicit http/https device origin without a module path, credentials, query or fragment.'
    }
    if ($url.Scheme -eq 'http' -and $env:HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP -ne '1') {
        throw 'Internal HTTP TITAN polling requires HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP=1.'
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
}

function Sync-DeploymentScripts {
    param(
        [string]$Root,
        [string]$SourceDirectory,
        [string]$BackupDirectory
    )
    $target = Join-Path $Root 'scripts\deployment'
    if (-not (Test-Path -LiteralPath $SourceDirectory -PathType Container)) {
        throw 'Package does not contain deployment scripts.'
    }
    if (Test-Path -LiteralPath $target) {
        if ($BackupDirectory) {
            New-Item -ItemType Directory -Path $BackupDirectory -Force | Out-Null
            & robocopy $target $BackupDirectory /E /R:2 /W:1 | Out-Null
            if ($LASTEXITCODE -ge 8) { throw 'Could not back up current deployment scripts.' }
        }
    }
    $temp = "$target.syncing"
    if (Test-Path -LiteralPath $temp) {
        Remove-Item -LiteralPath $temp -Recurse -Force
    }
    New-Item -ItemType Directory -Path $temp -Force | Out-Null
    & robocopy $SourceDirectory $temp /E /R:2 /W:1 /XF 'package.ps1' | Out-Null
    if ($LASTEXITCODE -ge 8) {
        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
        throw 'Could not stage new deployment scripts.'
    }
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    Move-Item -LiteralPath $temp -Destination $target
}

function Restore-DeploymentScripts {
    param([string]$Root, [string]$BackupDirectory)
    if (-not $BackupDirectory -or -not (Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
        throw 'Deployment script rollback backup is unavailable.'
    }
    $target = Join-Path $Root 'scripts\deployment'
    if (Test-Path -LiteralPath $target) {
        Remove-Item -LiteralPath $target -Recurse -Force
    }
    New-Item -ItemType Directory -Path $target -Force | Out-Null
    & robocopy $BackupDirectory $target /E /R:2 /W:1 | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Could not restore deployment scripts.' }
}

function Test-HeadendProcess {
    param([string]$Root, [int]$ProcessId)
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
    if (-not $process -or $process.Name -ne 'node.exe' -or -not $process.CommandLine) {
        return $false
    }
    $expectedSource = [System.IO.Path]::GetFullPath((Join-Path $Root 'app\node_modules\next\dist\bin\next'))
    $expectedStandalone = [System.IO.Path]::GetFullPath((Join-Path $Root 'app\server.js'))
    return (
        $process.CommandLine.IndexOf($expectedSource, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
        $process.CommandLine.IndexOf($expectedStandalone, [StringComparison]::OrdinalIgnoreCase) -ge 0
    )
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
