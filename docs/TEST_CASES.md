# Bộ ca kiểm thử và kiểm chứng

## Trạng thái hiện tại

Repository tách test runner: `npm run test:regression` cho business logic/fixtures synthetic và `npm run test:templates` cho catalog/template đang dùng. Golden Master business không phụ thuộc nội dung live template; template outputs được xác thực riêng. Số template lấy động từ catalog, không hardcode. Fixture dùng dữ liệu tổng hợp/đã khử nhạy cảm; không commit JSON vận hành.

## Kiểm thử tự động hiện có

| Nhóm | Coverage hiện tại | Giới hạn |
|---|---|---|
| JSON Generation / Golden Master | 22 business vectors dùng synthetic inputs và 18 live-template output hashes đã sanitize; live checks chạy riêng. | Không chứa output/template nguyên bản; synthetic mapping không xác nhận giá trị/rule vận hành production. |
| Template Catalog | Dynamic discovery/validation; tên khớp file chính xác theo casing; manual settings, sync changes, revisions và selection filters được kiểm tra. | HTTP static responses được kiểm tra riêng khi chạy production server. |
| Compare JSON | Legacy Server Action tương thích; structured diff; Full JSON, TITAN Job-Aware và Legacy First Job Only; root arrays/jobs, matching/reordering, ambiguity/manual mapping, coverage, ignore, input limits, CSV/JSON serialization và live-template self-comparison. | Phase 4A.1 browser acceptance đã chạy với synthetic inputs; download event chưa được xác nhận. |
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
| CMP-01 | Legacy `compareFiles()` không khác biệt/nested update | Server Action và format cũ giữ nguyên; regression hiện có tiếp tục đạt. |
| CMP-02 | JSON giống nhau nhưng thứ tự key khác | Tất cả giá trị matched; không phát sinh difference do key order. |
| CMP-03 | Modified, Added, Removed, Type Changed | Mỗi comparison unit chỉ thuộc đúng một nhóm; tổng bằng tổng các nhóm. |
| CMP-04 | Nested object/array, array reorder/add/remove | Path theo JSONPath; array so theo index, không canonicalize order. |
| CMP-05 | Null, missing, false, 0, empty string | Presence và value được phân biệt chính xác. |
| CMP-06 | Exact ignore path/subtree, rule tắt/bật | Chỉ path khớp chính xác bị bỏ qua; wildcard bị từ chối; ignore count phản ánh terminal values. |
| CMP-07 | Invalid JSON, file >10 MiB, depth >128, >200,000 values | Báo lỗi rõ ràng; UI không hiển thị kết quả cũ như kết quả mới. |
| CMP-08 | CSV/JSON Difference Report | Header, escaping, rows, metadata và summary đúng; nguồn không bị sửa. |
| CMP-09 | Large synthetic object | Engine trả đủ 20,000 values; UI phân trang 100 rows/page, export không bị giới hạn bởi trang hiện tại. |
| CMP-10 | File vs Template có root array | TITAN Job-Aware mặc định xét mọi Job; Full Structural xét toàn bộ root array; Legacy First Job Only chỉ xét phần tử đầu kèm cảnh báo. |
| CMP-11 | Một Job dạng root object và root array một phần tử | Job được nhận diện; ghép cặp theo định danh duy nhất; coverage 100% khi không còn Job khác. |
| CMP-12 | Hai Job AVC/H264 và HEVC/H265, gồm thứ tự bị đảo | Ghép theo định danh codec-normalized, không theo index/codec đơn lẻ; source/reference JSON paths giữ index gốc. |
| CMP-13 | Chỉ thay đổi ở Job thứ hai, hoặc chỉ AVC/HEVC Job đổi | Diff phải phát hiện đúng Job và value; bắt buộc bảo vệ khỏi lỗi first-item-only. |
| CMP-14 | Source thiếu/thừa Job so với Reference | Unmatched Jobs được hiển thị/export; coverage <100%, không thể báo complete. |
| CMP-15 | Nhiều Job cùng codec với định danh riêng | Ghép theo Name/Template identity; mọi Job được tính riêng, không gộp theo codec. |
| CMP-16 | Identity trùng/không duy nhất; manual Job mapping | Gắn trạng thái Ambiguous; mapping thủ công hợp lệ đưa đúng cặp vào comparison; không có mapping trùng endpoint. |
| CMP-17 | Ignore rules bật/tắt trong Job-Aware | Rows tương ứng được bỏ qua; Job overview/coverage/unmatched không đổi. |
| CMP-18 | Export khi có Job unmatched/ambiguous và filter đang bật | CSV/JSON chứa mọi row của các cặp và trạng thái mọi Job chưa xử lý; không phụ thuộc filter, search hoặc pagination. |
| CMP-19 | Tự so sánh đủ 18 catalog template | Mỗi root item được tính đúng; 10 template hai Job, 8 template một Job; coverage 100% và không có ambiguous khi so cùng file. |

