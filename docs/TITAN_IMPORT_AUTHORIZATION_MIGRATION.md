# TITAN Import Authorization Migration — Hotfix 11

`HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS` is the authoritative runtime rollout
policy. Device Inventory remains the authoritative registry. The prior private
`titan-import-authorization.json` is not read by runtime after migration.

## Before rollout

1. Export or inspect the old private authorization file.
2. Confirm every previously approved ID still exists in Device Inventory.
3. Confirm every desired ID is separately present in
   `HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS`.
4. Do not copy old approvals automatically. Unknown, stale or non-TITAN IDs
   must remain excluded.
5. Remove the obsolete `HEADEND_TITAN_IMPORT_AUTHORIZATION_PATH` setting only
   after review.
6. Restart and confirm Import remains unavailable when the allowlist is empty.

The old file may be retained as an audit artifact, but it grants no permissions.
An empty or invalid allowlist fails closed; newly registered Inventory devices
remain unauthorized until an administrator explicitly updates Control
configuration and completes the normal lab/real-write approvals.
