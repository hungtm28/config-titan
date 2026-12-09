# Phase 6A - Live Event Topology Survey & Architecture

## 1. Trạng thái và phạm vi

- Ứng dụng hiện tại là Headend Studio v0.5.0 - Configuration Intelligence; JSON Template Standard vẫn là V13.
- Phase 6A chỉ khảo sát, thiết kế kiến trúc, contract, UI/UX và kế hoạch kiểm thử.
- Chưa thêm route, dependency, source connector, parser, topology editor, API thiết bị, monitoring agent, dữ liệu giả hoặc trạng thái thiết bị giả.
- Không thay đổi Configurator, Batch, Compare, Audit, template, IP mapping, Golden Master hoặc dependency hiện có.
- Nguồn Checklist và dữ liệu vận hành không được lưu trong repository, `public/`, fixture, log, analytics hoặc tài liệu công khai.

## 2. Đánh giá Headend Studio hiện tại

### Nền tảng phù hợp

- Next.js App Router, React và TypeScript có thể chứa module mới trong monolith hiện tại bằng route và module boundary riêng.
- `AppShell`, Sidebar/Header/Status Bar, theme Dark/Light/System, token CSS, toast, dialog, sheet, table và responsive navigation có thể được tái sử dụng.
- `src/lib/navigation.ts` là nguồn duy nhất quyết định visibility. Route mới phải được thêm vào registry; không dùng localStorage để bật module.
- Domain engine thuần TypeScript là convention phù hợp với Batch, Compare và Standard Profile hiện có: UI điều phối, engine không phụ thuộc React/Next.js.
- Kiểu dữ liệu dạng union/status, parser có giới hạn và test fixture synthetic đã tồn tại trong các module đọc file.
- Build hiện chạy typecheck và lint; regression được chia theo `Business:` và `Live template:`.

### Giới hạn cần tôn trọng

- Repository chưa có database nghiệp vụ, auth, authorization, job/background worker hoặc audit log server-side.
- Không có provider monitoring thiết bị hay thư viện topology.
- Dữ liệu trong `public/` là static public asset, vì vậy không được dùng để lưu Checklist, snapshot vận hành, IP/VLAN, credential hay topology thật.
- `localStorage` không phù hợp cho source data vận hành hoặc override dùng chung; IndexedDB hiện chỉ phù hợp cho dữ liệu cá nhân và local của một browser.
- Các module hiện tại chủ yếu chạy browser-local hoặc Server Action theo request; polling đồng bộ dài, file lớn và lịch sử tháng cần một lớp persistence/access control riêng.
- Genkit/Firebase không được dùng mặc định cho dữ liệu Checklist hoặc telemetry.

## 3. Đánh giá Topology Editor cũ

Website tham chiếu được truy cập ở mức công khai nhưng chỉ hiển thị màn hình yêu cầu nhập tên. Browser không thể xác minh luồng topology bên dưới lớp này, và repository Headend Studio hiện tại không chứa source của dự án đó.

Kết luận:

- **Chưa có bằng chứng kỹ thuật** để tái sử dụng component, state model, graph logic hoặc license của editor cũ.
- Không được copy bundle đã minify từ website hoặc suy ra contract chỉ từ giao diện.
- Nếu chủ dự án cung cấp repository/source, Phase 6B trước tiên phải rà soát license, dependency, custom node/edge API, undo/redo, serialization, auto-layout và boundary dữ liệu.
- Nếu không có source, phương án ít rủi ro là dùng một thư viện topology được duyệt và xây state adapter riêng theo model của Phase 6A.

## 4. Cấu trúc Checklist thực tế

### Bằng chứng hiện có

Liên kết Checklist được cung cấp yêu cầu Google Sign-in trong môi trường khảo sát. Chưa có quyền đọc nội dung, workbook, worksheet list, merged cell, hidden row/column, date format hoặc formula. Vì vậy Phase 6A **không xác nhận được schema cột thực tế**.

### Biến thể bắt buộc phải hỗ trợ khi có workbook khảo sát

Parser không được giả định một cấu trúc cột duy nhất. Cần hỗ trợ tối thiểu:

