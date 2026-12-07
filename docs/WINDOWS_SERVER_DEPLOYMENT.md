# Windows Server Deployment — Phase 6D.3b Preparation

## Scope

This is a deployment preparation guide for the Primary Windows Control Host.
It does not authorize deployment, device connectivity, firewall changes, real
polling, Vercel deployment, or a service installation. Development PC access to
the device network is not required.

## Prerequisites

- Windows 10 Pro for Workstations x64, build 19045, 20 logical CPUs,
  31.66 GB RAM and 486.90 GB free on `E:`.
- Confirmed Development PC toolchain: Node.js `v26.14.0`, npm `11.21.3`,
  Next.js `15.5.29`, Headend Studio `0.6.0`, PowerShell `5.1`.
- Use the identical Node.js/npm runtime on the Control Host after verifying its
  installation starts on this Windows build. Next.js 15.5.29 declares support
  for Node `^18.18.0 || ^19.8.0 || >=20.0.0`; do not use Node.js 20 for a new
  installation and do not change Next.js in this deployment phase.
- Git is optional when deploying a prepared source archive.
- Visual C++ Redistributable only if a selected native dependency requires it.
- A service account with read/execute access to the application/release folders
  and write access only to `data`, `logs`, and service-managed `config`.
- Outbound access to Google Drive and, after explicit approval, only the
  configured TITAN endpoint.
- No inbound firewall rule is created by this kit. Initial binding is
  `127.0.0.1:3000`.
- Private inventory, workspace state and populated runtime environment already
  created outside the application release.

## Paths

Default root:

```text
E:\HeadendStudio\
    app\          # junction to the active release
    releases\     # immutable prepared application builds
    data\         # private inventory and workspace state
    config\       # populated runtime.env, PID and release manifest
    logs\         # stdout/stderr
```

Every script accepts `-Root`. `HEADEND_DEPLOYMENT_ROOT` can set the default.
Populate `data/device-inventory.json` from the controlled local process. Never
copy it, `.env.local`, raw Checklist data, Google credentials, TITAN
credentials, internal addresses or observations into Git.

## Runtime configuration

Copy [runtime.env.example](../config/runtime.env.example) to:

```text
E:\HeadendStudio\config\runtime.env
```

Do not copy development `.env.local` wholesale. Configure Google Drive,
inventory path, workspace directory, role passphrases/session secret and local
path values on the server. Keep:

```text
HEADEND_MONITORING_REAL_POLLING_ENABLED=0
HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS=hn-transcoder-191
HEADEND_TITAN_LIVE_TLS_VERIFY=1
HEADEND_TITAN_LIVE_BASE_URL=<owner-confirmed value>
HEADEND_TITAN_LIVE_USERNAME=<server-side value>
HEADEND_TITAN_LIVE_PASSWORD=<server-side value>
```

The application currently permits only `hn-transcoder-191`; it validates the
configured hostname against the private inventory and rejects disabled TLS.
For device credentials, prefer a server secret store or service-account
environment injection. The example file is a name/value interface, not proof
that values should be stored unencrypted.

## Prepare a release

From a clean, reviewed checkout or approved source archive:

```powershell
.\scripts\deployment\deploy.ps1 `
  -Root E:\HeadendStudio `
  -SourcePath D:\Approved\headend-studio `
  -ReleaseId 20261208-0100
```

The script:

1. creates the persistent directories;
2. excludes `.git`, `.next`, `node_modules`, local environment files and logs;
3. runs `npm ci`;
4. runs the production build and template synchronization;
5. atomically renames the completed release;
6. updates `config\release.json` with current/previous release IDs.

Run typecheck, lint, regression, template tests and build in acceptance before
moving the source to the server. `deploy.ps1` also rebuilds on Server Control
and does not start the application.

## Start and stop

```powershell
.\scripts\deployment\stop.ps1 -Root E:\HeadendStudio
.\scripts\deployment\start.ps1 -Root E:\HeadendStudio
```

`start.ps1` creates the `app` junction, refuses to start with real polling
enabled, invalid TITAN allowlist or TLS verification disabled, starts
only on `127.0.0.1:3000`/localhost, and writes PID/log files. `stop.ps1` terminates only its
registered process.

This PID-based start mode is for installation and controlled acceptance, not a
24/7 Windows login-independent service.

## Update

```powershell
.\scripts\deployment\update.ps1 `
  -Root E:\HeadendStudio `
  -SourcePath D:\Approved\headend-studio `
  -ReleaseId 20261208-0200
```

Update stops the registered process, prepares/builds a new release and starts
it. On startup failure it invokes rollback. Persistent `data`, `config` and
`logs` are not copied from releases.

## Rollback

```powershell
.\scripts\deployment\rollback.ps1 -Root E:\HeadendStudio
```

Rollback stops the registered PID, selects the manifest's previous release,
recreates the application junction through `start.ps1`, and leaves persistent
state untouched. Confirm Drive source and workspace JSON revision after
rollback.

