# Chức năng hiện có

Tài liệu phân biệt tính năng có thể truy cập từ giao diện với trang/logic phụ còn trong source. “Có trong mã” không có nghĩa là đã được kiểm thử hoặc đáp ứng đầy đủ production.

## Bảng chức năng

| Chức năng | Vị trí | Mô tả |
|---|---|---|
| Overview Dashboard | `src/app/page.tsx` | Trang `/` hiển thị app metadata, catalog count, quick actions, module hiện hoạt và danh sách dự kiến; không giả lập telemetry. |
| TITAN Configurator | `src/app/configurator/`, `src/components/configurator-form.tsx`, `src/lib/actions.ts` | Chọn template/site/loại IP/output/logo/vị trí; tạo và tải JSON. UI được nhóm lại, logic generation giữ nguyên. |
| Batch Configuration Engine — Phase 5A | `src/lib/batch/`, `src/lib/batch-actions.ts` | Engine/validation/export cho nhiều row Configurator; gọi lại `generateJson()`; được giao diện Phase 5B sử dụng. Xem [BATCH_CONFIGURATION_REPORT.md](BATCH_CONFIGURATION_REPORT.md). |
| Batch Configuration — Phase 5B | `/batch`, `src/components/batch-configuration.tsx`, `src/lib/batch/`, `src/lib/configurator-options.ts` | Chọn Template, IP Type, IP Output (multi-select, mặc định toàn bộ) và Target Sites (HN + HCM / HN Only / HCM Only); tự sinh mọi tổ hợp, hiển thị Generation Summary và Preview File List, tải ZIP `HN/`, `HCM/` kèm `batch-summary.csv/json`, retry tổ hợp lỗi. Có tùy chọn Logo trong Advanced Options. |
| Advanced JSON Compare | `src/app/compare/`, `src/components/compare/`, `src/lib/comparison/` | File vs Template, File vs File và Template vs Template; structured diff, exact-path ignore, lọc/tìm kiếm, bảng/JSON Path view, CSV/JSON report export. File được xử lý trong browser. |
| TITAN Job vs Template Compare — internal read-only | `src/app/compare/page.tsx`, `src/modules/titan-configuration/` | Mode nội bộ chọn TITAN Live từ inventory, nạp Job summaries theo yêu cầu và chỉ lấy full Job configuration khi Compare. Synthetic mode phục vụ Development; real read-only yêu cầu Control authorization, approved Monitoring registration và explicit supported software versions. |
| Template Library — Hidden/Inactive | `/template-library`, `src/components/template-library-table.tsx` | Route và giao diện read-only được giữ nguyên nhưng không có entry Sidebar/Dashboard; Shared Template Catalog và dynamic discovery vẫn hoạt động. |
| Standard Profile Library — Hidden/Inactive | `/standard-profile-library`, `src/components/standard-profile-library.tsx`, `src/lib/standard-profiles/` | Route, extraction, repository và IndexedDB snapshot cá nhân được giữ nguyên nhưng module không được liệt kê trong giao diện điều hướng. |
| Audit Profile | `/audit`, `src/components/audit-profile-workspace.tsx`, `src/lib/standard-profiles/audit-display.ts` | Upload JSON, trích xuất/tổng hợp mọi profile, search, Job/codec filter, sort, resize, horizontal scroll và CSV; không đối chiếu reference trên UI. Smart Audit engines được giữ độc lập. |
| Editor cũ `/ateme` — Hidden/Inactive | `/ateme`, `src/app/ateme/` | Legacy editor, route và logic được giữ nguyên nhưng không có entry điều hướng. |
| Checklist | `src/lib/navigation.ts` | Mở spreadsheet hiện hữu trong tab mới; nội dung tạo checklist không nằm trong ứng dụng; hiện vẫn hiển thị. |
| Live Event Topology — HN First | `/topology`, `src/modules/live-event-topology/` | Monitoring Wall/Event List/Editor/rotation mặc định chỉ hiển thị Event Site HN. Device Site HCM vẫn được giữ trong topology khi Checklist phân bổ thiết bị backup cho Event HN. KUMO chỉ là topology node vật lý, không có trạng thái Connected/Normal thật. |
| Device Inventory — Phase 6D.1 | `/device-inventory`, `src/modules/device-inventory/` | Read-only physical device inventory trên internal server, schema/duplicate validation, HN First resolver và detail/search/filter. Local real inventory nằm ngoài repository/public; không có connector thực tế hoặc monitoring giả. |
| App Shell / Navigation | `src/components/app-shell.tsx`, `src/components/app-sidebar.tsx`, `src/components/app-header.tsx`, `src/lib/navigation.ts` | Sidebar theo nhóm, active route, collapse/tooltip, header theo ngữ cảnh, responsive navigation; visibility được lọc tập trung; Coming Soon chỉ dành cho planned modules. |
| Theme | `src/components/theme-provider.tsx`, `src/app/globals.css`, `/settings` | Hỗ trợ Dark/Light/System, Dark mặc định, lưu lựa chọn bằng cookie và đồng bộ System với OS. |
| Version / About | `src/lib/project-metadata.ts`, `/about`, Status Bar | App Version v0.7.0 lấy từ package metadata; release name là TITAN Configuration Integration; Template Standard V13 là metadata riêng. |
| Toast | `src/hooks/use-toast.ts`, UI toast | Thông báo thành công/lỗi; chỉ giữ tối đa một toast trong state. |
| Genkit dev entrypoint | `src/ai/` | Cấu hình plugin Google GenAI, nhưng không thấy flow/user-facing feature đang gọi. |