- nhiều worksheet hoặc khu vực ngày trong cùng workbook;
- header nhiều cấp, merged cell và title row;
- ngày ở tên sheet, header vùng dữ liệu, cột riêng hoặc workbook metadata;
- sự kiện được dải theo hàng, block hoặc section;
- cột HN, HCM, Satellite/Cabin/Talk/SRT xuất hiện khác vị trí;
- giờ dạng `time`, `text`, Excel serial number hoặc khoảng thời gian;
- thiết bị/trận đấu xuống dòng, nhiều thiết bị trong một ô;
- Main/Backup biểu diễn bằng cột, prefix/suffix, màu hoặc ghi chú;
- `x`, ô trống, "TBD"/chưa phân bổ và True/False;
- sự kiện qua 00:00 và dữ liệu xuất hiện ở nhiều block chưa đủ căn cứ để gộp;
- note chuyển thiết bị giữa sự kiện hoặc điều kiện sử dụng.

### Quy trình khảo sát cần thiết

1. Nhận workbook bản copy chỉ đọc hoặc fixture đã khử nhạy cảm.
2. Liệt kê worksheet, used range, merged regions, date/time formats và header candidate.
3. Chỉ chụp schema và pattern; không ghi giá trị IP, credential, tên vận hành hoặc topology thật vào issue/docs.
4. Tạo mapping profile theo từng sheet/block, có version và confidence.
5. Mỗi parser warning phải giữ source coordinate để operator có thể kiểm tra, nhưng coordinate không lộ ngoài phạm vi nội bộ.

## 5. Nhận diện ngày và Event

### Time anchor

- Mọi ngày UI dùng múi giờ `Asia/Ho_Chi_Minh`.
- Không dùng múi giờ trình duyệt/server để sinh ngày mặc định.
- Tạo một instant có timezone rõ ràng và kiểm thử DST/locale độc lập; Việt Nam không có DST hiện tại nhưng parser phải không phụ thuộc locale.

### Discovery algorithm đề xuất

1. Enumerate worksheet và vùng dữ liệu; bỏ row/header hoàn toàn trống.
2. Tìm date anchors từ sheet name, date cell, header hoặc source profile; chỉ nhận khi confidence đủ.
3. Chấm điểm header theo từ khóa đã cấu hình và thứ tự/cấu trúc cột, không hardcode duy nhất một index.
4. Parse `startTime` và `endTime`; nếu end <= start thì xử lý là sự kiện qua 00:00 và tăng ngày kết thúc.
5. Trích xuất title/program/site/type/time và source coordinate; không dùng checkbox làm trạng thái thiết bị.
6. Dòng thiếu thời gian hoặc định danh hợp lệ được giữ dạng `NeedsReview`, không phát minh Event.
7. Tạo source fingerprint từ source ID, source month, worksheet/range, row và normalized content. Dedup theo fingerprint và một rule identity riêng; không gộp hai block chỉ vì tên hoặc giờ giống.
8. Nếu content đổi trong cùng anchor, cập nhật cùng source record và tạo conflict khi manual override liên quan.

Source record biến mất khỏi snapshot mới phải được đánh dấu `NeedsVerification` rồi `Archived`, không xóa cứng.

## 6. Đọc XLSX trên Google Drive

### Giai đoạn ưu tiên

`LocalXlsxEventProvider` phải là adapter đầu tiên để phát triển và test parser mà không cần credential cloud. `GoogleDriveXlsxEventProvider` chỉ được triển khai sau khi phương thức auth, owner và retention được duyệt.

### Hai nhóm file

- **Native Google Sheets:** Google Sheets API, đọc metadata/ranges theo `documentId`; không chuyển đổi file gốc.
- **XLSX trên Google Drive:** Google Drive API tải bytes chỉ đọc, sau đó parser XLSX chạy server-side theo giới hạn file/cell/workbook; không gửi binary qua client.

Không hardcode Drive ID. `ChecklistSource` lưu reference do owner cấu hình trong môi trường được bảo vệ; UI Settings chỉ bật sau khi auth/authorization được duyệt. File ID không phải credential nhưng vẫn là metadata vận hành và không được đưa vào docs/public.

### Gate bảo mật và vận hành