### Phase 4A.1 — automated results

| ID | Kịch bản | Kết quả |
|---|---|---|
| CMP-MJ-01 | Fixture synthetic: 1 Job, 2 Jobs H264/H265, thay đổi chỉ ở Job thứ hai, thay đổi riêng codec, thứ tự đảo, unmatched, duplicate identity, manual mapping, swap, ignore, full/legacy strategy | Pass trong bộ regression Advanced Compare |
| CMP-MJ-02 | Tự so sánh toàn bộ template catalog | Pass: 18/18 entries; 10 multi-Job và 8 single-Job |
| CMP-MJ-03 | JSON/CSV export giữ coverage và unmatched Job | Pass trong serialization regression |

### Phase 4A.1 — browser acceptance

| ID | Kịch bản | Kết quả |
|---|---|---|
| CMP-MJ-BR-01 | File vs File: hai Job synthetic đảo thứ tự; chỉ H264 Job đổi | 2/2 paired, 100% coverage, một Modified; Source/Reference JSON paths giữ index gốc. |
| CMP-MJ-BR-02 | Swap Source/Reference | Đảo input labels, giữ coverage và đảo hướng path/value. |
| CMP-MJ-BR-03 | Duplicate Job names và manual mapping | 4 Jobs ambiguous/0% trước mapping; sau mapping một cặp thủ công và ghép duy nhất phần còn lại, 2/2 và 100%. |
| CMP-MJ-BR-04 | Full JSON Structural và Legacy First Job Only | Full so sánh root array theo index; Legacy hiển thị cảnh báo và chỉ lấy item đầu. |
| CMP-MJ-BR-05 | File vs Template với một catalog two-Job template | 2/2 paired, 7,461 compared values, 0 differences, coverage 100%; không ghi nội dung cấu hình vào log/report. |
| CMP-MJ-BR-06 | JSON Path View | Job identifier, Source/Reference paths và hai thao tác copy riêng đều hiện diện. |

### Phase 4A.1 — validation gate

- `npm.cmd run typecheck`, `npm.cmd run lint` và `npm.cmd run build`: PASS.
- Advanced Compare: 24/24 regression; catalog matching: 18/18.
- Lịch sử tại Phase 4A.1, trước xác nhận của chủ dự án: Full regression 28/29 PASS, Golden Master 39/40 do vector `EPL_4KA_2audio.json` khác. Trạng thái đã được giải quyết ở Phase 4A.2 bằng phê duyệt cập nhật đúng một hash; kết quả final hiện tại là 40/40 (xem bảng execution phía trên).

### Advanced Compare browser acceptance — Phase 4A

| ID | Kịch bản | Kết quả mong đợi | Execution |
|---|---|---|---|
| CMP-BR-01 | File vs File với JSON synthetic | Summary và các status đúng; missing/null/false/0/empty string đọc được; không có runtime error. | Pass |
| CMP-BR-02 | Thêm exact ignore path, tắt/bật rules, filter theo Modified | Summary cập nhật khi áp dụng ignore; số values ignored đổi đúng; filter/path view chỉ hiện matching rows. | Pass |
| CMP-BR-03 | Template vs Template cùng template | Catalog nạp 18 entry; 4,119 comparison units matched, 0 difference, hiển thị empty state. | Pass |
| CMP-BR-04 | File vs Template rồi Swap Source/Reference | Synthetic root array được so với template; swap giữ mixed mode, đổi loại panel và đảo label Source/Reference. | Pass |
| CMP-BR-05 | CSV/JSON export buttons | Hai export actions được kích hoạt; integrated browser harness không phát browser download event để kiểm tra file đã lưu. Serialization được kiểm tra tự động. | Pass with download limitation |
| CMP-BR-06 | Table View/JSON Path View, sorting, resize, pagination | Cả hai view render; bảng sort/resize; UI giữ tối đa 100 row/page. | Pass |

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
| UI-01 | Mở từng route `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/template-library`, `/settings`, `/about` trực tiếp | Trang render đúng heading; route nghiệp vụ cũ không bị đổi URL. |
| UI-02 | Chọn Dark, Light, System; reload trang | Theme lựa chọn được lưu; System theo OS; Dark là default khi chưa lưu preference. |
| UI-03 | Thu gọn/mở rộng Sidebar rồi reload | Trạng thái được ghi nhớ; tooltip dùng được khi sidebar thu gọn. |
| UI-04 | Dùng viewport mobile và desktop | Navigation responsive; không tràn ngang toàn trang; bảng Audit có thể cuộn ngang khi cần. |
| UI-05 | Chọn mục Coming Soon | Mục không có URL và không điều hướng tới trang giả. |
| UI-06 | Dashboard và Status Bar | Catalog count lấy từ catalog; app version độc lập với V13; không có số liệu monitoring giả. |
| UI-07 | Configurator generate/export, Compare nested diff, Audit CSV, Ateme editor export | So sánh nghiệp vụ/output với Golden Master và hành vi trước Phase 3; UI restyling không đổi kết quả. |
| UI-08 | Template Library search/filter/sort/details | Hiển thị đủ metadata catalog; Disabled/Invalid vẫn xem được nhưng không xuất hiện trong selector dùng template; UI không ghi localStorage/source/API. |

