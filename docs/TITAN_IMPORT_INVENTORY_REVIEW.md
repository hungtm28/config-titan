# TITAN Import Inventory Review — Development Snapshot

No real/private Device Inventory is configured in the Development process, so
this review uses the repository's synthetic 56-device inventory only. It is a
count/identity review, not evidence of Control authorization.

## Eligible synthetic TITAN Live identities

| Site | Device IDs |
|---|---|
| HN | `hn-transcoder-163`, `hn-transcoder-183` through `hn-transcoder-199`, `hn-transcoder-233`, `hn-transcoder-234` |
| HCM | `hcm-transcoder-164` through `hcm-transcoder-182`, `hcm-transcoder-235` |

- HN: 20
- HCM: 20
- Total: 40
- Software version: unknown (`null`) in synthetic inventory.
- Import authorization: none by default; explicit
  `HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS` is required.
- Compatibility: unknown until exact Control software version is observed and
  included in the supported-version allowlist.

The real inventory remains server-only outside the repository. A Control review
must use the same report function with the private Inventory and the configured
allowlist; no runtime configuration is changed by this document.
