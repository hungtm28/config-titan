# Nhật ký thay đổi và baseline

## Phase 6D.3c — Final Polling Policy

### Phase 6D.3d — Multi-device runtime registration

- Added private external TITAN configuration with per-device approval,
  enablement, credential references and fail-closed validation.
- Added shared HTTP semaphore and HTTP/task/process diagnostics.
- Preserved legacy TITAN 191 environment registration and polling defaults.
- Added HN/HCM fleet summaries and registration diagnostics.
- Enforced config size/public-path/secure transport safeguards.

### Phase 6D.3c.1 — Fleet capacity acceptance

- Added realistic endpoint-latency synthetic fleet benchmarks for 1/5/10/20/40
  devices, workload ratios, transitions, HCM activation and unavailable devices.
- Added coalesced-cycle/effective-interval diagnostics and independent
  multi-device TITAN transport configuration with the single-device path intact.
- Added UTF-8 BOM inventory compatibility and completed Inspector alarm,
  Vietnam timestamp and duplicate management-IP cleanup.

### Phase 6D.3c.2 — Priority scheduler optimization

- Added aging-aware P0–P4 scheduling and task-specific device staggering.
- Parallelized independent GETs within resource, Jobs and alarm capabilities
  while retaining per-device single-flight.
- Added 75-second cold/warm/metadata-refresh comparisons for concurrency
  4/8/12/16 and queue/concurrency diagnostics.
- Kept production registration and the real allowlist unchanged.

- Enforced 8-second CPU/RAM, 3-second base status/Jobs and conditional
  Input/Output/Alarms polling.
- Added idle/unknown conditional skips, immediate idle-to-active transition,
  per-device single-flight, deterministic staggering and request diagnostics.
- Added TITAN service-state response reuse and service metadata caching without
  expanding the real-device allowlist or weakening validation.
- Added 40-device synthetic scheduler volume/capacity coverage.

## Release v0.6.4 — Monitoring Engine Optimization

- Added incremental distinct-device dispatch and worker backfill.
- Added deadline fairness, fixed-rate rescheduling and bounded Identity
  bootstrap.
- Added queue, lock, HTTP and effective-interval diagnostics without changing
  polling intervals, production concurrency or approved scope.

## Release v0.6.3 — Monitoring UX Internal

- Moved Monitoring Engine diagnostics into Device Inventory with Devices,
  Monitoring Engine and Checklist Resolver tabs.
- Added operational severity styling, workload/alarm node summaries, stale
  dashed state and compact legend while keeping event allocations distinct.
- Preserved monitoring transport, scheduler, polling intervals and concurrency.

## Release v0.6.2 — Internal Monitoring

### Scripts-only hotfix — Inventory suffix hydration

- Unified PowerShell preflight and diagnostics with runtime suffix hydration.
- Added Windows-script regression coverage for missing/null/empty/whitespace
  addresses, valid suffixes, invalid suffix/subnet and explicit-address precedence.

### Control UAT hotfix — Multi-device pilot-hn compatibility

- Fixed multi-device rejection when legacy private inventory marks TITAN Live
  devices as `pilot-hn`/`pilot-hcm`.
- Added exact sanitized validation reasons for provider, family, address and
  config file failures.
- Monitoring registration errors no longer prevent unrelated application pages
  from starting; polling still remains fail-closed.

- Frozen Phase 6D.3c polling policy, priority scheduling and 6D.3d multi-device
  registration for internal standalone acceptance.
- Added explicit HTTP approval, private config isolation and bounded HTTP
  concurrency without expanding the approved real-device scope.

## Release v0.6.1 — Dual-site Inventory & Encoder Navigation

- Expands synthetic/private inventory contract to 56 physical devices: HN 28,
  HCM 28, TITAN Edge 12, TITAN Live 40, NEA-Live 4.
- Adds dual-site Event filtering, Encoder channel/output allocation metadata,
  safe management links and expanded Inventory monitoring columns.
- Preserves .191 as the sole real polling target; policy availability is
  separate from executable provider routing.

## Phase 6D.1c — Encoder Resolver & Device Navigation

- Parser nhận `Enc/Encoder <suffix>`, giữ channel/output refs và ánh xạ
  `10.xxx`→VLAN 50, `9.xxx`→VLAN 62 mà không mở rộng multicast/port.
- Resolver dùng suffix trong site/block Encoder; nhiều channel cùng physical
  encoder được aggregate thành một topology node. HCM Encoder chỉ resolve khi
  private inventory đã có entry và monitoring scope remains explicit/disabled.
- Inventory/Topology hiển thị allocated channel, output/VLAN and safe
  management links qua shared URL resolver. TITAN/NEA family defaults, explicit
  overrides, same-host validation và protocol allowlist được áp dụng.

## TITAN Live Services compatibility

- Services `ActiveOutputIndexes` supports documented 1D and nested 2D arrays;
  Jobs/Input-output no longer fail on otherwise valid API responses.
- Device-level reachability/health/workload only update from non-unknown
  capability observations, preventing resource/job observations from erasing a
  valid reachable state.
- Schema failures now expose sanitized field path/issue code, while raw
  responses remain excluded. Alarm list/count remains separate from device
  health; an empty list is not translated to healthy.
- Inventory/Topology UI formats CPU/RAM to one decimal, RAM in GiB and running
  versus total Jobs.

## TITAN Live authentication diagnostics

- Runtime environment parser preserves exact credential bytes after the first
  `=` while supporting matching single/double quote wrappers.
- Node transport uses UTF-8 Basic auth with the original username case and
  disables automatic redirect so Authorization cannot be dropped across a
  redirect.
- Repeated 401/403 puts all tasks for the TITAN provider into cooldown instead
  of repeatedly hammering the device; sanitized capability diagnostics expose
  last attempt/success/error/failure count.

