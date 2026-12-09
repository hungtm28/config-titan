# TITAN Live REST API Reference — Phase 6D.3a

## Scope and verification level

This document records API capabilities documented in the owner-provided TITAN Live REST documentation. No request was sent to a device, and no response was verified against live hardware. Every endpoint below is therefore **Documented**, not **Verified**.

Phase 6D.3b implemented the documented GET request validators and normalizers,
but live verification remains blocked because the local server has no TITAN
Live base URL or authentication reference. The implementation does not change
the verification status below.

The source documents remain outside the repository. The analysis covered all supplied modules:

| Document | API | Documented version | Base path |
|---|---|---:|---|
| `system info api.txt` | System information | 1.0.0.0 | `/api/v1/system/information` |
| `system hardware.txt` | Hardware monitoring | 1.0.0.0 | `/api/v1/system/hardware` |
| `service rest api.txt` | Services management | 1.1.0.0 | `/api/v1/servicesmngt` |
| `api titan alarm.txt` | Alarm management | 1.0.0.0 | `/api/v1/alarmsmngt` |
| `network api.txt` | Network configuration | 1.0.0.1 | `/api/v1/system/network` |
| `system config api.txt` | System configuration | 1.0.0.0 | `/api/v1/system/configuration` |
| `system license api.txt` | System licensing | 1.0.0.0 | `/api/v1/system/licensing` |
| `updater api.txt` | Updater | 1.0.0.0 | `/api/v1/system/updater` |

The documented APIs use JSON request and response bodies. Basic authentication definitions named `Api`, `Administrator`, `Operator`, `Monitoring`, `Everyone`, and `Nobody` appear in the supplied specifications. `Everyone` means a valid user in one of the four user groups, not anonymous access. Some documents declare `http`; most do not declare a global scheme. The transport scheme and certificate policy therefore remain device-profile configuration, not a documented guarantee.

## Approved discovery target

The approved future validation device is identified as `hn-transcoder-191` in the private local inventory and is classified as:

- Site: HN
- Product family: TITAN Live
- Block: Transcoder

Phase 6D.3a does not add its endpoint to source, request its API, or change its inventory/provider assignment.

Phase 6D.3b keeps the same non-mutating boundary. Provider creation requires an
explicit one-device allowlist and an inventory-validated base URL, while real
polling remains disabled until owner configuration is complete.

## Capability matrix

| Capability | Documented endpoint | Method | Authorization | Expected fields | Unit / interpretation | Polling recommendation | Status |
|---|---|---|---|---|---|---|---|
| Software version | `/api/v1/system/information/version` | GET | No security requirement declared | `name`, `uuid`, `version`, `date`, `custom_name` | Treat `version` as an opaque vendor string | Discover on startup, then every 6 hours; preserve the previous version on failure | Documented |
| Core service status | `/api/v1/system/information/status` | GET | Everyone (valid user) | Per daemon: `Status`, `Messages` | `active`, `inactive`, `failed`, `updating`, `idle`, `unknown` | 30 seconds | Documented |
| CPU | `/api/v1/system/information/cpu` | GET | Everyone (valid user) | `CPUType`, `NbCore`, `CPUFrequency`, `CPULoad`, `Virtualization`, `CompatibleCPU` | `CPULoad` documented as percent; frequency as GHz | 30 seconds | Documented |
| RAM | `/api/v1/system/information/memory` | GET | Everyone (valid user) | `MemorySize`, `MemoryUsage` | Documentation says Mo; exact MiB/MB interpretation must be confirmed before conversion | 30 seconds | Documented |
| Overall load | `/api/v1/servicesmngt/load` | GET | Everyone (valid user) | No response schema documented | Unit and range unknown | Deferred until a real response is validated | Documented but schema Unknown |
| Service/Job list | `/api/v1/servicesmngt/services?lite=1` | GET | Everyone (valid user) | Array of service objects; `lite=1` is explicitly intended for monitoring and omits the associated template | One item must be correlated by service `UID` | 30 seconds or slower | Documented |
| Complete Service/Job configuration | `/api/v1/servicesmngt/services/{UID}` | GET | Everyone (valid user) | One complete service object, including `Device.Template` | Select by stable top-level `UID`; reject missing Template or UID mismatch | On explicit user request only | Documented; Control UAT pending |
| Service state | `/api/v1/servicesmngt/services/state` | GET | Everyone (valid user) | Array of `{ UID, ServiceState }` | State enum: `Stopped`, `Encoding`, `Starting`, `Invalid`, `Pending` | 30 seconds | Documented |
| Detailed workload/input/output | `/api/v1/servicesmngt/services/state` | GET | Everyone (valid user) | `ActiveInputIndex`, `MainInputStatus`, `ActiveOutputIndexes`, `Statistics`, `Streaming`, `AudioLevels` | Status codes are numeric but their meaning is not documented in this endpoint | 30 seconds; normalize only values with verified semantics | Partially documented |
| Service monitoring state | `/api/v1/servicesmngt/services/state/monitoring` | GET | Everyone (valid user) | Array of `{ UID, Name, Monitoring }` | Monitoring enum: `Offline`, `Stopping`, `Online`, `Starting`, `Down`, `Pending`, `Critical`, `Warning`, `Error` | 15–30 seconds | Documented |
| Active alarm list | `/api/v1/alarmsmngt/alarms?opened=1` | GET | Everyone (valid user) | `UID`, `Type`, `Dates`, `Level`, `Name`, `Description`, service information | ISO 8601 UTC timestamps; severity reference requires response validation | 15 seconds | Documented |
| Open alarm count | `/api/v1/alarmsmngt/alarms/nbopened` | GET | Everyone (valid user) | Integer | Count, never a health percentage | 15 seconds | Documented |
| Sensor list | `/api/v1/system/hardware/sensors` | GET | Everyone (valid user) | Array of `Status` and `Configuration`; status has `Name`, `Type`, `Value`, `Unit` | Sensor value is a string and may use varied units | 30–60 seconds | Documented |
| Sensor status | `/api/v1/system/hardware/sensors/{name}/status` | GET | Everyone (valid user) | `Name`, `Type`, `Value`, `Unit` | Parse only after sensor type/unit validation | On demand or 30–60 seconds | Documented |

