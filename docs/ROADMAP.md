# Roadmap đề xuất

Đây là đề xuất để chủ dự án xem xét, không phải kế hoạch đã duyệt. Không có tính năng nào trong danh sách tương lai được triển khai trong giai đoạn chuẩn hóa tài liệu.

## Trạng thái hiện tại

- **Phase 3 – UI Foundation: hoàn tất.** App Shell, sidebar/navigation registry, dashboard, Dark/Light/System, Settings/About và đồng bộ trình bày các route hiện có đã được đưa vào; App Version là v0.3.0.
- Golden Master và business logic không đổi; các module tương lai trong sidebar/dashboard vẫn chỉ là Coming Soon.
- **Phase 3.1 – Security & Access Control: Deferred theo quyết định người dùng.** Giữ nguyên tài liệu khảo sát; chưa triển khai authentication/authorization, chưa di chuyển template và chưa remediation dependencies.
- **Phase 4A – Advanced JSON Compare: đã triển khai trên App v0.3.0.** Bản Phase 4A ban đầu giữ legacy first-array-item trong File vs Template; Phase 4A.1 bên dưới đã thay mặc định bằng Job-Aware và vẫn cung cấp lựa chọn Legacy có cảnh báo. Validation được ghi tại [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md).
- **Phase 4A.1 – Multi-Job JSON Comparison: triển khai và browser acceptance hoàn tất.** TITAN Job-Aware mặc định, Full JSON Structural và Legacy First Job Only; ambiguous/manual mapping, coverage và export giữ trạng thái Job chưa xử lý. Baseline sau đó được cập nhật duy nhất cho vector live-template đã thay đổi có xác nhận của chủ dự án; toàn bộ Golden Master hiện đạt 40/40.
- **Phase 4A.2 – Dynamic Template Catalog & read-only Library: hoàn tất final validation trên App v0.3.0.** Owner-managed settings, generated catalog, shared selections và trang chỉ đọc đã được kiểm tra; business regression tách khỏi live template validation, không hardcode số lượng template. Chi tiết ở [ADVANCED_COMPARE_REPORT.md](ADVANCED_COMPARE_REPORT.md).
- Các Phase 4 tiếp theo chưa bắt đầu. Những hạng mục bên dưới vẫn cần được duyệt trước khi triển khai.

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
- Nâng Audit Profile thành adapter/schema rõ ràng; quyết định nhu cầu audit PID và nhiều track.
- Đồng nhất import/export utilities nhưng vẫn giữ xử lý cục bộ khi phù hợp.
- Đưa `/ateme` vào danh sách: sửa theo schema array-aware hoặc loại bỏ sau khi xác nhận không còn người dùng; không tự xóa chức năng.

## Giai đoạn 4 — thư viện chuẩn và mở rộng theo nhu cầu

Thực hiện từng module, mỗi module có owner, data classification, acceptance criteria và review riêng:

1. Standard Profile Library.
2. Smart Profile Audit và Dual Site Auditor.
3. Batch Configuration — chỉ sau khi generation contract ổn định và có guardrails preview/dry-run.
4. IP & Multicast Manager — dữ liệu truy cập giới hạn, versioned, không public.
5. Debug Package Analyzer và MPEG-TS Inspector.
6. Signal Flow Mapper.
7. SOP & Checklist và Knowledge Base.

Không mặc định tất cả phải dùng chung server state hay AI. Genkit/Google GenAI chỉ xem xét nếu use case được duyệt, dữ liệu được phép xử lý và có biện pháp không gửi cấu hình nhạy cảm.

## Giai đoạn liên tục — quản trị chất lượng

- Thêm test tự động và CI checks; bỏ qua build errors hiện tại cần được xử lý trong thay đổi riêng có chủ đích.
- Theo dõi dependency inventory và license/security advisories mà không cập nhật tự động.
- Quản lý version template tách biệt version ứng dụng.
- Duy trì changelog và tài liệu schema/rule; mọi thay đổi mapping/template cần review kỹ thuật nghiệp vụ.

## Không nằm trong giai đoạn hiện tại

- Không triển khai Security & Access Control (đang Deferred) hoặc Phase 4B/module tương lai.
- Không đổi business logic, template JSON, mapping, dependency, cấu trúc JSON output.
- Không commit, push hoặc deploy.