- Chọn service account, OAuth delegated account hoặc cách cung cấp token; scope tối thiểu là read-only.
- Không lưu token trong browser, source hoặc log.
- Định nghĩa owner, rotation, revoke, quota, retry, timeout và cache policy.
- Giới hạn kích thước workbook, worksheet, cell count, formula depth và thời gian xử lý.
- Parser không thực thi macro, external link, formula, script hay workbook object.
- Trả lỗi rõ cho quyền truy cập, file type, file bị xóa, rate limit và parse failure; không fallback thành workbook cũ với trạng thái "success".

## 7. Trích xuất Device và Job

Thiết kế dạng multi-stage với output giải thích được:

1. `ColumnProfile`: vị trí từng nhóm Main, Backup, Job, Decoder, Cabin/Kumo, Encoder, Transcoder, Origin, downstream.
2. `RawAllocation`: giá trị cell, line fragments, source coordinate, role hints.
3. `DeviceCandidate`: tên raw/normalized, alias, Main/Backup hint, device ID nếu có, confidence.
4. `JobCandidate`: Job Name/ID, liên hệ thiết bị và confidence.
5. `EventAllocation`: candidate đã resolve hoặc warning chưa xác định.

Quy tắc:

- tách nhiều thiết bị theo delimiter/newline có cơ sở từ profile;
- alias chỉ được khai báo trong catalog versioned, không dùng fuzzy match để tự sửa dữ liệu;
- không ghép `Device ID` và `Job ID`;
- `x`, "TBD", blank và True/False giữ semantic riêng;
- thiếu Job không phải lỗi thiết bị; gắn `MissingJob`;
- thiếu mapping tạo `Mapping Warning`, không tạo liên kết/IP suy diễn;
- Main/Backup chỉ tách khi dấu hiệu rõ; còn lại `branch: unknown`;
- strip/redact credential-like tokens trước khi dữ liệu đi vào model hiển thị hoặc log;
- giữ note/condition, nhưng sanitize nội dung theo allowlist và data class.

## 8. Automatic Topology Generator

### Luồng

```text
ChecklistSourceAdapter
  -> SourceSnapshot
  -> Event Discovery
  -> Device/Job Mapping
  -> Template Selector
  -> Topology Generator
  -> Generated Topology
  -> Manual Override Merge
  -> EventTopologyView
```

Template chỉ là định nghĩa vai trò và sequencing, không chứa dữ liệu mạng cụ thể. `TopologyTemplate` gồm:

- required/optional roles;
- cardinality;
- Main/Backup branches;
- site branches;
- edge rules theo role;
- skip conditions;
- placeholder policy;
- stable semantic ID rule.

Tên template ban đầu như SRT Contribution, Satellite Contribution, Studio Talk, HD/UHD Event, Direct Feed, Dual Site và Custom là giả thuyết cần xác minh từ Checklist thực tế. Phase 6B không hardcode selection theo từ ngữ chưa được owner duyệt; engine phải trả `UnresolvedTemplate` khi evidence không đủ.

### Phân biệt source link và verified link

Mỗi node/edge giữ:

- `origin`: `generated`, `manual`;
- `evidence`: source coordinate hoặc manual override ID;
- `connectionConfidence`: `unknown`, `inferred`, `verified`;
- `stateSource`: chưa có/live provider trong tương lai;
- `verificationState`: `unverified`/`verified`.

Không dùng màu xanh để biểu thị "good" cho topology chỉ được suy ra từ quy hoạch. Chưa có Monitoring Agent thì topology state phải là Unknown, còn warning màu nằm ở lớp mapping/configuration chứ không phải signal health.

## 9. Manual Overrides và đồng bộ

Ba lớp lưu độc lập:

- `Source Data`: snapshot source, immutable theo revision.
- `Generated Topology`: kết quả deterministically sinh từ source + template version.
- `Manual Overrides`: patch có `field path`, `baseRevision`, actor, timestamp và reason.

### Merge rule

1. So semantic node ID giữa generated cũ và generated mới.
2. Áp dụng position/layout override trước.
3. Áp dụng manual node/edge additions.
4. Đối với field do user sửa, chỉ áp dụng khi vẫn compatible và base source revision/version.
5. Nếu source mới thay field được override, tạo `MappingConflict` với current/generated/override value; không âm thầm chọn một phía.
6. Reset chỉ xóa manual override của Event được chọn, không sửa source data.
7. Source record biến mất giữ Event và override; đánh dấu archived candidate.

