# TITAN Job Import — Authorized Lab Acceptance Checklist

Use an approved, isolated lab TITAN. The Development PC must not contact it.
The Control Host performs all device-side checks with operator and owner
authorization. Real writes remain disabled until every blocking item passes.

## Preconditions

- [ ] Owner-approved device and maintenance window.
- [ ] Current configuration backup and named recovery operator.
- [ ] Private Inventory identity matches the approved device.
- [ ] Device software and Services API version recorded exactly.
- [ ] V13 template hash reviewed and preserved.
- [ ] Proposed Job UID confirmed absent by GET.
- [ ] Proposed Template UID confirmed absent by GET, or the operation is rejected.
- [ ] Headend Studio internal Admin authorization confirmed.
- [ ] TITAN `Operator`/`Api` credential isolated from Monitoring credentials.
- [ ] `HEADEND_TITAN_IMPORT_CREDENTIAL_ROLE` is exactly `Operator`, `Api` or `Administrator`.
- [ ] The device registration credential is used by both read-only Monitoring transport and Import preflight/deployment.
- [ ] Monitoring remains restricted to GET operations even when the shared vendor account has a broader role.

## Validation-only contract

- [ ] `POST /api/v1/servicesmngt/services/validate` receives one generated `Service`.
- [ ] The account is authorized for validation but no create request is issued by v0.7.0 Hotfix 2.
- [ ] JSON is sent as `application/json`.
- [ ] Expected accepted response is `204` with no body.
- [ ] `400` Error array is captured and sanitized.
- [ ] Validation does not create a Job or Template.
- [ ] Validation does not reserve UIDs or guarantee later create success.

## Create-only behavior

- [ ] Exact create endpoint and body are confirmed for the approved API version.
- [ ] A pre-existing Job UID is rejected by Headend Studio before vendor call.
- [ ] A colliding Template UID is rejected unless the policy explicitly proves it is absent.
- [ ] A newly created Service remains stopped until separately authorized.
- [ ] Existing `Device.Template` definitions and other Services remain byte-equivalent.
- [ ] Collection import failure atomicity is tested with a multi-item fixture if ever proposed.
- [ ] No automatic Start, Stop, Delete, PATCH or retry occurs.
- [ ] A new Job with fresh Service and Template UIDs is created only after owner authorization.
- [ ] Existing Job UID/name and Template remain unchanged.
- [ ] Newly created Job initial runtime state is recorded and is not inferred from the create response.
- [ ] Complete Job and Template are read back and compared to the prepared payload.
- [ ] Unsupported exact software version is rejected before vendor validation.
- [ ] Real-lab write flag and lab approval are both explicitly set for the approved window.
- [ ] Deployment allowlist contains exactly the one approved lab device.
- [ ] `HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS` is reviewed as the sole authoritative rollout scope.
- [ ] Every allowlisted ID exists in Device Inventory and is TITAN Live with jobs capability.
- [ ] Newly registered Inventory devices remain unauthorized until explicitly added to the allowlist.
- [ ] Previous private authorization state, if present, is reviewed only as migration evidence and not used for runtime permission.
- [ ] Deployment uses the same registered credential source as validation; no duplicate username/password variables exist.
- [ ] A `201` PUT followed by UID/Template readback reports `verified`.
- [ ] A `204`/timeout/unknown response reports `uncertain`, not success, and issues no retry.
- [ ] No DELETE/PATCH recovery request is generated automatically.

## Response reconciliation

- [ ] `PUT` response `201` is classified as created.
- [ ] `PUT` response `204` is classified as modification and blocked.
- [ ] `POST /services` response `200` messages are reviewed for stopped/impacted Services.
- [ ] `POST /services` response `204` is not accepted as create-only proof alone.
- [ ] Timeout, disconnect or unknown status is marked ambiguous.
- [ ] Ambiguous outcome is reconciled once by Job UID GET; never automatically retried.
- [ ] Reconciled JSON is compared for exact Job UID, full Template and expected V13 payload.
- [ ] An ambiguous create response is not represented as success until the one-time readback confirms UID, Template and state.

## Failure and rollback

- [ ] Confirm the vendor has no transaction/rollback mechanism for import.
- [ ] Demonstrate that validation failure changes no Service or Template.
- [ ] Demonstrate that an ambiguous result can be safely classified by GET.
- [ ] Owner-approved manual remediation exists for partial Service/Template creation.
- [ ] DELETE is documented as destructive cleanup, not automatic rollback.
- [ ] Audit records contain actor, target ID, hashes and sanitized outcomes only.

## Acceptance decision

- [ ] All above checks passed for each exact software/API version.
- [ ] Owner signs the exact endpoint, body schema, UID policy and rollback limitations.
- [ ] Only after acceptance may a separate change propose real configuration transport.

