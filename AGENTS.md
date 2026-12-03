# Hướng dẫn cho AI và người đóng góp

## Bối cảnh và phạm vi

- Đọc [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) trước khi thay đổi mã.
- Đọc [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/FEATURES.md](docs/FEATURES.md) và tài liệu chuyên đề liên quan trước khi sửa tính năng.
- Repository kế thừa từ Titan Configurator; giữ nguyên chức năng hiện hữu và hợp đồng JSON thiết bị.
- “JSON Template V13” là phiên bản template/định dạng cấu hình thiết bị, không phải phiên bản ứng dụng. Nhãn `V14` đang xuất hiện trên giao diện cũng không làm thay đổi nguyên tắc này.

## Quy tắc bắt buộc

- Không thay đổi logic nghiệp vụ hoặc cấu trúc JSON đầu ra nếu yêu cầu chưa được phê duyệt rõ.
- Không tự ý nâng cấp, thêm hoặc gỡ dependencies.
- Không xóa hay âm thầm thay thế chức năng cũ.
- Không đưa địa chỉ mạng nội bộ, topology, VLAN, URL vận hành hoặc credential vào tài liệu, log, ví dụ, test fixture hay commit.
- Không tự động commit, push hoặc deploy.
- Trong giai đoạn chuẩn hóa tài liệu, chỉ chỉnh tài liệu; không sửa mã ứng dụng, template hoặc mapping.
- Khi được giao thay đổi mã sau này, giữ diff nhỏ, kiểm tra trước các template có liên quan, và xác nhận đúng shape JSON đầu ra.

## Cách làm việc

- Bám theo conventions và helper hiện có; không suy luận cấu hình thiết bị từ tên template nếu không có bằng chứng.
- Mọi thay đổi template phải được xem như thay đổi cấu hình thiết bị có rủi ro vận hành. So sánh JSON trước/sau và yêu cầu xác nhận của người phụ trách.
- Xem [docs/TEMPLATE_RULES.md](docs/TEMPLATE_RULES.md) để hiểu các quy tắc hiện tại; tài liệu đó mô tả hành vi đang có, không phải khuyến nghị sửa đổi.
- Chạy kiểm tra nhỏ nhất phù hợp. Các lệnh `npm run typecheck`, `npm run lint` và `npm run build` được định nghĩa trong `package.json`; lưu ý cấu hình build bỏ qua lỗi TypeScript và ESLint.
- Chưa có test script hoặc test suite riêng trong `package.json` tại thời điểm ghi tài liệu. Các kịch bản đề xuất ở [docs/TEST_CASES.md](docs/TEST_CASES.md) không đồng nghĩa đã được tự động hóa.
- Không ghi dữ liệu người dùng hoặc nội dung JSON cấu hình nhạy cảm vào log. Khi tạo ví dụ, dùng dữ liệu giả lập không định tuyến được.

## Phân biệt trạng thái

- Tài liệu `FEATURES.md` ghi nhận chức năng có trong mã hiện tại, bao gồm cả chức năng hạn chế/đang không được điều hướng tới.
- `ROADMAP.md` là đề xuất để xem xét, không phải cam kết triển khai.
- `CHANGELOG.md` tóm tắt bằng chứng từ lịch sử Git quan sát được; không gán ngày phát hành nếu lịch sử không xác nhận.
