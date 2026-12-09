# TITAN Live Job Import Contract Review

## Evidence source

This review is based on the owner-provided original HTML export
`service rest api.txt` for the TITAN Live Services REST API, not only the
repository summary. Vendor behavior below is classified as documented. It is
not classified as live-verified.

## Verified documented behavior

| Subject | Documented behavior | Safety consequence |
|---|---|---|
| Import/create endpoint | `POST /api/v1/servicesmngt/services` accepts an array of `Service` objects. | Generated V13 root arrays match the outer request shape. |
| Existing Job UID | A Service without a UID, or whose UID does not exist, is created. A Service whose UID exists is modified. | The endpoint is not create-only. Job UID absence must be verified immediately before import. |
| Single-Job endpoint | `PUT /api/v1/servicesmngt/services/{UID}` creates when absent and updates when present. | `204` means modification of an existing resource and cannot be treated as create success. |
| Confirmed Web Control path | Control UAT confirmed `POST /services?new2110UIDs=1&keep2110SDPs=1`, body `Service[]`, `204`, initially Stopped, and separate Template creation. | Hotfix 7 uses this POST workflow for real-lab import, but still requires UID/name/Template/configuration/state readback before verification. |
| Authorization | `Api`, `Operator` and `Administrator` are allowed. `Monitoring` is read-only. | Validation and deployment use the single registered device credential source. That account must actually hold a write-capable vendor role; a Monitoring-only account is incompatible and fails vendor POST authorization. |
| Validation | `POST /api/v1/servicesmngt/services/validate` accepts one `Service`; `204` means valid, `400`/`404` return Error arrays. | This is a documented vendor validation-only operation, but it is not a uniqueness or atomicity guarantee. |
| HTTP 200 compatibility | The embedded OpenAPI description mentions `200` but the response table documents only `204` success. Control HN TITAN 184 observed `200` with a 2-byte JSON body. | Documentation alone does not establish `200` success semantics. Hotfix 6 classifies the body shape and requires an exact software-version profile before accepting only an explicitly approved empty JSON array/object. |
| Start behavior | Creation/import and Start are separate API operations. | The create contract does not state that a new Job is automatically started. Absence of documentation is not proof of stopped state; verify after create. |
| Template collision | Supplying an existing Template with an altered definition can affect every dependent Service; track/profile counts cannot be changed while a shared Template is in use. A new Template is created; a Template UID alone associates to the existing Template. | A shared Template UID collision is an unsafe create operation. |
| V13 compatibility | Generated V13 files are root arrays containing `Service` objects with `Name`, `Device`, `Input`, `Outputs` and `State`, plus `ApiVersion` and `UID`. | The outer JSON and required Service fields align with the documented schema. Actual API version compatibility remains exact-device validation. |
| Success responses | Collection POST: `200` with Template modification messages or `204`. Single PUT: `200` with messages, `201` created, `204` modified. | `200`/`204` on collection import is insufficient to prove a create-only result without follow-up GET verification. |
| Ambiguous response | The document provides GET by UID after operations, but no operation identifier, idempotency key or transaction token. | On timeout/unknown result, do not retry. Query by UID and reconcile once. |
| Rollback | No vendor transaction or rollback endpoint is documented. DELETE stops and removes a Service and retains its associated Template. | DELETE is not safe rollback: it is a new destructive operation and does not remove the shared/new Template side effect. |

## Unsupported or unresolved guarantees

- No documented atomic all-or-nothing behavior for a Service plus Template import.
- No documented create-only request flag.
- No documented UID reservation operation.
- No documented guarantee that Job-name uniqueness is enforced.
- No documented validation of Job or Template UID uniqueness by the validation-only endpoint.
- No documented idempotent create token or safe retry contract.
- No documented automatic-start policy for newly created Services.
- No documented rollback transaction.
- No documented guarantee that a collection import partially succeeds or fails atomically.
- No live evidence that all V13 fields are accepted by the observed Control software/API versions.

## Release policy

Real Job import remains disabled. The current `MockDeploymentProvider` is not a
vendor adapter and must not be presented as successful device import. A future
real adapter requires documented and lab-accepted controls for absent Job UID,
absent/new Template UID, vendor validation, exact response classification,
post-create GET reconciliation and no automatic retry.

