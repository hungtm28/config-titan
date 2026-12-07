# TITAN Live Connector Design — Phase 6D.3a

## Goal

Prepare a read-only TITAN Live provider for the existing Monitoring Core. This phase is design-only: it adds no connector implementation, real polling, device request, or provider registration.

Phase 6D.3b later implemented this design for `hn-transcoder-191`, without
issuing a live device request. The implementation remains guarded by real
polling and complete local configuration.

## Existing Monitoring Core contract

The provider remains compatible with `MonitoringProvider.observe({ deviceId, capability, signal })` and returns `DeviceObservation`. Capability groups are:

- `identity`
- `reachability`
- `resources`
- `jobs`
- `alarms`
- `input-output`
- `temperature`

The connector must not change the canonical device ID, policy totals, inventory model, Monitoring API, or UI semantics.

## Adapter boundaries

```text
allowlisted device ID
  -> server-only device configuration
  -> compatibility profile
  -> read-only HTTP client
  -> per-endpoint response validator
  -> TITAN Live normalizer
  -> Monitoring Core DeviceObservation
```

The provider must perform only documented GET operations. A later transport implementation must:

- resolve the endpoint from an explicit server-side allowlist;
- reject unknown device IDs and configuration paths;
- apply timeout and abort handling from Monitoring Core;
- enforce a single in-flight observation per device/capability;
- never retry non-idempotent operations because none are permitted;
- redact URL query/body/auth/error response data from logs;
- retain only the normalized observation in the RAM cache;
- never persist raw TITAN response, credentials, service configuration, alarms payload, or API documentation.

## Capability mapping

| Monitoring capability | Proposed endpoints | Normalized result |
|---|---|---|
| Identity | `/system/information/version` | Product/name/opaque software version as metadata; no identity claim from one ambiguous field |
| Reachability | Any successful, schema-valid required probe only as reachability evidence | `reachable` only for transport plus recognized response schema; never infer from inventory |
| Resources | `/cpu`, `/memory`, optionally `/load` after verification | CPU percent and byte totals/usage; missing values remain null; overall load remains unused while schema is unknown |
| Jobs | `/services?lite=1`, `/services/state`, `/services/state/monitoring` | Correlate by service `UID`; configured list and observed running state remain separate |
| Alarms | `/alarms?opened=1`, `/alarms/nbopened` | Preserve vendor alarm identity, severity source, UTC timestamps, and service UID when present |
| Input-output | `/services/state` | Preserve active indices and documented state; numeric status requires profile-specific verified mapping |
| Temperature | `/system/hardware/sensors` | Parse only recognized sensor type/value/unit; unknown strings remain unobserved |

An HTTP 200 response does not imply:

- the device is healthy;
- a service is running;
- an input/output is valid;
- CPU/RAM was supplied;
- alarms are absent.

These conclusions require a validated schema and explicit field semantics.

## Response validation

Use one strict validator per compatibility profile and endpoint. Unknown top-level fields may be ignored after structural validation; required monitoring fields may not be coerced from strings, objects, or absent values.

Suggested validation rules:

- reject the full capability observation if the root type differs from the documented object/array;
- allow partial normalized values only at optional field level;
- require timestamps in ISO 8601 before using alarm dates;
- require finite non-negative CPU, memory, and sensor numeric values;
- do not clamp undocumented CPU values into 0–100;
- do not convert `Mo` to bytes until Phase 6D.3b confirms the unit;
- treat service state as unknown unless the enum is recognized;
- treat alarm list/count disagreement as a data-quality warning, not a normalization failure;
- do not use the service list's configured state as observed running state;
- never invent job, service, alarm, sensor, input, or output IDs.

## Compatibility profiles

Profile selection must be automatic after version discovery. A profile contains:

- minimum and maximum supported vendor versions;
- module API versions documented by `info.version`;
- endpoint availability;
- required response fields;
- enum mappings;
- memory unit conversion policy;
- input/output status mapping;
- alarm severity mapping;
- sensor parsing rules.

No manual software version entry is part of the design. Unknown or unsupported versions produce `capabilityState: 'unknown'` with a provider/schema status; they do not silently use the default profile.

The first proposed profile is `titan-live-discovery-1`, documented but **unverified**:

- System information API `1.0.0.0`
- Services API `1.1.0.0`
- Alarm API `1.0.0.0`
- Hardware API `1.0.0.0`

Eligibility remains false until live, authorized validation confirms endpoint and response compatibility for the allowed device.

## Server-only configuration

Configuration should be a non-browser JSON document or environment reference outside `public/` and outside Git. Its conceptual schema is:

```ts
interface TitanLiveProviderConfiguration {
  allowedDeviceIds: string[];
  devices: Array<{
    deviceId: string;
    baseUrl: string;
    usernameSecretRef: string;
    passwordSecretRef: string;
    timeoutMs: number;
    profile: string;
    tlsVerification: 'strict';
  }>;
}
```

Rules:

- `deviceId` must exist in the server inventory.
- The Phase 6D.3b allowlist must contain only the owner-approved test device.
- Credentials are secret-manager or server-environment references, not values in this document.
- `baseUrl` must be resolved from trusted local configuration, never browser input or a tracked file.
- TLS verification must be strict; disabling certificate verification is prohibited.
- No `NEXT_PUBLIC_` variable is permitted.
- No fallback to the management suffix, inventory display name, or subnet scan is permitted.
- Provider creation remains guarded by the existing real-polling feature flag, which stays disabled in this phase.

## Safety and failure semantics

Transport, authentication, timeout, cancellation, and schema failures remain separate:

| Failure | Monitoring result |
|---|---|
| Timeout / abort | Provider timeout; retain last valid observation and mark freshness by age |
| Network/DNS/TCP/TLS | Provider network error; do not state the whole device is offline |
| 401/403 | Provider auth error; no credential logging |
| 404/405 | Endpoint/profile unsupported for this target/version |
| 200 with invalid schema | Provider schema error; do not normalize partial-looking values |
| Provider error for one capability | Other capabilities/providers remain independent |

Out-of-order observations are rejected by the existing cache. Drive sync, workspace revision changes, event retention, and editor drafts must not create, remove, or mutate monitoring observations.

## Proposed single-device validation checklist

Phase 6D.3b may proceed only after explicit owner authorization and a server-only target configuration exists.

- [ ] Confirm the inventory device ID and approved endpoint agree.
- [ ] Confirm Basic authentication reference resolves server-side.
- [ ] Confirm strict TLS policy or an approved trusted certificate path.
- [ ] Enable only GET operations listed in the API reference.
- [ ] Discover the software version; do not enter it manually.
- [ ] Record only status code, timings, schema validation result, and redacted field presence.
- [ ] Validate CPU and RAM response types and units.
- [ ] Correlate service UID across list, state, and monitoring endpoints.
- [ ] Confirm configured service does not imply running service.
- [ ] Confirm alarm severity and timestamps.
- [ ] Confirm sensor name/type/unit before temperature normalization.
- [ ] Confirm no raw response, credential, endpoint, or internal address is logged/persisted.
- [ ] Disable the validation path and retain design status after the test window.

## Deferred

PILOT, NEA-Live/DVR, TITAN Edge Direct API, Grafana temperature, device control, Google Login, and Anomaly Detection are outside this phase.
