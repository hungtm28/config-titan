# Báo cáo Phase 4B — Standard Profile Library

## Tóm tắt

Phase 4B thêm thư viện profile chuẩn cá nhân, trích xuất từ Shared Template Catalog dùng chung. Trang `/standard-profile-library` chỉ đọc template/catalog; profile set do người dùng tạo được lưu cục bộ trong IndexedDB của browser.

Validation kỹ thuật và final browser UI acceptance hoàn tất trên branch `feature/profile-library`. Standard Profile Library là công cụ tùy chọn lưu snapshot cá nhân, không phải nguồn quy chuẩn bắt buộc. Đề xuất Phase 4B dùng Current Template làm reference mặc định cho module kiểm tra tương lai đã được supersede: Advanced JSON Compare hiện là công cụ chính để đối chiếu, còn Audit Profile chỉ trích xuất/tổng hợp. Không thay đổi Configurator, nội dung template, JSON output, Golden Master, dependencies hoặc App Version v0.3.0. JSON Template Standard vẫn là V13. Không commit, push hoặc deploy.

## Mô hình dữ liệu

`StandardProfileSet` được kiểm tra bằng schema strict có version. Mỗi set lưu:

- Standard ID/Name, Service Type, Description, Standard Version.
- Nguồn template: filename, display name, Content Hash và Template Revision.
- Approval Status cá nhân (`draft` hoặc `approved`) cùng Created/Updated timestamps.
- Danh sách Job. Mỗi Job giữ source index/path, Name, Template Name, codecs, extraction warnings, toàn bộ Video/Audio Tracks, Variants và muxer Profiles.
- Muxer Profile giữ output type/disabled state và danh sách video/audio track mappings theo TrackIdx/VariantIdx.

Quan hệ Job → Track → Variant → muxer profile/mapping được bảo toàn; không gộp profile theo codec hoặc resolution. Giá trị kỹ thuật được lưu theo trạng thái `known` (giữ cả raw value và source path), `missing`, `unknown` hoặc `not-applicable`.

## Phạm vi trích xuất

Engine duyệt toàn bộ root array hoặc root object, mọi Job, Video/Audio Track, Variant và muxer profiles. Các field được whitelist khi có trong cấu trúc nguồn gồm:

- Video: codec, bitrate giữ nguyên giá trị/đơn vị nguồn, rate-control mode/setting, frame type, GOP size, frame-rate fields, resolution/width/height, B-frame bounds/configuration, video quality, PID/bitrate mode của track và trạng thái logo.
- Audio: bitrate mode, codec-specific bitrate fields khi có căn cứ, language, PID và variants.
- Muxer/output: output type, disabled state, các mapping tới track/variant.

Không chuyển đổi hoặc suy diễn đơn vị bitrate, GOP hay frame rate. Với resolution `Custom`, `baseResolution` được ghép từ width/height khi cả hai giá trị có trong nguồn.

### Thông tin chưa xác định hoặc không áp dụng

- CPU Tuning được đánh dấu Missing vì chưa có field nguồn được hỗ trợ.
- Progressive/Interlaced và DRM Enabled được đánh dấu Unknown khi cấu trúc được hỗ trợ không đủ căn cứ; không suy luận từ field gần nghĩa.
- Profile Name được đánh dấu Missing khi muxer profile hiện hành không cung cấp field đó.
- Audio bitrate branch không thuộc codec branch đang có được đánh dấu Not Applicable; field thiếu trong branch có liên quan vẫn được biểu diễn riêng.
- Không snapshot Input, Outputs, State, UID, URL vận hành, DRM payload/key hay credential.

## Catalog, drift và lưu trữ

- Selector sử dụng Shared Template Catalog hiện tại; không quét thư mục riêng hoặc tạo catalog thứ hai. Chỉ template hợp lệ/được bật mới có thể làm nguồn extraction.
- Drift dựa trên filename, Content Hash và Revision; hỗ trợ Current, Source Updated, Source Renamed (chỉ khi hash nhận diện duy nhất), Source Missing, Source Match Ambiguous và Source Unavailable.
- Snapshot là bản độc lập. Thay đổi/xóa template không tự ghi đè hoặc xóa profile set đã tạo; so sánh với source hiện tại chỉ đọc.
- Persistence dùng IndexedDB cục bộ, không dùng localStorage, cloud database hay API. Import/export JSON strict; import giới hạn 5 MiB. Dữ liệu cá nhân không đồng bộ giữa browser/người dùng và không phải chuẩn được phê duyệt chính thức.
- UI hỗ trợ tạo từ template, sửa metadata cá nhân, duplicate, delete, Draft/Personal Approved, tìm kiếm/lọc/sắp xếp, xem chi tiết, compare drift và import/export. Không có thao tác website để sửa template hoặc catalog chính thức.
- Việc thêm, sửa, ghi đè hoặc xóa template không buộc người dùng tạo/cập nhật snapshot cá nhân. Drift chỉ thông báo trạng thái nguồn; snapshot cũ được giữ độc lập.

## Quyết định reference và phạm vi Phase 4C

- Current Template trong Shared Template Catalog là nguồn reference mặc định của các module kiểm tra trong tương lai.
- Saved Standard Profile là nguồn tùy chọn do người dùng chọn; thư viện không phải chuẩn dùng chung và không bắt buộc phải được khởi tạo.
- Phase 4C Smart Audit chưa được triển khai. Yêu cầu cho phase tương lai là hỗ trợ cả Current Template (mặc định) và Saved Standard Profile (tùy chọn).
- Profile Extraction Engine, types, drift detection, IndexedDB repository và import/export hiện có được giữ nguyên.

