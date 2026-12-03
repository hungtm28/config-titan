# Bộ ca kiểm thử và kiểm chứng

## Trạng thái hiện tại

Repository có script `npm run test:regression` dùng Node test runner. Các test tự động hiện bao gồm Golden Master generation trên template đã sanitize (40/40), mapping rules bằng dữ liệu tổng hợp, Compare JSON, catalog filenames/JSON validity và tồn tại các App Router pages (5/5 test tổng). Các mục dưới đây ngoài phạm vi tự động hóa hiện tại vẫn là kế hoạch/manual regression. Dùng fixture đã khử dữ liệu mạng/credential; không commit JSON vận hành.

## Kiểm thử tự động hiện có

| Nhóm | Coverage hiện tại | Giới hạn |
|---|---|---|
| JSON Generation / Golden Master | SHA-256 output cho 18 template đã sanitize; mapping case dùng TEST-NET; codec/site/IP type matrix; logo positions. | Không chứa output/template nguyên bản; synthetic mapping không xác nhận giá trị/rule vận hành production. |
| Template Catalog | Có đúng 18 entry; tên khớp filename phân biệt hoa/thường; mọi template parse thành JSON. | HTTP static responses được kiểm tra riêng khi chạy production server. |
| Compare JSON | Không khác biệt và cập nhật nested scalar với fixture synthetic. | Chưa bao phủ hết formatter/array/file-size behavior. |
| Routes | Kiểm tra các page files hiện hữu; Phase 3 browser smoke test xác nhận `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/settings`, `/about` trả page và đúng heading. | Chưa có browser/e2e runner tích hợp CI. |
| UI Foundation | Browser smoke test thủ công: Dark/Light/System, theme persistence sau reload, sidebar cookie state, routes cũ/mới, mobile viewport 390px không tràn ngang, không có page error. | Chưa tự động hóa trong regression suite; checklist này cần chạy lại sau thay đổi shell/theme/navigation. |
| Audit / Checklist / Export UI | Audit và export chưa có automated browser coverage; Checklist external link được kiểm tra cấu hình navigation. | Cần tiếp tục test upload/audit/export và external link thủ công theo các bảng bên dưới. |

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

## UI Foundation / các route

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| UI-01 | Mở từng route `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/settings`, `/about` trực tiếp | Trang render đúng heading; route nghiệp vụ cũ không bị đổi URL. |
| UI-02 | Chọn Dark, Light, System; reload trang | Theme lựa chọn được lưu; System theo OS; Dark là default khi chưa lưu preference. |
| UI-03 | Thu gọn/mở rộng Sidebar rồi reload | Trạng thái được ghi nhớ; tooltip dùng được khi sidebar thu gọn. |
| UI-04 | Dùng viewport mobile và desktop | Navigation responsive; không tràn ngang toàn trang; bảng Audit có thể cuộn ngang khi cần. |
| UI-05 | Chọn mục Coming Soon | Mục không có URL và không điều hướng tới trang giả. |
| UI-06 | Dashboard và Status Bar | Catalog count lấy từ catalog; app version độc lập với V13; không có số liệu monitoring giả. |
| UI-07 | Configurator generate/export, Compare nested diff, Audit CSV, Ateme editor export | So sánh nghiệp vụ/output với Golden Master và hành vi trước Phase 3; UI restyling không đổi kết quả. |

## Kiểm tra chất lượng dự án

Lệnh hiện có:

```text
npm run typecheck
npm run lint
npm run build
```

Build hiện chạy lint và type validation; chạy `npm run test:regression` cho Golden Master/catalog/Compare tests. Các regression case cấu hình dùng fixture đã khử nhạy cảm và không gọi dịch vụ mạng thật. Kết quả acceptance browser mới nhất được ghi ở cuối tài liệu.

## Phase 3 – UI Polish acceptance

| ID | Kịch bản | Kết quả mong đợi | Execution |
|---|---|---|---|
| UIP-01 | Đóng/mở từng nhóm Sidebar, thu gọn Coming Soon, đổi route rồi reload | Nhóm hoạt động mặc định mở; trạng thái nhóm lưu được; tooltip/active route rõ ràng. | Pass |
| UIP-02 | Mở Dashboard và kiểm tra tool cards/planned modules | Active tools không lặp; tool card mở route; planned list thu gọn; module count từ registry. | Pass |
| UIP-03 | Chọn template, site, IP type/output, logo và logo position trong Configurator | Progress đạt 4/4 theo schema; Summary chỉ hiện lựa chọn; server action thành công, success toast và JSON export anchor được kích hoạt. Browser harness không phát sự kiện download nên chưa xác nhận file đã lưu. | Pass with download limitation |
| UIP-04 | So sánh một file JSON synthetic với template và so sánh file giống reference | Diff synthetic và no-difference state hiển thị; regression giữ thuật toán/output. Không lưu diff cấu hình vào báo cáo. | Pass |
| UIP-05 | Upload JSON synthetic vào Audit; sort, filter, resize cột và export CSV | 12 hàng; filter/sort/resize, sticky header, horizontal scroll và mobile no-overflow đạt. CSV export anchor được kích hoạt; browser harness không phát download event. | Pass with download limitation |
| UIP-06 | Chọn template được phê duyệt trong Ateme Editor, sửa trường và export JSON | Template tải, input sửa được, JSON export anchor được kích hoạt; browser harness không phát download event. Không đưa JSON vào log/báo cáo. | Pass with download limitation |
| UIP-07 | Kiểm tra Checklist navigation, Dark/Light/System và Sidebar trên desktop/mobile | External target giữ nguyên; 3 theme hoạt động; mobile navigation mở/đóng có dialog title/description và không tràn ngang. | Pass |
| UIP-08 | Audit table với nhiều hàng ở viewport desktop/mobile | 12 hàng tổng hợp; bảng cuộn ngang, header sticky và resize hoạt động; trang không tràn ngang ở 390px. | Pass |

Acceptance browser checks dùng dữ liệu tổng hợp hoặc template được phê duyệt. Chỉ ghi nhận trạng thái thao tác và số hàng; không ghi nội dung template, địa chỉ mạng hoặc cấu hình vận hành. Integrated browser không cung cấp download event cho các anchor `blob:`/`data:` hiện có; đã xác nhận action thành công (Configurator), toast và lời gọi export anchor, nhưng cần xác nhận file lưu bằng browser thủ công trước khi release.
