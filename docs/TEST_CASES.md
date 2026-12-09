# Bộ ca kiểm thử và kiểm chứng

## Trạng thái hiện tại

Repository tách test runner: `npm run test:regression` cho business logic/fixtures synthetic và `npm run test:templates` cho catalog/template đang dùng. Golden Master business không phụ thuộc nội dung live template; template outputs được xác thực riêng. Số template lấy động từ catalog, không hardcode. Fixture dùng dữ liệu tổng hợp/đã khử nhạy cảm; không commit JSON vận hành.

## Kiểm thử tự động hiện có

| Nhóm | Coverage hiện tại | Giới hạn |
|---|---|---|
| JSON Generation / Golden Master | 22 business vectors dùng synthetic inputs và 18 live-template output hashes đã sanitize; live checks chạy riêng. | Không chứa output/template nguyên bản; synthetic mapping không xác nhận giá trị/rule vận hành production. |
| Batch Configuration Engine (Phase 5A) | 14 Business tests (one/multi row, nhiều template, HN/HCM, Single/Multi-Job, row lỗi + hợp lệ, trùng filename, overlap IP/Port, template mới/sửa/xóa, retry, limits, export/ZIP) và 2 Live template tests trong `tests/regression/batch-configuration.test.mjs`. | Chưa kiểm thử trên Vercel thật. |
| Automatic Batch Configuration (Phase 5B) | 13 Business tests + 2 Live template tests trong `tests/regression/batch-automatic.test.mjs` (harness `tests/helpers/generation-harness.mjs`, cấu trúc 2 Job H265/H264 giống EPL_4KA_2audio): DRM/Non-DRM × tất cả IP Output × HN+HCM; một/nhiều IP Output; HN Only/HCM Only; IP Output động theo IP Type và lựa chọn cũ không bị bỏ sót; thiếu mapping theo site hoặc theo IP Output; ZIP `HN/`/`HCM/`; filename và output bằng Configurator; nhiều request ≤ 5 row; partial failure; retry không sinh lại row thành công; Pending do output budget được gửi lại; logical batch; IP Mapping không vào client bundle; navigation; template thật EPL_4KA_2audio và mapping thật cho mọi template. | Component React không có unit test; được nghiệm thu bằng browser trên production build cục bộ (mục dưới). |
| Template Catalog | Dynamic discovery/validation; tên khớp file chính xác theo casing; manual settings, sync changes, revisions và selection filters được kiểm tra. | HTTP static responses được kiểm tra riêng khi chạy production server. |
| Compare JSON | Legacy Server Action tương thích; Full JSON Structural default; TITAN Job-Aware nâng cao; Legacy First Job Only trong Advanced; matching/reordering, ambiguity/manual mapping, token wildcard Ignore Rules, coverage và CSV/JSON serialization. | Revision regression được chạy bằng synthetic data; browser acceptance hiện hành cần được xác nhận riêng. |
| Routes | Kiểm tra các page files hiện hữu; browser smoke test xác nhận các route cũ và `/standard-profile-library` trả page, đúng heading và navigation. | Chưa có browser/e2e runner tích hợp CI. |
| UI Foundation | Browser smoke test thủ công: Dark/Light/System, theme persistence sau reload, sidebar cookie state, routes cũ/mới, mobile viewport 390px không tràn ngang, không có page error. | Chưa tự động hóa trong regression suite; checklist này cần chạy lại sau thay đổi shell/theme/navigation. |
| Audit Profile / Checklist / Export UI | Audit extraction đa Job dùng shared extractor, bảng summary giữ cột legacy, search/filter/sort/resize và CSV. Smart Audit engine vẫn có regression riêng nhưng comparison UI đang tạm hoãn. | Browser acceptance của Audit extraction cần được kiểm tra; không kiểm tra Current/Saved selector trong revision này. |

### Phase 5B — browser acceptance (production build cục bộ)