## Live Polling Debug — scheduler and topology hydration

- Monitoring status now separates planned policy tasks from executable
  allowlisted/provider-supported tasks. Unsupported `pilot-*`/NEA tasks never
  enter the dispatch queue or delay TITAN Live 191 collection.
- Monitoring API/settings expose sanitized task diagnostics, next execution,
  backoff state, skipped-task counts and capability errors; real HTTP error
  codes are retained without logging credentials or response bodies.
- TITAN alarm count accepts either documented integer or a conservatively
  recognized single numeric object wrapper after `OpenedNumber`-style responses.
- Topology Workspace hydrates the authenticated Drive snapshot whenever the
  `/topology` provider mounts/refocuses, persists selected event/date as a UI
  preference, and refits React Flow on tab visibility/resize without resetting
  nodes, drafts or canonical overrides.

## Phase 6D.3b — Standalone Hotfix 3

- Sửa inventory hydration để coi `managementAddress` null, empty, whitespace
  hoặc absent là missing và hydrate từ `managementSuffix` trước schema validation.
- Bổ sung full parse/hydrate/validate pipeline tests và actual suffix-only
  TITAN 191 shape; monitoring policy/provider registration giữ nguyên guards.
- Standalone synthetic acceptance xác nhận provider count 1, engine running,
  CPU/RAM/Jobs/Alarms và hostname match sau hydration.

## Phase 6D.3b — Real Monitoring Deployment Hotfix 2

- Thay guard preparation `must be 0` bằng fail-closed mode: real polling chỉ
  start khi có owner approval, Monitoring role, đúng một allowlist device,
  concurrency 1, TLS policy 1 và credential/origin hoàn chỉnh.
- Khi real polling flag là 1 nhưng provider/config/inventory không hợp lệ,
  process không thành công với provider 0; runtime báo startup error rõ ràng.
- HTTP được hỗ trợ như protocol đã khai báo, không fallback; base URL phải là
  device origin, không chứa module path, credential, query hoặc fragment.
- Sửa bootstrap update: `update.ps1` cũ không thể tự thay thế bản thân từ release.
  Script-only ZIP + `sync-scripts.ps1` đồng bộ atomic root scripts; update sau đó
  tự sync, rollback phục hồi cả application release và script set phù hợp.

## Phase 6D.3b — Standalone Hotfix 1

- Sửa `WORKSPACE_CROSS_ORIGIN` khi browser dùng `127.0.0.1` nhưng Next standalone
  internal `request.url` mang host khác. Same-origin tiếp tục bắt buộc bằng cách
  so `Origin` với actual `Host` request; foreign origin vẫn trả 403, không tắt
  CSRF/authentication.
- Áp same-origin guard cho Drive Sync/Test và internal auth logout/login, ngoài
  Workspace/Source/Import hiện có.
- Khi startup Drive snapshot hydrate 69 Event vào Settings, client đồng thời chọn
  Event/date có trong snapshot thay vì giữ ngày mock cũ làm Event filter trả 0.
- Parser, retention và rolling policy không đổi.

## Phase 6D.3b — Standalone Release Package (Prepared)

- Next.js `output: 'standalone'` bổ sung cho packaging; Vercel build contract và protected production modules không thay đổi.
- `package.ps1` tạo `HeadendStudio-v0.6.0-win-x64.zip` gồm standalone `server.js`, runtime `node.exe` v26.14.0 win-x64, static/public assets, deployment scripts, shortcuts và runtime template.
- Deployment toolkit hỗ trợ cả prebuilt ZIP và source mode, tái sử dụng mutex/PID/junction/loopback/health-check/rollback/persistent-data protection.
- Isolated packaged-runtime acceptance PASS; package không chứa credential, private inventory, runtime.env, workbook, workspace state hoặc logs. Chưa commit/push trong phase preparation.

## Phase 6D.3b — Windows Server Deployment Preparation

- Thêm PowerShell release kit cho deploy/start/stop/update/rollback; `app` là junction tới immutable release, `data/config/logs` không nằm trong release.
- Thêm runtime environment example không chứa development credential/inventory, giữ real polling disabled, TITAN allowlist một thiết bị và TLS verification bắt buộc.
- Ghi thiết kế Windows Service độc lập RDP/login, localhost-only, một process/Monitoring Engine, và quy trình one-shot GET-only validation trên Server Control.
- Không deployment, firewall, credential copy, device call, Vercel, commit hoặc push.
- **Accepted:** lifecycle, recovery, PowerShell 5.1 and Node.js 26.14.0 validation passed. TITAN 191 live validation remains Pending.

## Phase 6D.3b — TITAN Live Single Device Connector (Implementation, live validation blocked)

- Thêm server-only TITAN Live adapter với transport Basic Auth GET-only, strict allowlist/config validation, Zod response validators và normalization tương thích Monitoring Core.
- Provider chỉ được phép dùng `hn-transcoder-191`; base URL hostname phải khớp management address từ private inventory và TLS verification không được tắt. Raw response, credential và internal URL không được trả về browser hoặc ghi log.
- Tái sử dụng scheduler/cache hiện có với concurrency 1, real polling mặc định disabled và startup initialization qua Next instrumentation. Monitoring API/UI tiếp tục là read-only cache projection.
- Inventory/Topology Inspector hiển thị observed provider, discovered version, Jobs và alarm từ capability observation riêng; không đổi 50 thiết bị còn lại. Live device validation chưa thực hiện vì local server chưa có TITAN base URL/credential configuration.
- **Implementation Accepted.** TITAN 191 live validation is Pending.

## Phase 6D.2c — Monitoring UI Integration (Accepted)

