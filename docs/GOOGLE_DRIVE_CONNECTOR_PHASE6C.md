# Phase 6C.1 - Google Drive Connector Architecture

## 1. Trạng thái, baseline và phạm vi

- Baseline được nghiệm thu là commit `df0a62a376c23a0f29eed80ade2ffdd23667ff87`.
- Tag local kiểm tra điểm ổn định: `internal/topology-mvp-accepted-6b5`.
- Tag trên chỉ là checkpoint nội bộ trong repository local; không phải release và không được coi là production tag.
- Phase 6B đã hoàn thành parser XLSX local, Event Lifecycle, topology generator/editor, Auto Switch, Mapping Panel và persistence metadata tối thiểu.
- Phase 6C.1 chỉ là khảo sát và thiết kế. Không triển khai Google Drive API, OAuth, service account, cron thực tế hoặc dependency cloud mới trong phase này.
- Local XLSX Import tiếp tục là đường dự phòng, không bị xóa hay chuyển thành luồng giả.

## 2. Mục tiêu

Cho phép Live Event Topology đọc workbook XLSX riêng tư trên Google Drive mà không buộc người vận hành tải/import thủ công. Người dùng chỉ cấu hình URL/File ID của Checklist tháng, month/year và chính sách sync.

Luồng bắt buộc:

```text
Google Drive file metadata
  -> Change Detection
  -> Download XLSX (server-side, read-only)
  -> WorkbookXlsxParser hiện tại
  -> Event Reconciliation
  -> generateTopology hiện tại
  -> TopologyWorkspaceProvider
  -> Monitoring Wall
```

Connector không được:

- tạo parser XLSX thứ hai;
- thay đổi device/job mapping hoặc JSON Template Standard V13;
- đưa credential, access token hoặc workbook bytes vào frontend;
- lưu full workbook trong LocalStorage;
- public workbook, snapshot, topology nội bộ hoặc IP vận hành;
- tự chuyển sang Mock Checklist khi sync lỗi;
- triển khai Google Sheets native trong Phase 6C.2 khi nguồn đã chốt là XLSX trên Drive;
- tích hợp Device API hoặc UDP Agent.

## 3. Khảo sát hiện trạng có thể tái sử dụng

### Event Provider

`EventProvider` hiện chỉ có:

- `id`;
- `loadEvents()`;
- snapshot gồm `revision`, `loadedAt`, `events`.

`LocalXlsxEventProvider` đã gọi `WorkbookXlsxParser` và trả Event list đã chuẩn hóa. Đây là adapter tham chiếu cho Google Drive provider.

### Parser và domain

`WorkbookXlsxParser` đã hỗ trợ:

- checklist date theo worksheet;
- source worksheet/row/block;
- hidden row/hidden worksheet;
- HN/HCM/Satellite block;
- Event identity, deduplication key, broadcast instance và source fingerprint;
- management IP/device allocation và Job;
- Local XLSX Event Provider.

Google Drive provider không được sao chép các chức năng này. Provider chỉ cung cấp bytes + source metadata cho parser hiện có.

### Workspace và reconciliation boundary

`TopologyWorkspaceProvider` hiện giữ toàn bộ Event của workbook trong bộ nhớ phiên, tạo topology từ `generateTopology()`, merge lifecycle và manual override delta.

Các key LocalStorage nghiệp vụ hiện tại:

- lifecycle metadata;
- topology override delta;
- source settings;
- template cá nhân.

Phase 6C.2 phải thêm lớp source/snapshot phía backend, sau đó chỉ đưa Event đã parse và các trạng thái reconciliation cần hiển thị vào client.

## 4. So sánh phương án xác thực

### A. Google OAuth 2.0

**Ưu điểm**

- Truy cập file dưới danh tính Google của người dùng đã đăng nhập.
- Có thể hoạt động khi file chỉ chia sẻ với account đó.
- Phù hợp ứng dụng đa người dùng có màn hình đăng nhập Google thật.

**Nhược điểm**

- App chưa có Authentication/Authorization backend. Không nên thêm OAuth vào module khi chưa xác định actor, tenant và session policy.
- Refresh token là secret dài hạn, cần mã hóa, rotation, revoke và audit.
- Consent/token lifecycle có thể bị thay đổi khi account bị khóa, mật khẩu đổi, owner nghỉ việc hoặc app chưa được verified.
- Background sync 24/7 phụ thuộc quyền account và token; token không được đẩy vào browser.

