# Báo cáo Audit Profile và Smart Audit engines

## Current revision — Audit extraction-only

Định hướng mới đặt Advanced JSON Compare làm công cụ chính để tìm sai lệch. Route `/audit` chỉ còn upload JSON, trích xuất/tổng hợp thông số, search/filter/sort/resize/horizontal scroll và CSV export. Current Template Audit, Saved Standard Audit, matching UI, manual mapping, coverage và parameter PASS/MISMATCH UI tạm hoãn. Shared extraction/matching/report engines và Standard Profile Library vẫn được giữ độc lập.

- Root cause của Job Coverage 0% trước đây: fallback ghép cặp phụ thuộc vào Job/Template name identity; khi Configurator đổi cả hai tên, codec được phát hiện nhưng không được dùng cùng cấu trúc kỹ thuật để tìm candidate. Compare hiện dùng stable identity, verified codec và Track/Variant/Format/Muxer structure; bitrate/GOP không phải điều kiện ghép. Non-unique candidate vẫn là Ambiguous/Unmatched.
- H264/AVC và H265/HEVC được canonicalize theo alias đã xác minh. MPEG-4 không bị coi là AVC.
- Audit table được chiếu từ shared extractor qua `standard-profiles/audit-display.ts`; các cột CSV legacy được giữ trước, thông tin Audio/Output/Format mới được bổ sung sau. Mỗi row là summary profile/variant, không phải một parameter.
- Validation của revision này và browser acceptance được ghi ở cuối báo cáo sau khi chạy đầy đủ. Các phần Phase 4C bên dưới là lịch sử triển khai Smart Audit UI trước khi direction thay đổi, không mô tả giao diện Audit hiện hành.

### Revision validation

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; lần đồng bộ cuối không phát hiện thay đổi catalog hoặc JSON invalid. |
| `npm.cmd run typecheck` / `npm.cmd run lint` | PASS; lint chỉ in cảnh báo deprecation có sẵn của `next lint`. |
| `npm.cmd run test:regression` | PASS, 61/61. Hai kỳ vọng test Smart Audit cũ được chỉnh theo shared matcher mới: Job đổi tên vẫn có thể ghép khi cấu trúc/codec tương thích duy nhất; candidate không duy nhất vẫn Ambiguous/incomplete. |
| `npm.cmd run test:templates` | PASS, 5/5; Golden Master/live output checks PASS, không cập nhật baseline. |
| `npm.cmd run build` | PASS; `/audit`, `/compare` và các route hiện tại build thành công. |
| Browser — Audit | PASS với synthetic input hai Job/60 profile: bảng summary render; search trả 30 HEVC rows; Job filter, codec sorting và CSV export action hoạt động; sidebar chuyển sang Compare thành công. |
| Browser — Compare | PASS với synthetic JSON: Full JSON Structural là mặc định; kết quả ban đầu 7 giá trị (2 Matched, 5 Modified). Áp dụng wildcard output URL giảm một giá trị khỏi active diff, hiển thị một ignored value và cho phép xem lại row. CSV/JSON export actions hoạt động. Với fixture duplicate identities, manual mapping Source Job 1 ↔ Reference Job 1 xử lý ambiguity; Job còn lại ghép duy nhất, coverage tăng từ 0% lên 100% và overview ghi rõ phương thức ghép. |
| Browser — responsive | Với viewport yêu cầu 390px, client width đo được 380px do scrollbar; document/body đều 380px nên không tràn ngang. Đã khôi phục viewport desktop. |

View Details no longer exists in the `/audit` workflow after this revision, so the former Smart Audit dialog benchmark is not applicable. A screenshot of the Compare results with synthetic data was captured in the session; no screenshot or uploaded configuration was added to the repository. No production/user configuration was used for browser testing.

## 1. Kết luận

Smart Audit đã được triển khai tại route `/audit`, tái sử dụng Profile Extraction Engine và Shared Template Catalog. Ba chế độ là Inspect Profiles, Audit against Current Template (mặc định khi mở trang) và Audit against Saved Standard (snapshot cá nhân tùy chọn). Automated validation PASS; browser acceptance desktop/mobile chưa thể xác nhận do Edge hiển thị vùng nội dung trống trong môi trường hiện tại. Phase chưa đủ điều kiện nghiệm thu UI cuối cùng.

Giữ App Version `v0.3.0`, JSON Template Standard `V13`, Configurator output, template JSON, Golden Master và dependency versions. Không commit, push hoặc deploy.

## 2. Giới hạn Audit cũ

| Giới hạn trước Phase 4C | Kết quả |
|---|---|
| Chỉ đọc Job đầu tiên trong root array | Đã xử lý: extractor nhận root object hoặc toàn bộ root array. |
| Chỉ đọc Video Track đầu tiên | Đã xử lý: duyệt toàn bộ Video Track và Variant; Audio Track/Variant cũng được trích xuất đầy đủ. |
| Chỉ đọc video mapping đầu tiên | Đã xử lý: trích xuất toàn bộ video/audio Track Mapping và so theo quan hệ Track/Variant đã ghép. |
| Chỉ chọn Format Configuration `Multi TS` đầu tiên | Đã xử lý: duyệt tất cả Format Configuration và mọi Muxer Profile bên trong. |
| Phụ thuộc vào index để ghép output/profile | Đã thay bằng matching theo identity và target relation; index không được dùng riêng để ghép entity. |

