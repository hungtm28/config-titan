# Advanced JSON Compare Report

## Current revision — Audit simplification and Compare optimization

- Full JSON Structural is the default for all input modes and compares the complete root while preserving array order. TITAN Job-Aware is an advanced strategy; Legacy First Job Only is under Advanced Options.
- Job-Aware pairing no longer relies solely on Job/Template names: it uses stable identity, then verified codec and Track/Variant/Format/Muxer structure. If codec/name evidence is absent, fallback requires meaningful variant/muxer structure and a unique candidate. H264/AVC and H265/HEVC aliases are normalized; MPEG-4 remains distinct. Bitrate/GOP are not pairing gates. Non-unique candidates stay Ambiguous/Unmatched and can be manually mapped.
- Ignore Rules are selectable Identity/Input/Output presets plus custom exact/wildcard paths. The tokenizer matches property names and numeric array tokens; `[*]` matches array indices only and root-array presets have a root-object equivalent. Rules apply after diff/matching, overlap does not double-count, ignored values remain reviewable/exportable, and coverage is not changed.
- Compare results show totals/status counts, ignored values/rules and Job matching metadata/reasons. Row actions support Copy JSON Path, Ignore Exact Path and Ignore Across Jobs/Profiles.
- Audit Profile remains at `/audit` as extraction-only. It reuses the Shared Profile Extraction Engine, produces a legacy-compatible summary table and CSV, and does not expose Current Template/Saved Standard matching UI. Smart Audit engines remain available for future reuse.
- Root cause addressed: the prior fallback identity matching depended on names/normalized name tokens; when generated Job and Template names both differed, codec recognition did not select a structural candidate. The fallback now requires verified codec plus compatible technical structure and uniqueness instead of bitrate/GOP equality.
- Configurator generation, template JSON, IP Mapping, Golden Master, dependencies and App Version are outside this revision's change scope.

### Validation của revision hiện hành

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS; lần đồng bộ cuối không phát hiện file mới/thay đổi/xóa hoặc JSON invalid. |
| `npm.cmd run typecheck` / `npm.cmd run lint` | PASS; lint chỉ in cảnh báo deprecation có sẵn của `next lint`. |
| `npm.cmd run test:regression` | PASS, 61/61; gồm wildcard token matching, overlap, root object/array, reordered Jobs, MPEG-4 không đồng nhất AVC, fallback structure và manual mapping. |
| `npm.cmd run test:templates` | PASS, 5/5; Golden Master/live output checks PASS, baseline không được cập nhật. |
| `npm.cmd run build` | PASS; production build hoàn tất. |
| Browser synthetic | PASS: strategy mặc định là Full JSON Structural; 7 giá trị ban đầu gồm 2 Matched/5 Modified. Ignore Across Jobs/Profiles tạo wildcard output URL, giảm một giá trị khỏi active diff và giữ row trong Show ignored values; CSV/JSON export actions hoạt động. |
| Browser manual mapping | PASS: với hai Job synthetic có identity trùng, trạng thái ban đầu 0 paired/4 ambiguous/0% coverage. Mapping Source Job 1 ↔ Reference Job 1 ghép cặp thủ công; Job còn lại được ghép duy nhất tự động, đạt 2/2 paired và 100% coverage. Cặp thủ công hiển thị rõ trong overview; các cặp được kiểm tra 18 giá trị, không có khác biệt. |
| Browser responsive/navigation | PASS: viewport 390px không tạo document overflow; Sidebar điều hướng Audit → Compare bình thường. |

Job Matching regression dùng fixture synthetic với Job/Template name đổi, H264/AVC và H265/HEVC aliases, Job reorder, bitrate/GOP thay đổi, nhiều candidate cùng codec, ambiguous/manual mapping và trường hợp không có codec/cấu trúc kỹ thuật đủ căn cứ. Không dùng file cấu hình thực tế của người dùng.

The Phase 4A/4A.1 implementation and validation history below is retained as historical context; its old default strategy/ignore behavior is superseded by this section.

## Phase 4A.2 — Template Catalog Management