**Kết luận**

Không phải lựa chọn mặc định cho Phase 6C.2. Có thể xem xét sau khi Headend Studio có hệ thống người dùng và owner yêu cầu mỗi người dùng truy cập Drive cá nhân.

### B. Google Service Account

**Ưu điểm**

- Phù hợp unattended sync, không phụ thuộc người dùng đăng nhập.
- Key dùng server-side; scope có thể giới hạn read-only.
- Có thể triển khai Vercel serverless và Windows Server agent với cùng contract.
- Có thể chia sẻ đúng một file hoặc folder Drive cho service account; không yêu cầu drive công khai.
- Giảm phụ thuộc consent/token người dùng.

**Nhược điểm**

- Service account cần được người quản trị Drive chia sẻ file/folder.
- Private key phải được lưu trong secret store; rotation là nghĩa vụ vận hành.
- Nếu Google Workspace dùng domain policy/ngăn chặn external sharing, admin phải cho phép hoặc dùng domain-wide delegation. Domain-wide delegation chỉ nên dùng khi thật sự cần và có governance riêng; không phải mặc định.
- Service account không phải tài khoản người dùng bình thường với Drive quota riêng trong một số cấu hình; phải xác minh Shared Drive và policy của tổ chức.

**Kết luận**

**Phương án khuyến nghị cho MVP connector.**

### C. Internal Google Drive Sync Agent

**Ưu điểm**

- Phù hợp máy/Windows Server có kết nối nội bộ và giờ vận hành lâu dài.
- Có thể tách download Google Drive khỏi Vercel limits và network policy.
- Dùng được nếu tổ chức không muốn service account key nằm trên Vercel.
- Có thể ghi snapshot vào storage nội bộ hoặc gửi Event snapshot đã phân loại lên backend qua authenticated channel.

**Nhược điểm**

- Phải triển khai, giám sát, update và backup agent như một dịch vụ khác.
- Cần cơ chế authentication giữa agent và Headend Studio, mTLS/token workload và replay protection.
- Có một thành phần vận hành bổ sung; không phù hợp bước triển khai đầu tiên nếu Vercel đã đáp ứng timeout/storage.

**Kết luận**

Thiết kế contract ngay nhưng triển khai sau. Đây là fallback/đường nâng cấp khi drive policy, workbook lớn hoặc yêu cầu nội bộ không phù hợp Vercel.

## 5. Phương án xác thực được đề xuất

Phase 6C.2 dùng:

- Google service account;
- Drive scope read-only duy nhất;
- file/folder XLSX được chia sẻ rõ ràng với service account;
- private key hoặc workload credential trong Vercel secret store;
- server-only module tạo access token ngắn hạn;
- không gửi token, private key hoặc file bytes xuống browser.

Nếu tổ chức vận hành Google Workspace:

1. Ưu tiên chia sẻ trực tiếp file/folder, không domain-wide delegation.
2. Chỉ cân nhắc `drivedl`/delegation khi policy yêu cầu “user identity” cụ thể; bước này cần security approval riêng.
3. Không dùng public `anyone with the link`.

## 6. Thiết kế GoogleDriveEventProvider

### Contract đề xuất

Giữ `EventProvider` làm interface cuối để không phá code hiện tại:

```ts
interface EventProviderSnapshot {
  revision: string;
  loadedAt: string;
  events: Event[];
}

interface RemoteChecklistSource {
  providerId: 'google-drive-xlsx';
  fileId: string;
  checklistMonth: number;
  checklistYear: number;
}

interface ChecklistSourceMetadata {
  fileId: string;
  sourceVersion: string;
  modifiedAt: string;
  size: number;
  mimeType: string;
  md5Checksum?: string;
}

interface ChangeCheckResult {
  changed: boolean;
  metadata: ChecklistSourceMetadata;
  reason: 'unchanged' | 'modified-time' | 'version' | 'checksum' | 'unknown';
}
```

`GoogleDriveEventProvider` đề xuất:

1. Gọi metadata `files.get`.
2. So `fileId + modifiedTime + version/md5Checksum` với source version đã lưu.
3. Nếu không đổi: không download và không parse.
4. Nếu đổi: download media bytes với giới hạn thời gian/kích thước.
5. Xác nhận MIME loại XLSX và signature ZIP/XLSX.
6. Gọi `WorkbookXlsxParser.parseBytes()` hiện tại với `selectedMonth`, `selectedYear`, `sourceId`.
7. Chạy reconciliation.
8. Commit snapshot mới chỉ sau parser + validation + reconciliation thành công.
9. Nếu lỗi: giữ last-known-good và trả trạng thái stale/error.

