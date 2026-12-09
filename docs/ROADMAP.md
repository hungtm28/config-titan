# Roadmap đề xuất

Đây là đề xuất để chủ dự án xem xét, không phải kế hoạch đã duyệt. Không có tính năng nào trong danh sách tương lai được triển khai trong giai đoạn chuẩn hóa tài liệu.

## Trạng thái hiện tại

- **App Version v0.6.0:** Phase 6C.3b Auto Sync, Rolling Cache và HN First đã triển khai; JSON Template Standard vẫn V13.
- **Release candidate v0.5.0 — Configuration Intelligence:** chủ dự án nghiệm thu Phase 5A/5B và phê duyệt phát hành trực tiếp; trạng thái Production Deployment cần xác nhận trên Vercel. JSON Template Standard V13 không đổi.
- **Release v0.4.0 — Configuration Intelligence:** hoàn tất Phase 4; release scope giữ Compare mặc định Full JSON Structural, Audit extraction-only và các module Hidden/Inactive.
- **Phase 3 – UI Foundation: hoàn tất.** App Shell, sidebar/navigation registry, dashboard, Dark/Light/System, Settings/About và đồng bộ trình bày các route hiện có đã được đưa vào; App Version là v0.3.0.
- Golden Master và business logic không đổi. Module Planned vẫn là Coming Soon; Template Library, Standard Profile Library và Ateme Editor được cấu hình riêng là Hidden/Inactive, không phải Coming Soon.
- **Phase 3.1 – Security & Access Control: Deferred theo quyết định người dùng.** Giữ nguyên tài liệu khảo sát; chưa triển khai authentication/authorization, chưa di chuyển template và chưa remediation dependencies.
- **Phase 4A – Advanced JSON Compare: đã triển khai trên App v0.3.0.** Full JSON Structural hiện là mặc định; TITAN Job-Aware là lựa chọn nâng cao, Legacy First Job Only nằm trong Advanced Options. Ignore Rules hỗ trợ presets/custom wildcard array paths. Chi tiết tại [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md).
- **Phase 4A.1 – Multi-Job JSON Comparison: triển khai và browser acceptance hoàn tất tại thời điểm đó.** Khi ấy TITAN Job-Aware là mặc định. Định hướng mặc định/strategy hiện hành đã được thay đổi bởi Phase 4C Revision ở dưới.
- **Phase 4A.2 – Dynamic Template Catalog & read-only Library: hoàn tất final validation trên App v0.3.0.** Owner-managed settings, generated catalog, shared selections và trang chỉ đọc đã được kiểm tra; business regression tách khỏi live template validation, không hardcode số lượng template. Chi tiết ở [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md).
- **Phase 4B – Standard Profile Library: hoàn tất final UI acceptance trên App v0.3.0.** Đây là công cụ tùy chọn để lưu snapshot chuẩn cá nhân; không phải nguồn reference bắt buộc. Đề xuất Current Template làm reference mặc định trong tài liệu Phase 4B đã được supersede; Compare là công cụ đối chiếu hiện tại. Extraction đa Job/Track/Variant, IndexedDB, drift detection và import/export được giữ nguyên. Kết quả UI acceptance desktop/mobile được ghi tại [STANDARD_PROFILE_LIBRARY_REPORT.md](STANDARD_PROFILE_LIBRARY_REPORT.md).
- **Phase 4C – Smart Audit engines: đã xây dựng; UI đối chiếu hiện tạm hoãn.** Route `/audit` được đơn giản hóa thành Audit Profile extraction-only; Shared Profile Extraction Engine, matching, coverage và report engines vẫn được giữ độc lập. Advanced JSON Compare là công cụ chính để so sánh cấu hình.
- **Phase 4C revision – Audit simplification & Compare optimization: triển khai và automated/browser validation PASS trên App v0.3.0.** Bao gồm legacy-compatible Audit summary, Full JSON Structural default, verified codec/structure Job fallback và token-based wildcard Ignore Rules. Browser coverage dùng synthetic inputs; xem [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md) và [SMART_AUDIT_REPORT.md](SMART_AUDIT_REPORT.md).
- **Phase 4C final workspace simplification – hoàn tất trên App v0.3.0.** Template Library, Standard Profile Library và Ateme Editor là Hidden/Inactive khỏi Sidebar, Mobile Navigation và Dashboard; route, catalog/discovery, engines, repository và legacy logic vẫn được giữ. Visibility được bật lại tại `moduleVisibility` trong `src/lib/navigation.ts`.
- **Phase 5A/5B – Batch Configuration: đã triển khai và được chủ dự án nghiệm thu.** Engine ở Phase 5A; Phase 5B bổ sung giao diện `/batch` đơn giản (Template × IP Type × IP Output × Target Sites), ZIP phân thư mục theo site, retry theo tổ hợp. Không có Excel-like editor, CSV import, Add/Duplicate Row, Bulk Edit hay Channel Name. Xem [BATCH_CONFIGURATION_REPORT.md](BATCH_CONFIGURATION_REPORT.md).
- Các Phase 4 tiếp theo chưa bắt đầu. Những hạng mục bên dưới vẫn cần được duyệt trước khi triển khai.
- **Phase 6A - Live Event Topology: khảo sát và thiết kế hoàn tất dưới dạng tài liệu.** Chưa có implementation, route, parser, dependency topology, Google Drive connector hoặc monitoring thật. Xem [LIVE_EVENT_TOPOLOGY_PHASE6A.md](LIVE_EVENT_TOPOLOGY_PHASE6A.md).

