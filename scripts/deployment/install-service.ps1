param([string]$Root, [switch]$ApproveInstallation)

. (Join-Path $PSScriptRoot 'deployment-common.ps1')
$Root = Resolve-DeploymentRoot $Root
if (-not $ApproveInstallation) { throw 'Administrator approval is required: specify -ApproveInstallation.' }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Service installation requires an elevated Administrator session.'
}
$lock = Enter-DeploymentLock $Root
try {
    if (Get-HeadendService $Root) { throw 'HeadendStudio service is already installed.' }
    Assert-NoManualProcess $Root
    Import-RuntimeEnvironment (Join-Path $Root 'config\runtime.env')
    Assert-DeploymentStartupConfiguration -ServiceMode
    Set-ApplicationJunction $Root
    $source = Join-Path $Root 'app\winsw\WinSW-x64.exe'
    & (Join-Path $PSScriptRoot 'verify-winsw.ps1') -Path $source
    $serviceDir = Join-Path $Root 'service'
    New-Item -ItemType Directory -Path $serviceDir -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $Root 'config\service') -Force | Out-Null
    $wrapper = Join-Path $serviceDir 'HeadendStudio.exe'
    Copy-Item -LiteralPath $source -Destination $wrapper -Force
    & (Join-Path $PSScriptRoot 'verify-winsw.ps1') -Path $wrapper
    $xml = @'
<service>
  <id>HeadendStudio</id>
  <name>Headend Studio Server</name>
  <description>Headend Studio local application server</description>
  <startmode>Automatic</startmode>
  <delayedAutoStart>true</delayedAutoStart>
  <serviceaccount><domain>NT SERVICE</domain><user>HeadendStudio</user></serviceaccount>
  <executable>%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe</executable>
  <startarguments>-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%BASE%\..\scripts\deployment\service-run.ps1" -Root "%BASE%\.."</startarguments>
  <stopexecutable>%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe</stopexecutable>
  <stoparguments>-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%BASE%\..\scripts\deployment\service-stop-process.ps1" -Root "%BASE%\.."</stoparguments>
  <workingdirectory>%BASE%\..</workingdirectory>
  <logpath>%BASE%\..\logs</logpath>
  <log mode="roll-by-size"><sizeThreshold>10240</sizeThreshold><keepFiles>5</keepFiles></log>
  <onfailure action="restart" delay="10 sec"/>
  <onfailure action="restart" delay="30 sec"/>
  <onfailure action="restart" delay="60 sec"/>
  <resetfailure>1 hour</resetfailure>
</service>
'@
    $xml | Set-Content -LiteralPath (Join-Path $serviceDir 'HeadendStudio.xml') -Encoding UTF8
    & $wrapper install
    if ($LASTEXITCODE -ne 0) { throw 'WinSW service installation failed.' }
    Write-Output 'Service installed. Review service-account access before starting it.'
}
finally {
    $lock.ReleaseMutex()
    $lock.Dispose()
}
