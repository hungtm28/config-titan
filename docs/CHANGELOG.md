# Nhật ký thay đổi và baseline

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
