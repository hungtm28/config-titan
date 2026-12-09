# Monitoring Core Configuration — Phase 6D.2a

## Scope

Monitoring Core provides a server-side domain, policy engine, scheduler, in-memory state cache and safe read-only projection. Phase 6D.2a does not include a real HTTP device/provider connector. Real polling remains disabled regardless of inventory availability.

## Environment

```text
HEADEND_MONITORING_REAL_POLLING_ENABLED=0
HEADEND_MONITORING_UI_REFRESH_MS=5000
HEADEND_MONITORING_CONCURRENCY=4
HEADEND_MONITORING_TIMEOUT_MS=10000
HEADEND_MONITORING_REACHABILITY_MS=3000
HEADEND_MONITORING_RESOURCES_MS=8000
HEADEND_MONITORING_ALARMS_MS=3000
HEADEND_MONITORING_JOBS_MS=3000
HEADEND_MONITORING_CHANNELS_MS=3000
HEADEND_MONITORING_INPUT_OUTPUT_MS=3000
HEADEND_MONITORING_IDENTITY_MS=86400000
# Optional retry bounds:
# HEADEND_MONITORING_MAX_RETRIES=3
# HEADEND_MONITORING_BASE_BACKOFF_MS=1000
# HEADEND_MONITORING_MAX_BACKOFF_MS=300000
```

All variables are server-only and must not use a `NEXT_PUBLIC_` prefix.

## Policy

- HN devices and HCM Gateway/NEA pairs are continuous policy devices: 31 total.
- HCM shared Transcoders are event-driven: 20 total.
- Event-driven tasks require verified physical resolver output plus an active Event.
- One task is generated per device/provider/capability group even if multiple Events reference the same device.
- Unresolved, Ambiguous, KUMO PhysicalOnly, Nimble LogicalSignal and NEA LogicalGroup candidates do not become polling targets.

## Safety

- No inventory or provider credential is requested from a client.
- Monitoring API reads cache only and never triggers a device poll.
- Provider auth, network or schema errors do not turn devices offline.
- Missing CPU/RAM is not zero; unsupported is not unhealthy; HTTP success is not healthy.
- No raw provider payload or historical production observation is persisted.
- No database is used.

Temperature, TITAN Edge Direct API and Grafana Temperature remain deferred.

## TITAN Live single-device profile

Phase 6D.3b adds a server-only, GET-only provider for the explicit device
`hn-transcoder-191`. The provider is not created until real polling is
explicitly enabled and every required server variable is present:

```text
HEADEND_MONITORING_REAL_POLLING_ENABLED=1
HEADEND_TITAN_LIVE_ALLOWED_DEVICE_IDS=hn-transcoder-191
HEADEND_TITAN_LIVE_BASE_URL=<server-only URL>
HEADEND_TITAN_LIVE_USERNAME=<server-only Basic username>
HEADEND_TITAN_LIVE_PASSWORD=<server-only Basic password>
HEADEND_TITAN_LIVE_TLS_VERIFY=1
HEADEND_TITAN_LIVE_ROLE=Monitoring
HEADEND_TITAN_LIVE_REAL_MONITORING_APPROVED=1
HEADEND_TITAN_LIVE_TIMEOUT_MS=10000
```

The base URL hostname must equal the management address resolved from the
private inventory. The URL must be a device origin, without a module path.
Any other allowlist, concurrency other than 1, non-Monitoring role, missing
owner approval, or invalid TLS policy blocks startup. The URL and credentials must not be copied into tracked
source, client responses, documentation, or logs.

TITAN Live initialization runs at server startup, uses the existing Monitoring
Core scheduler/cache, starts with concurrency 1, and remains disabled by
default. Enabling real polling requires the explicit approval variable above.
Provider requests are Basic-authenticated GET operations only.
Version, system status, CPU, memory, services, monitoring state, alarm count and
active alarms are separately validated before normalization. No control,
restart, update, start/stop, blackout, POST, PUT, PATCH or DELETE endpoint is
used.

## Final polling policy — Phase 6D.3c

- CPU/RAM and base reachability/job status always run for eligible devices.
- `Input/Output` and alarms run only after a verified Jobs observation reports a
  workload other than idle.
- Idle devices retain the last valid conditional observations but report
  conditional tasks as idle/skipped. Skipped alarm requests are not represented
  as an empty alarm list.
- Unknown job state leaves conditional monitoring unavailable.
- A device has at most one in-flight collection. Requests are staggered across
  devices, global concurrency remains bounded, and missed cycles are not queued.
- TITAN services state responses are reused between Jobs and Input/Output for a
  one-second response cache window; service metadata is cached for 60 seconds.
- The 60-second metadata cache avoids a documented slow 800 ms lite service-list
  request on every 3-second Job cycle. A state UID not present in cached
  metadata invalidates the cache immediately; expiry remains the normal refresh.
- Identity is collected initially and then at a 24-hour interval.
- Settings diagnostics include collection mode, actual request count, skip count,
  latency, collection duration, schedule delay, next execution and backoff.