- Thêm Monitoring Client provider dùng một request 5s/single-flight, giữ last-valid state khi lỗi, timeout/unauthorized handling và cleanup khi unmount.
- `/device-inventory`, Monitoring Wall node và Inspector hiển thị Reachability/Health/Workload/Freshness/CPU/RAM/Temperature/Jobs dưới dạng Unknown/No Data khi polling disabled; không suy Checklist Job thành running Job.
- Topology Settings hiển thị engine status; monitoring state không reset React Flow layout/editor draft và không kế thừa state cho KUMO/Nimble/NEA LogicalGroup.

## Phase 6D.2b — Shared Workspace State (Accepted)

- Chuyển lifecycle/tombstone/manual override/Drive source lên canonical server JSON state ngoài repository với revision/CAS, atomic write, schema/corruption protection và serialized updates.
- Browser dùng lightweight revision refresh, conflict/error states và Operator/Admin migration từ LocalStorage; không fallback LocalStorage khi server unavailable.
- Retention theo operational day, tombstone chống reappearance, restart source recovery qua allowlist và Monitoring Core đọc canonical lifecycle để giữ event-driven eligibility đúng.

## Phase 6D.2a — Monitoring Core Framework (Accepted)

- Thêm monitoring domain đa chiều, provider contracts, policy engine 31 continuous/20 event-driven, in-memory latest-state cache và deterministic normalization.
- Thêm scheduler singleton with single-flight, bounded concurrency, timeout/cancellation, limited retry/backoff+jitter, provider throttling boundary và graceful shutdown. Real connector không được bật.
- Thêm read-only Monitoring API projection, fake provider và regression cho freshness, failure isolation, multi-event dedupe và no-fake-data semantics.

## Phase 6D.1b — Deterministic Resolver Enhancement (Accepted)

- Cross-site HCM Transcoder Backup chỉ được resolve khi suffix/address verified, branch/column là Backup và có đúng một candidate; chỉ override inherited Event Site, không override explicit Device Site conflict.
- KUMO nhận diện từ raw role/source column thành PhysicalOnly. Nimble logical source thành LogicalSignal. NEA generic thành LogicalGroup với candidate/verified physical IDs tách biệt; không sinh physical link/state.
- Resolution Summary tách physical rate, classification coverage, category, evidence và unresolved role/reason. Chuẩn bị NEA channel discovery/association interfaces; không triển khai API connector hoặc polling.

## Phase 6D.1 — Device Inventory & Resolver (Accepted)

- Thêm Device Inventory server module, local JSON loader ngoài `public`, schema validation, unique ID/address checks và HN/HCM active-scope model.
- Thêm pure resolver cho exact management IP, contextual suffix, explicit alias, ambiguous/unresolved/out-of-scope/physical-only; topology dùng inventory để gắn canonical physical identity nhưng giữ allocation gốc khi chưa resolve.
- Thêm `/device-inventory` read-only UI, search/filter/detail, synthetic mode được gắn nhãn rõ và không giả connectivity/software state.
- Chuẩn bị provider capability contracts cho TITAN Live/PILOT/NEA; TITAN Edge Direct và Grafana Temperature deferred. Không gọi API thiết bị thật.

## Phase 6C.3b — Auto Sync, Rolling Cache & HN First

- App Version nâng lên `v0.6.0`; JSON Template Standard giữ V13.
- `DriveSyncManager` chạy theo scheduler server process qua Next instrumentation, mặc định 5 phút và không phụ thuộc tab browser. Metadata được kiểm tra trước; download/parse XLSX chỉ chạy khi source version đổi. Sync dùng single-flight, timeout, exponential backoff, status Last Attempt/Success/Next Sync/Error/Stale/No Data và không lưu raw workbook.
- Snapshot rolling giữ operational day hiện tại, hai ngày vận hành trước đó và mọi Event tương lai; Event active được giữ bằng exception set. Tính operational day dùng `Asia/Ho_Chi_Minh`, cutoff cấu hình mặc định 05:00. Reconcile theo identity loại trùng Event và giữ legacy identity để lifecycle/override tiếp tục áp dụng.
- Khi restart, snapshot RAM mất và scheduler tự sync lại; Drive lỗi không snapshot hiển thị No Data. Nếu đã có last-known-good snapshot, lỗi kế tiếp hiển thị Stale và giữ Event hợp lệ trong RAM.
- Monitoring Wall, Event List, Editor Event selector và rotation chỉ hiển thị Event Site HN mặc định. Dữ liệu Event HCM vẫn được parser/source giữ lại; allocation thiết bị HCM của Event HN, gồm các backup cross-site được Checklist cấp, không bị lọc. KUMO tiếp tục chỉ là physical topology node, không phải provider monitoring.
- Giữ HttpOnly internal session và role Viewer/Operator/Admin; chỉ Admin được đổi cấu hình Drive source. Không thay đổi Configurator, Batch, Compare, Audit, template V13, Golden Master, IP Mapping, device API, Google Login hoặc production deployment.

## Release candidate v0.5.0 — Configuration Intelligence

- Chủ dự án nghiệm thu Phase 5A/5B và phê duyệt phát hành trực tiếp. App Version tăng lên v0.5.0; JSON Template Standard giữ V13.
- Batch Configuration dùng generation engine hiện có, không thay đổi template, IP Mapping, JSON output, Golden Master hoặc dependencies.
- Kết quả kiểm thử đã có: regression 91/91, template validation 9/9, typecheck, lint và build PASS. Production Deployment Ready cần được xác nhận riêng trên Vercel.

## Phase 5B — Automatic Batch Configuration (lịch sử phát triển)

