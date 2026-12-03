# Nhật ký thay đổi và baseline

## 2026-12-04 — Chuẩn hóa tài liệu context

- Thêm bộ tài liệu kiến trúc, chức năng, quy tắc template, roadmap và test cases.
- Chỉ thay đổi tài liệu; không sửa source nghiệp vụ, JSON template, dependency hay cấu hình runtime.
- Không thay đổi hành vi ứng dụng hoặc cấu trúc JSON output.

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