## Fleet capacity acceptance — Phase 6D.3c.1

Synthetic endpoint profiles use CPU 30 ms, memory 35 ms, system status 55 ms,
service state 200 ms, monitoring state 40 ms and service-list lite 800 ms with
deterministic variation, occasional synthetic timeout and bounded concurrency 8.
The suite covers 1/5/10/20/40 devices and idle/25%/50%/all-active workloads.

At 40 devices, concurrency 8 cannot preserve the owner intervals under realistic
all-active load and intentionally coalesces overdue cycles. The safe staged
target is therefore 1–5 devices for the initial multi-device validation, then
10 devices only after Control Host latency and schedule-delay telemetry confirm
headroom. Twenty or forty devices require further sharding/concurrency evidence;
the benchmark never changes the 3-second/8-second polling targets.

`TitanLiveMonitoringProvider` accepts one device configuration for backward
compatibility or a collection of independent device configurations. Each
device has its own URL, credentials, transport, request deduplication and caches.
The current runtime still instantiates only the explicitly approved single device.

## Multi-device registration — Phase 6D.3d

Set `HEADEND_TITAN_LIVE_CONFIG_PATH` to a private
`titan-live-monitoring.json`. The loader accepts UTF-8 with or without BOM,
limits the file to 1 MiB and rejects files in `public/`. A sanitized schema is
provided in `config/titan-live-monitoring.example.json`.

Every device record requires an inventory ID, explicit approval, explicit
enablement and credential environment-variable references. Invalid,
unapproved, disabled or credential-missing records fail closed independently;
valid records continue. No inventory-wide approval is inferred.

The legacy inventory labels `pilot-hn` and `pilot-hcm` are accepted only as
site-compatible TITAN Live aliases: `pilot-hn` for HN and `pilot-hcm` for HCM.
Other provider families remain rejected. This compatibility does not alter the
private inventory or expand the real-device approval scope.

If real monitoring registration is invalid, startup fails closed for polling but
the Next.js application remains available for unrelated non-monitoring pages.
The sanitized reason is exposed as `providerConfigurationReason` and rejected
device conditions; credentials and raw JSON are never included.

HTTPS is the default and secure policy. Approved internal installations can
explicitly set `allowInsecureHttp: true` for an inventory-resolved HTTP origin;
HTTP is rejected otherwise. The legacy TITAN 191 environment-variable profile
remains supported and unchanged.

Parallel GETs share one process-wide HTTP semaphore controlled by
`HEADEND_TITAN_LIVE_HTTP_CONCURRENCY`. Collection task concurrency and actual
HTTP concurrency are reported separately. Production defaults remain 1 and are
not changed by this phase.

Concurrency above 1 requires
`HEADEND_TITAN_LIVE_MULTI_DEVICE_ROLLOUT_APPROVED=1`. Supported task and HTTP
values are 1, 4, 8, 12 and 16; HTTP concurrency cannot exceed task concurrency.
This approval permits only the bounded capacity configuration and does not
approve additional devices, change credentials, or bypass per-device approval.
Legacy single-device registration remains concurrency 1.

### Migration

1. Copy the existing runtime, inventory and workspace files to a private backup.
2. Create `config/titan-live-monitoring.json` outside `public/`.
3. Reference credential environment names; never place credential values in JSON.
4. Approve and enable one device first. Validate registration diagnostics.
5. Add later devices only in the inventory-backed, owner-approved allowlist.
6. Remove `HEADEND_TITAN_LIVE_CONFIG_PATH` to return to the legacy 191 profile.

Rollback only changes the registration path; it does not modify inventory,
workspace or Drive state.

## Priority scheduler — Phase 6D.3c.2

- P0: reachability and Job status.
- P1: active Input/Output and Alarms.
- P2: CPU/RAM and related resource collection.
- P3/P4: metadata and identity work.
- Queue aging raises overdue tasks above newer work; identity and resource
  work are therefore not starved by sustained P0/P1 traffic.
- Initial staggering uses the complete task identity, so capabilities for the
  same device no longer share an identical phase.
- CPU/memory, Job-state/monitoring and alarm requests use parallel GETs inside
  a capability while the per-device single-flight invariant remains unchanged.
- One engine retains a shared bounded concurrency budget. HN and HCM remain
  policy groups, not separate processes.

The 75-second realistic benchmark, including the 60-second service metadata
expiry, compares the former scheduler with the priority/aging model at
test-only concurrency 4/8/12/16. At concurrency 8, idle 40-device P95 delay fell
materially, while mixed/all-active workloads still coalesced conditional work.
Concurrency 12 eliminated coalescing in the measured scenarios; concurrency 16
provided additional headroom. These are capacity
findings only and do not change the approved production concurrency or allowlist.

Multi-device production migration requires a future private, schema-validated
configuration document that maps inventory IDs to independent URL/credential
records. Registration must continue to reject devices outside the owner-approved
allowlist and must perform the existing hostname/TLS/role/approval checks for
each record. No such registration is enabled in this phase.
