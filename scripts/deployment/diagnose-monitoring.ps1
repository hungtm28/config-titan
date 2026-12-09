param(
    [string]$Root,
    [string]$RuntimeEnvironmentPath
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
if (-not $RuntimeEnvironmentPath) {
    $RuntimeEnvironmentPath = Join-Path $Root 'config\runtime.env'
}
Import-RuntimeEnvironment $RuntimeEnvironmentPath

$result = [ordered]@{
    realPollingEnabled = $env:HEADEND_MONITORING_REAL_POLLING_ENABLED
    approvalPresent = $env:HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED -eq '1'
    allowlist = $env:HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS
    role = $env:HEADEND_TITAN_LIVE_ROLE
    concurrency = $env:HEADEND_MONITORING_CONCURRENCY
    tlsVerify = $env:HEADEND_TITAN_LIVE_TLS_VERIFY
    baseUrlPresent = -not [string]::IsNullOrWhiteSpace($env:HEADEND_TITAN_LIVE_BASE_URL)
    usernamePresent = -not [string]::IsNullOrWhiteSpace($env:HEADEND_TITAN_LIVE_USERNAME)
    passwordPresent = -not [string]::IsNullOrWhiteSpace($env:HEADEND_TITAN_LIVE_PASSWORD)
    inventoryPathPresent = -not [string]::IsNullOrWhiteSpace($env:HEADEND_DEVICE_INVENTORY_PATH)
    multiDeviceConfigPresent = -not [string]::IsNullOrWhiteSpace($env:HEADEND_TITAN_LIVE_CONFIG_PATH)
    httpConcurrency = $env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY
    multiDeviceRolloutApproved = $env:HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED -eq '1'
    multiDeviceProviderCompatibility = @('titan-live', 'pilot-hn', 'pilot-hcm')
}

$result.authenticationFingerprint = if ($env:HEADEND_TITAN_LIVE_CONFIG_PATH) {
    [ordered]@{
        mode = 'multi-device-reference-validation'
        legacyCredentialInspection = $false
    }
}
else {
    [ordered]@{
        usernameCaseExpected = $env:HEADEND_TITAN_LIVE_USERNAME -ceq 'Monitoring'
        usernameHasOuterWhitespace = $env:HEADEND_TITAN_LIVE_USERNAME -cne $env:HEADEND_TITAN_LIVE_USERNAME.Trim()
        passwordHasOuterWhitespace = $env:HEADEND_TITAN_LIVE_PASSWORD -cne $env:HEADEND_TITAN_LIVE_PASSWORD.Trim()
    }
}

try {
    Assert-MonitoringStartupConfiguration
    $result.preflight = 'passed'
}
catch {
    $result.preflight = $_.Exception.Message
}

if ($env:HEADEND_DEVICE_INVENTORY_PATH -and (Test-Path -LiteralPath $env:HEADEND_DEVICE_INVENTORY_PATH -PathType Leaf)) {
    try {
        $document = Get-Content -LiteralPath $env:HEADEND_DEVICE_INVENTORY_PATH -Raw | ConvertFrom-Json
        $device = $document.devices | Where-Object id -eq 'hn-transcoder-191' | Select-Object -First 1
        if (-not $device) {
            $result.inventory = 'device-missing'
        }
        else {
            $address = Resolve-InventoryManagementAddress $device $env:HEADEND_DEVICE_CONTROL_SUBNET
            $url = $null
            if ($env:HEADEND_TITAN_LIVE_BASE_URL) {
                [void][Uri]::TryCreate($env:HEADEND_TITAN_LIVE_BASE_URL, [UriKind]::Absolute, [ref]$url)
            }
            $result.inventory = [ordered]@{
                productFamily = $device.productFamily
                monitoringProvider = $device.monitoringProvider
                monitoringEnabled = $device.monitoringEnabled
                monitoringScope = $device.monitoringScope
                managementAddressPresent = [bool]$address
                managementPort = $device.managementPort
                baseUrlHostMatchesAddress = if ($env:HEADEND_TITAN_LIVE_CONFIG_PATH) { 'not-applicable-multi-device' } else { [bool]($url -and $address -and $url.Host -eq $address) }
            }
        }
    }
    catch {
        $result.inventory = 'invalid-json-or-schema'
    }
}
else {
    $result.inventory = 'file-missing'
}

$result | ConvertTo-Json -Depth 6