- Thêm route `/batch` (Batch Configuration, đăng ký trong navigation và `moduleVisibility.batchConfiguration`): chọn Template, IP Type, IP Output (multi-select, bỏ trống = toàn bộ), Target Sites (HN + HCM mặc định / HN Only / HCM Only), Logo trong Advanced Options. Tự sinh tổ hợp, validate, hiển thị Generation Summary/Preview File List, sinh theo chunk ≤ 5 row, retry tổ hợp lỗi và tải `Template_IPType_DualSite.zip` (thư mục `HN/`, `HCM/`, `batch-summary.csv/json`). ZIP một phần phải được người dùng xác nhận tải thủ công.
- Refactor không đổi hành vi: danh sách lựa chọn và quy tắc tên file của Configurator chuyển sang `src/lib/configurator-options.ts`, dùng chung với Batch; thứ tự, giá trị và giao diện Configurator giữ nguyên, output đối chiếu từng byte.
- Thay đổi so với Phase 5A: IP Output không có trong mapping của nhóm cần dùng là Error (trước là Warning); ZIP writer cho phép một cấp thư mục; module Batch Configuration chuyển từ Coming Soon sang route hoạt động.
- Không đổi template, IP Mapping, JSON output, Golden Master, JSON Template Standard V13, dependencies hay App Version.

## Phase 5A — Batch Configuration Engine (lịch sử phát triển)

- Thêm engine nền tảng `src/lib/batch/` và Server Action `src/lib/batch-actions.ts` điều phối nhiều yêu cầu Configurator, tái sử dụng nguyên `generateJson()`; chưa có UI và chưa có route/navigation mới. App Version giữ v0.4.0, Template Standard giữ V13.
- Có pre-generation validation (Error/Warning), trạng thái Pending/Processing/Success/Failed, retry, giới hạn batch size/concurrency/output, kiểm tra toàn vẹn Job và H264/H265, cùng export download/ZIP/summary CSV-JSON không thêm dependency.
- Không đổi `src/lib/actions.ts`, Configurator UI, template, JSON output, Golden Master hay `package.json` dependencies; `test:templates` bổ sung file test batch. Chi tiết tại [BATCH_CONFIGURATION_REPORT.md](BATCH_CONFIGURATION_REPORT.md).

## Release v0.4.0 — Configuration Intelligence

- Chuẩn hóa App Version thành v0.4.0 trong `package.json`/lockfile; About và Status Bar lấy phiên bản từ cùng metadata, About hiển thị release name. JSON Template Standard vẫn là V13.
- Release gồm các thay đổi Phase 4B/4C và Workspace Simplification: Compare JSON nâng cao, Audit Profile dạng tổng hợp, cùng các module Hidden/Inactive không xóa route/source.
- Theo lựa chọn xử lý security finding, cập nhật Next.js lên bản vá 15.5.29, chạy `npm audit fix` không dùng `--force`, và khai báo `tsx` trực tiếp để scripts kiểm thử hiện có hoạt động tái lập. Audit hiện không còn advisory CRITICAL, nhưng HIGH/MODERATE còn lại được ghi nhận ở Security Assessment.
- Owner chấp thuận người có liên kết ứng dụng được sử dụng Configurator không cần đăng nhập; public template assets vì vậy vẫn có thể truy cập trực tiếp. Đây là chấp nhận phạm vi phân phối, không phải access control.
- Server Actions fetch template từ host cấu hình tin cậy, không lấy host/protocol từ request; tên file bị đối chiếu catalog và test path traversal/host spoofing.
- Production template fetch dùng `VERCEL_PROJECT_PRODUCTION_URL` thay cho deployment URL được bảo vệ, giữ nguyên Deployment Protection; preview tiếp tục dùng URL deployment hiện tại.
- Chuẩn hóa CSV cell escaping dùng chung cho Compare JSON và Audit Profile; thêm bảo vệ formula injection cho dữ liệu có prefix whitespace/control và regression coverage cho ignored rows.
- Không đổi templates, Configurator JSON output hoặc Golden Master. Production trên `config-titan.vercel.app` được xác nhận Ready tại commit `5a21d13`.

## 2026-12-04 — Tích hợp repository Production legacy

- Giữ `origin` (`hungtm28/headend-studio`) làm repository phát triển/kiểm thử; thêm mô hình `legacy` (`hungtm28/config-titan`) cho Production. Domain kiểm thử là `headend-studio.vercel.app`; domain Production là `config-titan.vercel.app`.
- Tạo backup branch `backup/main-before-headend-studio-v0.4.0-2026-12-04` tại legacy commit `6120b89`. Merge commit `5a21d13` giữ cả legacy và Headend Studio ancestry, được push lên `config-titan/main` không force-push.
- Hai conflict ở `src/app/configurator/page.tsx` và `src/app/layout.tsx` được giải quyết theo source Headend Studio v0.4.0 theo chấp thuận của chủ dự án. Tree template khớp với source release; không đổi nội dung template.
- Kiểm tra: templates:sync, typecheck, lint, regression 64/64, live-template tests 5/5 và build PASS. Test domain xác nhận Configurator tạo JSON và gọi blob download; browser harness không ghi nhận download event hoàn tất.
- **Production xác nhận:** Vercel Dashboard hiển thị Deployment Ready, production branch `main`, repository `hungtm28/config-titan`, commit `5a21d13` và domain `config-titan.vercel.app`. Smoke test trực tiếp xác nhận Dashboard v0.4.0/V13, Configurator tạo JSON, Compare File vs File và wildcard ignore qua nhiều Job/profile/array; 4 URL output được ignore trong khi 2 URL ngoài pattern vẫn là sai lệch. Ignore From Result thêm pattern `$[*].Meta.Url`, đưa ignored values lên 6 và modified xuống 0. Hidden modules không xuất hiện trong Dashboard, desktop/mobile navigation.
- Audit Profile nhận fixture tổng hợp hai Job H264/H265, trích xuất đủ 4 rows cho hai variant mỗi Job và bật Export CSV. Đây là fixture tổng hợp, không phải file cấu hình thực tế. Checklist hiện là liên kết Google Sheets trong cả hai kiểu navigation; quyền truy cập nội dung bên ngoài chưa được kiểm tra. Browser harness xác nhận Configurator gọi blob download và success toast, nhưng không bắt được sự kiện lưu file hoàn tất.
- Trang danh sách Environment Variables trong Vercel Dashboard không tải được nội dung; không đọc hoặc ghi log secret. Configurator chạy thành công trên Production là xác nhận runtime template fetch hoạt động, không thay thế việc kiểm tra toàn bộ cấu hình project.