## Audit Profile hiện tại — ghi nhận, không sửa

Đọc [page.tsx](../src/app/audit/page.tsx):

- Root array chỉ lấy phần tử đầu tiên tại dòng 141; các Job sau trong array bị bỏ qua.
- Chỉ lấy `Device.Template.Tracks.VideoTracks[0]` tại dòng 143; các Video Track sau không được đưa vào kết quả.
- Mỗi muxer profile chỉ đọc mapping video đầu tiên (`TracksMapping.VideoTrackList[0]`) tại dòng 152; mapping bổ sung không được xét.
- Chỉ Format Configuration đầu tiên có `Type === "Multi TS"` được chọn tại dòng 147; các cấu hình phù hợp tiếp theo bị bỏ qua. Các muxer profile trong cấu hình được chọn thì được duyệt.
- Đây là mô tả hành vi hiện tại, không phải thay đổi Phase 4B; Audit Profile chưa được sửa.

## Kết quả kiểm thử

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; đồng bộ idempotent, không có template invalid hoặc thay đổi mới. |
| `npm.cmd run typecheck` | PASS. |
| `npm.cmd run lint` | PASS; chỉ có cảnh báo CLI `next lint` deprecated. |
| `npm.cmd run test:regression` | PASS, 41/41 business regression. |
| `npm.cmd run test:templates` | PASS, 4/4 live-template checks. |
| Golden Master | PASS, 40/40; không cập nhật baseline. |
| `npm.cmd run build` | PASS; route `/standard-profile-library` được build. |
| Browser acceptance — desktop 1440×1000, zoom 100% | PASS bằng click/type/file chooser thông thường: create, view details, edit/save, duplicate/delete/confirm, compare, import/export, search/filter/sort. Compare với template đạt 100% coverage (1 Job, 821 giá trị matched, 0 khác biệt). |
| Browser acceptance — mobile 390×844, zoom 100% | PASS bằng thao tác chuột/keyboard thông thường: create, view details, edit form, duplicate/delete/confirm, compare, import/export, search/filter/sort. |
| Horizontal scroll và resize columns | PASS trên desktop và mobile bằng thao tác mouse wheel/drag thông thường; document không tràn ngang ở viewport mobile. |
| Pointer interception review | Không tái hiện `intercepts pointer events` sau điều hướng lại ở zoom 100%. Lỗi cũ xuất hiện trong browser page state đã bị thay CSS zoom/scroll để chụp ảnh; không xác nhận được lỗi giao diện thực tế. Không dùng `force:true` hoặc `button.click()` cho các acceptance actions. |
| Browser download | Click Export JSON bằng UI desktop/mobile thành công; integrated browser không cung cấp file download để xác minh nội dung file đã lưu. Import file JSON hợp lệ qua file chooser thành công; serialization/import-export round-trip được kiểm tra tự động. |
| Test data cleanup | Đã xóa các profile cá nhân synthetic sau khi kiểm thử; thư viện browser trở về 0 profile sets. |

Regression synthetic bao phủ root object/array, nhiều Job/codec/variant/audio track, thay đổi Job thứ hai, missing/unknown/null, loại trừ field nhạy cảm, import/export, drift, source rename/delete/overwrite, snapshot bất biến và không làm đổi Configurator output. Live extraction kiểm tra động các template hợp lệ trong catalog, không hardcode số lượng.

## Ảnh giao diện

![Standard Profile Library — browser acceptance](./standard-profile-library.png)

Ảnh chụp tại desktop viewport, zoom 100%, sau khi xóa dữ liệu kiểm thử browser; trang thể hiện extraction từ catalog, lưu trữ cá nhân cục bộ và trạng thái thư viện rỗng.

## File thay đổi

- `AGENTS.md`
- `config/template-catalog.state.json`, `public/templates/index.json` — metadata được đồng bộ; không thay đổi file template.
- `docs/ARCHITECTURE.md`, `docs/CHANGELOG.md`, `docs/FEATURES.md`, `docs/PROJECT_CONTEXT.md`, `docs/ROADMAP.md`, `docs/TEST_CASES.md`
- `docs/STANDARD_PROFILE_LIBRARY_REPORT.md`, `docs/standard-profile-library.png`
- `package.json` — cập nhật selector `test:templates`; không thay đổi dependencies hoặc version.
- `src/app/standard-profile-library/page.tsx`
- `src/components/standard-profile-library.tsx`
- `src/lib/navigation.ts`
- `src/lib/standard-profiles/compare.ts`, `drift.ts`, `extractor.ts`, `import-export.ts`, `repository.ts`, `types.ts`
- `tests/regression/standard-profile-library.test.mjs`

## Giới hạn còn lại

- Profile sets chỉ tồn tại trong IndexedDB của browser hiện tại; không có đồng bộ/backup tự động giữa thiết bị.
- `Approved` là nhãn cá nhân, không phải quy trình phê duyệt chính thức hay thư viện chuẩn dùng chung.
- Một số thông số vẫn Unknown/Missing cho đến khi có field mapping được xác minh từ template thực tế.
- Validation tải xuống file trong browser automation chưa được dùng để kiểm chứng file export đã lưu trên đĩa; serialization/import-export round-trip được kiểm tra tự động.
- Security & Access Control vẫn Deferred; Phase 4B không thay đổi chính sách phục vụ static template hiện hữu.
- Audit Profile hiện bỏ qua Job phía sau trong root array, Video Track phía sau, mapping video sau phần tử đầu và Format Configuration Multi TS sau cấu hình khớp đầu tiên. Chưa sửa; Smart Audit là phase riêng.
