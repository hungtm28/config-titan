param(
    [string]$RepositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
. (Join-Path $RepositoryRoot 'scripts\deployment\deployment-common.ps1')

function Assert-Address {
    param([object]$Device, [string]$Subnet, [string]$Expected, [string]$Message)
    $actual = Resolve-InventoryManagementAddress $Device $Subnet
    if ($actual -ne $Expected) {
        throw "$Message expected=$Expected actual=$actual"
    }
}

function Assert-Rejected {
    param([scriptblock]$Operation, [string]$Message)
    try {
        & $Operation
    }
    catch {
        return
    }
    throw $Message
}

Assert-Address ([pscustomobject]@{ managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.191' 'missing address'
Assert-Address ([pscustomobject]@{ managementAddress = $null; managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.191' 'null address'
Assert-Address ([pscustomobject]@{ managementAddress = ''; managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.191' 'empty address'
Assert-Address ([pscustomobject]@{ managementAddress = '   '; managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.191' 'whitespace address'
Assert-Address ([pscustomobject]@{ managementAddress = '198.51.100.191'; managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.191' 'matching explicit address'
Assert-Address ([pscustomobject]@{ managementAddress = '198.51.100.199'; managementSuffix = 191 }) '198.51.100.0/24' '198.51.100.199' 'explicit address precedence'

Assert-Rejected { Resolve-InventoryManagementAddress ([pscustomobject]@{ managementSuffix = 0 }) '198.51.100.0/24' } 'suffix zero accepted'
Assert-Rejected { Resolve-InventoryManagementAddress ([pscustomobject]@{ managementSuffix = 255 }) '198.51.100.0/24' } 'suffix 255 accepted'
Assert-Rejected { Resolve-InventoryManagementAddress ([pscustomobject]@{ managementSuffix = 191 }) '198.51.100.0/16' } 'non-/24 subnet accepted'
Assert-Rejected { Resolve-InventoryManagementAddress ([pscustomobject]@{ managementSuffix = 191 }) 'invalid' } 'invalid subnet accepted'

$temporary = Join-Path ([IO.Path]::GetTempPath()) ("headend-address-tests-{0}" -f [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary -Force | Out-Null
try {
    $inventory = [ordered]@{
        schemaVersion = 1
        source = 'local'
        devices = @([ordered]@{
            id = 'hn-transcoder-191'
            displayName = 'Synthetic'
            hostname = $null
            managementAddress = ''
            managementSuffix = 191
            managementPort = $null
            site = 'HN'
            block = 'transcoder'
            productFamily = 'TITAN Live'
            model = $null
            softwareVersion = $null
            firmwareVersion = $null
            serialNumber = $null
            monitoringProvider = 'pilot-hn'
            monitoringScope = 'continuous'
            monitoringEnabled = $true
            capabilities = @()
            discoveryState = 'configured'
            lastDiscoveredAt = $null
        })
    }
    $config = [ordered]@{
        schemaVersion = 1
        defaults = [ordered]@{ timeoutMs = 10000; tlsVerify = $true; role = 'Monitoring' }
        devices = @([ordered]@{
            deviceId = 'hn-transcoder-191'
            approved = $true
            enabled = $true
            allowInsecureHttp = $true
            credentialRef = [ordered]@{ username = 'SYNTHETIC_USER'; password = 'SYNTHETIC_PASS' }
        })
    }
    $inventoryPath = Join-Path $temporary 'inventory.json'
    $configPath = Join-Path $temporary 'monitoring.json'
    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
    [IO.File]::WriteAllText($inventoryPath, ($inventory | ConvertTo-Json -Depth 8), $utf8Bom)
    [IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json -Depth 8), $utf8Bom)

    $saved = @{
        enabled = $env:HEADEND_MONITORING_REAL_POLLING_ENABLED
        concurrency = $env:HEADEND_MONITORING_CONCURRENCY
        configPath = $env:HEADEND_TITAN_LIVE_CONFIG_PATH
        inventoryPath = $env:HEADEND_DEVICE_INVENTORY_PATH
        subnet = $env:HEADEND_DEVICE_CONTROL_SUBNET
        username = $env:SYNTHETIC_USER
        password = $env:SYNTHETIC_PASS
    }
    try {
        $env:HEADEND_MONITORING_REAL_POLLING_ENABLED = '1'
        $env:HEADEND_MONITORING_CONCURRENCY = '1'
        $env:HEADEND_TITAN_LIVE_CONFIG_PATH = $configPath
        $env:HEADEND_DEVICE_INVENTORY_PATH = $inventoryPath
        $env:HEADEND_DEVICE_CONTROL_SUBNET = '198.51.100.0/24'
        $env:SYNTHETIC_USER = 'Monitoring'
        $env:SYNTHETIC_PASS = 'synthetic'
        Assert-MonitoringStartupConfiguration
        $env:HEADEND_MONITORING_CONCURRENCY = '4'
        $env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY = '4'
        $env:HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED = '0'
        Assert-Rejected { Assert-MonitoringStartupConfiguration } 'missing rollout approval accepted'
        $env:HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED = '1'
        Assert-MonitoringStartupConfiguration
        $env:HEADEND_MONITORING_CONCURRENCY = '8'
        $env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY = '12'
        Assert-Rejected { Assert-MonitoringStartupConfiguration } 'HTTP concurrency above task accepted'
    }
    finally {
        $env:HEADEND_MONITORING_REAL_POLLING_ENABLED = $saved.enabled
        $env:HEADEND_MONITORING_CONCURRENCY = $saved.concurrency
        $env:HEADEND_TITAN_LIVE_CONFIG_PATH = $saved.configPath
        $env:HEADEND_DEVICE_INVENTORY_PATH = $saved.inventoryPath
        $env:HEADEND_DEVICE_CONTROL_SUBNET = $saved.subnet
        $env:SYNTHETIC_USER = $saved.username
        $env:SYNTHETIC_PASS = $saved.password
        $env:HEADEND_TITAN_LIVE_HTTP_CONCURRENCY = $null
        $env:HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED = $null
    }
}
finally {
    Remove-Item -LiteralPath $temporary -Recurse -Force
}

Write-Output 'PASS'