DRM + không chọn IP Output + HN/HCM: 34/34 file, ZIP giải nén thành `HN/` 17 và `HCM/` 17 cùng 2 file summary; chọn IP Output 31: 2 file; chọn 31, 32, 33: 6 file; Non-DRM tất cả: 32 file (16 mỗi site); Non-DRM 17, 18, 48 + HN Only: 3 file, không có thư mục `HCM/`. Các file đối chiếu với kết quả tải từ `/configurator` (DRM HN 31, DRM HCM 77, Non-DRM HN 17, Non-DRM HCM 204) bằng SHA-256: giống nhau từng byte; tên file khớp tên tải về của Configurator. Mô phỏng một request chunk bị hủy: giao diện báo kết quả một phần (29/34), không tự tải ZIP, retry chỉ gửi 5 row lỗi và ZIP cuối cùng có 34 file, cùng kích thước với lần chạy hoàn chỉnh. Mỗi response chunk 5 row khoảng 2,0 MB. Browser harness chặn Blob để lấy đúng ZIP do ứng dụng tạo vì không bắt được sự kiện download hoàn tất.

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
| CMP-06 | Exact/wildcard ignore path, nhiều rule chồng lặp, bật/tắt | Token path khớp property/index; `[*]` chỉ khớp array index; overlap không đếm trùng và ignored rows vẫn có thể xem/xuất. |
| CMP-07 | Invalid JSON, file >10 MiB, depth >128, >200,000 values | Báo lỗi rõ ràng; UI không hiển thị kết quả cũ như kết quả mới. |
| CMP-08 | CSV/JSON Difference Report | Header, escaping, rows, metadata và summary đúng; nguồn không bị sửa. |
| CMP-09 | Large synthetic object | Engine trả đủ 20,000 values; UI phân trang 100 rows/page, export không bị giới hạn bởi trang hiện tại. |
| CMP-10 | File vs Template có root array | Full JSON Structural mặc định xét toàn bộ root theo thứ tự; TITAN Job-Aware là lựa chọn nâng cao; Legacy First Job Only chỉ xét phần tử đầu trong Advanced Options. |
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

## Phase 4C revision — Audit extraction and Compare Ignore Rules

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| REV-01 | Audit upload root object/root array nhiều Job | Shared extractor lấy mọi Job, Video/Audio Track, Variant, Format Configuration, Muxer Profile và mapping; không chỉ phần tử đầu. |
| REV-02 | Audit Inspect table và CSV | Một hàng summary phù hợp mỗi profile/variant; giữ đủ legacy columns và CSV ordering, bổ sung audio/output fields; không tạo parameter-per-row. |
| REV-03 | Audit search/filter/sort/resize/horizontal scroll | Các thao tác chỉ ảnh hưởng bảng hiển thị; extraction không mất dữ liệu/column. |
| REV-04 | Full JSON Structural default | Toàn root array/object và H264/H265 Job đều được so sánh; array order được giữ. |
| REV-05 | TITAN Job-Aware, tên Job/Template khác nhau | Ghép theo stable identity trước, sau đó verified codec/Track/Variant/Format/Muxer structure khi candidate duy nhất. |
| REV-06 | H264/AVC, H265/HEVC aliases; MPEG-4; nhiều Job cùng codec | Chỉ các alias đã xác minh được normalize; MPEG-4 remains distinct; structural non-unique candidates là Ambiguous/Unmatched. |
| REV-07 | Bitrate/GOP chỉ thay đổi, Job reorder | Job vẫn ghép theo identity/verified structure; các giá trị đang audit không làm candidate bị loại. |
| REV-08 | Preset Ignore Rules root array/object | Chỉ property/token path phù hợp được ignore; wildcard khớp array index, không khớp chuỗi index hay field URL ngoài pattern. |
| REV-09 | Output nested multi-index wildcard, Source/Reference Job reorder | Tất cả matching nested output paths được bỏ qua; source/reference indices độc lập; Job coverage giữ nguyên. |
| REV-10 | Exact path, custom wildcard, overlapping selected rules | Paths tokenize an toàn; overlapping rules chỉ tính một lần; ignored rows/rules giữ trong review/export. |
| REV-11 | Ignore from result row exact/across Jobs | Copy path và thêm exact/wildcard rule dùng cùng token semantics; kết quả cập nhật mà không rerun Job matching. |
| REV-12 | CSV/JSON reports có ignored rows và unmatched Jobs | Export giữ ignore rules/values, summary và unmatched/ambiguous Job overview; filters/pagination không cắt report. |