Không đưa bytes vào `EventProviderSnapshot`.

### Change detection

Chuẩn ưu tiên:

1. Google Drive `modifiedTime`;
2. `version` hoặc `md5Checksum` nếu có;
3. fallback kích thước + metadata server và cảnh báo giảm confidence.

Không chỉ dùng URL vì link có thể giữ nguyên sau khi file được upload/sửa.

### URL/File ID

- Frontend chỉ nhận/hiển thị URL cấu hình.
- Backend parse URL thành File ID và allowlist định dạng hợp lệ.
- Không log URL nếu nó chứa nội dung query nhạy cảm.
- Lưu file ID và source alias trong server-side configuration/snapshot.

## 7. Kiến trúc runtime đề xuất

```text
Browser / Monitoring Wall
  -> GET sync status / last Event snapshot
  -> POST Sync Now request (authorized server action/API)

Scheduled trigger / Vercel Cron
  -> /api/topology/drive-sync
  -> Auth check + distributed lock
  -> Drive metadata
  -> change detection
  -> XLSX download
  -> WorkbookXlsxParser
  -> reconciliation
  -> encrypted/policy-compliant snapshot store
  -> update sync status
```

Tầng backend tối thiểu Phase 6C.2:

- server-only Drive auth client;
- provider adapter;
- sync coordinator;
- change detector;
- reconciliation engine;
- snapshot/status repository;
- retry/backoff + lock;
- status endpoint và `Sync Now`;
- redaction-safe error mapper.

### Lưu trữ

Repository hiện chưa có database nghiệp vụ. Phase 6C.2 phải chọn một storage được phép trước khi sync nền:

- metadata/state nhỏ: database/KV có transaction;
- parsed last-known-good snapshot: encrypted managed storage/database;
- raw workbook: ưu tiên không lưu lâu. Nếu cần rollback, lưu ngắn hạn trong encrypted storage riêng với retention được duyệt;
- LocalStorage: chỉ UI preferences và lifecycle/manual delta hiện có.

Không dùng `public/`, static asset, source repository hoặc browser token storage.

## 8. Sync Settings

Các trường đề xuất:

| Trường | Phạm vi | Mô tả |
|---|---|---|
| `sourceType` | Local | `local-xlsx` hoặc `google-drive-xlsx` |
| `fileUrl` | Backend config | URL Drive do owner nhập |
| `fileId` | Backend config | File ID được parse/validated server-side |
| `checklistMonth` | Source config | Tháng parser sử dụng |
| `checklistYear` | Source config | Năm parser sử dụng |
| `syncEnabled` | Backend config | Cho phép scheduled sync |
| `syncIntervalMinutes` | Backend config | Mặc định 5; chỉ cho phép range được cấu hình |
| `operationalCutoff` | Workspace/source config | Mặc định 05:00, `Asia/Ho_Chi_Minh` |
| `lastSuccessfulSyncAt` | Status | Có snapshot được commit thành công |
| `lastAttemptAt` | Status | Lần thử gần nhất |
| `sourceVersion` | Status | Drive version/checksum đã parse |
| `connectionStatus` | Status | `connected`, `syncing`, `stale`, `error`, `disabled` |
| `syncErrorCode` | Status | Mã lỗi đã sanitize |
| `syncErrorMessage` | Status | Thông báo không chứa token/URL/bytes |
| `nextSyncAt` | Status | Chỉ server scheduler |

Sync Interval:

- mặc định 5 phút;
- giá trị dưới 1 phút không nên dùng ban đầu;
- không dùng browser timer làm SLA;
- quy trình server phải có lock/idempotency để tránh cron overlap.

## 9. Đồng bộ khi trình duyệt đóng

Browser timer hiện tại dừng khi tab đóng; không được mô tả là đồng bộ nền.

Phase 6C.2 cần một trong hai trigger:

1. **Vercel Cron** gọi protected endpoint khi project/plan cho phép tần suất cần thiết.
2. **Internal Sync Agent** chạy Windows Service/Task Scheduler và gọi provider/sync coordinator.

Nếu platform không hỗ trợ 5 phút:

- chọn interval nhỏ nhất plan cho phép;
- hoặc dùng agent nội bộ;
- không tăng tần suất bằng polling từ browser.

