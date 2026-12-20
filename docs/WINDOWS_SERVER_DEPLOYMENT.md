# Windows Server Deployment — v0.6.2 Internal Monitoring

## Scope

This is a deployment guide for the Primary Windows Control Host. The accepted
standalone mode is preferred because the Control Host does not need Git, VS
Code, the full source repository, `npm install`, or `npm run build`.
It does not authorize deployment, device connectivity, firewall changes, real
polling, Vercel deployment, or a service installation. Development PC access to
the device network is not required.

## Prerequisites

- Windows 10 Pro for Workstations x64, build 19045, 20 logical CPUs,
  31.66 GB RAM and 486.90 GB free on `E:`.
- Confirmed Development PC toolchain: Node.js `v26.14.0`, npm `11.21.3`,
  Next.js `15.5.29`, Headend Studio `0.6.2`, PowerShell `5.1`.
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

## v0.6.2 dependency risk assessment

`npm audit --omit=dev` reports 10 HIGH and 64 MODERATE findings, with no CRITICAL
finding. The HIGH set is:

- `@firebase/firestore`, `@firebase/firestore-compat`, `firebase`,
  `@grpc/grpc-js`: the main tree is reachable only through currently unused
  Firebase/Genkit development integrations. The generated standalone trace did
  not include these packages.
- `@genkit-ai/core`, `@genkit-ai/next`: transitive Genkit/OpenTelemetry and Zod
  findings. No Genkit flow is imported by a production route; the packages are
  not included by the standalone trace.
- `@opentelemetry/propagator-jaeger`, `@opentelemetry/sdk-trace-node`: malformed
  header/runtime tracing concerns. Genkit tracing is not started by the
  standalone application.
- `zod`: constrained-collection memory exhaustion. Monitoring transport and
  configuration input is bounded by strict schemas and the 1 MiB external
  configuration limit. Browser and uploaded JSON have existing independent
  size/value bounds.
- `postcss`: source-map/path traversal findings during CSS transformation.
  Production uses prebuilt static CSS; attacker-controlled build input is not
  part of the Control Host runtime.

No finding is assessed as a v0.6.2 release blocker. Compatible remediation is a
separately approved dependency cleanup after confirming Genkit/Firebase are
unused, followed by a coordinated Next.js/PostCSS validation and a bounded Zod
upgrade. Do not use `npm audit fix --force`; the suggested Firebase downgrade and
Next.js major upgrade are breaking and outside this release.

The package deliberately keeps the real polling scope and HTTP approval
unchanged. The release does not grant permission to activate additional devices.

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
HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP=0
HEADEND_TITAN_LIVE_BASE_URL=<owner-confirmed value>
HEADEND_TITAN_LIVE_USERNAME=<server-side value>
HEADEND_TITAN_LIVE_PASSWORD=<server-side value>
HEADEND_TITAN_LIVE_ROLE=Monitoring
HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED=0
```

The application currently permits only `hn-transcoder-191`; it validates the
configured hostname against the private inventory and rejects disabled TLS.
For device credentials, prefer a server secret store or service-account
environment injection. The example file is a name/value interface, not proof
that values should be stored unencrypted.

### Approved single-device real-monitoring mode

The default remains disabled. To enable TITAN 191 after owner approval:

```text
HEADEND_MONITORING_REAL_POLLING_ENABLED=1
HEADEND_MONITORING_CONCURRENCY=1
HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS=hn-transcoder-191
HEADEND_TITAN_LIVE_BASE_URL=http://<approved-device-origin>
HEADEND_TITAN_LIVE_USERNAME=<Monitoring-account>
HEADEND_TITAN_LIVE_PASSWORD=<server-secret>
HEADEND_TITAN_LIVE_ROLE=Monitoring
HEADEND_TITAN_LIVE_TLS_VERIFY=1
HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP=0
HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED=1
```

`HEADEND_TITAN_LIVE_BASE_URL` is the device origin, not an API module path. A
module path, embedded URL credential, query or fragment is rejected. HTTP is
allowed only when the administrator explicitly sets
`HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP=1` after reviewing the internal-network
credential exposure. Deployment and update scripts never add this value
automatically. HTTPS remains preferred and keeps `TLS_VERIFY=1`.

### v0.6.1 to v0.6.2 administrator migration

Before updating:

1. Confirm the existing `HEADEND_TITAN_LIVE_BASE_URL` scheme in the Control
   `runtime.env`; do not print the full operational origin.
2. If it is `http://`, explicitly decide and add
   `HEADEND_TITAN_LIVE_ALLOW_INSECURE_HTTP=1`. Without this value startup with
   real polling remains fail-closed.