`tests/regression/advanced-compare.test.mjs` kiểm tra token wildcard, root fallback, reordered paths, overlap, codec aliases/MPEG-4, fallback structure, bitrate/GOP changes và manual ambiguity. `tests/regression/audit-profile-display.test.mjs` kiểm tra multi-Job/Track/Variant/Format/Muxer extraction và legacy CSV columns.

### Execution — Phase 4C revision

- `templates:sync`: PASS, không phát hiện thay đổi/JSON invalid. `typecheck`, `lint`, `build`: PASS.
- `test:regression`: PASS 61/61; `test:templates`: PASS 5/5; Golden Master giữ nguyên.
- Browser với dữ liệu synthetic: Audit trích xuất 60 profile rows qua hai Job; tìm kiếm/lọc/sort/CSV hoạt động. Compare hiển thị Full Structural mặc định; rule output wildcard giảm active diff một giá trị, ignored row xem lại được và CSV/JSON export actions hoạt động.
- Browser manual mapping: fixture có hai Job identity trùng bắt đầu ở 0 paired/4 ambiguous/0% coverage. Ánh xạ Source Job 1 ↔ Reference Job 1 tạo cặp Manual; Job còn lại được ghép tự động khi đã là candidate duy nhất. Kết quả là 2/2 paired, 100% coverage và 18 giá trị matched; thao tác chỉ chạy trên dữ liệu synthetic.
- Responsive: viewport 390px không tạo tràn ngang document; Sidebar chuyển từ Audit sang Compare bình thường.
- Không dùng file cấu hình thực tế; screenshot synthetic được chụp trong session, không lưu vào repository.

## Smart Audit Profile — Phase 4C historical scope (UI superseded)

Các UI scenarios Current Template/Saved Standard bên dưới là lịch sử Phase 4C và không thuộc acceptance của Audit Profile hiện tại. Matching/report engines vẫn có regression riêng; không được coi đó là xác nhận các controls đang hiện diện trên route.

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| SA-01 | Inspect root object một Job và root array nhiều Job | Tất cả Job, Track, Variant, Format Configuration, Muxer Profile và Mapping phía sau phần tử đầu đều được trích xuất. |
| SA-02 | H264/AVC và H265/HEVC, nhiều Job cùng codec | Job/codec giữ riêng; không gộp theo codec hoặc resolution. |
| SA-03 | Chỉ thay đổi ở Job thứ hai, Video Track thứ hai hoặc mapping phía sau | Mismatch/coverage chỉ ra đúng entity; regression bảo vệ khỏi first-item-only. |
| SA-04 | Job reorder, Missing/Extra Job | Multi-Job matcher giữ identity; unresolved Job được báo và coverage không đầy đủ. |
| SA-05 | Duplicate/thiếu identity cho Job/Track/Variant/Format/Muxer | Ambiguous hoặc Unmatched; không PASS theo index/resolution; manual mapping hợp lệ có thể giải quyết ambiguity. |
| SA-06 | Nhiều Audio Track/Variant và codec-specific bitrate branches | Mọi nhánh trích xuất được; Audio PID/language/codec giữ nguyên nguồn. |
| SA-07 | Format Configuration, Muxer Profile và video/audio mappings | Duyệt toàn bộ config/profile/mapping; mapping target được remap qua Track/Variant pair; unresolved targets là UNKNOWN. |
| SA-08 | Missing/Unknown/Not Applicable | Status không bị chuyển thành PASS; Job/Profile/Parameter coverage được tách biệt. |
| SA-09 | Tắt từng nhóm Video/Audio/Output/Other | Chỉ nhóm được chọn được đánh giá; không sinh tolerance hoặc threshold mặc định. |
| SA-10 | Current Template reference | Chọn valid/enabled entry từ shared catalog; lấy template hiện tại trực tiếp, không cần Saved Standard. |
| SA-11 | Saved Standard reference, source hash/revision thay đổi hoặc source missing | Snapshot IndexedDB được đọc-only; drift hiển thị; không tự ghi đè hoặc xóa snapshot. |
| SA-12 | Full Profile CSV, Legacy-compatible CSV, Audit/Mismatch CSV và Audit JSON | Giữ Job/reference identity, coverage, statuses và unmatched; không chứa URL, credentials, UID, State hay DRM key. |
| SA-13 | CSV có dấu phẩy/nháy/newline hoặc formula-leading value | CSV escaping đúng và phòng spreadsheet formula injection. |
| SA-14 | Invalid JSON hoặc lỗi parse/reference | Báo lỗi rõ, không hiển thị report cũ như kết quả mới; actual source không bị sửa. |
| SA-15 | Browser acceptance desktop/mobile ở zoom 100% | Mode selectors, upload, run, category filters, search/filter/sort, mismatch/full results, details, resize, horizontal scroll và pagination dùng được. |
| SA-16 | Compare Current Template/Saved Standard và manual mapping | Reference metadata/drift rõ; thao tác mapping dùng lựa chọn hiển thị; ambiguity giảm sau khi áp dụng mapping. |
| SA-17 | Configurator output và Golden Master trước/sau Smart Audit | Không thay đổi; regression/baseline hiện hành PASS mà không tự cập nhật expected values. |