## Google Drive Auto Sync — Phase 6C.3b

- Scheduler chạy trong Node server process và được đăng ký qua `src/instrumentation.ts`; không cần browser mở. Mặc định kiểm tra metadata mỗi 5 phút.
- Khi metadata không đổi, provider trả snapshot last-known-good mà không download/parse workbook. Khi đổi, workbook được giới hạn kích thước, parse server-side và reconcile theo Event identity.
- Single-flight ngăn request manual và scheduled chồng lẫn nhau; timeout và backoff dần tránh lặp lỗi liên tục.
- Snapshot chỉ nằm trong RAM. UI hiển thị Last Attempt, Last Success, Next Sync, Error, Stale/No Data và số Event. Restart làm mất RAM snapshot và kích hoạt resync.
- Rolling cache dùng operational day `Asia/Ho_Chi_Minh`, cutoff 05:00; giữ ngày hiện tại, hai operational days trước và future. Event active được giữ qua retention.
- Viewer xem status; Operator sync manual; Admin đổi source configuration. Local XLSX vẫn là fallback thủ công và không được scheduler server đọc từ trình duyệt.

## Device Inventory & Resolver — Phase 6D.1

- Inventory 51 physical signal devices được mô hình hóa theo HN 28 và HCM shared 23. PILOT là provider, KUMO chỉ physical topology; không tính vào 51.
- Exact address, contextual suffix và explicit alias là các phương thức duy nhất được resolver dùng. Không fuzzy-match, không suy subnet/control IP từ multicast hoặc suffix.
- Resolver trả Resolved, Unresolved, Ambiguous, OutOfScope, PhysicalOnly. Nếu không resolve, topology giữ label/evidence allocation gốc.
- UI phân biệt Inventory Not Configured và synthetic mode. Software version/model/hostname/capability chưa xác minh là Unknown, discovery không tự thành Normal/Connected.
- HCM Gateway/NEA pair continuous, HCM Transcoder event-driven; chỉ là policy metadata, chưa triển khai polling.
- Cấu hình local và JSON shape: [DEVICE_INVENTORY_SETUP.md](DEVICE_INVENTORY_SETUP.md).

## Resolver Enhancement — Phase 6D.1b

- Cross-site Transcoder Backup resolution dùng unique HCM address/suffix và Backup source evidence; explicit contradictory Device Site không bị override.
- KUMO, Nimble và generic NEA được phân loại riêng thành PhysicalOnly, LogicalSignal và LogicalGroup; không trở thành connected/normal.
- NEA LogicalGroup giữ candidate devices và verified physical associations tách biệt, hỗ trợ Pending Discovery/Missing Channel Identity; không sinh physical NEA link khi chưa xác minh.
- Inventory Summary có Physical Resolution Rate, Classification Coverage và filter Unresolved theo role/reason.

## Monitoring Core — Phase 6D.2a

