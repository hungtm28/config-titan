# Cấu hình Google Drive Connector Foundation

## Phạm vi Phase 6C.2

Connector:

- chỉ chạy ở server;
- dùng Google service account read-only;
- chỉ tải file XLSX nằm trong allowlist;
- dùng in-memory last-known-good snapshot;
- mất snapshot khi tiến trình/server restart;
- không triển khai scheduler 24/7, database cloud hay retry nền.

Local XLSX Import vẫn là fallback.

## 1. Google Cloud

1. Chọn Google Cloud project nội bộ.
2. Bật Google Drive API.
3. Tạo service account riêng chỉ phục vụ Headend Studio Checklist.
4. Không cấp domain-wide delegation trừ khi tổ chức có policy/approval riêng.
5. Chia sẻ file XLSX hoặc folder nguồn với email service account ở quyền Viewer.
6. Xác nhận file là XLSX, không phải Google Sheet native.
7. Tạo credential service account theo cơ chế key/managed workload được tổ chức duyệt.

Không tạo project hoặc service account bằng code trong repository. Không gửi private key qua chat hoặc commit vào Git.

## 2. Cấu hình local

Sao chép danh sách tên biến từ `.env.example` vào `.env.local`; không commit file đó.

Biến tối thiểu:

- `GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
- `HEADEND_DRIVE_ALLOWED_FILE_IDS`
- `HEADEND_DRIVE_API_TOKEN`
- `HEADEND_DRIVE_MAX_BYTES`

Có thể thay cặp email/private key bằng `GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON`.

Lưu ý private key:

- private key multiline có thể được encode bằng `\n`;
- nếu dùng secret manager/platform, ưu tiên mount/inject trực tiếp vào process;
- private key và API token không được tiền tố `NEXT_PUBLIC_`.

## 3. Allowlist

`HEADEND_DRIVE_ALLOWED_FILE_IDS` là danh sách File ID, phân tách bằng dấu phẩy.

Connector từ chối:

- URL không thuộc Google Drive/Docs;
- File ID không hợp lệ;
- File ID không nằm trong allowlist;
- MIME không phải XLSX;
- file vượt `HEADEND_DRIVE_MAX_BYTES`.

Mỗi lần người vận hành đổi link Checklist tháng mới, cập nhật allowlist server-side. UI không được tự mở quyền cho File ID mới.

## 4. Authorization

Test Connection và Sync Now hiện yêu cầu:

```text
Authorization: Bearer <HEADEND_DRIVE_API_TOKEN>
```

Token chỉ dùng giữa trusted internal client/server; không nhúng vào JavaScript. App hiện chưa có hệ thống đăng nhập/authorization hoàn chỉnh, vì vậy nút browser có thể trả `Authorization Required` dù credential Drive đã cấu hình. Đây là hành vi bảo vệ, không phải false Connected.

Khi bổ sung session/role access ở phase sau, endpoint phải map actor được duyệt sang quyền Drive thay vì gọi API với token trong browser.

## 5. Kiểm thử kết nối an toàn

Request Test Connection chỉ:

- xác nhận credential;
- xác thực Google;
- đọc metadata;
- kiểm tra quyền Viewer, MIME XLSX và size.

Không download workbook.

Ví dụ lệnh nội bộ có thể dùng curl với biến môi trường shell, nhưng không ghi token vào lịch sử/log công khai.

## 6. In-memory snapshot

Sync Now chỉ lưu:

- source version;
- parsed Event snapshot;
- last successful sync;
- modified time.

Snapshot biến mất khi tiến trình restart. Phase 6C.3b dùng in-memory rolling cache, không thêm database hay disk persistence. Server tự resync sau restart:

- chưa có snapshot và Drive lỗi: status `No Data`;
- đã có snapshot tốt trong process và Drive lỗi: status `Stale`, giữ last-known-good snapshot.

Retention chỉ giữ ngày vận hành hiện tại, hai operational days trước và Event tương lai; active Event được giữ ngoài retention. Operational day dùng `Asia/Ho_Chi_Minh`, cutoff 05:00.

## 7. Internal Windows Server

Architecture portable:

- dùng biến môi trường/secret store của Windows Service;
- Drive auth/client và repository interface không phụ thuộc Vercel;
- scheduler nằm trong Node/Next process qua instrumentation; chạy service daemon ở Windows vẫn là concern triển khai;
- `HEADEND_DRIVE_SYNC_INTERVAL_MS` mặc định `300000`, timeout mặc định `60000`, maximum backoff mặc định `1800000`;
- `HEADEND_DRIVE_OPERATIONAL_CUTOFF` mặc định `05:00`;
- không dùng SQLite hoặc database; không lưu raw workbook.

Không chạy connector với dữ liệu vận hành thật trên Vercel cho đến khi security review được phê duyệt.

## 8. Session nội bộ Phase 6C.3a

Cấu hình ba passphrase riêng:

- `HEADEND_VIEWER_PASSPHRASE`: xem status và Test Connection.
- `HEADEND_OPERATOR_PASSPHRASE`: được Sync Now.
- `HEADEND_ADMIN_PASSPHRASE`: sửa Google Drive source settings.

`HEADEND_INTERNAL_SESSION_SECRET` phải là random server secret dài, không đưa vào frontend. Login tạo HttpOnly, SameSite=Strict cookie có thời hạn 8 giờ. Không lưu access token trong LocalStorage.

Passphrase phải được cung cấp qua kênh nội bộ ngoài Git/chat. Nếu session chưa cấu hình, Drive Test/Sync vẫn protected nhưng UI chỉ hiển thị yêu cầu xác thực.

## 9. Auto Sync Phase 6C.3b

Server kiểm tra Drive metadata theo interval cấu hình ngay khi process khởi động. Chỉ khi `md5Checksum` hoặc version/modified-time/size thay đổi mới download và parse XLSX. Scheduled và manual sync dùng chung single-flight lock. Nếu một lần đang chạy, request đồng thời nhận cùng operation đang thực thi.

`HEADEND_DRIVE_DEFAULT_FILE_ID` là source startup tùy chọn và phải nằm trong allowlist. Nếu không cấu hình, scheduler chọn File ID đầu tiên trong allowlist cùng tháng/năm theo biến môi trường hoặc thời gian server. Chỉ Admin session được đổi file/month/year qua endpoint.

UI `Status` không chứa credential hoặc File URL mới; snapshot trả về chỉ là Event/config/lifecycle metadata tối thiểu đã parse. Không chỉnh sửa/xóa Checklist trên Drive.