3. Leave concurrency, allowlist, role, TLS verification and owner approval
   unchanged.
4. Verify the checksum, update, then run the safe diagnostics script.
5. If migration is deferred, set real polling to disabled or retain v0.6.1 by
   rollback; never replace the approval requirement with a package edit.

The startup preflight and runtime each validate the mode. Missing approval,
missing credential, non-Monitoring role, any other allowlist, concurrency
greater than 1, disabled TLS policy, invalid origin, inventory mismatch or
provider initialization failure prevents startup. It never reports a running
real provider with provider count 0.

After approval, update or restart with the normal standalone commands. Do not
change Drive, inventory or workspace files as part of this toggle.

## Prepare a release

### Preferred: prebuilt standalone ZIP

Build the reviewed package on the Development PC:

```powershell
.\scripts\deployment\package.ps1
```

The package name is `HeadendStudio-v0.6.2-win-x64.zip`. The script:

- runs typecheck, regression and live-template tests;
- runs the Next.js production standalone build;
- copies `.next/static` and `public` beside standalone `server.js`;
- includes required templates/IP mapping resources already under `public`;
- includes a verified `win32-x64` Node.js `v26.14.0` portable runtime;
- includes deployment/update/rollback scripts, runtime environment example,
  Start/Stop command shortcuts and an `Open Headend Studio.url`;
- excludes private inventory, populated runtime configuration, credentials,
  workbook, workspace state and logs.

The output and SHA256 checksum are printed as JSON. Keep the ZIP on approved
storage and verify its checksum before transfer.

On the Control Host, extract the ZIP for access to its deployment scripts, then:

```powershell
Set-ExecutionPolicy -Scope Process Bypass

.\scripts\deployment\deploy.ps1 `
  -Root E:\HeadendStudio `
  -PackagePath   E:\Packages\HeadendStudio-v0.6.2-win-x64.zip `
  -ReleaseId 20261208-standalone

.\scripts\deployment\start.ps1 -Root E:\HeadendStudio
```

This installs an immutable release that contains the standalone runtime and
server. No Git/npm/build tool is required on the Control Host.

### Synchronize deployment scripts from an existing Control Host

Older standalone roots have the update scripts outside releases. A full
package update cannot rely on an old `update.ps1` to replace itself. For the
initial Hotfix 2 transition, use the small deployment-scripts ZIP:

```powershell
Expand-Archive `
  E:\Packages\HeadendStudio-v0.6.0-win-x64-deployment-scripts-hotfix2.zip `
  E:\Packages\deployment-scripts-hotfix2

powershell.exe -NoProfile -ExecutionPolicy Bypass -File `
  E:\Packages\deployment-scripts-hotfix2\scripts\deployment\sync-scripts.ps1 `
  -Root E:\HeadendStudio `
  -PackagePath E:\Packages\HeadendStudio-v0.6.0-win-x64-deployment-scripts-hotfix2.zip
```

This changes only `E:\HeadendStudio\scripts\deployment`. It does not change
`config\runtime.env`, `data`, inventory, workspace state, Drive configuration or
releases. The old script set is backed up under `config` and restored if
synchronization fails.

After this one-time synchronization, normal updates use the root
`update.ps1`, which automatically synchronizes the packaged deployment scripts
before start. Rollback switches both the release and the matching embedded
script set.

### Source archive mode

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

For a standalone release:

```powershell
.\scripts\deployment\update.ps1 `
  -Root E:\HeadendStudio `
  -PackagePath E:\Packages\HeadendStudio-v0.6.0-win-x64.zip `
  -ReleaseId 20261208-standalone-update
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

For the v0.7.1 service candidate and Control UAT instructions, see
[WINDOWS_SERVICE_DEPLOYMENT.md](WINDOWS_SERVICE_DEPLOYMENT.md). The design
notes below describe the earlier v0.6.2 deployment phase.

Use a separately approved Windows service wrapper that:

- runs the same `node.exe <active release>\node_modules\next\dist\bin\next start -H 127.0.0.1 -p 3000` command;
- for standalone mode, runs `<active release>\runtime\node.exe <active release>\server.js`;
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

### WinSW verification for a future service release

The official [WinSW v2.14.2 release](https://github.com/winsw/winsw/releases/tag/v2.14.2)
publishes `WinSW-x64.exe` with SHA-256
`77bc980a0ad882ada588d7682ad4281fcdf4a540e6dd599e35d3a28d1f622448`.
Verify a separately obtained copy before use:

```powershell
.\scripts\deployment\verify-winsw.ps1 -Path <path-to-WinSW-x64.exe>
```

This check does not install or run the wrapper. It does not implement or
approve Windows Service deployment; service lifecycle and acceptance testing
are still required.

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

### Standalone package acceptance

The generated ZIP was extracted and deployed under an isolated directory
outside the source repository on PowerShell 5.1:

| Scenario | Result |
|---|---|
| Packaged `server.js` starts from bundled Node.exe | PASS |
| Original repository removed from process command path | PASS |
| Home/configuration/static JS/CSS assets | PASS |
| Configurator, Batch, Compare and Audit routes | PASS |
| Topology, Editor, Inventory and Settings routes | PASS |
| Synthetic inventory | 51 total; HN 28; HCM 23 |
| Drive status/workspace server loading | PASS; protected by session |
| Monitoring | Real polling false; provider count 0 |
| Standalone update and rollback | PASS |
| Persistent data through update/rollback | PASS |
| Invalid standalone startup | Rejected and prior release restored |
| Loopback/single-process/PID ownership | PASS |

### Standalone Hotfix 1 — loopback origin

On a standalone process bound to `127.0.0.1:3000`, Next may construct its
internal `request.url` using a different local hostname. Comparing browser
`Origin` to that internal URL caused valid workspace mutations to return
`WORKSPACE_CROSS_ORIGIN`.

Hotfix 1 compares `Origin` with the actual request `Host` header. Authentication,
role authorization and foreign-origin rejection remain mandatory. The protection
is also applied to Drive Test/Sync and internal login/logout.

Actual package tests:

| Request | Result |
|---|---|
| Authenticated same-origin Workspace override/source/lifecycle POST | PASS |
| Drive Sync POST from `Origin: http://127.0.0.1:3000` | Passed origin guard; continued to connector configuration |
| Foreign `Origin` Workspace POST | 403 `WORKSPACE_CROSS_ORIGIN` |
| Add/Delete node and link delta | PASS with revision increment |
| End/Restore Event | PASS |
| Workspace source update | PASS |
| Real polling | Disabled |

Startup snapshot hydration now selects a date/Event present in the Drive
snapshot. The UI no longer keeps the initial mock date while displaying a
server Event count. Parser, retention, tombstone and HN filtering semantics are
unchanged. If server total and visible HN total still differ, it is expected
that the server count includes retained cross-site events while the topology
UI applies HN-first filtering.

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

For the preferred standalone installation, use `-PackagePath` instead of
`-SourcePath` as shown above. The extracted `Start Headend Studio.cmd` and
`Stop Headend Studio.cmd` call the same reviewed scripts with root
`E:\HeadendStudio`.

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
- [ ] Standalone ZIP SHA256 verified before installation.
- [ ] Packaged Node version equals `v26.14.0` and platform equals `win32-x64`.
- [ ] Rollback returns to previous release without deleting persistent data.