- Core models tách reachability/health/workload/freshness/capability/monitoring status; CPU/RAM/temperature/workload giữ provenance và nullable unknown.
- Policy engine sinh 31 continuous và 20 event-driven physical devices; shared Event allocation được dedupe theo physical device/provider/capability.
- Scheduler server framework hỗ trợ bounded concurrency, timeout/cancel, limited retry, backoff/jitter, single-flight và provider throttling. Chỉ fake/deterministic adapter được dùng trong phase.
- State cache giữ latest observation và failure metadata trong RAM; stale/no-data không ghi metric cũ bằng zero.
- Internal read-only API `/api/topology/monitoring`; real polling disabled, cache read không gọi thiết bị.
- Cấu hình: [MONITORING_CORE_SETUP.md](MONITORING_CORE_SETUP.md).

## Shared Workspace State — Phase 6D.2b

- Event End/Restore, Hide/Delete tombstone, manual override và canonical Drive source được lưu trên internal server JSON state, không còn phụ thuộc LocalStorage làm nguồn chuẩn.
- Workspace API dùng revision, same-origin mutation và role Viewer/Operator/Admin. Browser hiển thị sync/conflict/unavailable và refresh sau mutation/focus.
- Atomic/corrupt-safe JSON state nằm ngoài repo/public; không lưu workbook, credentials, inventory hoặc monitoring observation.
- LocalStorage migration cần xác nhận và chỉ Operator/Admin; import idempotent, không upload toàn bộ browser tự động.
- Drive sync/tombstone retention và Monitoring Core event-driven eligibility dùng cùng lifecycle canonical. Cấu hình: [SHARED_WORKSPACE_SETUP.md](SHARED_WORKSPACE_SETUP.md).
- Final polling policy dùng CPU/RAM 8s, base status/jobs 3s và conditional
  Input/Output/Alarms 3s chỉ khi Jobs xác nhận workload active. Idle/unknown
  được thể hiện là skipped/unavailable, không sinh zero alarms hoặc signal loss.
- Scheduler dùng per-device single-flight, stagger, bounded concurrency và
  diagnostics request/skip/latency/duration/schedule delay.

## Monitoring UI Integration — Phase 6D.2c

- Monitoring client dùng một refresh 5 giây, single-flight, timeout và last-valid-on-error; không trigger API thiết bị thật.
- Device Inventory hiển thị Reachability, Health, Workload, Freshness và optional CPU/RAM/Temperature/Running Jobs cùng resolver details.
- Monitoring Wall dùng stable device ID cho compact node status; Inspector hiển thị provider-independent unknown metrics, alarm/workload/last observation/freshness khi available.

## TITAN Live Single Device Provider — Phase 6D.3b

- Có read-only TITAN Live provider server-only dành riêng cho
  `hn-transcoder-191`; strict allowlist, inventory address match, Basic Auth,
  timeout, schema validation và TLS verification bắt buộc.
- Provider dùng scheduler/cache chung, hỗ trợ version, system status, CPU/RAM,
  service state/monitoring và alarms. Job configured được tách khỏi job đang chạy;
  missing/unknown không chuyển thành zero/healthy.
- Real polling mặc định disabled. Khi config chưa đủ, provider không được tạo và
  UI tiếp tục No Data/Unknown; không có request từ browser tới thiết bị.
- KUMO, Nimble, NEA LogicalGroup và unresolved allocation không nhận monitoring state qua physical ID.
- Settings hiển thị engine/policy/cache status nhưng không có control enable real polling.

## Module visibility

`src/lib/navigation.ts` chứa cấu hình `moduleVisibility`, dùng chung cho Sidebar desktop/mobile và Dashboard. Hiện `templateLibrary`, `standardProfileLibrary` và `atemeEditor` là `false` (Hidden/Inactive); `titanConfigurator`, `compareJson`, `auditProfile` và `checklist` là `true`. Chuyển giá trị về `true` trong source để đưa module trở lại menu và Dashboard; không cần khôi phục route, không cần website toggle và không dùng localStorage. Các module ẩn không bị chuyển sang Coming Soon.

## TITAN Configurator — chi tiết

### Input/UI

- Template được nạp từ shared catalog; Configurator chỉ hiển thị template Enabled, hợp lệ và tương thích generation. Form dùng React Hook Form + Zod.
- Site có hai lựa chọn; loại IP phân biệt `DRM` và `NonDRM`, và thay đổi loại sẽ reset lựa chọn output.
- Danh sách IP output được hardcode trong client theo loại IP.
- Logo chọn một trong các tên file cấu hình có sẵn; vị trí gồm top/bottom và trái/phải cùng vị trí EPL.
- Progress indicator là mô phỏng tiến độ tăng dần tới 90% trong lúc chờ server action; sau khi hoàn tất hiển thị 100%.
- Nút bị vô hiệu hóa trong lúc tạo; tải xuống dùng Blob/object URL; kết quả báo toast.

