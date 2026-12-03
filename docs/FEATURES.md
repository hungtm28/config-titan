# Chức năng hiện có

Tài liệu phân biệt tính năng có thể truy cập từ giao diện với trang/logic phụ còn trong source. “Có trong mã” không có nghĩa là đã được kiểm thử hoặc đáp ứng đầy đủ production.

## Bảng chức năng

| Chức năng | Vị trí | Mô tả |
|---|---|---|
| Overview Dashboard | `src/app/page.tsx` | Trang `/` hiển thị app metadata, catalog count, quick actions, module hiện hoạt và danh sách dự kiến; không giả lập telemetry. |
| TITAN Configurator | `src/app/configurator/`, `src/components/configurator-form.tsx`, `src/lib/actions.ts` | Chọn template/site/loại IP/output/logo/vị trí; tạo và tải JSON. UI được nhóm lại, logic generation giữ nguyên. |
| Compare JSON | `src/app/compare/`, `src/lib/compare-actions.ts` | Tải một file JSON, chọn template, xem khác biệt thêm/xóa/cập nhật; thuật toán không đổi. |
| Audit Profile | `src/app/audit/` | Đọc JSON tại browser, trích muxer profiles, bảng lọc/sắp xếp/resize, tải CSV, xóa bảng; giữ nguyên toàn bộ cột. |
| Editor cũ `/ateme` | `src/app/ateme/` | Tải template, render form generic cho scalar, export JSON; được liên kết ở sidebar như Legacy và vẫn có giới hạn array hiện hữu. |
| Checklist | `src/lib/navigation.ts` | Mở spreadsheet hiện hữu trong tab mới; nội dung tạo checklist không nằm trong ứng dụng. |
| App Shell / Navigation | `src/components/app-shell.tsx`, `src/components/app-sidebar.tsx`, `src/components/app-header.tsx`, `src/lib/navigation.ts` | Sidebar theo nhóm, active route, collapse/tooltip, header theo ngữ cảnh, responsive navigation; Coming Soon không điều hướng. |
| Theme | `src/components/theme-provider.tsx`, `src/app/globals.css`, `/settings` | Hỗ trợ Dark/Light/System, Dark mặc định, lưu lựa chọn bằng cookie và đồng bộ System với OS. |
| Version / About | `src/lib/project-metadata.ts`, `/about`, Status Bar | App Version lấy từ package metadata; Template Standard V13 là metadata riêng, không phải app version. |
| Toast | `src/hooks/use-toast.ts`, UI toast | Thông báo thành công/lỗi; chỉ giữ tối đa một toast trong state. |
| Genkit dev entrypoint | `src/ai/` | Cấu hình plugin Google GenAI, nhưng không thấy flow/user-facing feature đang gọi. |

## TITAN Configurator — chi tiết

### Input/UI

- Template được nạp từ `public/templates/index.json`; form dùng React Hook Form + Zod.
- Site có hai lựa chọn; loại IP phân biệt `DRM` và `NonDRM`, và thay đổi loại sẽ reset lựa chọn output.
- Danh sách IP output được hardcode trong client theo loại IP.
- Logo chọn một trong các tên file cấu hình có sẵn; vị trí gồm top/bottom và trái/phải cùng vị trí EPL.
- Progress indicator là mô phỏng tiến độ tăng dần tới 90% trong lúc chờ server action; sau khi hoàn tất hiển thị 100%.
- Nút bị vô hiệu hóa trong lúc tạo; tải xuống dùng Blob/object URL; kết quả báo toast.

### Xử lý/đầu ra

- `generateJson()` nạp template, xác định merged template qua tên, duyệt từng entry trong JSON array và giữ nguyên các field khác nếu không khớp logic sửa đổi.
- Tên job/template được dựng từ site, tên template, output và codec tìm thấy trong tên entry; tên file tải xuống được dựng riêng trong client.
- Duyệt đệ quy các thuộc tính `Url`; input URL trong `Input[].IPInputList` bị loại khỏi xử lý theo tập địa chỉ đã thu thập.
- Chọn rule từ danh mục mapping theo URL/port, loại rule cụ thể, site, codec và biến thể. Có cơ chế site thay thế khi phát hiện URL đầu ra lặp.
- Khi `DRM`, ánh xạ output capture đến variant thông qua muxer profile và kiểm tra logo enable để chọn rule capture tương ứng; fallback khi không tìm được variant là rule không logo.
- Với logo enable, cập nhật tên file và nếu có position thì đặt tọa độ. Logo có tên chứa một số marker nội bộ được giữ nguyên thay vì bị thay thế.
- Chỉ `Interface` được gán lại khi rule trả về VLAN/interface có giá trị. Cấu trúc JSON được serialize có indent 2.