`position`, node metadata và edge structure phải có path riêng để tránh reset toàn Event khi chỉ một field conflict.

## 10. Thư viện topology

### Đề xuất

`@xyflow/react` là ứng cử viên phù hợp cho React 19/Next.js nếu owner phê duyệt dependency mới, vì có node/edge model, drag, selection, zoom/pan, controls, minimap, custom nodes/edges và React state integration.

### Cần kiểm tra trong Phase 6B

- license, bundle size và compatibility với Next.js 15/React 19;
- SSR boundary và client-only dynamic import;
- performance với số node/edge mục tiêu;
- keyboard access, focus và touch/TV input;
- undo/redo không thuộc core use case nên cần command history riêng;
- auto-layout cần dependency hoặc algorithm riêng, không được tự thêm gói ngoài;
- persistence phải serialization DTO của ứng dụng, không lưu implementation object của thư viện;
- dark/light token integration.

Không thêm thư viện trong Phase 6A. Cần owner chấp thuận dependency và threat/license review trước khi `npm install`.

## 11. Routes, folder structure và models

Route dự kiến:

- `/live-events`: Event Monitoring Wall.
- `/live-events/[eventId]`: deep link Event được chọn.
- `/live-events/editor/[eventId]`: Edit Mode.
- `/live-events/sources`: read-only source status; Settings source management sau auth.
- `/live-events/templates`: reusable topology templates, chỉ sau khi chốt write policy.

Giữ `/live-events` Hidden/Inactive tới khi Phase 6B có gate được duyệt. Không dùng Coming Soon làm giả trạng thái hoạt động.

```text
src/modules/live-event-topology/
  domain/
    models.ts
    status.ts
    template-rules.ts
  application/
    discover-events.ts
    map-allocations.ts
    generate-topology.ts
    merge-overrides.ts
    rotate-events.ts
    evaluate-alarms.ts
  ports/
    checklist-source.ts
    xlsx-parser.ts
    event-provider.ts
    device-state-provider.ts
    signal-state-provider.ts
  adapters/
    local-xlsx/
    google-drive-xlsx/
    google-sheets/
    mock-device/
    live-device-api/
  ui/
    monitoring-wall/
    topology/
    inspector/
    simulation/
```

Typed models tối thiểu:

- `ChecklistSource`: id, name, provider type, month, reference, sync status.
- `SourceSnapshot`: revision, loadedAt, source ID, checksums, worksheet metadata.
- `Event`: ID, date range/timezone, site/type, source fingerprint, lifecycle state.
- `EventAllocation`: raw role, device candidates, job candidates, warnings.
- `Device` và `DeviceRole`: separate physical ID, event role, site và branch.
- `Job`: ID/name riêng với device identity.
- `TopologyTemplate`: versioned role/edge rule.
- `TopologyNode` và `TopologyEdge`: semantic ID, origin/evidence/state.
- `ManualOverride`: patch, base revision, conflict state.
- `MappingConflict`: source/generated/manual values.
- `DeviceState`, `SignalState`, `Alarm`, `EventHealth`: provider-specific, timestamped state.

Không đưa bytes XLSX, credential, full raw worksheet hoặc token/IP thực vào các DTO dùng ở browser.

## 12. Wireframe UI/UX

```text
+----------------------------------------------------------------------------------+
| Header: Date | Checklist Source | Last Sync | Sync/Simulation badge | Fullscreen |
+----------------+-------------------------------------------+----------------------+
| Events          |                                           | Inspector            |
| - critical/warn |       Selected Event Topology             | - Device / Link /   |
| - filters       |       [auto-layout / zoom / fit / pan]   |   Alarm             |
| - pin/pause     |                                           | - unknown fields    |
| - auto switch   |                                           | - check guidance    |
+----------------+-------------------------------------------+----------------------+
| Alarm list and timeline                                                          |
| Critical -> Warning -> Info | shared device alarm dedupe | event/job scope          |
+----------------------------------------------------------------------------------+
```