### Xử lý/đầu ra

- `generateJson()` nạp template, xác định merged template qua tên, duyệt từng entry trong JSON array và giữ nguyên các field khác nếu không khớp logic sửa đổi.
- Tên job/template được dựng từ site, tên template, output và codec tìm thấy trong tên entry; tên file tải xuống được dựng riêng trong client.
- Duyệt đệ quy các thuộc tính `Url`; input URL trong `Input[].IPInputList` bị loại khỏi xử lý theo tập địa chỉ đã thu thập.
- Chọn rule từ danh mục mapping theo URL/port, loại rule cụ thể, site, codec và biến thể. Có cơ chế site thay thế khi phát hiện URL đầu ra lặp.
- Khi `DRM`, ánh xạ output capture đến variant thông qua muxer profile và kiểm tra logo enable để chọn rule capture tương ứng; fallback khi không tìm được variant là rule không logo.
- Với logo enable, cập nhật tên file và nếu có position thì đặt tọa độ. Logo có tên chứa một số marker nội bộ được giữ nguyên thay vì bị thay thế.
- Chỉ `Interface` được gán lại khi rule trả về VLAN/interface có giá trị. Cấu trúc JSON được serialize có indent 2.

### Giới hạn được xác nhận từ code

- Xác thực form kiểm tra chuỗi không rỗng, không xác minh rằng giá trị thuộc danh sách cho phép ở server.
- Một số field dùng `any` và duyệt theo cấu trúc dự kiến; template thiếu field thường bỏ qua hơn là báo lỗi có cấu trúc.
- `seenUrls` được khởi tạo ngoài vòng lặp các entry cấp cao nhất, nên trạng thái trùng URL có thể liên quan giữa các job cùng file.
- Tên file tải và `Name` trong JSON không nhất thiết chứa cùng hậu tố codec.
- Không có PID generation/update; không có kiểm tra schema thiết bị trước khi download.

## Template Library — chi tiết

- Catalog được tạo bởi `npm.cmd run templates:sync`, đồng bộ tự động trước development và production build.
- Nguồn cấu hình thủ công là `config/template-catalog.settings.json`; scan state/hash/revision ở `config/template-catalog.state.json`; `public/templates/index.json` là generated runtime index.
- Index duy trì `templates: string[]`; `entries` chứa cả template Disabled/Invalid cho Library; `configuratorTemplates` giới hạn selection của Configurator.
- Phát hiện JSON mới, thay đổi nội dung, rename, delete, invalid JSON và shape không hỗ trợ. Template JSON chỉ được đọc, không bị sửa bởi sync.
- Trang `/template-library` hiển thị filename, display name/status/order, size, SHA-256, Job count, codec, validation và revision. Search/filter/sort/details chỉ hoạt động trong UI; không ghi localStorage/API/source.
- Template mới mặc định Disabled; chủ dự án thay đổi Enabled, Display Name, Display Order hoặc auto-enable bằng source settings.

## Standard Profile Library — Phase 4B