### Priority omissions

The documentation does not establish:

- a single guaranteed product/version compatibility matrix;
- a guaranteed transport scheme for every API module;
- whether numeric interface/input/output status values directly mean healthy, active, loss, or unknown;
- a complete response schema for `/load`;
- the exact meaning and supported range of alarm `Level`;
- whether the memory `Mo` unit is decimal MB or binary MiB;
- concrete rate limits, token/session lifetime, or retry headers;
- TLS certificate characteristics of the approved target;
- live response compatibility of `hn-transcoder-191`.

## Safe request set proposed for Phase 6D.3b

After owner authorization, a single-device, sequential, GET-only validation may use:

1. `/api/v1/system/information/version`
2. `/api/v1/system/information/status`
3. `/api/v1/system/information/cpu`
4. `/api/v1/system/information/memory`
5. `/api/v1/servicesmngt/services?lite=1`
6. `/api/v1/servicesmngt/services/state`
7. `/api/v1/servicesmngt/services/state/monitoring`
8. `/api/v1/alarmsmngt/alarms?opened=1`
9. `/api/v1/alarmsmngt/alarms/nbopened`
10. `/api/v1/system/hardware/sensors`

No POST, PUT, PATCH, DELETE, probe, service mutation, reboot, configuration, updater, switch, or control endpoint is in scope. A real target must not be selected by subnet scan or by suffix. The server configuration must explicitly allow the canonical device ID.

## Create-only import readiness gap

The reviewed documentation does not establish a safe create-only service import
contract. Before a real implementation can be considered, Control UAT must verify:

- the exact create endpoint, authentication role, request body and response schema;
- generated UID behavior and an atomic "UID absent before creation" guarantee;
- whether the request can create or mutate a shared `Device.Template`;
- how duplicate UID/name requests are classified without ambiguity;
- whether creation implicitly starts the service;
- idempotency keys or a reliable result-query mechanism;
- rollback/cleanup behavior and bounded failure semantics;

Until all of these guarantees are documented and accepted, Import New Job remains
simulation-only and no POST/PUT/PATCH/DELETE adapter is permitted.

The complete original-document review, safety consequences and lab acceptance
gates are recorded in [TITAN_IMPORT_CONTRACT.md](TITAN_IMPORT_CONTRACT.md) and
[TITAN_IMPORT_LAB_ACCEPTANCE.md](TITAN_IMPORT_LAB_ACCEPTANCE.md).
