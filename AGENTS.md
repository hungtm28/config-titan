# Hướng dẫn cho AI và người đóng góp

## Bối cảnh và phạm vi

- Đọc [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) trước khi thay đổi mã.
- Đọc [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/FEATURES.md](docs/FEATURES.md) và tài liệu chuyên đề liên quan trước khi sửa tính năng.
- Repository kế thừa từ Titan Configurator; giữ nguyên chức năng hiện hữu và hợp đồng JSON thiết bị.
- “JSON Template V13” là phiên bản template/định dạng cấu hình thiết bị, không phải phiên bản ứng dụng. Nhãn `V14` đang xuất hiện trên giao diện cũng không làm thay đổi nguyên tắc này.
- App hiện tại là Headend Studio v0.3.0; không đồng nhất version ứng dụng với JSON Template Standard V13.
- UI Foundation dùng Dashboard `/`, App Shell, navigation registry và design tokens dùng chung. Route nghiệp vụ cũ `/configurator`, `/compare`, `/audit`, `/ateme` phải tiếp tục hoạt động.

## Quy tắc bắt buộc

- Không thay đổi logic nghiệp vụ hoặc cấu trúc JSON đầu ra nếu yêu cầu chưa được phê duyệt rõ.
- Không tự ý nâng cấp, thêm hoặc gỡ dependencies.
- Không xóa hay âm thầm thay thế chức năng cũ.
- Không đưa địa chỉ mạng nội bộ, topology, VLAN, URL vận hành hoặc credential vào tài liệu, log, ví dụ, test fixture hay commit.
- Không tự động commit, push hoặc deploy.
- Không triển khai module đang gắn nhãn Coming Soon, không tạo dữ liệu/trạng thái giả.
- UI-only changes không được sửa generation, mapping, codec, PID, logo hoặc hợp đồng JSON; giữ Golden Master bất biến, không cập nhật baseline để che sai lệch.
- Không thêm dependency hoặc thay đổi template, xác thực, lưu trữ template nếu chưa được phê duyệt.
- Chủ dự án là người duy nhất quản lý template và danh sách hiển thị chính thức qua source code. Chủ dự án có thể thêm, ghi đè, đổi tên hoặc xóa template; không tự rollback, khôi phục hay ghi đè thay đổi template của chủ dự án.
- Website chỉ đọc catalog. Không tạo giao diện, API, Server Action, localStorage hay cơ chế nào để website sửa template hoặc catalog settings. Chỉ xem xét chức năng quản trị sau khi có Authentication và Authorization phù hợp.
- Chỉnh `config/template-catalog.settings.json` trong source để thay đổi Enabled, Display Name, Display Order hoặc chính sách tự bật template mới. `public/templates/index.json` là đầu ra đồng bộ, không phải nơi chỉnh thủ công sau khi migrate.
- Chạy `npm.cmd run templates:sync` trên Windows (`npm run templates:sync` trên Linux/macOS); `predev` và `prebuild` đồng bộ catalog tự động. Script chỉ đọc template, không sửa nội dung JSON.
- `npm.cmd run test:regression` chỉ kiểm tra logic nghiệp vụ bằng dữ liệu tổng hợp; `npm.cmd run test:templates` xác thực template hiện hành và Golden Master đầu ra template. Đặt tiền tố `Business:` cho test nghiệp vụ mới và `Live template:` cho test phụ thuộc dữ liệu template đang có để hai lệnh giữ đúng ranh giới.
- Không cập nhật hash baseline tự động hoặc hàng loạt. Chỉ khi chủ dự án xác nhận thay đổi template, review output cho thấy sai lệch chỉ nằm ở template đó, mới cập nhật đúng một `catalog/<filename>` hash; giữ nguyên mọi case khác và chạy lại cả hai test suites.
- Khi được giao thay đổi mã sau này, giữ diff nhỏ, kiểm tra trước các template có liên quan, và xác nhận đúng shape JSON đầu ra.

## Cách làm việc

- Bám theo conventions và helper hiện có; không suy luận cấu hình thiết bị từ tên template nếu không có bằng chứng.
- Mọi thay đổi template phải được xem như thay đổi cấu hình thiết bị có rủi ro vận hành. So sánh JSON trước/sau và yêu cầu xác nhận của người phụ trách.
- Xem [docs/TEMPLATE_RULES.md](docs/TEMPLATE_RULES.md) và [docs/TEMPLATE_MANAGEMENT_GUIDE.md](docs/TEMPLATE_MANAGEMENT_GUIDE.md) trước khi xử lý template/catalog; các tài liệu này mô tả quyền sở hữu, sync và behavior hiện tại.
- Chạy kiểm tra nhỏ nhất phù hợp: `npm run typecheck`, `npm run lint`, `npm run test:regression` và `npm run build`. Build hiện chạy typecheck và lint; không bật tùy chọn bỏ qua lỗi.
- `npm run test:regression` dùng Node test runner với fixture tổng hợp; Golden Master chỉ lưu SHA-256, không lưu JSON cấu hình/output nguyên bản. Các kịch bản trong [docs/TEST_CASES.md](docs/TEST_CASES.md) phân biệt rõ kiểm thử tự động và kiểm thử thủ công còn cần làm.
- Theme hỗ trợ Dark, Light và System; mặc định Dark. JSON Template Standard V13 được hiển thị như metadata dự án, không suy luận từ API version của từng template.
- Không ghi dữ liệu người dùng hoặc nội dung JSON cấu hình nhạy cảm vào log. Khi tạo ví dụ, dùng dữ liệu giả lập không định tuyến được.

## Phân biệt trạng thái

- Tài liệu `FEATURES.md` ghi nhận chức năng có trong mã hiện tại, bao gồm cả chức năng hạn chế/đang không được điều hướng tới.
- `ROADMAP.md` là đề xuất để xem xét, không phải cam kết triển khai.
- `CHANGELOG.md` tóm tắt bằng chứng từ lịch sử Git quan sát được; không gán ngày phát hành nếu lịch sử không xác nhận.