### Phase 4C — automated coverage

`tests/regression/smart-audit.test.mjs` dùng synthetic data để kiểm thử hierarchy đa Job/Track/Variant/Format/Muxer/Mapping; reorder và mismatch ở Job/Track sau; ambiguity/manual mapping; Missing/Unknown; category filtering; privacy, source immutability và CSV/JSON exports. Live-template test đọc catalog hiện hành động, rồi so số phần tử trích xuất với từng file hợp lệ; không hardcode filename hoặc catalog size.

### Phase 4C — browser acceptance

Thực hiện checklist SA-10, SA-15 và SA-16 trên desktop/mobile với zoom 100%. Chỉ dùng synthetic JSON cho dữ liệu upload/screenshot; không ghi template payload, địa chỉ mạng hoặc cấu hình vận hành vào tài liệu. Các file download có thể xác nhận ở mức serialization/action, nhưng integrated browser harness không đảm bảo artifact đã lưu xuống đĩa.

**Execution:** browser acceptance BLOCKED. Browser automation không giữ được page handle; Edge local trả HTTP 200/SSR có nội dung nhưng viewport hiển thị trống ở cả `/audit` và `/about`. Không thao tác các controls, không dùng force/JavaScript click, không tạo screenshot giả; cần chạy lại SA-10, SA-15, SA-16 trong browser render bình thường trước release.