## Nguyên tắc sắp xếp

- Ưu tiên bảo toàn behavior và đầu ra JSON trước mở rộng.
- Không publish topology, IP plan, VLAN, credentials hoặc cấu hình vận hành để tạo tiện ích cho AI.
- Đặt ranh giới bảo vệ dữ liệu trước khi triển khai upload/batch/library/cloud.
- Triển khai modular trong monolith trước; chỉ tách dịch vụ khi có yêu cầu vận hành rõ.

## Giai đoạn 0 — xác nhận nền tảng và contract (đề nghị ưu tiên)

- Chủ dự án duyệt tài liệu này, glossary, naming/version policy, template ownership và cách xử lý dữ liệu nhạy cảm.
- Xác định nguồn chính thức cho template V13 và mối quan hệ với metadata/API version thiết bị.
- Chốt format output, các field mà Configurator được phép đổi và các trường phải giữ nguyên (đặc biệt PID/track/output).
- Quyết định môi trường triển khai dự kiến và kỳ vọng xác thực/ủy quyền.

**Gate:** Không bắt đầu refactor Configurator cho tới khi có bộ template test đã khử nhạy cảm và acceptance criteria được duyệt.

## Giai đoạn 1 — characterization và hardening (không đổi hành vi nghiệp vụ)

- Thêm characterization tests theo [TEST_CASES.md](TEST_CASES.md) bằng fixture an toàn, xác nhận JSON tree invariants.
- Khóa template filename vào danh mục allowlist; chuyển base origin sang cấu hình server đáng tin cậy.
- Giới hạn kích thước/độ sâu JSON upload, báo lỗi rõ ràng; tránh log file content.
- Xem xét quyền truy cập/static hosting template: không để template vận hành nhạy cảm được public ngoài phạm vi dự kiến.
- Xử lý đồng bộ casing index/file bằng quy trình review riêng, kèm kiểm tra trên filesystem Linux; tránh rename trong đợt tài liệu.
- Xác định chính sách CSV formula injection trước khi thay đổi export.

**Gate:** Regression tests chứng minh mọi field ngoài danh sách cho phép giữ nguyên; security/privacy review nội bộ.

## Giai đoạn 2 — tách domain Configurator

- Tách parser/schema versioned, template catalog adapter, typed rule model và pure generation use case khỏi `actions.ts`.
- Duy trì UI, endpoint và output shape hiện có.
- Bổ sung test case rule theo nhóm, site/codec/variant, input preservation, URL duplicate handling, logo positions và invalid template.
- Không cập nhật dependencies trong cùng bước trừ khi được phê duyệt độc lập.

**Gate:** Golden/structural diff được chủ sở hữu template chấp thuận cho từng nhóm template.

## Giai đoạn 3 — hoàn thiện module read-only

- Advanced Compare Phase 4A đã triển khai structured diff, array order policy, ignore paths và report export; mở rộng thêm chỉ sau khi có acceptance criteria riêng.
- Dual Site Auditor và các module kế tiếp phải tái sử dụng Smart Audit extraction/status/coverage, không copy extractor. Audit PID và site-specific checks chỉ thêm sau khi có schema, whitelist và acceptance được phê duyệt.
- Đồng nhất import/export utilities nhưng vẫn giữ xử lý cục bộ khi phù hợp.
- `/ateme`, Template Library và Standard Profile Library hiện Hidden/Inactive theo cấu hình source; chỉ cân nhắc bật lại sau khi có nhu cầu, không xóa route hoặc logic.

## Giai đoạn 4 — thư viện chuẩn và mở rộng theo nhu cầu