Cron/agent phải được authenticated và không để endpoint sync public.

## 10. Event Reconciliation

Kết quả reconcile giữa snapshot cũ và mới:

```text
added
changed
removed
hidden
reappeared
worksheetAdded
worksheetRemoved
allocationChanged
jobChanged
conflict
```

Key chính:

- match by `identityKey`, sau đó kiểm tra `broadcastInstance` và `deduplicationKey`;
- không match chỉ bằng title;
- không match HN/HCM qua nhau nếu site/block khác;
- không bao giờ gộp Event khác `checklistDate`.

### Event bị xóa/ẩn

- Gắn trạng thái source `NeedsVerification`/`Archived candidate`.
- Không xóa lifecycle override.
- Không tự set `ended`.
- Không OFF device hoặc Job.
- Monitoring Wall có thể ẩn theo nguồn mới sau khi policy được owner chốt, nhưng giữ tombstone và conflict để phục hồi nếu Event xuất hiện lại.

### Device/Job thay đổi

- Sinh topology mới từ source allocation mới.
- Reuse delta tương thích theo stable Node ID.
- Conflict khi:
  - endpoint manual biến mất;
  - node đổi thiết bị/management identity;
  - generated edge bị xóa thủ công nhưng source allocation đổi;
  - Job group thay đổi và manual relationship không còn căn cứ.
- Giữ chỉnh sửa tương thích; không âm thầm bỏ override.

### Lifecycle

- Ended/Deleted tombstone được giữ theo identity migration.
- Event được xóa khỏi checklist không tự chuyển `deleted` hoặc `ended`.
- Reappeared Event lấy lại lifecycle/manual override đã key theo identity nếu tương thích.

## 11. Reliability, retry và stale policy

### Retry

- Lỗi mạng/429/5xx: exponential backoff có jitter.
- Lỗi 401/403: không retry liên tục; đổi trạng thái `credential`/`permission` error.
- File không tồn tại hoặc sai MIME: hard error, giữ snapshot cũ.
- Parse/validation fail: không commit snapshot mới.
- Timeout: hủy job hiện tại, tránh overlap bằng lease/lock.

Backoff gợi ý:

- 10 giây;
- 30 giây;
- 2 phút;
- 10 phút;
- tối đa một chuỗi bounded mỗi cycle.

### Last-known-good

Nếu sync thất bại:

- Monitoring Wall tiếp tục hiển thị snapshot cuối thành công;
- UI hiển thị `stale`, thời điểm thành công và error code;
- không hiển thị trạng thái “success”;
- không fallback sang Mock hoặc Local workbook khác;
- nút Retry/Sync Now không xóa snapshot.

## 12. Bảo mật

### Credential

- Credential chỉ trong backend/secret store.
- Không dùng `NEXT_PUBLIC_*`.
- Không đưa key/token vào bundle, screenshot, log, docs hoặc commit.
- Log chỉ gồm correlation ID, file ID đã hash, byte count, duration, error code.

### Workbook và parsed data

- Raw workbook không vào LocalStorage, IndexedDB, `public/` hoặc repo.
- Parsed Event có thể chứa thông tin vận hành; browser chỉ nhận trường hợp cần cho phiên hiện tại.
- Tách metadata source public-safe và snapshot nội bộ.
- Retention raw bytes phải được owner xác nhận; mặc định “không lưu”.
- Mỗi endpoint server áp size/workbook/cell/time limit, không chạy macro, formula, external link hay object.

### Access control

MVP hiện chưa có auth người dùng đầy đủ. Vì vậy API sync/status phải được bảo vệ tối thiểu:

- endpoint Sync Now yêu cầu actor/session hoặc server secret nội bộ;
- cron dùng riêng một credential và scope;
- owner-only source configuration;
- Monitoring status phải cùng policy truy cập của module nội bộ;
- không dùng route public để nhận private credential.

Nếu auth/authorization chưa sẵn sàng ở Phase 6C.2, phải triển khai backend foundation và xác thực tối thiểu trước khi bật Drive connector. Không được đưa File URL vào client-only Settings rồi gọi Drive API trực tiếp.

## 13. Dependency dự kiến

Không cài dependency trong Phase 6C.1.

Đề xuất Phase 6C.2:

1. `google-auth-library`:
   - cấp JWT/OAuth server-to-server token;
   - ít API surface hơn `googleapis`;
   - gọi Drive REST bằng `fetch` hoặc client nhỏ server-only.