- Monitor Mode là mặc định; Edit Mode yêu cầu action rõ và warning không điều khiển thiết bị thật.
- Sidebar và Inspector đều có collapse; topology dùng phần lớn không gian.
- Auto Switch mặc định 10 giây, custom interval, pin/pause và resume.
- Critical mới kích hoạt focus nhưng critical đã xem không được liên tục focus lại.
- Multi-view chỉ được kích hoạt sau khi đã xác minh hiệu năng và usability TV.
- Simulation Mode có badge cố định, nguồn mock riêng và có thể reset về trạng thái normal.
- Tất cả field không kết nối là `Unknown`/`Not Connected`, không dùng placeholder dạng success.

## 13. Provider và Monitoring Model

Interfaces:

- `MockEventProvider`
- `LocalXlsxEventProvider`
- `GoogleDriveXlsxEventProvider`
- `GoogleSheetEventProvider`
- `MockDeviceProvider`
- `LiveDeviceApiProvider`
- `FutureSignalProbeProvider`

Alarm/health phải tách:

- Device alarm có phạm vi physical device và dùng chung bởi nhiều Event;
- Job alarm có scope Event/Job;
- Signal alarm có scope Edge và nguồn verification riêng;
- Event health được derive từ alarm set, nhưng không làm mất các scope gốc.

Mặc định EventRotationEngine dùng snapshot state provider và không lặp cùng critical đã acknowledged. Pin chỉ tạm ngăn focus; alarm vẫn được ghi nhận.

## 14. Test cases Phase 6B

### Parser và Event Discovery

- workbook với nhiều worksheet/cấu trúc header khác nhau;
- header merged, ngày trong sheet/cell, thời gian text/serial;
- sự kiện qua 00:00, blank/title/invalid row, `x`, True/False;
- nhiều Event trong một block và cùng Event xuất hiện hai nơi;
- đổi content nhưng cùng source anchor; sync lặp không tạo trùng;
- source record biến mất được archive/needs-verification;
- formula/macro/external link bị từ chối hoặc treated as value theo policy.

### Mapping

- nhiều thiết bị trong một ô, newline, alias và Main/Backup;
- ID thiết bị trùng tên hiển thị; Job thiếu, nhiều Job hoặc Job chưa phân bổ;
- nhiều cách viết thiết bị với confidence khác nhau;
- thiếu evidence cho IP/link không được suy diễn;
- credential-like data bị redact và không xuất hiện trong log/fixture/export;
- ambiguous matching giữ warning và cho phép manual mapping.

### Topology

- template đúng/unknown cho Event type;
- multiple node cùng role, physical device dùng nhiều Event;
- required node thiếu tạo placeholder Unknown;
- deterministic generation từ cùng snapshot;
- manual position/node/edge preserved;
- source field conflict tạo conflict record;
- Reset chỉ bỏ override liên quan;
- generated/planning links không bao giờ hiển thị verified-good.

### Rotation và Alarm

- Critical đứng trước Warning;
- auto switch 10 giây, custom interval, pause/pin;
- critical mới focus Event nếu không pin/pause;
- acknowledged/repeated critical không phát lại liên tục;
- shared device alarm xuất hiện cho tất cả Event dùng thiết bị nhưng chỉ một physical alarm identity;
- job alarm không làm physical device offline;
- signal loss simulation chỉ đổi edge theo scope;
- recovery và nhiều alarm đồng thời.

## 15. Thông tin còn thiếu

### Checklist/Google Drive

1. Một workbook copy chỉ đọc hoặc fixture đã khử nhạy cảm đại diện mỗi worksheet/block.
2. Owner/API account, loại quyền Drive/Sheets, miền organization và policy chia sẻ.
3. Danh sách workbook theo tháng, cách nhận diện tháng mới và retention lịch sử.
4. Từ điển alias/device/site/event type, quy ước Main/Backup và Job.
5. Quy tắc nào cho phép tách/gộp dữ liệu xuất hiện nhiều khu vực.

### Thiết bị và giám sát