## Template Catalog Management — Phase 4A.2

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| CAT-01 | Quét thư mục có nhiều JSON, `index.json` và metadata JSON | Chỉ file template được quét; không hardcode số lượng; paths/casing ổn định Windows/Linux. |
| CAT-02 | Template root array một Job/nhiều Job và root object một Job | Validation, Job Count và codec detection đúng; root object được đánh dấu không tương thích Configurator nếu generation yêu cầu array. |
| CAT-03 | JSON sai cú pháp, scalar root, array rỗng hoặc phần tử không phải TITAN Job | Hiển thị Invalid cùng lý do an toàn; bị loại khỏi danh sách dùng; nội dung JSON không xuất hiện trong log. |
| CAT-04 | File template mới | Báo New; default Disabled khi auto-enable tắt; display metadata mặc định ổn định; không thêm Golden Master baseline. |
| CAT-05 | Ghi đè nội dung file và chạy sync | Báo Changed; SHA-256 cập nhật, Template Revision tăng; settings Enabled/Name/Order giữ nguyên; template bytes không đổi bởi script. |
| CAT-06 | Rename file với nội dung hash duy nhất hoặc chỉ đổi casing | Báo Rename; tên cũ biến khỏi catalog runtime; tên mới nhận policy mặc định; không ghi đè settings thủ công. |
| CAT-07 | Xóa file | Báo Deleted; file không còn ở `entries`, `templates` hoặc `configuratorTemplates`; stale settings không làm file xuất hiện lại. |
| CAT-08 | Thay đổi `autoEnableNewTemplates` và từng record settings | Selector cập nhật Enabled/order/name sau sync; website không cung cấp control để ghi thay đổi chính thức. |
| CAT-09 | Chạy `npm.cmd run templates:sync` lặp lại, rồi `npm.cmd run dev` / `npm.cmd run build` | Sync idempotent; predev/prebuild chạy trước Next; lỗi sync làm dev/build thất bại rõ ràng. |
| CAT-10 | Template Library | Filename, display name, enabled, order, size, SHA-256, jobs, codecs, validation, revision; search/filter/sort/detail hoạt động, không có mutation API/action/localStorage. |
| CAT-11 | Chọn template ở Configurator, Compare và Ateme | Mỗi selector lấy từ shared catalog; Configurator chỉ nhận template Enabled/valid/business-compatible; template bị xóa/disabled/invalid không còn chọn được. |
| CAT-12 | Golden Master với catalog mới/thay đổi/xóa | Business Golden Master không đổi theo catalog. Live template suite chỉ đối chiếu các template còn hợp lệ có baseline; template mới/đã xóa/đổi tên không tự được thêm hoặc giữ hash cũ. Baseline template chỉ được cập nhật riêng lẻ sau khi chủ dự án duyệt và xác minh đúng case bị ảnh hưởng. |

### Phase 4A.2 — execution

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; 18 discovered/usable/Configurator-ready, 0 invalid, không có thay đổi phát hiện được. Số lượng chỉ là kết quả lần chạy, không hardcode trong code. |
| `npm.cmd run test:regression` | PASS, 32/32 business regression; bao gồm 5 catalog-sync synthetic tests và Advanced Compare synthetic tests. |
| `npm.cmd run test:templates` | PASS, 3/3 live template checks: Golden Master, discovered-file/JSON consistency và Job self-comparison. |
| Golden Master | PASS, 40/40: 22 business vectors + 18 live-template vectors. Chỉ hash `EPL_4KA_2audio.json` được cập nhật sau xác nhận; 39 baseline hashes khác giữ nguyên. |
| `npm.cmd run typecheck` | PASS. |
| `npm.cmd run lint` | PASS; CLI chỉ cảnh báo `next lint` deprecated ở Next.js 16. |
| `npm.cmd run build` | PASS; `prebuild` sync idempotent và route `/template-library` được build. |
| Browser acceptance | PASS: Template Library render entries, search/filter/sort/details; Configurator và Compare dùng chung display names/selection list; không có control ghi catalog. |

## Kiểm tra chất lượng dự án

Lệnh hiện có:

```text
npm run typecheck
npm run lint
npm run build
```

Build hiện chạy lint và type validation. Chạy riêng `npm run test:regression` và `npm run test:templates`; các regression case cấu hình dùng fixture synthetic và không gọi dịch vụ mạng thật. Kết quả acceptance browser mới nhất được ghi ở cuối tài liệu.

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
