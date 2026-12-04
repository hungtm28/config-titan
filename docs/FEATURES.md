# Chức năng hiện có

Tài liệu phân biệt tính năng có thể truy cập từ giao diện với trang/logic phụ còn trong source. “Có trong mã” không có nghĩa là đã được kiểm thử hoặc đáp ứng đầy đủ production.

## Bảng chức năng

| Chức năng | Vị trí | Mô tả |
|---|---|---|
| Overview Dashboard | `src/app/page.tsx` | Trang `/` hiển thị app metadata, catalog count, quick actions, module hiện hoạt và danh sách dự kiến; không giả lập telemetry. |
| TITAN Configurator | `src/app/configurator/`, `src/components/configurator-form.tsx`, `src/lib/actions.ts` | Chọn template/site/loại IP/output/logo/vị trí; tạo và tải JSON. UI được nhóm lại, logic generation giữ nguyên. |
| Advanced JSON Compare | `src/app/compare/`, `src/components/compare/`, `src/lib/comparison/` | File vs Template, File vs File và Template vs Template; structured diff, exact-path ignore, lọc/tìm kiếm, bảng/JSON Path view, CSV/JSON report export. File được xử lý trong browser. |
| Template Library | `/template-library`, `src/components/template-library-table.tsx` | Xem metadata catalog đồng bộ; search, filter, sort và details. Read-only, không sửa template/settings. |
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

- Template được nạp từ shared catalog; Configurator chỉ hiển thị template Enabled, hợp lệ và tương thích generation. Form dùng React Hook Form + Zod.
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

## Template Library — chi tiết

- Catalog được tạo bởi `npm.cmd run templates:sync`, đồng bộ tự động trước development và production build.
- Nguồn cấu hình thủ công là `config/template-catalog.settings.json`; scan state/hash/revision ở `config/template-catalog.state.json`; `public/templates/index.json` là generated runtime index.
- Index duy trì `templates: string[]`; `entries` chứa cả template Disabled/Invalid cho Library; `configuratorTemplates` giới hạn selection của Configurator.
- Phát hiện JSON mới, thay đổi nội dung, rename, delete, invalid JSON và shape không hỗ trợ. Template JSON chỉ được đọc, không bị sửa bởi sync.
- Trang `/template-library` hiển thị filename, display name/status/order, size, SHA-256, Job count, codec, validation và revision. Search/filter/sort/details chỉ hoạt động trong UI; không ghi localStorage/API/source.
- Template mới mặc định Disabled; chủ dự án thay đổi Enabled, Display Name, Display Order hoặc auto-enable bằng source settings.

## Advanced JSON Compare — chi tiết

- Ba mode: File vs Template, File vs File, Template vs Template. Hai panel Source/Reference có thể hoán đổi.
- File đọc, parse và diff ở browser; không gửi nội dung upload tới Server Action hoặc dịch vụ AI. Template selection dùng shared catalog các file Enabled và hợp lệ.
- Có ba strategy, độc lập với input mode: **TITAN Job-Aware** (mặc định), **Full JSON Structural** và **Legacy First Job Only** (có cảnh báo rõ ràng). File vs Template không còn âm thầm cắt root array ở strategy mặc định.
- Job-Aware xử lý root array như danh sách Job, root object như một Job; giữ mọi entry, ghép duy nhất theo `Name`/`Device.Template.Name` sau chuẩn hóa AVC/H264 và HEVC/H265, không dùng index hoặc codec đơn lẻ. Cặp không duy nhất được đánh dấu Ambiguous; người dùng có thể lập manual mapping. Job unmatched vẫn hiện trong overview và không cho coverage 100%.
- Job overview nêu tổng Source/Reference Jobs, paired, unmatched, ambiguous và coverage. Mỗi pair có số thứ tự Source/Reference, thống kê Matched/Modified/Added/Removed/Type Changed; mapping thủ công dùng số thứ tự hiển thị. Filter gồm từng Job, AVC/H264, HEVC/H265 và unmatched.
- Job-aware rows và export giữ riêng Source JSON Path và Reference JSON Path để biểu diễn root index khác nhau. CSV/JSON export không bị giới hạn bởi filter/search/pagination; báo cáo có toàn bộ rows của các cặp và trạng thái unmatched/ambiguous.
- Object key order không ảnh hưởng kết quả; array được so theo index và giữ nguyên thứ tự. Path dùng dạng JSONPath bắt đầu bằng `$`, hỗ trợ key cần bracket notation.
- Mỗi đơn vị so sánh được phân loại duy nhất thành Matched, Modified, Added, Removed hoặc Type Changed. Leaf values được so riêng; composite được thêm/xóa/đổi kiểu xuất hiện thành một row tại path của composite; empty container là một row.
- `Total compared` là tổng số row sau ignore; các nhóm status cộng lại đúng bằng tổng. Ignore rules là exact path, bỏ qua cả subtree tại path đó; UI đếm số terminal values bị bỏ qua. Wildcard không hỗ trợ.
- Hỗ trợ Differences Only/All Parameters, table/JSON Path view, sort, filter theo type, global search, resize cột, sticky header, pagination 100 row/page, copy path/value và expand/collapse object/array.
- CSV và JSON report chứa toàn bộ kết quả; metadata ghi input mode/strategy/label/ignore/filter/coverage và trạng thái Job. JSON report giữ summary toàn tập.
- Mỗi file tối đa 10 MiB, tối đa 200,000 JSON values và nesting depth tối đa 128. JSON sai, quá lớn, quá sâu hoặc quá nhiều node báo lỗi rõ ràng.
- File rỗng/hợp lệ `null`, `false`, `0` và empty string được phân biệt với missing value. Kết quả không khác biệt có empty state riêng.

Server Action `src/lib/compare-actions.ts` vẫn được giữ nguyên cho compatibility; giao diện Advanced Compare mới dùng diff engine thuần TypeScript tại client.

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