### Chính sách và kiến trúc

- Chủ dự án quản lý template files và danh sách chính thức qua source code; website không có chức năng quản trị template/catalog.
- `config/template-catalog.settings.json` là manual source cho Enabled, Display Name, Display Order và auto-enable policy. Template mới mặc định Disabled.
- `config/template-catalog.state.json` lưu hash/revision để phát hiện file mới, overwrite, rename và delete. `public/templates/index.json` được sinh, giữ `templates: string[]` tương thích và thêm `entries` cùng `configuratorTemplates`.
- `npm.cmd run templates:sync` chạy độc lập; `predev`/`prebuild` bảo đảm đồng bộ trước development/production build. Sync đệ quy, bỏ qua index/metadata/schema, xác thực JSON/TITAN Job shape, thống kê Job/codec và không ghi nội dung template.
- Template Library tại `/template-library` chỉ hiển thị metadata có search/filter/sort/details. Không có API, Server Action hay localStorage để ghi catalog.
- Configurator, Advanced Compare và Ateme dùng shared catalog; Configurator lọc thêm template Enabled, hợp lệ và tương thích generation. Template bị xóa không còn xuất hiện trong runtime entries hoặc selector.
- Giữ nguyên App Version v0.3.0, template contents, JSON generation/output contracts, dependencies và Authentication/Authorization state. Security tiếp tục Deferred.
- `npm.cmd run test:regression` chạy business logic với fixture synthetic; `npm.cmd run test:templates` chạy riêng các kiểm tra live catalog/template. Thêm/đổi/xóa template không thay đổi business Golden Master.

### Validation snapshot

- `npm.cmd run templates:sync` chạy thành công, idempotent; lần kiểm tra cuối phát hiện 0 new/changed/renamed/deleted và 0 invalid, 18 template usable/Configurator-ready. `predev`/`prebuild` đồng bộ tự động.
- Business regression: PASS, 32/32; live template validation: PASS, 3/3; Golden Master tổng hợp: 40/40 (22 business vectors + 18 live-template vectors).
- Golden Master mismatch ban đầu duy nhất nằm ở output của `EPL_4KA_2audio.json`, tương ứng template đã được chủ dự án xác nhận thay đổi. Chỉ hash baseline của case này được cập nhật; 39 case còn lại giữ nguyên. Thay đổi có chủ đích tại `EPL_4KB_2audio.json` không làm thay đổi vector đầu ra đã sanitize.
- Typecheck, lint và production build: PASS; dependencies và App Version không đổi.
- Browser acceptance trên production build: Template Library hiển thị 18 entry hiện tại, tìm kiếm “EPL” lọc danh sách, details hiển thị metadata; Configurator và Compare đều nạp 18 display options từ shared catalog; không có thao tác sửa catalog trên trang.

## Phase 4A.1 — Multi-Job JSON Comparison

### Trạng thái và phạm vi

- Triển khai trên App Version **v0.3.0**, chưa cập nhật App Version.
- Strategy mặc định là **TITAN Job-Aware**. **Full JSON Structural** so sánh toàn bộ JSON root; **Legacy First Job Only** vẫn có để tương thích và hiển thị cảnh báo.
- Áp dụng cho cả File vs Template, File vs File và Template vs Template; swap giữ nguyên Source/Reference semantics.
- Không sửa Configurator, Audit, IP Mapping, JSON Template V13, template file, dependency hay JSON generation. Không commit/push/deploy.
- Hai template hiện có sửa đổi trong worktree là thay đổi người dùng đã xác nhận; được giữ nguyên. Không ghi lại hash hoặc nội dung JSON template vào tài liệu.

### Root cause

Trước Phase 4A.1, handler Compare trong `src/app/compare/page.tsx` gọi `selectLegacyArrayRoot()` cho cả Source và Reference trong riêng mode File vs Template. Hàm ở `src/lib/comparison/diff-engine.ts` trả `array[0]`; các root-array item phía sau không tham gia diff. File vs File và Template vs Template trước đó so sánh toàn bộ JSON root, nhưng không có Job overview, matching hay coverage.