## Phase 4C Final Workspace Simplification — App v0.3.0

- Thêm cấu hình visibility tập trung `moduleVisibility` tại `src/lib/navigation.ts`, dùng chung bởi Sidebar desktop/mobile và Dashboard.
- Đặt Template Library, Standard Profile Library và Ateme Editor thành Hidden/Inactive; không chuyển sang Coming Soon, không xóa route/source code. Các module có thể bật lại bằng cách đổi cấu hình source về `true`.
- Giữ nguyên catalog/discovery/settings/revision tracking, Profile Extraction Engine, Standard Profile Repository/IndexedDB, Smart Audit Engine, Ateme legacy logic và regression tests.
- Dashboard chỉ lấy Active Tools từ navigation registry đã lọc; số template vẫn lấy trực tiếp từ catalog.
- Không đổi template, Configurator output, dependencies, Golden Master hoặc App Version; không triển khai Phase 5, commit, push hay deploy.
- Automated validation PASS; browser acceptance BLOCKED trong môi trường hiện tại: port 3000 đã được tiến trình khác sử dụng và các trang ở port 3000/3001 trả lỗi thiếu chunk `.next`. Không dừng tiến trình không thuộc lượt này; cần chạy lại UI acceptance khi server/build environment ổn định.

## Phase 4C Revision — Simplify Audit & Optimize JSON Compare (App v0.3.0)

- Đặt Full JSON Structural làm mặc định; chuyển TITAN Job-Aware vào lựa chọn nâng cao và Legacy First Job Only vào Advanced Options.
- Cải thiện Job fallback matching bằng stable identity, verified H264/AVC và H265/HEVC codec identity cùng cấu trúc Track/Variant/Format/Muxer; bitrate/GOP không quyết định pairing, MPEG-4 không bị suy diễn thành AVC.
- Thêm Ignore Rules preset/custom exact/wildcard multi-select; path tokenizer chỉ wildcard array indices, hỗ trợ root object/array, đa cấp arrays, overlap deduplication, ignored-value review/export và Ignore From Result.
- Đơn giản hóa `/audit` thành Inspect Profiles extraction-only với shared multi-Job extractor, legacy-compatible summary columns/CSV, search/filter/sort/resize/horizontal scroll; giữ các Smart Audit engines độc lập để tái sử dụng.
- Không đổi Configurator generation/output, template JSON, IP Mapping, Golden Master, dependencies hoặc App Version; không triển khai Phase 5, commit, push hay deploy.
- Validation: template sync sạch, typecheck/lint PASS, regression 61/61, template tests 5/5, production build PASS; Golden Master không cập nhật. Browser synthetic xác nhận Audit 60 profile rows/tìm kiếm-lọc-sort-CSV, Compare default/ignore wildcard/ignored-row review/CSV-JSON, manual mapping từ 0% lên 100% coverage khi ambiguity được giải quyết, sidebar và viewport mobile không tràn ngang.

## Phase 4C — Smart Audit Profile (App v0.3.0)

> Lịch sử: mô tả dưới đây thuộc UI Smart Audit trước revision mới; Current Template/Saved Standard matching UI hiện tạm hoãn khỏi `/audit`.

- Nâng `/audit` lên Smart Audit với Inspect Profiles, Current Template mặc định từ Shared Catalog và Saved Standard cá nhân tùy chọn; không tạo API/Server Action ghi catalog hay gửi JSON ra dịch vụ ngoài.
- Tái sử dụng Profile Extraction Engine; bổ sung whitelisted identity/output metadata và Format Configuration snapshots tương thích schema cũ để lấy hết Job/Track/Variant/Format/Muxer/Mapping, không đổi Configurator generation.
- Dùng Multi-Job Matching Engine cho Job; thêm entity matching/manual mapping cho Track, Variant, Format Configuration và Muxer Profile; ambiguous/unmatched được giữ lại, coverage Job/Profile/Parameter tách riêng.
- Thêm status PASS/MISMATCH/MISSING/EXTRA/UNKNOWN/NOT APPLICABLE/UNMATCHED/AMBIGUOUS, bộ lọc nhóm kỹ thuật, expanded details, responsive/resizable table và CSV/JSON exports; không chuyển đổi đơn vị bitrate/GOP/FPS và không xuất URL/credential/DRM key.
- Synthetic tests bao phủ hierarchy, reorder/mismatch, mapping thủ công, invalid JSON/incompleteness, category filter, export/privacy; upload dùng shared bounded JSON parser. Live-template test kiểm tra động toàn bộ catalog hiện hành.
- Chi tiết triển khai, validation, browser acceptance, screenshots, giới hạn và danh sách file: [SMART_AUDIT_REPORT.md](SMART_AUDIT_REPORT.md).
- Giữ App Version v0.3.0, JSON Template V13, template bytes, Golden Master và dependencies; không commit/push/deploy.

## Phase 4B — Standard Profile Library (App v0.3.0)

