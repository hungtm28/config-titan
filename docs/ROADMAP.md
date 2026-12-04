# Roadmap đề xuất

Đây là đề xuất để chủ dự án xem xét, không phải kế hoạch đã duyệt. Không có tính năng nào trong danh sách tương lai được triển khai trong giai đoạn chuẩn hóa tài liệu.

## Trạng thái hiện tại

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

## Giai đoạn liên tục — quản trị chất lượng

- Thêm test tự động và CI checks; bỏ qua build errors hiện tại cần được xử lý trong thay đổi riêng có chủ đích.
- Theo dõi dependency inventory và license/security advisories mà không cập nhật tự động.
- Quản lý version template tách biệt version ứng dụng.
- Duy trì changelog và tài liệu schema/rule; mọi thay đổi mapping/template cần review kỹ thuật nghiệp vụ.

## Không nằm trong giai đoạn hiện tại

- Không triển khai Security & Access Control (đang Deferred) hoặc các module tương lai chưa được duyệt.
- Không đổi business logic, template JSON, mapping, dependency, cấu trúc JSON output.
- Không commit, push hoặc deploy.
