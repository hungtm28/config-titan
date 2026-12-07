# Device Inventory Local Setup

## Scope

Phase 6D.1 reads a private JSON file from the internal Node server. The file must be outside the repository and outside `public/`. It contains canonical physical identities and management addresses already prepared for the control subnet by the operator; the application never derives a control subnet from Checklist or IP suffix data.

Do not commit the local inventory, private addresses, hostnames, serial numbers, credentials or raw Checklist.

## Environment

Set a server-only absolute path:

```text
HEADEND_DEVICE_INVENTORY_PATH=D:\HeadendStudio\config\device-inventory.local.json
HEADEND_DEVICE_CONTROL_SUBNET=<approved /24 control subnet>
```

Never expose this path through a client input and never use a `NEXT_PUBLIC_` variable.

For isolated automated/UI checks only:

```text
HEADEND_DEVICE_INVENTORY_SYNTHETIC=1
```

Synthetic mode uses documentation addresses and is clearly labelled in the UI. Do not enable it as production inventory.

## JSON shape

```json
{
  "schemaVersion": 1,
  "source": "local",
  "devices": [
    {
      "id": "hn-gateway-65",
      "displayName": "HN Gateway 65",
      "hostname": null,
      "managementAddress": null,
      "managementSuffix": 65,
      "managementPort": null,
      "site": "HN",
      "block": "gateway",
      "productFamily": "TITAN Edge",
      "model": null,
      "softwareVersion": null,
      "firmwareVersion": null,
      "serialNumber": null,
      "monitoringProvider": "pilot-hn",
      "monitoringScope": "continuous",
      "monitoringEnabled": true,
      "capabilities": ["jobs"],
      "discoveryState": "configured",
      "lastDiscoveredAt": null,
      "aliases": ["GW 65"]
    }
  ]
}
```

The example stores an approved suffix only. The loader combines it with the server-only `/24` control subnet. If a complete `managementAddress` is configured, it is validated as-is and `managementSuffix` is ignored. The subnet, resulting internal address and local inventory file are never returned to documentation or committed. Unverified fields must remain `null`; unknown capabilities stay an empty or appropriately labelled unknown list.

## Validation and identity

- Device IDs and management addresses must be unique.
- Supported sites: `HN`, `HCM`.
- Supported blocks: `gateway`, `decoder`, `encoder`, `transcoder`, `nea-live`.
- Product families are `TITAN Edge`, `TITAN Live` and `NEA-Live`.
- Main/Backup is Event allocation metadata, not a permanent device property, except confirmed NEA pairs represented by aliases/names.
- HN requires 28 active devices; HCM shared scope requires 23. PILOT and KUMO are not included.

The application does not infer a subnet from a suffix, multicast address or Checklist value. Suffix resolution is accepted only after inventory lookup is constrained by Event/Device Site and block.

## Access

Use an internal Viewer, Operator or Admin session. Viewer and Operator are read-only. Admin is permitted to manage the local file through server operations outside this UI; Phase 6D.1 does not expose a client-selected path or inventory mutation endpoint.

Phase 6D.1 does not call a device API and does not display connectivity, CPU, RAM, temperature or software version as Normal/discovered unless a future approved provider supplies evidence.