## Standard Profile Library — Phase 4B

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| SPL-01 | Root object một Job và root array một/nhiều Job | Tất cả Job giữ index/path gốc; không âm thầm bỏ phần tử. |
| SPL-02 | Multi-Job H264/H265 và nhiều Job cùng codec | Mỗi Job giữ riêng; codec/source value không bị chuẩn hóa hoặc gộp. |
| SPL-03 | Nhiều Video Track/Variant, Audio Track/Variant | Mọi node và liên kết track/variant được snapshot đúng; không chỉ lấy item đầu. |
| SPL-04 | Video/audio bitrate, rate-control, frame-rate, GOP, resolution, PID/language, logo/output mapping | Chỉ trường có path thực tế được lưu; giá trị/đơn vị nguồn không bị chuyển đổi. |
| SPL-05 | Field thiếu, null, field không ánh xạ, DRM/Profile Name/Interlace không xác định | Missing, Known null và Unknown được phân biệt; không suy diễn thông số. |
| SPL-06 | Template chứa Input/Outputs/State/UID hoặc credential-like synthetic values | Extracted snapshot/export không chứa các nhánh đó hoặc giá trị nhạy cảm từ chúng. |
| SPL-07 | Template mới, overwrite/hash/revision change, rename hash duy nhất, delete/missing, duplicate hash | Drift status tương ứng; unmatched/ambiguous source không được coi là Current. |
| SPL-08 | Approved Standard khi source thay đổi | Snapshot đã lưu không bị tự ghi đè; compare là read-only; user có thể tạo set mới từ source. |
| SPL-09 | Invalid template shape/invalid JSON | Extractor/import từ chối rõ; không tạo snapshot một phần hoặc giữ kết quả cũ như thành công. |
| SPL-10 | Import/export JSON round-trip, schema không hợp lệ, file vượt 5 MiB | Snapshot hợp lệ round-trip; input sai/oversized bị từ chối trước khi lưu. |
| SPL-11 | Tạo, sửa, duplicate, delete, Draft/Personal Approved | Thao tác chỉ tác động record cá nhân của browser, không thay source/catalog hay user khác. |
| SPL-12 | Reload browser sau khi lưu | Profile sets còn trong IndexedDB; không dựa vào localStorage hoặc server persistence. |
| SPL-13 | So sánh snapshot đã lưu với source hiện tại | Summary/differences theo extracted JSON; không tính output/configuration payload; save snapshot chỉ qua thao tác rõ ràng. |
| SPL-14 | Catalog template thêm/ghi đè/đổi tên/xóa | Selector và drift sử dụng shared catalog mới sau sync, không hardcode filename/count. |
| SPL-15 | Configurator output/Golden Master trước và sau Phase 4B | Không thay đổi; business regression và baseline được duyệt tiếp tục PASS. |

### Phase 4B — automated coverage

Synthetic `Business:` tests bao phủ root object/array, đa Job, Job thứ hai thay đổi, nhiều codec/variant/audio track, missing/unknown/null semantics, sensitive-field exclusion, schema/import/export, drift/rename/missing/ambiguous và snapshot bất biến. `Live template:` test duyệt tất cả entry hợp lệ trong shared catalog và đối chiếu động số Job/Track/Variant; không hardcode số lượng.

### Phase 4B — execution

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; đồng bộ idempotent, không có template invalid hoặc thay đổi mới. |
| `npm.cmd run typecheck` | PASS. |
| `npm.cmd run lint` | PASS; có cảnh báo `next lint` deprecated, không phát sinh lint error. |
| `npm.cmd run test:regression` | PASS, 41/41 business regression. |
| `npm.cmd run test:templates` | PASS, 4/4 live-template checks. |
| Golden Master | PASS, 40/40; không cập nhật baseline. |
| `npm.cmd run build` | PASS; route `/standard-profile-library` được build. |
| Browser acceptance | PASS: tạo snapshot từ shared catalog; compare với source đạt 100% coverage (1 Job, 821 giá trị matched, không có khác biệt); IndexedDB giữ profile sau reload; sửa metadata, duplicate và xóa profile hoạt động. Đã xóa dữ liệu browser acceptance sau kiểm tra. |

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

## Phase 6C.3b — Auto Sync, Rolling Cache & HN First

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| SYNC-01 | Metadata Drive không đổi | Không download và không parse lại XLSX; last-known-good snapshot được giữ. |
| SYNC-02 | Metadata Drive đổi | Download/parse một lần, reconcile theo Event identity và thay source version. |
| SYNC-03 | Manual sync trùng scheduled sync | Một operation thực tế; caller thứ hai nhận cùng in-flight promise. |
| SYNC-04 | Sync timeout/Drive lỗi sau khi từng thành công | Status Stale; snapshot tốt còn trong RAM và có Error/Next Sync. |
| SYNC-05 | Restart rồi Drive lỗi trước sync thành công | Snapshot RAM rỗng; UI hiển thị No Data, không dùng dữ liệu giả. |
| RET-01 | 05:00 Việt Nam | Operational day chuyển đúng tại cutoff; `checklistDate` nguồn không đổi. |
| RET-02 | Event trong current day, 2 ngày trước, future | Được giữ; ngày cũ hơn retention bị loại. |
| RET-03 | Event active vượt retention | Được giữ qua active exception. |
| REC-01 | Sync đổi ID nhưng giữ identity | Reconcile một Event, giữ legacy ID để lifecycle/manual override vẫn áp dụng. |
| HN-01 | Workbook có Event HN và HCM | Chỉ HN xuất hiện trên Wall, list, editor selector, rotation và counters. |
| HN-02 | Event HN dùng backup device Site HCM | Backup node còn trong topology; không bị lọc bởi Event Site. |
| HN-03 | KUMO allocation | KUMO là physical topology node; không có monitoring Connected/Normal giả. |
| AUTH-01 | Viewer gọi Sync hoặc user không đăng nhập đổi source | Backend trả unauthorized; không mutate scheduler config/snapshot. |

