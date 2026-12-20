param(
    [Parameter(Mandatory = $true)]
    [string]$Path
)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'

$expectedHash = '77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448'
if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw 'WinSW binary is missing or is not a file.'
}

$actualHash = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
if (-not [string]::Equals($actualHash, $expectedHash, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'WinSW binary does not match the pinned official v2.14.2 x64 SHA-256.'
}

Write-Output 'WinSW v2.14.2 x64 SHA-256 verified.'