Thực hiện từng module, mỗi module có owner, data classification, acceptance criteria và review riêng:

1. Dual Site Auditor; tái sử dụng Smart Audit và Standard Profile extraction/schema, hỗ trợ Current Template và Saved Standard theo cùng quy tắc nguồn tham chiếu.
2. Batch Configuration — đã triển khai và nghiệm thu ở Phase 5A/5B; v0.5.0 được duyệt phát hành. Các giới hạn Vercel và đề xuất tương lai được ghi tại [BATCH_CONFIGURATION_REPORT.md](BATCH_CONFIGURATION_REPORT.md).
3. IP & Multicast Manager — dữ liệu truy cập giới hạn, versioned, không public.
4. Debug Package Analyzer và MPEG-TS Inspector.
5. Signal Flow Mapper.
6. SOP & Checklist và Knowledge Base.

Không mặc định tất cả phải dùng chung server state hay AI. Genkit/Google GenAI chỉ xem xét nếu use case được duyệt, dữ liệu được phép xử lý và có biện pháp không gửi cấu hình nhạy cảm.

## Phase 6 - Live Event Topology (đề xuất, chưa triển khai)

### Phase 6A - Survey & Architecture

- Khảo sát repository, platform capability, Checklist source, editor tham chiếu, data model, provider boundary, override model, UI wireframe và test plan.
- Checklist yêu cầu đăng nhập nên chưa xác nhận được schema; editor cũ không có source trong workspace nên chưa có bằng chứng tái sử dụng.
- Chỉ cập nhật tài liệu. Không thay đổi dependency, template, mapping, Golden Master hoặc module hiện hữu.

### Phase 6B - Local parser foundation & topology MVP

- Nhận workbook copy/fixture đã khử nhạy cảm.
- Xác thực header/date/Event profile, canonical Device/Job glossary và event identity.
- Đã xây parser XLSX, Event Discovery, Device Mapping, `LocalXlsxEventProvider`, generator và `/topology`, `/topology/editor`, `/topology/settings`.
- Đã tích hợp `@xyflow/react`, editor mới, Simulation Mode, Monitoring Wall, LocalStorage layout/manual data và auto/critical rotation foundation.
- Import workbook thực tế đã được kiểm tra ở mức đếm: 130 Event nhận diện theo các sheet trong bản đính kèm; không giữ workbook trong repository/public.
- Chưa có Google Drive sync, API device hoặc UDP agent. Đồng bộ 05:00 hiện chỉ chạy khi tab có file đã import còn mở; background schedule server là Phase tiếp theo.

### Phase 6B.1 - Mapping & rendering correction

- Đã sửa P0 Monitoring Wall render, fit view và lifecycle khi đổi Event.
- Đã tách schema HN/HCM/Satellite theo block và sửa role mapping Main/Backup/Job.
- Đã loại bỏ mặc định Satellite-as-Site và unavailable-node generation.
- Đã thêm Checklist Mapping Panel và browser verification với workbook local.
- Chỉ chuyển phase tiếp theo sau khi lint/typecheck/regression/build và browser acceptance không còn lỗi render/mapping.

### Phase 6B.2 - Signal Source without Gateway

- Event có Gateway bắt đầu từ Gateway; Source/Input chỉ là metadata và không sinh source node.
- Event không có Gateway có thể bắt đầu từ logical IP Signal Source: IPv4, IP:Port, multicast, UDP/SRT/RTP URL và reference `9.xxx`/`10.xxx`.
- `9.xxx` gắn VLAN 62, `10.xxx` gắn VLAN 50; không bổ sung octet IP.
- IP Source không được tính là physical device và có trạng thái signal `Unknown`.

### Phase 6B.2 completion - Lifecycle & mapping density

- Monitoring Wall đã có `Đã kết thúc`, Delete, `Mở lại` trực tiếp trên Event Card.
- Ended Event nằm cuối danh sách, không tham gia Alarm/Auto Switch và hiển thị OFF theo Event.
- Delete là soft tombstone; restore trong Settings và persistence qua reload/re-import.
- TITAN transcoder được group theo physical ID; H264/H265/A/B Jobs nằm trong cùng node.
- NEA-Live được group thành một node với nhiều Channel.
- Browser acceptance dùng click thực tế cho end/reopen/delete/restore/rotation.

**Gate:** synthetic và sanitized workbook cases được duyệt; ambiguous mapping giữ warning, không suy diễn IP/link.

### Phase 6C - Topology engine & overrides

