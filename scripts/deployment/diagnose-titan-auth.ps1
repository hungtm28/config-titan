param(
    [string]$Root,
    [string]$RuntimeEnvironmentPath,
    [switch]$CompareInteractive
)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
if (-not $RuntimeEnvironmentPath) {
    $RuntimeEnvironmentPath = Join-Path $Root 'config\runtime.env'
}
if (-not (Test-Path -LiteralPath $RuntimeEnvironmentPath -PathType Leaf)) {
    throw 'Runtime environment file is missing.'
}

$raw = Get-Content -LiteralPath $RuntimeEnvironmentPath -Raw
$bytes = [IO.File]::ReadAllBytes($RuntimeEnvironmentPath)
$encoding = if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
    'UTF8-BOM'
} elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) {
    'UTF16-LE'
} else {
    'UTF8'
}
$credentialNames = @('HEADEND_TITAN_LIVE_USERNAME', 'HEADEND_TITAN_LIVE_PASSWORD')
$occurrences = @{}
foreach ($name in $credentialNames) {
    $occurrences[$name] = @($raw -split "`r?`n" | Where-Object { $_ -match "^\s*$name\s*=" }).Count
}

Import-RuntimeEnvironment $RuntimeEnvironmentPath
$loadedUsername = [string]$env:HEADEND_TITAN_LIVE_USERNAME
$loadedPassword = [string]$env:HEADEND_TITAN_LIVE_PASSWORD
$flags = [ordered]@{
    fileEncoding = $encoding
    duplicateUsername = $occurrences[$credentialNames[0]] -gt 1
    duplicatePassword = $occurrences[$credentialNames[1]] -gt 1
    usernamePresent = $loadedUsername.Length -gt 0
    passwordPresent = $loadedPassword.Length -gt 0
    usernameHasOuterWhitespace = $loadedUsername -cne $loadedUsername.Trim()
    passwordHasOuterWhitespace = $loadedPassword -cne $loadedPassword.Trim()
    usernameHasQuotes = $loadedUsername.StartsWith('"') -or $loadedUsername.StartsWith("'") -or $loadedUsername.EndsWith('"') -or $loadedUsername.EndsWith("'")
    passwordHasQuotes = $loadedPassword.StartsWith('"') -or $loadedPassword.StartsWith("'") -or $loadedPassword.EndsWith('"') -or $loadedPassword.EndsWith("'")
}

$comparison = [ordered]@{
    expectedMonitoringCase = $loadedUsername -ceq 'Monitoring'
    credentialsMatch = $null
}
if ($CompareInteractive) {
    $interactiveUsername = Read-Host 'TITAN username'
    $securePassword = Read-Host 'TITAN password' -AsSecureString
    $interactivePassword = [pscredential]::new('probe', $securePassword).GetNetworkCredential().Password
    $comparison.usernameMatch = $loadedUsername -ceq $interactiveUsername
    $comparison.passwordMatch = $loadedPassword -ceq $interactivePassword
    $comparison.credentialsMatch = $comparison.usernameMatch -and $comparison.passwordMatch
    $interactivePassword = $null
    $securePassword = $null
}

[ordered]@{
    status = if ($comparison.credentialsMatch -eq $false) { 'MISMATCH' } elseif ($CompareInteractive) { 'MATCH' } else { 'FLAGS_ONLY' }
    flags = $flags
    comparison = $comparison
} | ConvertTo-Json -Depth 4