2. Storage/repository SDK:
   - chọn sau khi quyết định Vercel Postgres/KV/Blob hoặc database nội bộ.
   - không chọn chỉ vì connector; phải đáp ứng cả snapshot, lock và source status.
3. Scheduler:
   - ưu tiên nền tảng tích hợp/Vercel Cron, không thêm package.

Nếu chọn `googleapis` thì dễ prototyping nhưng bundle/server package lớn hơn và cần kiểm tra dependency/security trước khi thêm. Khuyến nghị `google-auth-library` + Drive REST để ranh giới rõ và dependency tối thiểu.

## 14. File dự kiến thay đổi ở Phase 6C.2

Chưa sửa các file này trong Phase 6C.1.

### Domain/ports

- `src/modules/live-event-topology/ports/checklist-source.ts`: source config, metadata, error taxonomy.
- `src/modules/live-event-topology/ports/event-provider.ts`: mở rộng contract metadata/change check theo optional capability.
- `src/modules/live-event-topology/domain/models.ts`: `SyncStatus`, reconciliation result nếu chưa đủ.

### Adapters/application

- `src/modules/live-event-topology/adapters/google-drive-xlsx/drive-client.ts`
- `src/modules/live-event-topology/adapters/google-drive-xlsx/google-drive-event-provider.ts`
- `src/modules/live-event-topology/application/change-detection.ts`
- `src/modules/live-event-topology/application/reconcile-events.ts`
- `src/modules/live-event-topology/application/sync-checklist.ts`

### Persistence/server

- `src/modules/live-event-topology/server/sync-coordinator.ts`
- `src/modules/live-event-topology/server/snapshot-repository.ts`
- `src/app/api/topology/drive-sync/route.ts`
- cấu hình scheduler/platform.

### UI

- `src/app/topology/settings/page.tsx`: Source Type, URL, month/year, interval, enabled, status, Sync Now, error/stale.
- `src/modules/live-event-topology/ui/topology-provider.tsx`: nhận snapshot từ backend, reconciliation state và stale banner; không giữ raw workbook.

### Test

- synthetic provider fixtures, không chứa Drive file thật;
- Drive metadata/change-detection/retry test;
- reconciliation test;
- no-parse-on-unchanged test;
- last-known-good test;
- stale UI test;
- manual override conflict test.

## 15. Các bước Google Cloud của người dùng

Phase 6C.1 không thực hiện các bước này.

1. Chọn Google Cloud project phục vụ Headend Studio nội bộ.
2. Bật Google Drive API.
3. Tạo service account riêng cho Checklist sync.
4. Tạo key hoặc dùng workload credential theo policy tổ chức; chỉ lưu trong secret store.
5. Chia sẻ file/folder XLSX với email service account ở quyền Viewer.
6. Xác nhận file là XLSX, không phải native Sheet hoặc shortcut không hợp lệ.
7. Cấu hình server secrets:
   - service account credential;
   - allowed file/folder policy;
   - optional encryption/DB connection.
8. Cấu hình File URL/File ID và month/year trong Settings sau khi UI backend-protected có.
9. Chạy permission test và Sync Now, không in credential.
10. Thiết lập rotation/revoke/runbook và owner dự phòng.

## 16. Chi phí dự kiến

Connector dùng Drive API read-only và một file nhỏ nên phí API Google thường không phải khoản lớn riêng. Chi phí chính là platform vận hành:

- Vercel plan và Cron frequency;
- database/KV/managed encrypted snapshot;
- outbound/serverless execution/time;
- monitoring/log retention;
- thời gian vận hành secret rotation/agent.

Mốc đánh giá chi phí:

- file một workbook/tháng, sync 5 phút, metadata call thường nhẹ;
- chỉ download/parse khi source version đổi;
- raw workbook không lưu mặc định;
- tránh gọi Drive API từ browser.

Chi phí cụ thể phụ thuộc plan Vercel, provider storage và quota hợp đồng. Phải kiểm tra bảng giá hiện tại của tài khoản tổ chức trước khi chốt Phase 6C.2; không đưa số làm cam kết trong tài liệu này.

Google Drive API quota, Workspace sharing policy và Vercel plan đều có thể thay đổi theo thời điểm/tài khoản.

## 17. Internal Sync Agent

Nếu dùng agent Windows Server:

- chạy như Windows Service;
- dùng service account credential tại Windows DPAPI/secret store, không file plain-text;
- periodic 5 phút hoặc Windows Task Scheduler;
- gọi cùng `GoogleDriveEventProvider` contract;
- có local lock và checkpoint;
- gửi parsed/sanitized snapshot lên Headend Studio backend qua authenticated HTTPS;
- không để browser gọi agent nội bộ trực tiếp;
- hỗ trợ catch-up sau restart;
- retention log và raw workbook theo policy tổ chức.

Agent không phải prerequisite của Phase 6C.2 nếu Vercel đáp ứng.

## 18. Kế hoạch Phase 6C.2

1. **Security gate**
   - Xác nhận auth/authorization cho endpoint và source settings.
   - Chọn storage/retention và secret store.
2. **Provider foundation**
   - Thêm Drive auth/client server-only.
   - Metadata, change detection, bounded XLSX download.
   - Tái sử dụng `LocalXlsxEventProvider`/`WorkbookXlsxParser`.
3. **Persistence**
   - Source settings/status.
   - Last-known-good snapshot.
   - Lock, idempotency, retry và sync history.
4. **Reconciliation**
   - Added/changed/removed/hidden worksheet/Event.
   - Device/Job diff, lifecycle migration và override conflicts.
5. **Runtime**
   - Protected Sync Now.
   - Cron hoặc Internal Agent trigger.
   - Stale banner và degraded-mode UI.
6. **Verification**
   - Synthetic fixture integration tests.
   - Private staging workbook không commit.
   - Browser test import fallback, unchanged file, updated file, Drive failure và recovery.

## 19. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Service account key bị lộ | Secret store, rotation, least privilege, log scan, không dùng `NEXT_PUBLIC` |
| Drive sharing không đúng | Sync validation, permission error rõ ràng, owner hướng dẫn |
| File URL đổi tháng | Parse server-side, validation và cập nhật File ID |
| Workbook sửa liên tục trong khi download | Metadata trước/sau, checksum/version, retry và chỉ commit complete snapshot |
| Snapshot mới parse lỗi | Giữ last-known-good, stale warning |
| Cron overlap | Distributed lock/lease, idempotency |
| Browser đóng | Server cron/agent, không browser timer |
| Reconciliation làm mất lifecycle | Match identity/legacy ID; source deletion không auto-ended |
| Manual override áp sai thiết bị | Stable Node ID + endpoint check + explicit conflict |
| Lưu dữ liệu vận hành | Không LocalStorage/raw public; encrypted managed storage với retention |
| Google/Platform quota | Backoff, interval config, change detection, monitoring |
| Auth boundary của app chưa hoàn thiện | Block Drive write/sync settings cho tới khi access control tối thiểu được duyệt |

## 20. Acceptance criteria Phase 6C.2

1. Không tạo token/credential hoặc workbook thật trong repository/frontend/log.
2. File XLSX private trên Drive được tải server-side read-only.
3. File metadata không đổi thì không download và không parse.
4. File đổi thì parser hiện tại tạo Event giống Local XLSX Import.
5. Sync có thể chạy khi không mở browser.
6. Sync failure giữ Monitoring Wall last-known-good và hiển thị stale rõ.
7. Không tự fallback Mock Checklist.
8. Link/file tháng mới được cập nhật mà không sửa source code.
9. Event Lifecycle và manual override tương thích được giữ.
10. Event mới, thay đổi, hidden/deleted, worksheet mới, Device/Job change đều xuất hiện trong reconciliation.
11. Không tạo dangling edge hoặc âm thầm bỏ override.
12. 5-minute interval là mặc định và có thể cấu hình trong giới hạn policy.
13. Local XLSX Import vẫn hoạt động như fallback.
14. V13, IP Mapping, Golden Master và topology business logic không đổi.
15. Regression, template, typecheck, lint, build và browser recovery test đều PASS.

## 21. Quyết định đề xuất cần chủ dự án phê duyệt

Trước Phase 6C.2:

- xác nhận Service Account là phương án chuẩn;
- xác nhận secret store và snapshot storage;
- xác nhận có dùng Vercel Cron hay Internal Agent;
- xác nhận retention raw workbook;
- xác nhận actor được phép sửa source settings;
- xác nhận Drive file/folder và sharing model;
- phê duyệt dependency tối thiểu `google-auth-library`.

Không triển khai thực tế cho tới khi các quyết định trên được chấp thuận.