- Kích hoạt route Standard Profile Library với shared Template Catalog read-only; không tạo template/catalog management API và không thay đổi nội dung template.
- Thêm Profile Extraction Engine thu thập toàn bộ Job, Video/Audio Track, Variant, muxer profile và track mapping từ root object/array. Snapshot chỉ chứa trường technical đã whitelist và giữ nguyên giá trị/đơn vị nguồn.
- Phân biệt Missing/Unknown/Not Applicable; không suy luận DRM Enabled, CPU Tuning, Progressive/Interlaced hoặc Profile Name khi cấu trúc nguồn không đủ căn cứ.
- Thêm schema versioned, strict import/export, giới hạn import, drift detection theo source filename/hash/revision và nhận diện rename qua hash duy nhất.
- Thêm personal profile CRUD, duplicate, approval label, tìm kiếm/lọc/sắp xếp, compare với source hiện tại và lưu cục bộ bằng IndexedDB. Không tạo API/cloud persistence/localStorage cho catalog.
- Thêm synthetic regression và live-template extraction coverage; giữ nguyên Configurator output, Audit behavior, Golden Master, template bytes, dependencies, App Version v0.3.0 và JSON Template V13.
- Validation/browser acceptance và danh sách file thay đổi: [STANDARD_PROFILE_LIBRARY_REPORT.md](STANDARD_PROFILE_LIBRARY_REPORT.md).
- Không commit, push hoặc deploy.

## 2026-12-04 — Phase 4A.2 Dynamic Template Catalog (App v0.3.0)

- Bổ sung `npm.cmd run templates:sync`, chạy tự động trước dev/build; phát hiện file mới, thay đổi, rename, delete và validation errors mà không ghi/sửa template.
- Giữ danh sách legacy `templates` trong `public/templates/index.json`, bổ sung metadata entries và tập riêng cho Configurator; thêm owner-managed settings và hash/revision state.
- Kích hoạt `/template-library` read-only với tìm kiếm, lọc, sắp xếp và xem chi tiết; không có API/Server Action/localStorage ghi catalog.
- Configurator, Advanced Compare và Ateme lấy lựa chọn từ cùng catalog; Configurator chỉ nhận template Enabled, hợp lệ và tương thích.
- Cập nhật [TEMPLATE_MANAGEMENT_GUIDE.md](TEMPLATE_MANAGEMENT_GUIDE.md), [AGENTS.md](../AGENTS.md) và tài liệu context/kiểm thử.
- Tách business regression dùng fixture synthetic khỏi live template/catalog validation. Template additions, overwrites, renames và deletions không tự làm thay đổi business Golden Master.
- Chủ dự án xác nhận hai thay đổi template có sẵn là chủ đích. Mismatch duy nhất của Golden Master là output case `EPL_4KA_2audio.json`; chỉ hash case đó được cập nhật, 39 case còn lại giữ nguyên. Không sửa nội dung template trong final validation.
- Final validation: regression 32/32, live template validation 3/3, Golden Master 40/40; catalog sync, typecheck, lint và build PASS. Dependencies và App Version không đổi.
- Browser acceptance: Template Library search/details và selection list ở Configurator/Compare hoạt động; không có control ghi catalog.
- Không commit, push hoặc deploy.

## Phase 4A.1 — Multi-Job JSON Comparison (App v0.3.0)

- Khắc phục root cause File vs Template trước đây chỉ so sánh item đầu root array; bổ sung strategy selector TITAN Job-Aware (mặc định), Full JSON Structural và Legacy First Job Only có cảnh báo.
- Thêm nhận diện root object/array Jobs, ghép theo định danh Name/Device.Template.Name với chuẩn hóa codec H264/AVC và H265/HEVC; index/codec đơn lẻ không dùng làm khóa ghép. Ambiguous Jobs cần mapping thủ công, unmatched vẫn xuất hiện và giữ coverage dưới 100%.
- Thêm Job overview, thống kê theo cặp, filter theo Job/codec/unmatched và Source/Reference JSON Path gốc khi index khác nhau.
- CSV/JSON export chứa tất cả rows của các cặp và trạng thái Job chưa ghép, không bị rút gọn theo filter/pagination. Ignore rules không tác động coverage.
- Regression dùng dữ liệu synthetic và kiểm tra catalog 18/18 (10 template có hai Job, 8 có một Job). Golden Master không cập nhật.
- Bảo toàn thay đổi người dùng có sẵn tại `EPL_4KA_2audio.json` và `EPL_4KB_2audio.json`; không sửa template, Configurator, Audit, IP Mapping, dependencies, App Version hoặc JSON Template V13.
- Không commit, push hoặc deploy.

## Phase 4A — Advanced JSON Compare (App v0.3.0)

- Bổ sung File vs Template, File vs File và Template vs Template; hoán đổi được hai phía Source/Reference.
- Thêm structured JSON diff với JSON Path, parameter, hai giá trị, loại khác biệt và kiểu giá trị; key order không ảnh hưởng, array order được giữ.
- Thêm exact-path ignore, summary không đếm trùng, search/filter, Table/JSON Path view, sorting, resize, pagination, copy/expand và CSV/JSON report export.
- File upload được parse/so sánh trên browser, giới hạn mỗi file 10 MiB, 200,000 values và độ sâu 128. File/template nguồn không bị sửa.
- File vs Template giữ legacy first-root-array-item behavior; `compareFiles()` Server Action cũ được giữ nguyên và tiếp tục có regression coverage.
- Không đổi Configurator, Audit, Ateme, IP Mapping, JSON Template V13, dependency hoặc App Version. Security & Access Control vẫn Deferred; không triển khai auth/template migration/dependency remediation.
- Validation sau hoàn tất được ghi tại [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md); Golden Master và catalog giữ nguyên.

## 2026-12-04 — Phase 3 UI Polish & Acceptance (App v0.3.0)

