# Windows Service deployment — v0.7.1

The package is a candidate for administrator-led Control UAT. Service
installation, account access, shutdown, automatic recovery, logout and reboot
must be verified on Control. Nothing installs a service during packaging.
Do not expose port 3000 or change firewall settings.

## Prerequisites

- Verify the ZIP SHA-256 against the independently supplied release checksum.
- Back up and verify the external `config` and `data` directories. Never copy
  their contents into the package or logs.
- Use an elevated PowerShell session for service installation and management.
  Start that session with `powershell.exe -NoProfile -ExecutionPolicy Bypass`;
  this does not change machine or user execution policy.
- Arrange and review access for `NT SERVICE\HeadendStudio`: read/execute for
  the release, runtime and deployment scripts; read for private runtime and
  device configuration; write only to the required workspace/data directories,
  `logs`, and `config\service`. Restrict private configuration, credentials
  and `config\service` to authorized administrators and the service identity.
  The installer does not change ACLs or security policy.
- Confirm `runtime.env` has `HOSTNAME=127.0.0.1` and `PORT=3000` and all
  existing private paths remain accessible. Do not print its contents.
- Verify that the port is free and the existing manual instance is stopped.
  Do not run service and manual instances together.

## Migrate from v0.7.0 manual mode

Place the verified ZIP at
`E:\Packages\HeadendStudio-v0.7.1-win-x64-service.zip`, then run:

```powershell
Expand-Archive -LiteralPath 'E:\Packages\HeadendStudio-v0.7.1-win-x64-service.zip' -DestinationPath 'E:\Packages\HeadendStudio-v0.7.1-service'
& 'E:\HeadendStudio\scripts\deployment\stop.ps1' -Root 'E:\HeadendStudio'
& 'E:\Packages\HeadendStudio-v0.7.1-service\scripts\deployment\sync-scripts.ps1' -Root 'E:\HeadendStudio' -PackagePath 'E:\Packages\HeadendStudio-v0.7.1-win-x64-service.zip'
& 'E:\HeadendStudio\scripts\deployment\update.ps1' -Root 'E:\HeadendStudio' -PackagePath 'E:\Packages\HeadendStudio-v0.7.1-win-x64-service.zip' -ReleaseId 'v0.7.1-service'
& 'E:\HeadendStudio\scripts\deployment\stop.ps1' -Root 'E:\HeadendStudio'
```

The update health-checks the new release in manual mode first. Review any
failure before proceeding. Existing runtime configuration and data are not
replaced. The ZIP contains the independently SHA-256-verified WinSW 2.14.2
x64 binary and its license.

## Install and operate

In the same elevated session:

```powershell
& 'E:\HeadendStudio\scripts\deployment\install-service.ps1' -Root 'E:\HeadendStudio' -ApproveInstallation
# An administrator must review and provision the required service account access.
& 'E:\HeadendStudio\scripts\deployment\start-service.ps1' -Root 'E:\HeadendStudio'
& 'E:\HeadendStudio\scripts\deployment\status-service.ps1' -Root 'E:\HeadendStudio'
& 'E:\HeadendStudio\scripts\deployment\stop-service.ps1' -Root 'E:\HeadendStudio'
& 'E:\HeadendStudio\scripts\deployment\restart-service.ps1' -Root 'E:\HeadendStudio'
```

The service starts automatically and Windows SCM is configured to restart
unexpected failures with increasing delays. Standard output/error are captured
under `logs` with five 10 MiB rotated files per stream. Known runtime secret
values and common credential/token forms are redacted; protect and review logs
as sensitive anyway. WinSW also reports service failures to its wrapper log
and Windows Event Log. The wrapper log is also rotated at 10 MiB, at service
startup and periodically while running. The control file is private and must
not be shared.

For later updates use the existing `update.ps1 -PackagePath ... -ReleaseId ...`
from the root scripts directory. When the service is installed, existing
`start.ps1` and `stop.ps1` delegate to it. Update stops the service, prepares
the release, switches the junction, starts the service and checks health.
On failure it attempts to restore the prior release. Service-mode rollback
retains service-aware root scripts even when the previous application release
predates service support.

## Manual-mode rollback

If service mode is not accepted, uninstall the service before manual recovery:

```powershell
& 'E:\HeadendStudio\scripts\deployment\uninstall-service.ps1' -Root 'E:\HeadendStudio' -ApproveUninstallation
& 'E:\HeadendStudio\scripts\deployment\rollback.ps1' -Root 'E:\HeadendStudio'
```

Rollback starts the previous release and keeps persistent configuration and
data. If remaining on v0.7.1 instead, run `start.ps1` after uninstalling
instead of `rollback.ps1`. Check the local application and external state.

## Control UAT

Verify service-account access and private ACLs, startup, normal and timed-out
shutdown, port conflict rejection, one backend and one instance of each
scheduler, runtime configuration failure, update/rollback, unexpected-exit
recovery, logout and reboot. Review WinSW/Event logs without exposing secrets.
Do not test against real devices without separate authorization.
