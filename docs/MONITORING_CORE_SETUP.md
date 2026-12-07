# Monitoring Core Configuration — Phase 6D.2a

## Scope

Monitoring Core provides a server-side domain, policy engine, scheduler, in-memory state cache and safe read-only projection. Phase 6D.2a does not include a real HTTP device/provider connector. Real polling remains disabled regardless of inventory availability.

## Environment

```text
HEADEND_MONITORING_REAL_POLLING_ENABLED=0
HEADEND_MONITORING_UI_REFRESH_MS=5000
HEADEND_MONITORING_CONCURRENCY=4
HEADEND_MONITORING_TIMEOUT_MS=10000
HEADEND_MONITORING_REACHABILITY_MS=30000
HEADEND_MONITORING_RESOURCES_MS=30000
HEADEND_MONITORING_ALARMS_MS=15000
HEADEND_MONITORING_JOBS_MS=30000
HEADEND_MONITORING_CHANNELS_MS=30000
HEADEND_MONITORING_INPUT_OUTPUT_MS=30000
HEADEND_MONITORING_IDENTITY_MS=21600000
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
HEADEND_TITAN_LIVE_TIMEOUT_MS=10000
```

The base URL hostname must equal the management address resolved from the
private inventory. Any other allowlist, a URL containing credentials/query/
fragment, an inventory mismatch, or `HEADEND_TITAN_LIVE_TLS_VERIFY=0` blocks
provider creation. The URL and credentials must not be copied into tracked
source, client responses, documentation, or logs.

TITAN Live initialization runs at server startup, uses the existing Monitoring
Core scheduler/cache, starts with concurrency 1, and remains disabled by
default. Provider requests are Basic-authenticated GET operations only.
Version, system status, CPU, memory, services, monitoring state, alarm count and
active alarms are separately validated before normalization. No control,
restart, update, start/stop, blackout, POST, PUT, PATCH or DELETE endpoint is
used.