- Tinh chỉnh Sidebar theo nhóm, Dashboard registry cards, Configurator Summary/progress, Compare empty/result state và Audit table density/scroll/resize; giảm Card lồng nhau trong Ateme Editor.
- Giữ nguyên route, chức năng, Compare algorithm, Audit data extraction, Configurator business logic, JSON output và JSON Template V13.
- Browser acceptance: routes, theme/sidebar, responsive, Configurator server action, Compare synthetic/identical results, Audit synthetic filter/sort/resize, Ateme editor interaction và Checklist target.
- Integrated browser không cung cấp download event cho `blob:`/`data:` anchor; đã xác nhận export anchor được gọi, nhưng cần kiểm tra file đã lưu bằng browser thật trước release. Chi tiết ở [UI_FOUNDATION_REPORT.md](UI_FOUNDATION_REPORT.md) và [TEST_CASES.md](TEST_CASES.md).
- Validation: build/typecheck/lint đạt; regression 5/5, Golden Master 40/40, catalog 18/18. Production build chạy trên bản sao cô lập để tránh ảnh hưởng server port 3000.
- Không cập nhật dependencies, không đổi App Version v0.3.0, không commit/push/deploy.

## Phase 3 – UI Foundation (App v0.3.0)

- Thay trang gốc redirect bằng Overview Dashboard; thêm App Shell, navigation registry, Sidebar, Header, Status Bar và design tokens dùng chung.
- Bổ sung Dark/Light/System theme với lưu lựa chọn, cùng Settings và About; route nghiệp vụ cũ và checklist external link được giữ.
- Đồng bộ phần trình bày Configurator, Compare JSON, Audit Profile và Ateme Editor; không thay đổi logic nghiệp vụ hoặc cấu trúc JSON tạo ra.
- Thêm tài liệu [UI_DESIGN_SYSTEM.md](UI_DESIGN_SYSTEM.md) và [UI_FOUNDATION_REPORT.md](UI_FOUNDATION_REPORT.md).
- Không thêm dependency, không thay đổi template/mapping, không commit/push/deploy. Phase 3.1/4 chưa triển khai.
- Kiểm tra: production build, typecheck, lint, regression 5/5 (Golden Master 40/40), template catalog 18/18 và browser smoke test các route/theme/responsive.

## 2026-12-04 — Chuẩn hóa tài liệu context

- Thêm bộ tài liệu kiến trúc, chức năng, quy tắc template, roadmap và test cases.
- Chỉ thay đổi tài liệu; không sửa source nghiệp vụ, JSON template, dependency hay cấu hình runtime.
- Không thay đổi hành vi ứng dụng hoặc cấu trúc JSON output.

## 2026-12-04 — Baseline validation Phase 2

- Ghi nhận kết quả Git/toolchain, build/typecheck/lint, route, template catalog và static exposure trong [BASELINE_VALIDATION.md](BASELINE_VALIDATION.md).
- Phát hiện một template URL trả 404 do sai khác casing; chỉ ghi nhận, chưa đổi tên/sửa catalog.
- Không thay đổi code, route, template, dependencies hoặc JSON output.

## 2026-12-04 — Phase 2.1 baseline stabilization

- Ghi nhận baseline source tại commit `7747096abb1ea41ea2e23ff32ab48ada2ab7d5ec`; thêm Golden Master hash-only với fixture đã sanitize và synthetic mapping.
- Sửa build script Windows/Linux; bật lại kiểm tra type/lint trong build; sửa type definition bị thiếu, API `headers()` bất đồng bộ và `react-day-picker` Chevron API.
- Bổ sung ESLint 8.57.1 và `eslint-config-next` 15.5.9 theo phê duyệt; thêm regression script/test harness.
- Đổi casing filename template để khớp catalog, không đổi nội dung JSON template.
- Kiểm chứng build, typecheck, lint, 5 regression tests và production route/template smoke test; không commit/push/deploy.
- Security finding còn lại: `public/templates` và index tiếp tục được phục vụ không xác thực; chưa thay đổi cơ chế truy cập.

## Lịch sử trước đợt tài liệu

Lịch sử Git sẵn có ghi nhận các nhóm thay đổi (tóm tắt từ commit subject; không coi đây là mô tả đầy đủ):

- Cập nhật template EPL/4K và cấu hình profile.
- Nhiều lần sửa logic DRM và mapping IP/4K.
- Cập nhật tên/template, input và codec.
- Thêm/cập nhật liên kết checklist.

Commit nội dung gần nhất trước baseline checkpoint trong lịch sử được khảo sát có subject “Update template epl 4kb”. Các commit cũ hơn có nội dung kỹ thuật về IP/DRM; tài liệu này không sao chép chi tiết mạng từ commit hoặc template.

## Quy ước từ đây

- Version ứng dụng và version JSON template/device format phải ghi riêng.
- Mỗi entry changelog tương lai cần nêu phạm vi, tác động đến output, migration/compatibility và kiểm tra đã chạy.
- Không ghi địa chỉ mạng, credential, nội dung cấu hình nhạy cảm hoặc dữ liệu cá nhân vào changelog.

## Release v0.7.0 Hotfix 10 — Unified TITAN Device Authorization

- Keeps Device Inventory as the sole registered-device source and the private authorization JSON as the sole explicit-approval state.
- Adds Select All Eligible, Select HN, Select HCM and Clear Selection controls to the Admin authorization interface.
- Shows rollout, compatibility and authorization status together; new devices remain unapproved.
- Does not authorize, deploy or bulk-import automatically.

## Release v0.7.0 Hotfix 11 — Single Import Rollout Policy

- Removes the duplicate Admin approval UI/repository and uses Device Inventory plus `HEADEND_TITAN_IMPORT_ALLOWED_DEVICE_IDS` as the single rollout policy.
- Fails closed for missing, duplicate-invalid or unregistered scope and keeps all real-write/lab gates unchanged.
- Adds safe migration guidance for retiring prior private approval state without copying or expanding permissions.
- Adds top-level JSON/error handling so Import API exceptions return sanitized 4xx/503 responses instead of unhandled 500s.

## Release v0.7.0 — Admin TITAN Import Device Authorization