Automated `Business:` coverage mới nằm trong `drive-sync-phase6c3b.test.mjs`; các provider/role tests hiện có tiếp tục kiểm tra unchanged metadata, metadata validation và role boundary.

## Phase 6D.3b — TITAN Live Single Device Connector

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| TL-01 | Real polling flag không bật hoặc config thiếu | Provider không được tạo; không gửi request; UI giữ No Data/Unknown. |
| TL-02 | Allowlist có device khác/thiếu `hn-transcoder-191` | Configuration bị từ chối; không fallback theo suffix/subnet. |
| TL-03 | Base URL không khớp management address từ private inventory | Provider bị từ chối. |
| TL-04 | TLS verification bị cấu hình tắt | Provider bị từ chối. |
| TL-05 | 401/403, 404, invalid JSON/schema, timeout | Error được phân loại; credential/raw response không lộ; last-valid state được giữ. |
| TL-06 | Missing CPU/RAM | Giá trị giữ null/dash; không chuyển thành zero. |
| TL-07 | Service configured nhưng Stopped/Offline | Không được tính Running Job. |
| TL-08 | Unknown alarm severity/input-output status | Không suy thành critical/healthy; giữ semantics conservative. |
| TL-09 | Single in-flight provider observation | Scheduler single-flight/concurrency 1, không request theo browser/Event/node. |
| TL-10 | Other provider/device failure | Failure isolation; 50 device còn lại giữ policy/state hiện có. |
| TL-11 | Live single-device UAT | Đối chiếu version/CPU/RAM/jobs/alarms/input-output với giao diện thiết bị, GET-only, không control state. |

Automated synthetic coverage nằm trong `monitoring-core.test.mjs`. TL-11 là
blocker chờ owner cấu hình base URL và Basic-auth credential trên server local;
không được mô phỏng thành PASS khi chưa có cấu hình.

## Phase 6D.1 — Device Inventory & Resolver

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| INV-01 | Synthetic inventory HN/HCM | 51 total, HN 28, HCM shared 23. |
| INV-02 | Duplicate ID hoặc management address | Validation fail rõ ràng, không load. |
| INV-03 | Inventory không cấu hình/đường dẫn invalid | `Inventory Not Configured`; không hiển thị 51 thiết bị giả. |
| RES-01 | Exact management IP | Resolve đúng canonical device identity. |
| RES-02 | Suffix thiếu context / đủ site+block | Thiếu context không chọn; đủ context resolve duy nhất. |
| RES-03 | Suffix nhiều candidate | Ambiguous, không tự chọn. |
| RES-04 | Multicast allocation | OutOfScope; không suy control IP. |
| RES-05 | Một device có nhiều Job | Jobs cùng physical device identity. |
| HN4-01 | GW64/Transcoder Backup/NEA .223-.224 HCM | Cross-site shared devices resolve cho Event HN. |
| HN4-02 | HCM Decoder/Encoder | OutOfScope khỏi active inventory. |
| HN4-03 | KUMO | PhysicalOnly, không vào monitoring inventory. |
| UI4-01 | Search/filter/detail | Site/Block/Product filter và Device Detail hoạt động; Unknown được giữ Unknown. |
| SEC4-01 | Không có session / Viewer / Operator / Admin | Inventory chỉ Viewer+ được đọc; không có path mutation endpoint. |