Đây là lỗi phạm vi kiểm tra chứ không phải giới hạn hiển thị dòng: kết quả có thể đầy đủ với Job đầu trong khi các Job tiếp theo không hề được so sánh. Phase 4A.1 bỏ cắt root array khỏi luồng tải dữ liệu; chỉ strategy Legacy còn gọi helper đó.

### Khảo sát template

- Catalog có **18/18** template hợp lệ; tất cả root hiện tại là array.
- **10 template có hai Job** và **8 template có một Job**. Mỗi Job trong các template hai-job được nhận diện codec từ `Name`/`Device.Template.Name` thành một AVC/H264 và một HEVC/H265 entry.
- Hai-job templates: `EPL_4K_2audio.json`, `EPL_4KA_1audio.json`, `EPL_4KA_2audio.json`, `EPL_4KA_3audio.json`, `EPL_4KB_1audio.json`, `EPL_4KB_2audio.json`, `EPL_4KB_3audio.json`, `EPL_HD_1audio.json`, `EPL_HD_2audio.json`, `EPL_HD_3audio.json`.
- Candidate identity có tại root `Name` và `Device.Template.Name`. Số lượng/nội dung track và video variant không đồng nhất; không dùng shape variant hay Job index làm khóa ghép.
- Regression tự so sánh từng catalog entry xác nhận mỗi root item được tính đúng và coverage 100% trên chính template đó. Việc so sánh giữa hai file có identity khác nhau vẫn có thể cần mapping thủ công.

### Job matching và coverage

1. Root array tạo một Job cho từng phần tử kèm path `$[index]`; root object tạo một Job ở `$`. Entry không bị bỏ qua vì thiếu tên hay shape không quen thuộc.
2. Candidate fields là `Name` và `Device.Template.Name`. Chuỗi được Unicode-normalize, case-fold và chuẩn hóa dấu câu. AVC/H264/H.264 được canonicalize thành H264; HEVC/H265/H.265 thành H265. Fallback identity có thể bỏ riêng token codec để nhận diện cặp codec tương ứng; phần còn lại của tên vẫn phải khớp.
3. Exact identity được ưu tiên hơn fallback codec-normalized identity. Pair chỉ tự động chốt khi lựa chọn tốt nhất là duy nhất ở cả Source và Reference. Không dùng index hoặc codec đơn lẻ; các tie/collision thành Ambiguous.
4. Người dùng có thể lập manual mapping bằng số thứ tự Source/Reference hiển thị trong Job overview; mapping có ưu tiên với các endpoint đã chọn. Job còn lại tiếp tục được matching tự động hoặc giữ Ambiguous/Unmatched.
5. Coverage = `pairedJobs * 2 / (totalSourceJobs + totalReferenceJobs) * 100`, làm tròn về số nguyên; khi không phát hiện Job nào coverage là 0%. Chỉ cặp đã xử lý được tính. Ignore rules không thay đổi số Job/coverage. Chưa đủ 100% thì UI cảnh báo phạm vi chưa hoàn chỉnh.
6. Các pair có `sourcePath` và `referencePath` riêng, vì root index có thể khác sau khi Job bị sắp xếp lại. Diff bên trong từng Job vẫn giữ thứ tự array.

### Workspace và export

- Job overview liệt kê paired, ambiguous và unmatched Source/Reference Jobs với codec/match method/status và sáu số liệu diff.
- Filter hỗ trợ All Jobs, từng pair, AVC/H264, HEVC/H265 và Unmatched Jobs; bảng/JSON Path view vẫn có search, status filter, sort, resize, pagination, copy và exact ignore.
- Khi Job chưa xử lý, empty state nêu rõ coverage incomplete; không hiển thị “No differences” như kết luận toàn cục.
- CSV/JSON export không bị ảnh hưởng bởi filter/search/pagination. CSV có cả rows của mọi pair và dòng trạng thái cho Job ambiguous/unmatched; JSON metadata giữ toàn bộ Job overview/coverage.

