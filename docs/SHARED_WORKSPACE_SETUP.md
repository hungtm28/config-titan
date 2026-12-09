# Shared Workspace State Setup — Phase 6D.2b

## Server storage

Set a server-only directory outside the repository and `public/`:

```text
HEADEND_WORKSPACE_STATE_DIR=D:\HeadendStudio\state
HEADEND_WORKSPACE_REFRESH_MS=5000
```

Headend Studio creates `workspace-state.json` there and writes it atomically with serialized revision-checked updates. Do not commit this directory, `workspace-state.json`, `.env.local`, real inventory or raw Checklist.

The workspace file stores only:

- schema version/revision/timestamp;
- Event lifecycle/tombstones and identity/checklist date metadata;
- manual topology override deltas;
- allowlisted canonical Drive File ID/month/year.

It never stores workbook bytes, complete Drive snapshots, credentials, provider auth, inventory addresses or monitoring observations.

## Authorization

| Operation | Viewer | Operator | Admin |
|---|---|---|---|
| Read workspace | Yes | Yes | Yes |
| End/Restore/Hide lifecycle | No | Yes | Yes |
| Save/import topology overrides | No | Yes | Yes |
| Import confirmed LocalStorage metadata | No | Yes | Yes |
| Change canonical Drive source | No | No | Yes |

Mutations require same-origin request context and an expected workspace revision. `409` means another client updated state; reload the returned state and retry deliberately.

## Corruption and recovery

- Invalid/corrupt JSON is reported as unavailable.
- Existing file is never silently replaced with an empty state.
- Atomic temporary-write + rename prevents partially written JSON.
- Concurrent writes are serialized.
- Restart reloads the last valid canonical file and applies the persisted Drive source only if it remains in the server allowlist.

## LocalStorage migration

Use **Import Local Lifecycle** in Topology Settings after authenticating as Operator/Admin. The server:

- previews/requests explicit confirmation;
- imports missing lifecycle entries and valid override deltas;
- preserves existing canonical entries;
- is idempotent;
- never automatically uploads every browser's LocalStorage.

LocalStorage remains suitable only for display/rotation/theme preferences after migration.

## Retention

Operational timezone is `Asia/Ho_Chi_Minh`, cutoff 05:00. Lifecycle/overrides/tombstones retain current operational day, two prior operational days, future Events and active exceptions. Drive source configuration is not Event-retained.