## Phase 6D.1b — Deterministic Resolver Enhancement

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| R1-01 | HCM Backup exact IP hoặc verified suffix, site inherited | Resolve duy nhất HCM Transcoder; Event Site HN không đổi. |
| R1-02 | Explicit Device Site conflict / unknown suffix / multicast | Giữ Unresolved; không override/fuzzy/add device. |
| R2-01 | KUMO chỉ có trong raw role hoặc source column | PhysicalOnly; không monitoring state. |
| R3-01 | Nimble logical candidate / valid physical evidence | LogicalSignal khi thiếu physical evidence; physical evidence vẫn được resolve độc lập. |
| R4-01 | Generic NEA có/không Channel | LogicalGroup PendingDiscovery/MissingChannelIdentity; verified IDs rỗng. |
| R4-02 | NEA exact physical IP/alias | Physical Resolved không chuyển thành LogicalGroup. |
| MET-01 | LogicalGroup/PhysicalOnly/LogicalSignal | Không cộng vào resolved physical; rate và coverage tính riêng. |

## Phase 6D.2a — Monitoring Core Framework

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| MON-01 | Inventory policy count | 31 continuous, 20 HCM event-driven; unresolved/logical/KUMO không tạo task. |
| MON-02 | Nhiều Event dùng một device | Một task/device/provider/capability; Event ended không tắt nếu Event khác còn active. |
| MON-03 | Concurrent tick, timeout, retry | Single-flight, concurrency bounded, abort/timeout, retry tối đa và backoff. |
| MON-04 | Cache success/failure/stale/no-data | Latest valid giữ nguyên; failure không ghi zero; stale TTL và out-of-order reject. |
| MON-05 | Missing/unsupported/idle/HTTP success | Missing != zero, Unsupported != unhealthy, Idle != unreachable, success != healthy. |
| MON-06 | Provider offline/auth failure | Không biến mọi device thành unreachable/hardware failure. |
| MON-07 | Monitoring API authorization | Viewer+ đọc projection; unauthorized 401; raw provider data/credentials không expose. |
| MON-08 | No real HTTP connector | Test/fake adapter only; no device request hoặc polling thật. |

## Phase 6D.2b — Shared Workspace State

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| WS-01 | Hai client edit cùng revision | Một write thành công; client khác nhận 409 + state mới. |
| WS-02 | Restart/corrupt JSON | Restart reload state; corrupt file báo unavailable, không silent overwrite. |
| WS-03 | End/Hide/Restore/tombstone | Mọi client refresh cùng state; hidden Event không tái xuất sau sync. |
| WS-04 | Drive source Admin change | Allowlist validated, persisted, scheduler restart recovery; Operator bị từ chối. |
| WS-05 | Retention current/2 days/future/active exception | Chỉ state ngoài policy bị cleanup; source config giữ nguyên. |
| WS-06 | LocalStorage migration | Confirmed import idempotent; không ghi đè server entry hiện hữu. |
| WS-07 | Event-driven monitoring eligibility | Future/ended/hidden không poll; shared device còn Event active vẫn eligible. |
| WS-08 | Server unavailable/cross-origin/unauthorized | UI không báo mutation success; backend trả 401/403/409 phù hợp. |

## Phase 6D.2c — Monitoring UI Integration

| ID | Kịch bản | Kết quả mong đợi |
|---|---|---|
| MUI-01 | Add Node chưa Save, monitoring refresh nhiều lần | Draft node không bị reset; layout/editor state độc lập monitoring. |
| MUI-02 | Monitoring fetch lỗi/timeout | Last-valid state giữ lại, UI stale/unavailable; graph không reset. |
| MUI-03 | CPU/RAM/Temperature/running Jobs missing | Hiển thị dash/Unknown, không zero/healthy. |
| MUI-04 | KUMO/Nimble/NEA LogicalGroup | Không inherit physical observation. |
| MUI-05 | Một physical device ở nhiều Event | Một projection dùng chung theo stable device ID. |
| MUI-06 | Checklist Job vs observed running Job | Checklist count không hiển thị như Running Job. |
| MUI-07 | Settings engine status | Real polling false, provider/task/cache/policy chỉ read-only. |
| MUI-08 | Existing rotation/pin | Monitoring refresh không đổi Event selection/pin/rotation behavior. |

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