- Adds an Admin-only HN/HCM authorization interface backed by a private atomic state file.
- Newly registered devices remain unapproved until explicitly selected and saved.
- Rollout allowlist, exact software compatibility and private approval must all pass before real-lab write registration.
- Multi-selection authorizes device scope only; each Generate & Import request still targets one destination.

## Release v0.7.0 Hotfix 9 — Standard 4K Capture Mapping

- Classifies the standard 4K `225.11.9.*` capture output family and applies the existing CaptureLogo/CaptureNoLogo rules for both DRM and Non-DRM selections.
- Uses Template profile-to-output logo state for standard 4K as well as EPL profiles.
- Preserves the Hotfix 8 IPTV/4K/DRM priority and leaves mapping rule values unchanged.
- Adds a review-only inventory report covering 20 HN and 20 HCM synthetic TITAN Live identities without changing runtime authorization.

## Release v0.7.0 Hotfix 8 — Multi-device Import and 4K Non-DRM Mapping

- Expands real-lab Import rollout allowlist handling from one hardcoded registration to all explicitly approved TITAN Live inventory devices while retaining one destination per request.
- Fixes standard 4K IPTV Non-DRM outputs so recognized IPTV source families select the approved IPTV mapping instead of falling through to the DRM rule group.
- Leaves EPL, HD, Batch and Golden Master behavior regression-verified.

## Release v0.7.0 Hotfix 7 — TITAN POST Import Compatibility

- Replaces the real-lab single-Service PUT adapter with the confirmed Web Control POST `Service[]` import contract.
- Sends `new2110UIDs=1&keep2110SDPs=1` while preserving fresh Service and Template UIDs.
- Classifies POST 204/200 as pending verification, 400 as rejected and all uncertain results as manual reconciliation.
- Requires unique Job-name readback, matching UID and Template, and expected Stopped runtime state before reporting verified.
- Keeps creation disabled unless lab approval and write gates are explicitly enabled.

## Release v0.7.0 Hotfix 6 — Validation Response Compatibility

- Classifies validation responses as empty body, empty/non-empty JSON array/object, invalid JSON or unexpected type without exposing payload content.
- Keeps documented HTTP 204 as canonical success.
- Allows HTTP 200 only through an explicit exact-software-version and exact-empty-shape profile.
- Leaves Control-observed 200 responses unverified until their exact software version and body shape are authorized.

## Release v0.7.0 Hotfix 5 — Preflight Validation Diagnostics

- Adds sanitized diagnostics for TITAN validation failures, including stage, method, endpoint, status, content type, bounded body length, duration and rejection reason.
- Preserves the documented validation-only success contract at HTTP 204 with no response body.
- Surfaces 401/403, 400/404 vendor errors, timeout, network failure and undocumented status responses without accepting them as success.
- Displays actionable preflight details in the Configurator UI without exposing credentials or configuration payloads.

## Release v0.7.0 Hotfix 4 — Shared TITAN Credential Source

- Consolidates Monitoring, read-only Compare, Import validation and real-lab deployment onto the existing per-device credential references.
- Removes duplicate validation/deployment username and password environment variables.
- Retains explicit vendor role gating: a Monitoring-only account cannot perform validation or creation.
- Monitoring transport remains GET-only even when the shared vendor account has a broader role.
- Lab approval, allowlist, payload binding, collision checks and readback verification remain unchanged.

## Release v0.7.0 Hotfix 3 — Import New Job Lab Adapter

- Adds a server-only, explicit real-lab Job import adapter behind separate deployment credentials, one-device allowlist and two independent enable flags.
- Preserves prepared Service/Template UUIDs and requires approved preflight, validation, payload hash and one-time Admin approval.
- Verifies one-time readback of UID and complete Template before reporting `verified`; timeout or unknown status remains `uncertain`.
- Adds no Start, Stop, Delete, Update, retry or destructive recovery behavior.
- Real creation remains disabled in package/runtime defaults and is simulation-only unless all Control lab gates are explicitly configured.

## Release v0.7.0 Hotfix 2 — Import New Job Preparation

- Adds independent Generate & Import with fresh Service and Template UUIDs on a deep-copy import payload.
- Preserves Generate & Download and original generated JSON bytes.
- Adds explicit Control preflight for destination identity, software version, UID/name conflicts and vendor validation-only requests.
- Uses separate TITAN validation credentials with Operator, Api or Administrator role; Monitoring credentials are not reused or elevated.
- Keeps all Job creation disabled; successful preflight still produces simulation-only deployment.
- Preserves Compare, Batch, generation, templates, mapping and Monitoring behavior.

## Release v0.7.0 Hotfix 1 — Compare Filter Optimization

- Adds runtime-focused default Ignore Filters for State, Load Message, CPU Load, Thumbnail URL, Template UID and Job UID.
- Adds optional Logos, Video Input PID, Audio Input PID and Advanced Audio Configuration filters.
- Adds Reset Default while preserving custom ignore paths and existing filters.
- Excludes runtime-only paths from Extract Patch without hiding structural configuration differences.
- Preserves all Compare modes, H264/H265 matching and the v0.7.0 TITAN read-only/simulated deployment boundaries.

## Release v0.7.0 — TITAN Configuration Integration

- Preserves Headend Studio v0.6.4 functionality.
- Adds TITAN Job vs Template Compare with explicit Synthetic and Control real-read-only modes.
- Retrieves Job summaries by stable UID and complete Job configuration only on Compare request.
- Reuses private Device Inventory and approved server-side TITAN Monitoring credential registration without coupling to Monitoring scheduling.
- Adds create-only Import New Job UI, validation, authorization and audit contracts with a simulated deployment provider only.
- Enforces public-deployment offline behavior and rejects real mode on Vercel.
- Existing synthetic Inventory contains no verified TITAN `softwareVersion` values. Supported software versions remain an explicit Control environment allowlist and fail closed when empty.
- No configuration write capability or real-device connectivity is included.