### Automated validation

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS; CLI nhắc `next lint` sẽ deprecated ở Next.js 16 |
| `npm.cmd run build` | PASS |
| Advanced Compare regression | PASS, 24/24 tests |
| Catalog structure/matching | PASS, 18/18; 10 multi-job / 8 single-job |
| Business regression | 32/32 PASS using synthetic fixtures, isolated from live template content. |
| Live template validation | 3/3 PASS; sync/catalog validation reports 18 discovered and valid templates in this run. |
| Golden Master | 40/40: 22 business vectors + 18 eligible live-template vectors. One approved baseline hash was updated for `EPL_4KA_2audio.json`; all other cases remained unchanged. |
| Browser acceptance / screenshots | PASS với synthetic fixture và một catalog self-comparison; ảnh giao diện synthetic được đính kèm trong trao đổi. |

Baseline case đã được cập nhật riêng sau khi chủ dự án xác nhận thay đổi template và xác minh chỉ vector của `EPL_4KA_2audio.json` khác. Không thay đổi hoặc khôi phục nội dung template.

### Browser acceptance — Phase 4A.1

| Kịch bản | Kết quả |
|---|---|
| File vs File, hai Job synthetic có thứ tự đảo và một thay đổi chỉ ở H264 Job | 2/2 pair, coverage 100%, 1 Modified; path Source/Reference lần lượt giữ root index khác nhau. |
| Swap Source/Reference | Đảo label/input, giữ 2/2 coverage và đổi chiều Source/Reference JSON Path/values đúng. |
| Duplicate Job identities | Hiển thị 4 Ambiguous Jobs, 0% coverage; sau manual mapping bằng Job number, 2/2 pair và 100% coverage. |
| Full JSON Structural | So sánh toàn root array theo index; thứ tự đảo được thể hiện là structural changes, không có Job overview. |
| Legacy First Job Only | Cảnh báo hiển thị; chỉ first item được so sánh. |
| File vs Template với một catalog two-Job template | 2/2 paired, 7,461 compared values, 0 differences, coverage 100%; dữ liệu template không được ghi vào báo cáo. |
| JSON Path View | Job identifier cùng Source và Reference original paths hiển thị riêng; copy actions tồn tại cho cả hai path. |
| Runtime | Production build tại local browser render Compare route và các thao tác trên không tạo alert lỗi. |

### Giới hạn và trường hợp cần mapping

- Tự ghép chỉ dựa trên identity name đã xác nhận; nếu tên thay đổi giữa các file, thiếu định danh, hoặc identity trùng nhau thì phải mapping thủ công. Đây là trạng thái chưa xử lý chứ không phải PASS.
- Profile/variant structure chưa dùng làm fallback identity vì shape thay đổi giữa template và không đủ để chứng minh hai Job tương đương.
- Full Structural giữ thứ tự array, vì vậy array reorder có thể tạo Modified theo index; dùng Job-Aware nếu cần ghép các Job theo định danh.
- Legacy mode cố ý chỉ so sánh phần tử đầu root array và luôn cảnh báo; không dùng làm mặc định.
- Job-level array chỉ được bảo toàn theo thứ tự bên trong Job; không có semantic matching cho các phần tử nested array.

### Files Phase 4A.1

- Cập nhật: `src/app/compare/page.tsx`, `src/lib/comparison/types.ts`, `src/lib/comparison/diff-engine.ts`, `src/lib/comparison/export.ts`, `src/components/compare/comparison-results.tsx`, `docs/ARCHITECTURE.md`, `docs/FEATURES.md`, `docs/ROADMAP.md`, `docs/TEST_CASES.md`, `docs/CHANGELOG.md`.
- Thêm mới: `src/lib/comparison/job-matching.ts` và các test Phase 4A.1 trong `tests/regression/advanced-compare.test.mjs`.
- Không chỉnh các template do người dùng thay đổi.

## Trạng thái

