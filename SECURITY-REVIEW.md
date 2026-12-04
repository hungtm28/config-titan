# Đánh giá bảo mật — Release v0.4.0

## Tóm tắt

Đánh giá bao phủ diff phát hành v0.4.0 và các sửa lỗi đã được chấp thuận. Finding CSV formula injection được khắc phục trong candidate hiện tại bằng helper escape dùng chung và regression test. Phân phối template công khai là rủi ro đã được chủ dự án chấp thuận. Không tìm thấy credentials, DRM keys hoặc địa chỉ private-unicast trong release files.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | [src/lib/csv.ts](./src/lib/csv.ts) | 1-6 | CSV formula injection từ các giá trị không tin cậy, bao gồm ignored rows; đã neutralize chuỗi bắt đầu bằng ký tự công thức sau whitespace/control prefix và bổ sung regression test. | 8/10 |
| 2 | 🟠 HIGH | [public/templates/](./public/templates/) | N/A | Template JSON tải trực tiếp không cần xác thực. Chủ dự án đã chấp thuận phân phối công khai cho mô hình truy cập bằng liên kết; đây là exposure được chấp nhận, không phải access control. | 10/10 |
| 3 | 🟠 HIGH | [package-lock.json](./package-lock.json) | Varies | Production dependency graph báo 11 advisory HIGH. Review không tìm thấy đường đi HIGH reachable trong các luồng ứng dụng hiện tại; một số bản vá cần thay đổi major version. | 8/10 |

## Dependency audit

Sau khi cập nhật Next.js lên `15.5.29` và chạy `npm audit fix` không dùng `--force`:

- Production graph: 0 CRITICAL, 11 HIGH, 63 MODERATE.
- Full graph: 0 CRITICAL, 15 HIGH, 63 MODERATE.

Review không xác định được đường đi HIGH reachable qua routes/actions hiện tại cho các luồng Firebase/Firestore, Genkit/Google Cloud, gRPC, OpenTelemetry, Zod hoặc PostCSS. Kết quả reachability không loại bỏ nhu cầu lập kế hoạch nâng dependencies an toàn; không ép các major upgrade.

## Đã khắc phục trong release candidate

- Server Actions không còn lấy template-fetch origin từ request `Host` hoặc `X-Forwarded-Proto`. Helper đối chiếu filename với local catalog và dùng server origin tin cậy.
- Regression kiểm tra host spoofing và path traversal.
- Compare JSON và Audit Profile dùng chung CSV cell escaping, neutralize formula-leading text có whitespace/control prefix; regression bao phủ ignored rows.
- Các dependency finding CRITICAL trước đó đã giảm về 0; Golden Master và template files không bị cập nhật.

## Data exposure đã chấp thuận

Templates vẫn là static public assets và chứa multicast configuration values; giá trị cụ thể được lược bỏ khỏi báo cáo. Chủ dự án đã chấp thuận public distribution cho mô hình truy cập bằng liên kết. Điều này không tạo authentication hoặc hạn chế truy cập trực tiếp tới assets.