## 3. Kiến trúc và luồng dữ liệu

```text
Actual JSON upload ── browser File API ─────┐
Shared Template Catalog ── valid/enabled ───┼─ Smart Audit Workspace
Saved Standard ── IndexedDB, read-only ─────┘        │
                                                     ├─ standard-profiles/extractor.ts
                                                     ├─ comparison/job-matching.ts
                                                     ├─ smart-audit/engine.ts
                                                     └─ smart-audit/export.ts
```

- Inspect Profiles chỉ cần actual JSON; không cần chọn reference.
- Current Template được đọc từ Shared Template Catalog hiện tại. Không yêu cầu người dùng tạo Standard Profile mỗi lần template đổi.
- Saved Standard đọc snapshot cá nhân trong IndexedDB; Audit không ghi hoặc tự cập nhật snapshot. Hash/revision drift được thể hiện trong reference metadata.
- Upload, extraction, comparison và export chạy trong browser. Không gửi actual JSON tới API/Server Action hoặc dịch vụ AI. Không có API/Server Action ghi catalog hay template.
- File upload dùng `parseJsonDocument` hiện có: JSON syntax được báo lỗi rõ, giới hạn kích thước 10 MiB, độ sâu 128 và 200.000 node được áp dụng trước extraction.
- Engine tái sử dụng `compareStandardProfileJobs` từ Multi-Job matcher. Entity phía dưới được ghép theo identity duy nhất; khi identity trùng/thiếu, giữ Ambiguous/Unmatched thay vì báo PASS.
- Manual mapping hỗ trợ Job, Video/Audio Track, Variant, Format Configuration và Muxer Profile. Track Mapping được quy về cặp Track/Variant đã ghép; mapping target không phân giải được tạo hàng UNKNOWN.
- Coverage Job, Profile và Parameter được tính riêng. Các status gồm PASS, MISMATCH, MISSING, EXTRA, UNKNOWN, NOT APPLICABLE, UNMATCHED và AMBIGUOUS; Inspect dùng thêm INSPECTED. Coverage chưa đầy đủ không được diễn giải thành kiểm định hoàn tất.

### Matching identity

- Job: Multi-Job Matching Engine hiện có và mapping thủ công.
- Video Track: PID, Stream Identifier, rồi fingerprint codec/variant khi duy nhất.
- Audio Track: PID, Stream Identifier, rồi codec/language/variant shape khi duy nhất.
- Video Variant: Variant PID, rồi codec/rate-control/frame-rate identity khi duy nhất.
- Audio Variant: nhánh codec-specific đã biết; trường hợp không duy nhất cần manual mapping.
- Format Configuration: type nếu duy nhất; trùng type là Ambiguous.
- Muxer Profile: Program Number, sau đó type/disabled/TS bitrate identity nếu duy nhất.
- Track Mapping: so target sau khi áp dụng các cặp Track/Variant; không ghép bằng mapping array index. Nếu mapping bị lặp hoặc target chưa phân giải, kết quả không phải PASS.

## 4. Thông số đã trích xuất

Extractor dùng whitelist trên schema TITAN thực tế và giữ giá trị/đơn vị nguồn:

| Nhóm | Trường được trích xuất |
|---|---|
| Video Track | PID (identity), Bitrate Mode, Stream Identifier (identity), Logo Enabled. |
| Video Variant | Codec, Bitrate, Rate Control Mode/Rate Control, Frame Type, GOP Size, Frame Rate/Numerator/Denominator, Resolution/Base Resolution, Width/Height, B-frame Min/Max/Hierarchical, Video Quality, Logo Enabled. |
| Audio Track | PID, Stream Identifier (identity), Language, Codec và Variant data. |
| Audio Variant | Các bitrate branch có trong nguồn: AAC, Dolby, MPEG-L2, MPEG-H, Passthrough và Dolby Passthrough. Branch codec-specific không áp dụng được biểu thị Not Applicable khi có căn cứ. |
| Format Configuration / Muxer | Format Type, Profile Name (hiện Missing), Disabled, Program Number, TS Bitrate, HLS Layout, Insert DVB AU Packets, video/audio mapping counts, toàn bộ TrackIdx/VariantIdx mapping. |
| Job / Other | Job/Template identity; DRM Enabled chỉ khi có field mapping xác định; nếu không thì Unknown. |

### Trường chưa đủ căn cứ