- Hoàn tất trên App Version **v0.3.0**; không cập nhật App Version.
- JSON Template V13, template files, Configurator generation và các module khác không thay đổi.
- Security & Access Control vẫn **Deferred** theo quyết định người dùng. Không triển khai authentication/authorization, không chuyển template storage, không remediation dependency.
- File upload được xử lý trong browser; không gọi Server Action hoặc dịch vụ AI từ Compare UI.

## Chức năng triển khai

### Comparison modes

| Mode | Input | Quy tắc |
|---|---|---|
| File vs Template | JSON file + catalog template | Giữ legacy behavior: nếu root là array, so sánh phần tử đầu tiên. |
| File vs File | Hai JSON files | So sánh toàn bộ JSON root. |
| Template vs Template | Hai catalog templates | So sánh toàn bộ JSON root. |

Source và Reference có thể hoán đổi. Với mode hỗn hợp, thao tác swap đảo loại input ở hai panel nhưng vẫn giữ mode File vs Template.

### Diff và result workspace

- Structured rows gồm JSON Path, Parameter Name, Source Value, Reference Value, Difference Type và Value Type.
- Phân loại mỗi row thành đúng một trạng thái: Matched, Modified, Added, Removed hoặc Type Changed. `Total compared` bằng tổng các nhóm, không đếm trùng.
- Object keys so sánh độc lập với thứ tự; arrays so theo index, không bỏ qua thay đổi thứ tự.
- Có Table View và JSON Path View, filter theo Difference Type, Differences Only/All Parameters, global search, sorting, sticky header, resize cột, pagination 100 row/page.
- Hỗ trợ copy JSON Path/Source Value/Reference Value và expand/collapse object/array.
- Exact JSON Path ignore rules có thể thêm, xóa, bật/tắt; wildcard không được hỗ trợ. Ignore path bỏ qua subtree tương ứng. UI báo số terminal values thực tế bị bỏ qua.
- CSV và JSON report xuất tập rows theo search/filter hiện tại, không bị giới hạn bởi trang đang xem. JSON report kèm mode, labels, ignore rules, filter metadata và summary của rows đã export.
- Input bounds: 10 MiB/file, tối đa 200,000 JSON values, nesting depth tối đa 128. JSON sai cú pháp/không hợp lệ, quá lớn, quá sâu hoặc vượt giới hạn node sẽ báo lỗi.
- `null`, `false`, `0`, empty string và missing value được phân biệt.

## Quy tắc đếm

`Total compared` là số row sau khi áp dụng ignore rules, trước filter/search của giao diện. Mỗi row được tính đúng một lần vào một status:

- Leaf value được so sánh theo path.
- Added/removed/type-changed composite được tính là một row tại path của composite; không tính lặp các giá trị con.
- Empty object/array được tính là một row.
- `Matched` được tính trong summary nhưng mặc định ẩn khỏi danh sách vì Differences Only được bật.

Ignore count là số path terminal duy nhất nằm dưới các ignore rules đang bật, gộp giá trị ở cả Source và Reference. Search/filter không làm thay đổi summary.

## Kiến trúc

- `src/lib/comparison/types.ts`: JSON, mode, result row, summary và export metadata types.
- `src/lib/comparison/diff-engine.ts`: pure structured diff, summary và helper giữ legacy first-array-item semantics.
- `src/lib/comparison/json-utils.ts`: JSON parsing/limits, value/path formatting và exact ignore path validation.
- `src/lib/comparison/export.ts`: CSV/JSON report serialization.
- `src/components/compare/comparison-results.tsx`: result views, filtering, sorting/resizing, pagination, copy và export controls.
- `src/app/compare/page.tsx`: mode/input selection, browser file read/template fetch, swap, ignore rules và orchestration.
- `src/lib/compare-actions.ts` không đổi; legacy Server Action vẫn được test, nhưng trang Compare mới không gọi action này.

## Browser acceptance

Thực hiện tại `/compare` với JSON synthetic và catalog cục bộ; không ghi nội dung template/cấu hình vào báo cáo.