1. Contract API cho Device/Job/Signal, authentication, rate limit và trạng thái maintenance.
2. Danh sách field metric được phép hiển thị và retention.
3. Device canonical ID và cách một Event/Job tham chiếu device.
4. Policy Alarm severity, acknowledgement, dedupe và SLA timestamp.
5. Auto Switch/multi-view expectations và số Event/node đồng thời cần hỗ trợ.
6. Quyền edit/override/reset theo vai trò; hiện ứng dụng chưa có auth.

### Editor cũ và dependency

1. Source repository, license và phần code có thể tái sử dụng.
2. Phê duyệt dependency topology và XLSX parser sau security/license review.
3. Quyết định lưu layout/override/source snapshot tại server database, browser-local hay cả hai.

## 16. Roadmap Phase 6B trở đi

### Phase 6B - Parser foundation

- Owner cung cấp workbook đã khử nhạy cảm.
- Chốt schema profiles, event identity, mapping glossary và fixture.
- Implement pure XLSX parser, discovery, mapping types và `LocalXlsxEventProvider`.
- Không thêm Google connector hoặc monitoring thật.

**Gate:** parser test synthetic + sample sanitized đạt; ambiguous cases có warning, không suy diễn.

### Phase 6C - Topology foundation

- Phê duyệt dependency topology.
- Implement template contract, generator, deterministic layout DTO và override merge.
- Thêm `/live-events` Hidden/Inactive để browser acceptance nội bộ.
- Chỉ dùng mock data/Local XLSX.

**Gate:** generation/override/conflict regression và review dữ liệu riêng.

### Phase 6D - Monitoring Wall & Editor

- Implement Monitor/Edit Mode, inspector, auto rotation, alarm timeline và simulation provider.
- TV/desktop usability và keyboard test.
- Không gọi thiết bị thật.

**Gate:** UI acceptance, performance budget và simulation clearly labelled.

### Phase 6E - Google source integration

- Chốt auth, storage và access-control design.
- Implement read-only Drive/Sheets adapters, source management và sync history.
- Không expose workbook bytes/token hoặc dữ liệu vận hành.

**Gate:** security/privacy review, credential lifecycle và owner acceptance.

### Phase 6F - Live providers

- Implement `LiveDeviceApiProvider` và `FutureSignalProbeProvider` theo API contract được duyệt.
- Mapping state verified, alarm provenance và recovery.

**Gate:** staging API, rate-limit/error handling, rollback và monitoring runbook.

## 17. Giả định và rủi ro

### Giả định

- Module vận hành trên desktop/TV trước, mobile chỉ hỗ trợ navigation/inspection cơ bản.
- Mỗi người dùng không đồng thời chỉnh cùng một Event, hoặc cần optimistic concurrency khi triển khai shared persistence.
- Một physical device có thể phục vụ nhiều Event và phải có một state ID chung.
- Checklist là planning evidence, không phải nguồn chứng minh tín hiệu đang chạy.
- Source editor cũ không được coi là reusable cho tới khi có source/license.

### Rủi ro

- Không có quyền đọc Checklist nên parser có thể underestimate biến thể thực tế.
- XLSX formatting/color/merged cells có thể encode ý nghĩa không xuất hiện trong plain values.
- Nhận diện date/device/event thiếu evidence sẽ gây false positive hoặc dedup sai.
- Manual override cần shared persistence/concurrency nếu nhiều operator cùng sửa.
- Graph library và XLSX parser thêm dependency/attack surface.
- Monitoring thật tạo data class nhạy cảm và yêu cầu auth, audit, retention.
- UI wall có thể bị quá tải khi alarm thay đổi nhanh hoặc graph lớn.

## 18. Quyết định cần trước Phase 6B

1. Cung cấp quyền đọc workbook hoặc fixture sanitize.
2. Chốt storage: server database cần thiết hay browser/Local file only trong giai đoạn đầu.
3. Chốt auth/authorization model cho Settings, source sync và edit override.
4. Chọn drive authentication pattern và owner của credentials.
5. Cấp source/license của editor cũ hoặc duyệt `@xyflow/react`.
6. Duyệt spreadsheet parser dependency và scan security.
7. Cung cấp Device/Job canonical glossary và accepted mapping rules.
8. Chốt scope persistence/layout, override concurrency và multi-user behavior.