## Windows Service design

Use a separately approved Windows service wrapper that:

- runs the same `node.exe <active release>\node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000` command;
- starts under one dedicated local/domain service account;
- sets the working directory to the active `app` junction;
- injects only server-side environment variables;
- redirects stdout/stderr to the configured logs directory with rotation;
- starts automatically after network initialization;
- restarts on failure with bounded exponential delay;
- performs graceful stop before a configured timeout;
- writes no secret to command line, wrapper configuration or logs;
- uses one process only; do not start both PID mode and service mode.

Suitable wrappers include an internally approved NSSM or WinSW-class tool. No
new service wrapper/dependency is selected or installed in this phase. During
installation, register the wrapper configuration outside Git and confirm that
Windows Service Control Manager, not RDP or an interactive shell, owns the
process. Do not expose port 3000 externally.

## TITAN Live 191 one-shot validation

Run only on Server Control after the owner supplies the real base URL and
credentials:

1. Keep real polling at `0`.
2. Confirm the private inventory contains `hn-transcoder-191` and its exact
   management address; confirm the configured URL hostname matches it.
3. Keep allowlist exactly `hn-transcoder-191`.
4. Confirm TLS validation is `1`; never disable certificate verification.
5. Start or run the one-shot validator as a server-only process.
6. Issue GET requests sequentially with concurrency 1.
7. Capture only endpoint label, HTTP status, content type, latency, schema
   validation and sanitized field names/units.
8. Validate in this order: version, system status, CPU, memory, minimal service
   list, service state, service monitoring state, open alarm count and open
   alarms. Request input/output state only as fields of service state.
9. Do not request `/load` until its real response schema and unit are known.
10. Do not call POST, PUT, PATCH, DELETE, restart, updater, start/stop,
    blackout, switch, or control endpoint.
11. Do not print Authorization, username/password, URL, response body, raw
    service configuration, alarm payload, or internal IP.
12. Confirm missing metrics remain Unknown/null and configured jobs remain
    distinct from running jobs.
13. After validation, remain on real polling `0` until a separate owner approval.

The current application provider does not expose a browser-triggered live
validation control. Use server-side validation tooling only after a dedicated
authorization gate is approved.

## Verified development lifecycle

The following isolated lifecycle was executed with Windows PowerShell 5.1 and
Node.js 26.14.0 on port `127.0.0.1:3100`:

| Scenario | Result |
|---|---|
| Initial `npm ci` + production deploy | PASS |
| Start and health check | PASS |
| Second start while PID is active | Rejected |
| Stop | PASS; listener removed |
| Update | PASS after fixing junction removal for PowerShell 5.1 |
| Rollback | PASS; persistent marker preserved |
| Failed production build | Rejected and failed temporary release removed; prior release restarted |
| Failed startup | Rolled back from invalid release; prior release healthy |
| Persistent `data` across stop/update/rollback | PASS |
| Loopback-only listener | PASS on `127.0.0.1:3100` |

The lifecycle test uncovered and fixed a real PS 5.1 junction-removal issue.
Junction removal now uses `cmd /c rmdir` instead of `Remove-Item`.

## Control Host commands

Prepare source or release artifact on `E:\` and run from the reviewed checkout:

```powershell
Set-ExecutionPolicy -Scope Process Bypass

.\scripts\deployment\deploy.ps1 `
  -Root E:\HeadendStudio `
  -SourcePath E:\Source\headend-studio `
  -ReleaseId 20261208-acceptance

.\scripts\deployment\start.ps1 -Root E:\HeadendStudio
.\scripts\deployment\stop.ps1 -Root E:\HeadendStudio

.\scripts\deployment\update.ps1 `
  -Root E:\HeadendStudio `
  -SourcePath E:\Source\headend-studio `
  -ReleaseId 20261208-update

.\scripts\deployment\rollback.ps1 -Root E:\HeadendStudio
```

Use `-Root` only for an approved alternate location. Keep the populated
`E:\HeadendStudio\config\runtime.env` and private `data` outside the source.

## Acceptance checklist

- [ ] Node/npm versions confirmed.
- [ ] One active process/engine, port bound only to `127.0.0.1:3000`.
- [ ] No service and PID-mode process run simultaneously.
- [ ] Runtime file/inventory/workspace permissions reviewed.
- [ ] Drive metadata sync starts after process startup.
- [ ] Workspace lifecycle and manual topology overrides load after restart.
- [ ] Editor draft behavior remains client-side and is not reset by monitoring.
- [ ] Monitoring status reports real polling disabled and zero live providers.
- [ ] Golden template tests remain 9/9 and business regression passes.
- [ ] Configurator/Batch/Compare source and Golden Master unchanged.
- [ ] No credential, real inventory, workbook or observation in `releases`.
- [ ] Rollback returns to previous release without deleting persistent data.
