# Nhật ký thay đổi và baseline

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