- Chốt dependency topology sau review license/security.
- Xây typed template, deterministic generator và Manual Override merge/conflict.
- Module route vẫn Hidden/Inactive và chỉ dùng local/mock input.

**Gate:** deterministic generation, dedupe, archive, conflict và reset tests đạt.

### Phase 6C.3b - Auto Sync, Rolling Cache & HN First (đã triển khai)

- Server scheduler, metadata-only poll, manual sync, single-flight, timeout/backoff, stale và rolling RAM cache.
- HN Event-first UI; Event HCM được giữ trong source snapshot và chỉ tạm ẩn; cross-site backup device allocation được bảo toàn.
- Chưa triển khai Google Login, device connector, inventory, anomaly detection hoặc lệnh thiết bị.

### Phase 6D - Monitoring Wall & Editor

### Phase 6D.3c — Final Polling Policy (Implemented)

- CPU/RAM 8s; base status/jobs 3s; conditional I/O/alarms 3s.
- Idle/unknown conditional monitoring is skipped without fabricating metrics.
- Per-device single-flight, stagger, bounded concurrency and request-level
  diagnostics are covered by a 40-device synthetic capacity test.
- Real polling allowlist remains unchanged.

- Monitor/Edit Mode, topology interactions, Inspector, Simulation Mode, Alarm Engine và Event Rotation.
- Mặc định Unknown/Not Connected; không hiển thị planning link là verified live.
- Không ping, probe UDP hoặc gọi API thiết bị thật.

**Gate:** desktop/TV browser acceptance, performance budget và accessibility review.

### Phase 6D.1c - Full Dual-site Inventory, Encoder Resolver & Device Navigation

- Device Inventory expands to 56 physical devices: HN 28/HCM 28, while TITAN
  191 remains the only approved real polling target.
- Event view supports HN/HCM/All with HN default; physical Device Site remains
  independent and cross-site allocations remain supported.
- Encoder suffix/channel/output parsing and safe device-management links are
  implemented without expanding real provider availability.

### Phase 6D.1 - Device Inventory & Resolver (Accepted)

- Shared physical device domain, 51-device synthetic validation, private local inventory loader và HN First read-only UI.
- Exact/contextual/alias resolver, cross-site shared HCM backup support và explicit unresolved/ambiguous/out-of-scope semantics.
- Provider capability preparation cho future connectors; chưa polling, API device thật hoặc normalization monitoring state.

### Phase 6D.1b - Deterministic Resolver Enhancement (Accepted)

- R1 HCM Backup cross-site, R2 KUMO PhysicalOnly, R3 Nimble LogicalSignal và R4 NEA LogicalGroup.
- Tách Resolved physical khỏi classification coverage; giữ alias owner-driven trong R5 deferred.
- Chuẩn bị NEA channel provider interface; channel discovery/association thật và polling vẫn thuộc Phase 6D.5.

### Phase 6D.2b - Shared Internal Workspace State (Accepted)

- Di chuyển canonical workspace state lên internal server để nhiều client đọc cùng snapshot nhất quán.
- Đồng bộ Event lifecycle, End/Restore/Delete và manual topology overrides giữa các client; không để local browser storage là nguồn chuẩn duy nhất.
- Persist canonical Drive source configuration theo tháng khi Admin đổi Checklist; cấu hình không chứa credential hoặc raw workbook.
- Không database. State chỉ giữ JSON metadata/config/lifecycle/overrides tối thiểu trong RAM/process storage nội bộ và duy trì retention 2 operational days theo policy Phase 6C.3b.

### Phase 6D.2a - Monitoring Core Framework (Accepted)

- Domain đa chiều, provider contracts, policy 31 continuous/20 event-driven, scheduler, latest-state cache, normalization và safe Monitoring API.
- Fake provider/test-only runtime; real TITAN/PILOT/NEA connectors, polling và Monitoring UI integration vẫn deferred.

### Phase 6D.2c - Monitoring UI Integration (Accepted)

- Shared monitoring client, Inventory/Topology/Inspector integration và read-only engine status.
- Unknown/No Data presentation với real polling disabled; protected editor draft và topology graph không reset bởi monitoring refresh.
- Real TITAN/PILOT/NEA connectors vẫn thuộc Phase tiếp theo.

### Phase 6D.3a - TITAN Live API Discovery (Accepted)