- Snapshot trong thư viện là tùy chọn và mang tính cá nhân. UI so sánh với Current Template/Saved Standard hiện tạm hoãn; Advanced JSON Compare là công cụ chính để đối chiếu cấu hình.
- Route `/standard-profile-library` lấy template selection từ shared catalog; chỉ template hợp lệ và Enabled được chọn để extraction. Không có catalog riêng, upload source template, API/Server Action ghi catalog, hoặc thao tác website sửa template.
- Extraction duyệt toàn bộ Job trong root array hoặc root object; trong mỗi Job duyệt mọi Video Track, Audio Track, video/audio Variant, muxer format/profile và mappings. Quan hệ track/variant giữ nguyên; không gộp profile theo codec/resolution.
- Snapshot gồm Standard ID/Name, Service Type, Description, Standard Version, Template Source filename/hash/revision, Job list, Profile list, approval status và timestamps. Service Type/metadata có thể sửa bởi người dùng cá nhân.
- Trường đọc từ JSON được whitelist: codec, bitrate source values (không đổi đơn vị), rate control fields, frame type, GOP size, frame-rate fields, resolution/width/height, B-frame configuration, video quality, audio codec/bitrate/language/PID, logo enabled, output type và mappings.
- Missing, Unknown và Not Applicable được phân biệt. Codec-specific audio bitrate branches không áp dụng được đánh dấu Not Applicable. Không map `Encoding.FieldOrder` thành Progressive/Interlaced; DRM Enabled và CPU Tuning hiện Unknown/Missing; muxer Profile Name là Missing khi nguồn không có trường đó. Không sao chép Input, Outputs, State, UID, credentials, DRM key hoặc URL cấu hình.
- Personal sets lưu bằng IndexedDB trên browser hiện tại. Có tạo từ template, sửa metadata, duplicate, xóa, đánh dấu Draft/Personal Approved, import/export JSON, search/filter/sort/detail. Bảng có sticky header, horizontal scrolling và resize cột.
- Drift nhận diện Current, Source Updated, Source Renamed (hash duy nhất), Source Missing, Source Match Ambiguous và Source Unavailable. So sánh với source hiện tại chỉ đọc, không ghi đè snapshot đã lưu; “Approved” là nhãn cá nhân của browser, không phải phê duyệt chính thức.
- Import giới hạn 5 MiB và validation strict theo schema snapshot; không lưu raw template. User có thể export JSON để chuyển dữ liệu cá nhân giữa browser.
- Standard Profile extraction là engine dùng chung cho Standard Profile Library và Audit Profile; projection Audit tương thích cột cũ nằm riêng trong `audit-display.ts`. Không sửa Configurator generation/output, Compare, catalog settings/index hay template bytes.

## Advanced JSON Compare — chi tiết

- Ba mode: File vs Template, File vs File, Template vs Template. Hai panel Source/Reference có thể hoán đổi.
- File đọc, parse và diff ở browser; không gửi nội dung upload tới Server Action hoặc dịch vụ AI. Template selection dùng shared catalog các file Enabled và hợp lệ.
- Có ba strategy, độc lập với input mode: **Full JSON Structural** mặc định, **TITAN Job-Aware** nâng cao, và **Legacy First Job Only** trong Advanced Options.
- Full Structural so sánh toàn bộ root array/object và giữ thứ tự array. Job-Aware dùng identity ổn định/đã chuẩn hóa trước, sau đó verified codec cùng cấu trúc Track/Variant/Format/Muxer; khi thiếu codec/name, cần cấu trúc kỹ thuật có ý nghĩa và candidate duy nhất. Bitrate/GOP không dùng làm điều kiện ghép. H264/AVC và H265/HEVC là alias đã xác minh; MPEG-4 không bị coi là AVC. Candidate không duy nhất giữ Ambiguous/Unmatched và hỗ trợ manual mapping.
- Job overview nêu tổng Source/Reference Jobs, paired, unmatched, ambiguous và coverage. Mỗi pair có số thứ tự Source/Reference, thống kê Matched/Modified/Added/Removed/Type Changed; mapping thủ công dùng số thứ tự hiển thị. Filter gồm từng Job, AVC/H264, HEVC/H265 và unmatched.
- Job-aware rows và export giữ riêng Source JSON Path và Reference JSON Path để biểu diễn root index khác nhau. CSV/JSON export không bị giới hạn bởi filter/search/pagination; báo cáo có toàn bộ rows của các cặp và trạng thái unmatched/ambiguous.
- Object key order không ảnh hưởng kết quả; array được so theo index và giữ nguyên thứ tự. Path dùng dạng JSONPath bắt đầu bằng `$`, hỗ trợ key cần bracket notation.
- Mỗi đơn vị so sánh được phân loại duy nhất thành Matched, Modified, Added, Removed hoặc Type Changed. Leaf values được so riêng; composite được thêm/xóa/đổi kiểu xuất hiện thành một row tại path của composite; empty container là một row.
- Ignore Rules là multi-select các preset Identity/Input/Output cùng custom exact/wildcard paths. Path được tokenize an toàn; `[*]` chỉ khớp array index. Root array preset có fallback tương đương cho root object. Overlap được de-duplicate; ignored values có thể xem lại và export. Ignore lọc diff sau matching nên không đổi Job coverage.
- Hỗ trợ Differences Only/All Parameters, table/JSON Path view, sort, filter theo type, global search, resize cột, sticky header, pagination 100 row/page, copy path/value và expand/collapse object/array.
- CSV và JSON report chứa toàn bộ kết quả; metadata ghi input mode/strategy/label/ignore/filter/coverage và trạng thái Job. JSON report giữ summary toàn tập.
- Mỗi file tối đa 10 MiB, tối đa 200,000 JSON values và nesting depth tối đa 128. JSON sai, quá lớn, quá sâu hoặc quá nhiều node báo lỗi rõ ràng.
- File rỗng/hợp lệ `null`, `false`, `0` và empty string được phân biệt với missing value. Kết quả không khác biệt có empty state riêng.

