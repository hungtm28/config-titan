# Bộ ca kiểm thử và kiểm chứng

## Trạng thái hiện tại

Repository chưa khai báo test script/test suite trong `package.json`. Bảng dưới là kế hoạch kiểm thử dựa trên behavior đọc được từ source; chưa phải kết quả chạy tự động. Dùng fixture đã khử dữ liệu mạng/credential, không commit JSON vận hành.

## Configurator / JSON generation

| ID | Kịch bản | Kết quả mong đợi cần giữ/xác nhận |
|---|---|---|
| CFG-01 | Sinh từ template root array một job | Root vẫn là array; output parse được; các field ngoài whitelist không đổi. |
| CFG-02 | Sinh từ template nhiều job | Số entry và thứ tự giữ nguyên; kiểm tra độc lập tên và các output của từng entry. |
| CFG-03 | Chọn mỗi site và loại IP | Chỉ URL/interface được rule đã duyệt tác động; field không liên quan giữ nguyên. |
| CFG-04 | IP output được phép và input không hợp lệ truyền thẳng vào action | UI chỉ hiển thị lựa chọn hợp lệ; server action phải được xem xét để reject input không thuộc catalog thay vì tạo output ngoài dự kiến. |
| CFG-05 | URL thuộc `Input[].IPInputList` | URL nguồn vẫn giữ nguyên. |
| CFG-06 | URL output khớp từng nhóm rule/port; URL không khớp | Rule đúng theo priority, site, codec/variant; URL không khớp giữ nguyên như behavior hiện tại. |
| CFG-07 | DRM capture URL với variant có/không logo; mapping variant thiếu | Chọn rule tương ứng; xác nhận fallback behavior và không làm đổi input URL. |
| CFG-08 | URL đầu ra trùng giữa các entry; DRM và non-DRM | Xác nhận behavior site-alternate và phạm vi `seenUrls`; mọi khác biệt phải được nghiệp vụ duyệt. |
| CFG-09 | Chọn logo/position; logo disable; filename thuộc marker được giữ | Chỉ insertion enable hợp lệ bị cập nhật; kiểm tra tọa độ và logo bị loại trừ. |
| CFG-10 | Template có PID/ProgramNumber/audio/video track | Các giá trị PID và cấu trúc tương ứng không bị thay đổi. |
| CFG-11 | Template/field thiếu hoặc JSON không theo shape | Lỗi được trả rõ ràng; không tạo file thành công nhưng thiếu dữ liệu. |
| CFG-12 | Filename không có trong catalog | Server từ chối an toàn; không fetch tùy tiện. Đây là yêu cầu hardening, chưa được bảo đảm trong code hiện tại. |
| CFG-13 | So sánh structural diff template và output | Chỉ field được phép khác; output vẫn giữ số entry, key, kiểu dữ liệu và nested structures. |
| CFG-14 | Download ở Windows và môi trường phân biệt hoa/thường | Mọi tên catalog resolve đúng; label không để sót phần mở rộng ngoài ý muốn. |

## Compare JSON

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| CMP-01 | JSON giống template | Không có diff và thông báo rõ ràng. |
| CMP-02 | Thêm/xóa/cập nhật scalar | Path và giá trị trước/sau được định dạng chính xác. |
| CMP-03 | Thay đổi nested object/array | Diff phản ánh thay đổi theo policy array đã duyệt; kiểm tra hiện trạng formatter cho array/object rỗng. |
| CMP-04 | Root object và root array nhiều phần tử | Hiện tại chỉ entry đầu được so; ghi nhận behavior; nếu thay đổi cần acceptance criteria mới. |
| CMP-05 | JSON sai cú pháp, cấu trúc rỗng/null | Báo lỗi cho người dùng, không để UI loading kẹt. |
| CMP-06 | File lớn hoặc lồng sâu | Từ chối/giới hạn theo policy; không làm cạn bộ nhớ hoặc treo worker/server. |
| CMP-07 | Tên template và request headers không đáng tin | Chỉ load allowlisted template từ origin được cấu hình; không tin host/proto do request cung cấp. |

## Audit Profile

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| AUD-01 | File có một job, nhiều muxer profile | Mỗi profile tạo đúng một hàng, cột và đơn vị hiển thị đúng. |
| AUD-02 | Root array nhiều job | Xác nhận/thiết kế behavior rõ; hiện tại chỉ đọc job đầu tiên. |
| AUD-03 | `Custom` resolution, thiếu width/height, variant index sai | Fallback hiển thị nhất quán, không crash. |
| AUD-04 | Logo enable/disable ở variant và track | Chỉ logo enable được liệt kê ở đúng cột. |
| AUD-05 | Không có `Multi TS`/profiles, JSON lỗi | Hiển thị trạng thái rỗng/lỗi dễ hiểu; không để dữ liệu file trước tồn tại ngoài ý muốn. |
| AUD-06 | Sort/filter rồi export CSV | Quyết định rõ CSV chứa toàn bộ dữ liệu hay các hàng đang hiển thị; test đúng policy. |
| AUD-07 | Giá trị JSON chứa dấu phẩy, nháy, newline và công thức spreadsheet | CSV parse đúng; không kích hoạt công thức khi mở bằng spreadsheet. |
| AUD-08 | File lớn/nội dung không tin cậy | Giới hạn xử lý và không hiển thị HTML/script từ JSON. |

## `/ateme` editor

- Test template root array hiện có để xác nhận không render form cho object nằm trong array.
- Test cập nhật nested field và bảo đảm không mutation state ngoài ý muốn.
- Test giữ kiểu number/boolean thay vì đổi thành string, nếu trang được phê duyệt duy trì.
- Test export giữ nguyên root shape và không mất phần tử array.

## Kiểm tra chất lượng dự án

Lệnh hiện có:

```text
npm run typecheck
npm run lint
npm run build
```

Build hiện cấu hình bỏ qua TypeScript/ESLint error; chạy riêng typecheck/lint khi có thay đổi mã. Chưa thực hiện các lệnh này trong đợt tài liệu vì không đổi mã runtime. Khi thêm test suite, chạy các case cấu hình bằng fixture đã khử nhạy cảm và không gọi dịch vụ mạng thật.