- Đã đối chiếu toàn bộ tài liệu REST API được chủ dự án cung cấp và lập capability matrix cho version, status, CPU, RAM, service/job, alarm, input/output và hardware sensor.
- `hn-transcoder-191` đã được xác nhận theo canonical inventory identity; connector còn chưa được cấu hình hoặc đăng ký runtime.
- Tất cả capability hiện là **Documented**, không phải live verified. Base path, Basic authentication group và response contract được ghi nhận; transport, unit status code, alarm severity và tương thích phiên bản thực tế còn cần Phase 6D.3b xác minh.
- Không gửi request thiết bị, không bật polling, không triển khai connector HTTP và không thay đổi Monitoring Core.
- Chi tiết tại [TITAN_LIVE_API_REFERENCE.md](TITAN_LIVE_API_REFERENCE.md) và [TITAN_LIVE_CONNECTOR_DESIGN.md](TITAN_LIVE_CONNECTOR_DESIGN.md).

### Phase 6D.3b - TITAN Live Single Device Connector (Implementation Accepted)

- Đã triển khai adapter read-only cho đúng một allowlisted device
  `hn-transcoder-191`, gồm strict local configuration, GET-only transport,
  response validators, auto version discovery và normalization vào Monitoring Core.
- Tái sử dụng scheduler/cache hiện có, startup initialization, concurrency 1,
  retry/backoff/timeout và UI observation projection.
- Live validation đang bị chặn do server local chưa có TITAN base URL và
  Basic-auth credential references. Real polling tiếp tục disabled.
- PILOT, NEA, Grafana, Google Login, control API và các TITAN device khác
  tiếp tục không nằm trong scope.

### Phase 6D.3b - Windows Server Deployment Preparation (Accepted)

- Thêm release-based PowerShell deployment kit với `deploy/start/stop/update/rollback`;
  application, persistent data, server config và logs được tách ngoài release.
- Thêm runtime environment template server-only và thiết kế Windows Service
  chạy độc lập RDP/browser, bind ban đầu `127.0.0.1:3000`.
- Live validation chỉ được chuẩn bị cho Server Control; development PC không gọi
  device, firewall không được mở, TLS verification và real-polling-disabled vẫn
  là bắt buộc.
- TITAN 191 live validation remains Pending until Control Host base URL and
  authentication are supplied by the owner.
- Standalone prebuilt release packaging is prepared: Control Host can deploy a
  ZIP without Git, VS Code, source repository, npm install or build.
- Standalone Hotfix 1 fixes `127.0.0.1` request-origin matching and startup Drive
  snapshot date hydration; Control Host live sync remains pending final UAT.
- Standalone Hotfix 2 adds an owner-approved real-monitoring mode with
  fail-closed startup preflight; .191 remains the only allowlisted target.
- Standalone Hotfix 3 fixes suffix-only inventory hydration before schema
  validation and provider hostname matching.
- Chi tiết tại [WINDOWS_SERVER_DEPLOYMENT.md](WINDOWS_SERVER_DEPLOYMENT.md).

### Phase 6E - Read-only Google source integration

- Chọn auth model, owner, storage và policy before implementation.
- Google Drive XLSX/Google Sheets adapters đọc nguồn theo cấu hình tháng, không hardcode ID.
- Bảo toàn lịch sử tháng, source revision và lỗi sync rõ ràng.

**Gate:** security/privacy/access review và credential lifecycle.

### Phase 6F - Live monitoring providers

- Chỉ triển khai sau khi có contract thiết bị, API auth, rate limit, canonical IDs và retention policy.
- Thêm `LiveDeviceApiProvider` và `FutureSignalProbeProvider`; phân biệt device/job/signal scope.

**Gate:** staging acceptance, rollback, audit và runbook.

## Sau Phase 6C.3b

Thứ tự kế tiếp dự kiến: Device Inventory 51 thiết bị, Monitoring Framework, TITAN Live Connector, PILOT Manager Connector, NEA-Live/NEA-DVR Connector, End-to-End Monitoring, Anomaly Detection, Google Login & User Management, Production Release. TITAN Edge Direct API và Grafana Temperature được deferred, không block MVP.

## Giai đoạn liên tục — quản trị chất lượng

- Thêm test tự động và CI checks; bỏ qua build errors hiện tại cần được xử lý trong thay đổi riêng có chủ đích.
- Theo dõi dependency inventory và license/security advisories mà không cập nhật tự động.
- Quản lý version template tách biệt version ứng dụng.
- Duy trì changelog và tài liệu schema/rule; mọi thay đổi mapping/template cần review kỹ thuật nghiệp vụ.

## Không nằm trong giai đoạn hiện tại

- Không triển khai Security & Access Control (đang Deferred) hoặc các module tương lai chưa được duyệt.
- Không đổi business logic, template JSON, mapping, dependency, cấu trúc JSON output.
- Không commit, push hoặc deploy.
