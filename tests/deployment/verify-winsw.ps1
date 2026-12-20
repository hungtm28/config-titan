param(
    [Parameter(Mandatory = $true)]
    [string]$WinSWPath
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
$verify = Join-Path $PSScriptRoot '..\..\scripts\deployment\verify-winsw.ps1'

& $verify -Path $WinSWPath

foreach ($invalidPath in @($PSScriptRoot, $PSCommandPath)) {
    $rejected = $false
    try {
        & $verify -Path $invalidPath
    }
    catch {
        $rejected = $true
    }
    if (-not $rejected) {
        throw 'Verification accepted a directory or an incorrect file.'
    }
}

$missingPath = Join-Path $PSScriptRoot ([Guid]::NewGuid().ToString('N'))
$rejected = $false
try {
    & $verify -Path $missingPath
}
catch {
    $rejected = $true
}
if (-not $rejected) {
    throw 'Verification accepted a missing file.'
}
Write-Output 'WinSW verification tests passed.'