Server Action `src/lib/compare-actions.ts` vẫn được giữ nguyên cho compatibility; giao diện Advanced Compare mới dùng diff engine thuần TypeScript tại client.

## Audit Profile — extraction only (Phase 4C revision)

- Giữ route `/audit`; chỉ có upload JSON thực tế, trích xuất thông số và bảng tổng hợp profile/variant. Không có Current Template/Saved Standard selector, matching, manual mapping, coverage hay PASS/MISMATCH UI.
- Shared extractor đọc root object/array, mọi Job, Video/Audio Track, Variant, Format Configuration, Muxer Profile và toàn bộ track mappings; không dừng ở index 0. Root codec values giữ nguyên, không suy diễn MPEG-4 thành AVC.
- Bảng giữ các cột Audit legacy (Profile, Job, Codec, Bitrate, Resolution, FPS, GOP, Frame Type, Quality, Logo, Output); bổ sung thông tin Audio/Track/Format/Muxer tương ứng với nguồn. Mỗi hàng là một profile/variant summary, không phải một parameter.
- Hỗ trợ search, Job/Codec filter, sort, resizable columns, sticky header, horizontal scroll và CSV. Giữ được khả năng inspect nhiều Job trong một file. Không có bằng chứng Audit cũ hỗ trợ multi-file batch, nên UI hiện xử lý một file mỗi lần.
- Thông số whitelist gồm video codec/resolution/width/height/bitrate/rate-control/frame rate/GOP/frame type/B-frame/quality/logo; audio track/codec/bitrate/language/PID; output type, format, muxer, mappings và các trường đã xác minh. Raw value/unit được giữ.
- CPU tuning, DRM enabled hoặc progressive/interlaced chỉ hiện khi extractor có căn cứ; không tự suy diễn. Để giữ cột Output hữu ích như Audit cũ, summary tại browser/CSV có thể hiển thị URL và Interface trong nhánh Outputs; không đưa Input, credentials, UID, State hay DRM key vào bảng/export. Người dùng cần kiểm tra CSV trước khi chia sẻ.
- File upload, extraction và CSV export chạy trong browser; parser dùng giới hạn 10 MiB, 200.000 JSON values, depth 128. Không tự sửa JSON, không ghi snapshot và không gửi file ra dịch vụ ngoài.
- Smart Audit matching, coverage, category rules, Saved Standard adapter và CSV/JSON report engines vẫn được giữ để tái sử dụng trong tương lai; giao diện đối chiếu Current Template/Saved Standard tạm hoãn. Standard Profile Library vẫn hoạt động độc lập.

## Smart Audit Profile — Phase 4C historical scope (UI superseded)

Các chức năng giao diện và chế độ đối chiếu liệt kê dưới đây thuộc triển khai Smart Audit trước revision mới; chúng không còn được expose qua `/audit`. Engine vẫn được giữ để tái sử dụng.