| Kịch bản | Kết quả |
|---|---|
| File vs File synthetic | 5 total: 2 Matched, 1 Modified, 1 Added, 1 Removed, 0 Type Changed. |
| Exact ignore và bật/tắt | Ignore `$.zero` giảm total từ 9 xuống 8 và báo 1 ignored value; tắt rules khôi phục 9. |
| Template vs Template | Cùng một template cho 4,119 Matched, không có difference và hiển thị empty state. |
| File vs Template và Swap | So sánh synthetic root array với template; swap đổi panel thành Source template/Reference file và đảo labels. |
| Lọc và JSON Path View | Filter Modified và JSON Path View cập nhật đúng; không có runtime error. |
| Sort/resize | JSON Path sort đảo thứ tự; chiều rộng cột được kéo từ 260 px lên 320 px. |
| Large synthetic UI | 250 rows phân trang 100 rows/page; page 2 hiển thị rows 101–200. |
| Invalid JSON | Toast báo lỗi parse; kết quả cũ được xóa, không hiển thị như kết quả mới. |
| Responsive | Viewport 390 px: document width 380 px, không tràn ngang toàn trang. |
| CSV/JSON download | Hai nút export được kích hoạt; integrated browser không phát download event để kiểm tra file đã lưu. Serialization được kiểm tra tự động. |

Ảnh chụp giao diện desktop dùng dữ liệu synthetic được cung cấp trong cuộc trao đổi nghiệm thu. Không lưu file cấu hình hoặc dữ liệu template trong ảnh/báo cáo.

## Automated validation

| Lệnh | Kết quả |
|---|---|
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS; không có ESLint warnings/errors. CLI có thông báo `next lint` sẽ deprecated trong Next.js 16. |
| `npm.cmd run test:regression` | PASS, 15/15 tests. |
| Golden Master | PASS, 40/40 cases; manifest không cập nhật. |
| Template catalog | PASS, 18/18. |
| `npm.cmd run build` | PASS, production build hoàn tất. |

Regression bổ sung bao gồm identical JSON, key order, status categories, nested object/array, array ordering/add/remove, null/missing/scalars, exact ignore, invalid/oversized/deep JSON, 20,000-value synthetic input, report serialization và legacy File vs Template semantics.

## Files

**Tạo mới**

- `src/lib/comparison/types.ts`
- `src/lib/comparison/diff-engine.ts`
- `src/lib/comparison/json-utils.ts`
- `src/lib/comparison/export.ts`
- `src/components/compare/comparison-results.tsx`
- `tests/regression/advanced-compare.test.mjs`
- `docs/ADVANCED_COMPARE_REPORT.md`

**Cập nhật**

- `src/app/compare/page.tsx`
- `docs/ROADMAP.md`
- `docs/FEATURES.md`
- `docs/ARCHITECTURE.md`
- `docs/CHANGELOG.md`
- `docs/TEST_CASES.md`

Không thay đổi dependencies, template JSON, JSON output, Configurator, Audit, Ateme, IP Mapping, App Version hoặc Golden Master.

## Giới hạn và lưu ý

- File vs Template vẫn chỉ so sánh phần tử đầu của root array để tương thích legacy; multi-job root array cần quyết định riêng trong phase sau.
- Catalog templates tiếp tục được phục vụ từ `public/templates`; Phase 4A không thay đổi access control/storage.
- Diff xử lý đồng bộ trong browser. Pagination giới hạn DOM rows, không loại bỏ nhu cầu giữ parsed documents/diff rows trong bộ nhớ.
- Export actions đã được kiểm tra bằng unit test và browser click; việc file được lưu thành công chưa xác nhận được do giới hạn download event của integrated browser.
- Chưa có authentication, authorization, dependency remediation hoặc module tương lai mới.

## Đề xuất tiếp theo

- Người dùng xác nhận acceptance và quyết định có cần mode xử lý toàn bộ multi-job root array trong File vs Template hay giữ compatibility.
- Xác nhận file CSV/JSON được lưu bằng browser thực tế trước khi dùng release.
- Chỉ xem xét bước tiếp theo sau khi được duyệt; không tự triển khai Phase 4B, Security hoặc đổi App Version trong Phase 4A.
