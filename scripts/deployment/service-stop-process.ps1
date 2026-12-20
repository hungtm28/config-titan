param([Parameter(Mandatory = $true)][string]$Root)

Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
try {
    $controlPath = Join-Path $Root 'config\service\service-control.json'
    for ($attempt = 0; $attempt -lt 100 -and -not (Test-Path -LiteralPath $controlPath -PathType Leaf); $attempt++) {
        Start-Sleep -Milliseconds 100
    }
    $control = Get-Content -LiteralPath $controlPath -Raw | ConvertFrom-Json
    if ($control.pipe -notmatch '^HeadendStudio-[a-f0-9]{64}$' -or $control.token -notmatch '^[a-f0-9]{64}$') {
        throw 'Invalid service control record.'
    }
    $pipe = New-Object IO.Pipes.NamedPipeClientStream('.', $control.pipe, [IO.Pipes.PipeDirection]::Out)
    try {
        $pipe.Connect(10000)
        $writer = New-Object IO.StreamWriter($pipe)
        $writer.WriteLine($control.token)
        $writer.Flush()
    }
    finally { $pipe.Dispose() }
}
catch {
    [Console]::Error.WriteLine('Graceful service shutdown request failed.')
    exit 1
}