- Giữ route `/audit` và mở rộng Audit cũ; extractor chung từ `src/lib/standard-profiles/` đọc root object/array, mọi Job, Video/Audio Track, Variant, Format Configuration, Muxer Profile và toàn bộ track mappings.
- Ba mode: Inspect Profiles (không cần reference), Audit against Current Template (mặc định; chọn template hợp lệ/Enabled từ shared catalog), Audit against Saved Standard (snapshot IndexedDB tùy chọn; hiển thị source drift). Không có cơ chế ghi catalog hay sửa template.
- Ghép Job qua Multi-Job Matching Engine; Track/Variant/Format/Muxer ghép theo identity kỹ thuật duy nhất. Index chỉ là địa chỉ nội bộ/mapping source, không phải khóa ghép; resolution đơn lẻ không dùng làm identity. Có manual mapping cho Job, Track, Variant, Format Configuration và Muxer Profile; Track Mapping đối chiếu theo quan hệ tới các entity đã ghép.
- Kết quả phân biệt PASS, MISMATCH, MISSING, EXTRA, UNKNOWN, NOT APPLICABLE, UNMATCHED và AMBIGUOUS. Job/Profile/Parameter Coverage độc lập; không có kết quả PASS tổng thể nếu scope còn incomplete.
- Nhóm kiểm tra: Video, Audio, Output/Muxer và Other. Không đánh giá Job Name như thông số encoding; không coi site IP/URL/VLAN khác nhau là mismatch. Không tự chuyển đơn vị bitrate/GOP/FPS hoặc tạo tolerance.
- Bảng hiển thị Job và Reference Job, Track, Variant, Profile, Parameter, Expected/Actual, Status; giữ các cột tương thích Audit cũ. Hỗ trợ search, filter, sort, mismatch-only/full results, expandable source-path details, sticky header, resize, horizontal scroll và pagination.
- Export gồm Full Profile CSV, Legacy-Compatible CSV, Audit Report CSV, Mismatch CSV và Audit Report JSON. Dữ liệu kỹ thuật được whitelist; không trích Input, Output URL, State, UID, credentials hay DRM key. Legacy `Output` cột chỉ hiển thị Output Type; bitrate giữ nguyên giá trị/đơn vị nguồn.
- Trường có bằng chứng hiện hỗ trợ: codec, resolution/base resolution, width/height, bitrate, rate-control, frame rate fields, GOP, frame type, B-frame config, video quality, audio codec/bitrate/language/PID, audio track count, logo-enabled flag, Format Configuration type/count, Muxer Profile fields và TrackIdx/VariantIdx relationships.
- CPU tuning hiện Missing; Progressive/Interlaced và DRM Enabled hiện Unknown khi nguồn không có ánh xạ rõ. Muxer Profile Name không có trong cấu trúc được trích xuất. Profile variants/audio branches không có khóa identity đủ duy nhất được đánh dấu Ambiguous/Unmatched, có thể cần manual mapping.
- File upload, extraction và comparison ở browser; không dùng cloud DB, API upload, Server Action hay dịch vụ AI. Không tự sửa JSON hoặc cập nhật Saved Standard.
- Actual JSON được parse bằng helper bounded dùng chung với Compare: tối đa 10 MiB, 200.000 JSON values và depth 128; JSON lỗi cú pháp bị từ chối rõ ràng.

## `/ateme` editor cũ

Trang tải catalog và template từ `public/templates`, tạo input text cho scalar, cho phép export lại JSON. Renderer bỏ qua array-valued nodes và object nằm trong array không render thành editor; các template hiện tại có root dạng array nên khả năng chỉnh sửa trực tiếp bị giới hạn nghiêm trọng. `handleDataChange()` shallow-copy root nhưng cập nhật nested object qua mutation; mọi scalar nhập vào trở thành string. Không coi trang này là editor tổng quát an toàn.

## Chức năng phụ và UI

- Sidebar điều hướng Dashboard, các route hoạt động, Checklist bên ngoài, Settings/About; `/ateme` được đánh dấu Legacy.
- Planned modules chỉ là item không điều hướng, có nhãn Coming Soon; không hiển thị dữ liệu mô phỏng.
- Settings hiện chỉ có theme preference thực sự hoạt động; About và Status Bar hiển thị riêng App Version và Template Standard.
- App metadata là Headend Studio v0.7.0 — TITAN Configuration Integration; JSON Template Standard vẫn là V13.
- Shared UI gồm form controls, dialogs, tables, tabs, menus, sidebar, charts và các primitives Radix/shadcn. Không phải toàn bộ primitive đều được dùng bởi feature.
- `placeholder-images.json` hiện rỗng; helper placeholder image không tham gia luồng chính.
- Genkit được cấu hình với model Google GenAI, nhưng không thấy flow nào được import từ `src/ai/dev.ts` hoặc gọi từ các route hiện tại.
## Dual-site Inventory & Encoder Allocation — Phase 6D.1c

- Physical inventory: 56 devices, HN 28/HCM 28; HN remains the default Event
  view and HCM/All are explicit filters.
- Encoder Checklist allocations preserve physical suffix, channels and
  abbreviated VLAN references; one physical Encoder node aggregates channels.
- Resolved management IP values are clickable with family-specific safe URLs.
- Inventory shows CPU/RAM/Jobs/Alarms and monitoring availability while
  unobserved provider state remains Unknown/No Data.