### Giới hạn được xác nhận từ code

- Xác thực form kiểm tra chuỗi không rỗng, không xác minh rằng giá trị thuộc danh sách cho phép ở server.
- Một số field dùng `any` và duyệt theo cấu trúc dự kiến; template thiếu field thường bỏ qua hơn là báo lỗi có cấu trúc.
- `seenUrls` được khởi tạo ngoài vòng lặp các entry cấp cao nhất, nên trạng thái trùng URL có thể liên quan giữa các job cùng file.
- Tên file tải và `Name` trong JSON không nhất thiết chứa cùng hậu tố codec.
- Không có PID generation/update; không có kiểm tra schema thiết bị trước khi download.

## Compare JSON — chi tiết

- Nhận đúng một file qua input `.json`; nội dung được đọc thành text trong browser và gửi tới server action.
- Server nạp template, `JSON.parse()` file upload.
- Nếu root là array, chỉ lấy `array[0]`; template cũng chỉ lấy phần tử đầu.
- `deep-object-diff` tính `added`, `deleted`, `updated`. Formatter hiển thị path dạng dấu chấm, giá trị JSON và giá trị trước/sau.
- Kết quả rỗng hiển thị toast “No Differences Found”; kết quả khác biệt hiển thị trong vùng scroll.
- Lỗi parse/fetch/diff được báo bằng toast.

**Không có:** loại bỏ field volatile, sort/canonicalize array, đối chiếu nhiều job, export report, giới hạn kích thước file hoặc schema validation.

## Audit Profile — chi tiết

- Đọc file trực tiếp trong browser với `FileReader`; nếu root array, dùng entry đầu.
- Đọc `Device.Template.Tracks.VideoTracks[0]`, variant list, track logo insertion và `FormatConfigurations`.
- Chọn format configuration có `Type` đúng bằng `Multi TS`, rồi duyệt `TSMuxer.Profiles`.
- Mỗi dòng hiển thị tên file/job, chỉ số profile/variant, base resolution, codec, bitrate (đổi sang Mbps và làm tròn 1 chữ số), FPS, GOP, frame type, quality/CPU tuning, logo enable ở variant/track và output URL.
- Khi resolution là `Custom`, width x height được dùng làm base resolution.
- Bảng hỗ trợ sort, filter theo cột, resize và đếm số dòng sau filter.
- CSV có BOM UTF-8 và escape dấu phẩy/dấu nháy; tải toàn bộ `data` gốc, không dùng row model đã filter/sort.
- “Xóa bảng” xóa state và reset input file. JSON lỗi hiển thị debug message, alert và xóa data.

**Không có:** audit PID, validation codec/bitrate, đối chiếu site kép, profile baseline/library hoặc kiểm tra đủ output tương ứng.

## `/ateme` editor cũ

Trang tải catalog và template từ `public/templates`, tạo input text cho scalar, cho phép export lại JSON. Renderer bỏ qua array-valued nodes và object nằm trong array không render thành editor; các template hiện tại có root dạng array nên khả năng chỉnh sửa trực tiếp bị giới hạn nghiêm trọng. `handleDataChange()` shallow-copy root nhưng cập nhật nested object qua mutation; mọi scalar nhập vào trở thành string. Không coi trang này là editor tổng quát an toàn.

## Chức năng phụ và UI

- Sidebar điều hướng Dashboard, các route hoạt động, Checklist bên ngoài, Settings/About; `/ateme` được đánh dấu Legacy.
- Planned modules chỉ là item không điều hướng, có nhãn Coming Soon; không hiển thị dữ liệu mô phỏng.
- Settings hiện chỉ có theme preference thực sự hoạt động; About và Status Bar hiển thị riêng App Version và Template Standard.
- App metadata mặc định là Headend Studio; App Version hiện là v0.3.0.
- Shared UI gồm form controls, dialogs, tables, tabs, menus, sidebar, charts và các primitives Radix/shadcn. Không phải toàn bộ primitive đều được dùng bởi feature.
- `placeholder-images.json` hiện rỗng; helper placeholder image không tham gia luồng chính.
- Genkit được cấu hình với model Google GenAI, nhưng không thấy flow nào được import từ `src/ai/dev.ts` hoặc gọi từ các route hiện tại.