- CPU Tuning được biểu thị Missing vì chưa có đường dẫn nguồn đã xác minh.
- Progressive/Interlaced và DRM Enabled là Unknown khi template không có field mapping rõ ràng.
- Muxer Profile Name hiện Missing nếu không có trong cấu trúc được trích xuất.
- Không chuyển đổi đơn vị Bitrate, GOP hoặc Frame Rate; không tự đặt tolerance.
- Không suy diễn mapping khi Track/Variant identity thiếu hoặc trùng. Không gộp profile theo resolution/codec.
- Video PID, Variant PID và Stream Identifier chỉ dùng hỗ trợ identity, không hiển thị như thông số Audit; Audio PID có thể được kiểm tra trong nhóm Audio.
- Input, Output URL, credentials, UID, State, logo filename và DRM key không được đưa vào snapshot/report. Legacy cột `Output` thể hiện Output Type, không phải URL.

## 5. UI và exports

Đã triển khai các thành phần UI: mode selector; upload file; template/snapshot reference selector; category toggles Video/Audio/Output/Other; Run/Inspect; Job/Profile/Parameter coverage; status counts; manual mapping controls; search, Job/Codec/Profile/Category filters; mismatch-only/full-results; expandable details; sticky header; resizable columns; horizontal scroll; pagination.

Giữ các cột Audit legacy quan trọng và Legacy-Compatible CSV. Export bổ sung Full Profile CSV, Audit Report CSV, Mismatch CSV và Audit Report JSON. Report exports giữ reference metadata, coverage, Job identity và unresolved statuses; CSV formula-leading values được escape.

### Browser acceptance

**BLOCKED — chưa PASS.** Browser automation trả page handle không hợp lệ khi đọc/điều khiển. Edge cục bộ nhận HTTP 200 và server-rendered HTML có nội dung Smart Audit, nhưng viewport trống ở cả `/audit` và `/about`; vì vậy không thể kiểm tra pointer interception, mode interaction, table actions hay desktop/mobile behavior. Không dùng `force:true` hoặc `button.click()`; không tạo ảnh giả. Chưa có ảnh desktop/mobile được lưu trong repository. Cần chạy lại acceptance checklist SA-10, SA-15, SA-16 tại [TEST_CASES.md](TEST_CASES.md) trong browser render bình thường trước khi release.

## 6. Kết quả kiểm thử

Các lệnh được chạy lần lượt theo thứ tự yêu cầu:

| Lệnh/kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; 18 template hiện hành, 18 Configurator-ready, 0 invalid, không có thay đổi phát hiện được. Số lượng lấy từ kết quả lần chạy, không hardcode trong logic. |
| `npm.cmd run typecheck` | PASS. |
| `npm.cmd run lint` | PASS; không có lint error/warning. CLI in cảnh báo `next lint` deprecated. |
| `npm.cmd run test:regression` | PASS, 52/52 Business tests; gồm 11 Smart Audit tests. |
| `npm.cmd run test:templates` | PASS, 5/5 Live-template checks. |
| Golden Master | PASS, 40/40 vectors hiện có: 22 business + 18 catalog template. Không cập nhật baseline. |
| `npm.cmd run build` | PASS; production build hoàn tất và route `/audit` được build. Dev server đã dừng trước build để không dùng chung `.next` đồng thời. |
| Browser acceptance desktop/mobile | BLOCKED bởi browser rendering/integration, như mô tả ở trên; không tính là PASS. |

Node cũng phát thông báo deprecation `module.register()` trong test runner; không làm suite thất bại.

## 7. Files liên quan Phase 4C

**Logic/UI/test được thêm hoặc mở rộng:**

- `src/app/audit/page.tsx`
- `src/components/smart-audit-workspace.tsx`
- `src/lib/smart-audit/types.ts`
- `src/lib/smart-audit/engine.ts`
- `src/lib/smart-audit/export.ts`
- `src/lib/standard-profiles/extractor.ts`
- `src/lib/standard-profiles/types.ts`
- `src/lib/standard-profiles/compare.ts`
- `tests/regression/smart-audit.test.mjs`
- `package.json` — chỉ thêm Smart Audit test selector vào `test:templates`; không cập nhật dependencies.

**Tài liệu:**

- `AGENTS.md`
- `docs/ARCHITECTURE.md`
- `docs/FEATURES.md`
- `docs/ROADMAP.md`
- `docs/TEST_CASES.md`
- `docs/CHANGELOG.md`
- `docs/SMART_AUDIT_REPORT.md`

## 8. Kiểm tra phạm vi và giới hạn còn lại

- Golden Master fixture, `public/templates/*.json` (template nguồn), IP mapping và dependencies không bị sửa trong Phase 4C. `templates:sync` idempotent.
- `public/templates/index.json` và `config/template-catalog.state.json` đang có thay đổi từ worktree Phase 4B; chúng đã tồn tại trước phần triển khai Phase 4C và được giữ nguyên. Worktree vẫn chứa các file Standard Profile Library/Phase 4B chưa commit.
- Browser acceptance và screenshots còn thiếu; UI chưa được xác nhận thao tác thực tế trong lượt này.
- Chưa có PID validity rules, per-site checks, tolerance configuration, Auto Fix, Audit persistence hoặc cloud processing; các nội dung này nằm ngoài Phase 4C.
- Không commit, push hoặc deploy.
