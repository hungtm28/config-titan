# Báo cáo Phase 5A — Batch Configuration Engine

> Cập nhật release: chủ dự án đã nghiệm thu Phase 5A/5B và phê duyệt phát hành trực tiếp v0.5.0. Các trạng thái v0.4.0 và chưa phát hành bên dưới mô tả thời điểm kiểm thử; deployment v0.5.0 cần được xác nhận riêng trên Vercel.

Phiên bản ứng dụng: Headend Studio v0.4.0 — Configuration Intelligence (không đổi). JSON Template Standard: V13 (không đổi).
Nhánh: `feature/batch-configuration`, tạo từ `develop`. Chưa commit, chưa push, chưa deploy; không đụng Production `config-titan`.

Báo cáo gồm hai phần: Phase 5A — Batch Generation Engine (mục 1–11, giữ làm lịch sử; các điểm bị Phase 5B thay đổi được đánh dấu "Cập nhật 5B") và Phase 5B — Automatic Batch Configuration (mục 12–21).

## 1. Trạng thái nền trước khi làm

- `develop` trùng `origin/develop` và `origin/main` (`ae23a4c`). `legacy/main` (`5a21d13`) là merge commit đã phát hành; so sánh source ngoài `docs/` và `AGENTS.md` giữa `develop` và `legacy/main` không có khác biệt, nên `develop` đã đồng bộ nội dung với bản Production ổn định.
- Worktree có sẵn thay đổi chưa commit ở `AGENTS.md`, `docs/CHANGELOG.md`, `docs/PROJECT_CONTEXT.md` (ghi nhận mô hình repository/Production). Các thay đổi này có trước Phase 5A và được giữ nguyên; Phase 5A chỉ bổ sung thêm mục vào `CHANGELOG.md`, `FEATURES.md`, `TEST_CASES.md`, `ARCHITECTURE.md`.
- Golden Master (`tests/fixtures/generation-golden.json`) không bị sửa. `templates:sync` không tạo thay đổi nào (18 template, 18 Configurator-ready).

## 2. Cấu trúc Generation Engine hiện tại

| Thành phần | Vị trí | Vai trò |
|---|---|---|
| Schema | `src/lib/definitions.ts` (`ConfiguratorSchema`) | Bắt buộc: `template`, `site`, `ipType`, `ipOutput`. Tùy chọn: `logo`, `logoPosition`. Schema chỉ kiểm tra chuỗi không rỗng. |
| Danh sách lựa chọn | `src/components/configurator-form.tsx` | Site (`HN`, `HCM`), IP Type (`DRM`, `NonDRM`), danh sách IP Output riêng cho từng IP Type, 3 logo, 5 vị trí logo. Chỉ tồn tại trong UI; không có validation ở server. |
| Template | `getTemplateOptions()`, `fetchTemplateFile()` | Lọc theo catalog (Enabled, valid, Configurator-compatible); mỗi lần sinh fetch template tĩnh qua host tin cậy với `cache: 'no-store'` và parse bản sao mới trong bộ nhớ. |
| Generation | `generateJson(values)` trong `src/lib/actions.ts` | Duyệt từng Job trong mảng; đặt tên Job (`[EPL_]Site_Template_IpOutput[_Codec]`), áp dụng IP Mapping theo URL (`processIpData`), xử lý DRM/Capture, logo, rồi `JSON.stringify(json, null, 2)`. Không validate đầu vào. |
| IP Mapping | `src/lib/ip-mapping-rules.json` | Rule theo nhóm (IPTV_4K, IPTV, OTT, DRM, Capture*, Mono), có `site_outputs`/`valueMap`. Nếu `ipOutput` không có trong `valueMap`, engine dùng giá trị thô. |
| Tên file tải về | `ConfiguratorForm.onSubmit` (phía client) | `[EPL_]Site_Template(không .json)_IpOutput.json`. Tên file không chứa IP Type. |
| Multi-Job | trong `generateJson` | Mỗi phần tử mảng là một Job; codec của Job được suy ra từ tên Job. Template 1 Job không có codec trong tên Job, H264/H265 nằm trong profile bên trong. |

Phát hiện quan trọng:

- Configurator hiện **không có** Channel Name, DRM key/credential, audio settings hay trường động theo template. Batch Phase 5A không bổ sung các trường này.
- Dependency giữa các trường: IP Output phụ thuộc IP Type; Logo Position chỉ có tác dụng khi chọn Logo và template có logo bật; Logo chỉ thay logo đang `Enable`, không thay các logo có tên `A_OTT`, `B_OTT`, `JAS-DID`, `IPTV`.
- Tên file được dựng ở client nên batch phải dựng lại cùng quy tắc (`src/lib/batch/filename.ts`). Test kiểm tra đoạn mã tương ứng trong form để phát hiện lệch.

## 3. Khả năng tái sử dụng

- **Tái sử dụng nguyên vẹn:** `generateJson()` được gọi trực tiếp, không sao chép logic, không sửa `actions.ts`. `ConfiguratorSchema`, `parseTemplateCatalog`, `getConfiguratorTemplateEntries`, `escapeCsvCell` được dùng lại.
- **Mỗi row độc lập:** `generateJson` fetch template mới cho mỗi lần gọi và các biến trạng thái (`seenUrls`) nằm trong từng lần gọi, nên chạy song song không làm đổi template nguồn hay ảnh hưởng IP Mapping của row khác.
- **Dùng chung (cập nhật Phase 5B):** danh sách lựa chọn và quy tắc tên file đã được chuyển khỏi `configurator-form.tsx` sang `src/lib/configurator-options.ts`; Configurator và Batch cùng import, không còn bản sao (`src/lib/batch/options.ts` đã bị xóa). Xem mục 14.
- **Giới hạn cấu trúc:** `generateJson` chấp nhận mọi giá trị; toàn bộ validation do batch bổ sung, không thay đổi hành vi của Configurator.

## 4. Batch Data Model

Các kiểu dữ liệu nằm ở `src/lib/batch/types.ts`.

- **Row input** (`BatchRowInput`): đúng schema Configurator (`template`, `site`, `ipType`, `ipOutput`, `logo?`, `logoPosition?`) cộng `rowId?`. Không có trường kỹ thuật mới. Giá trị không phải chuỗi bị để rỗng để schema báo lỗi; không tự trim, không tự sửa.
- **Row state** (`BatchRowState`): `rowId`, `index`, `input`, `status` (`pending` / `processing` / `success` / `failed`), `attempts`, `issues[]`, `result?`, `failure?` (phase `validation` / `generation` / `integrity`), `durationMs?`.
- **Result:** `filename`, `content`, `byteLength`, metadata template (`filename`, `displayName`, `templateRevision`, `contentHash`), `jobCount`, `jobNames`, `codecs`, `endpoints` (URL/Interface đầu ra, dùng cho kiểm tra overlap).
- **Issue:** `severity` (`error` / `warning`), `code`, `message`, `field?`, `relatedRowIds?`.
- Không hardcode số template hoặc số Job: Job count và codec lấy từ catalog hiện hành. Batch nhận nhiều template, nhiều site, nhiều kênh trong cùng lượt.

## 5. Batch Generation Engine (`src/lib/batch/engine.ts`)

- `createBatchState()` chuẩn hóa và validate, chưa sinh. `runBatch()` validate rồi sinh các row hợp lệ. `retryFailedRows()` validate lại với catalog hiện hành và chỉ sinh lại row Failed; `resumePendingRows()` xử lý row còn Pending. `getBatchCounts()` tổng hợp trạng thái.
- Mọi hàm trả về state mới và không sửa input. Row lỗi chỉ đổi trạng thái của chính nó; row Success giữ nguyên kết quả khi retry (không bị sinh lại, `attempts` không đổi).
- Retry chỉ nhận chỉnh sửa tường minh của người dùng qua `replacements`; engine không tự sửa dữ liệu.
- **Toàn vẹn output:** sau khi sinh, output được parse; số Job phải bằng `jobCount` của catalog và mọi codec trong `detectedCodecs` (H264/H265) phải còn xuất hiện, nếu không row chuyển Failed (`integrity`) và không có file để tải.
- `onRowUpdate` cho phép UI hiển thị trạng thái `processing` theo thời gian thực.
- Không gọi API hay điều khiển thiết bị TITAN; không log nội dung cấu hình.
- Server Action `src/lib/batch-actions.ts` (`validateBatch`, `generateBatchChunk`) gắn engine với catalog thật, IP Mapping thật và `generateJson`. Lỗi trả về dạng `{ ok: false, message }` để production không che mất thông báo. Phase 5B dùng các action này từ giao diện `/batch`.

## 6. Validation Rules (`src/lib/batch/validation.ts`, `analysis.ts`)

**Error (chặn sinh row):**

| Mã | Điều kiện |
|---|---|
| `FIELD_INVALID` | Thiếu hoặc rỗng trường bắt buộc theo `ConfiguratorSchema`. |
| `TEMPLATE_NOT_FOUND` / `TEMPLATE_DISABLED` / `TEMPLATE_INVALID` / `TEMPLATE_NOT_CONFIGURATOR_COMPATIBLE` | Template không nằm trong tập Enabled, valid, Configurator-compatible của catalog. |
| `SITE_INVALID`, `IP_TYPE_INVALID`, `IP_OUTPUT_NOT_ALLOWED` | Giá trị ngoài danh sách của Configurator; IP Output phải thuộc IP Type đã chọn. |
| `LOGO_INVALID`, `LOGO_POSITION_INVALID` | Giá trị ngoài danh sách của Configurator. |
| `IP_MAPPING_MISSING` | Nhóm IP Mapping cần cho IP Type không có rule cho site (NonDRM cần IPTV_4K/IPTV/OTT; DRM cần DRM). |
| `FILENAME_DUPLICATE` | Từ hai row trở lên cho cùng tên file (không phân biệt hoa thường); mọi row trong nhóm bị đánh Error. |
| `DUPLICATE_ROW_ID`, `FILENAME_UNSAFE` | `rowId` trùng; tên file có ký tự không an toàn cho download/ZIP. |
| `GENERATION_FAILED`, `OUTPUT_INVALID`, `JOB_COUNT_MISMATCH`, `CODEC_MISSING` | Lỗi trong hoặc sau khi sinh. |

**Warning (không chặn):**

| Mã | Điều kiện |
|---|---|
| `LOGO_POSITION_WITHOUT_LOGO` | Có vị trí logo nhưng không chọn logo (vị trí sẽ bị bỏ qua). |
| `IP_OUTPUT_NOT_IN_VALUE_MAP` | [Cập nhật 5B: nay là **Error**] IP Output không có trong `valueMap` của nhóm mapping cần dùng (4K NonDRM hoặc DRM) cho site đó; row bị chặn thay vì dùng giá trị thô. |
| `SAME_SITE_IP_OUTPUT` | Trước khi sinh: nhiều row khác template cùng site, IP Type và IP Output, có thể dùng chung địa chỉ multicast. |
| `OUTPUT_ENDPOINT_OVERLAP` | Sau khi sinh: hai row cùng site có cùng URL đầu ra và cùng Interface (hoặc thiếu Interface). Khác site hoặc khác Interface được coi là network domain khác, không cảnh báo. |

Multicast trùng không bao giờ là Error. Cảnh báo overlap được tính lại (idempotent) mỗi lần xử lý; thông điệp có thể nêu vài địa chỉ mẫu và chỉ trả về client, không ghi log.

Hạn chế đã biết: chưa biết trước khi sinh template có logo bật hay không; kiểm tra overlap chỉ xét URL `udp://` trong `Outputs`; heuristic `SAME_SITE_IP_OUTPUT` chỉ là gợi ý.

## 7. Export Architecture (`src/lib/batch/export.ts`, `zip.ts`)

- `listDownloadableFiles()` chỉ trả row Success, hỗ trợ tải từng JSON hoặc toàn bộ JSON.
- `buildBatchSummary()`, `buildBatchSummaryJson()`, `buildBatchSummaryCsv()`: summary không chứa nội dung JSON sinh ra hay endpoint; CSV dùng `escapeCsvCell` (chống formula injection).
- `buildBatchZip()`: ZIP gồm mọi JSON thành công cùng `batch-summary.json` và `batch-summary.csv`. Tên entry phải phẳng, an toàn và duy nhất (không phân biệt hoa thường).
- **Dependency hiện có:** không có thư viện ZIP. Phase 5A tự viết ZIP writer nhỏ, không nén (STORE), không thêm dependency; đã được kiểm tra bằng bộ đọc trong test và giải nén thực bằng Windows `Expand-Archive`.
- **Hạn chế:** không nén nên ZIP khoảng bằng tổng dung lượng file (một batch 50 row có thể lên cỡ 15 MB). Cần quyết định hướng nén (mục 11).
- **Đề xuất thư viện** (chưa cài, chưa thay đổi `package.json` dependencies):

| Phương án | Kích thước (Bundlephobia) | Dependencies | Ghi chú bảo mật |
|---|---|---|---|
| `fflate` 0.8.3 | ~32 KB min / ~12 KB gzip (toàn bộ thư viện; có thể nhỏ hơn khi tree-shake `zipSync`) | 0 | Chưa kiểm tra advisory trực tiếp; cần chạy `npm audit` khi được duyệt cài. |
| `jszip` 3.10.2 | ~97 KB min / ~28 KB gzip | 4 | Từng có CVE đã vá ở các bản ≥ 3.8 (prototype pollution, path traversal khi đọc ZIP); phiên bản hiện tại cần xác minh bằng `npm audit` khi cài. |
| Tự viết, nén bằng `CompressionStream('deflate-raw')` của trình duyệt | 0 | 0 | Cần kiểm tra hỗ trợ trình duyệt và thêm test. |

Số liệu kích thước lấy từ Bundlephobia tại thời điểm viết và cần được xác minh lại trước khi cài.

## 8. Kết quả kiểm thử

Test mới: `tests/regression/batch-configuration.test.mjs` (15 `Business:` + 2 `Live template:`), đã thêm vào script `test:templates`. Không sửa test hiện có hay Golden Master.

| Lệnh | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS — không thay đổi (18 template, 18 Configurator-ready). |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS — không có cảnh báo/lỗi ESLint (Next.js báo `next lint` sẽ bị gỡ ở Next 16). |
| `npm.cmd run test:regression` | PASS 79/79 (64 trước Phase 5A + 15 mới). |
| `npm.cmd run test:templates` | PASS 7/7 (5 trước + 2 mới). |
| `npm.cmd run build` | PASS; kích thước các route hiện có không đổi vì chưa có UI batch. |

Phạm vi đã kiểm tra: batch 1 row; nhiều row; nhiều template; HN và HCM; Single-Job và Multi-Job (H264 + H265); row hợp lệ và không hợp lệ cùng batch; trùng filename và `rowId`; overlap IP/Port (cùng/khác site, cùng/khác/thiếu Interface); template mới, sửa (revision/Job count), tắt và xóa; thiếu Job/codec trong output; retry (kể cả `replacements` và catalog thay đổi giữa lần chạy); giới hạn row, concurrency, output budget và `resumePendingRows`; export/ZIP; Server Action từ chối request sai hình dạng hoặc quá lớn.

Tương đương Single Configurator: output của từng row bằng đúng chuỗi do `generateJson` trả về cho cùng đầu vào (kể cả Live template trên 18 template × HN/HCM/DRM = 54 row), và hash output batch khớp Golden Master đã duyệt cho các template trong catalog. Kết quả Live dùng template thật nhưng không lưu hay ghi log nội dung.

Chưa kiểm thử: UI, trình duyệt, chạy trên Vercel thật.

## 9. Giới hạn Vercel

Các giá trị của Vercel dưới đây dựa trên hiểu biết hiện tại và cần chủ dự án xác nhận với plan/cấu hình thực tế trước khi chốt.

- Payload request/response của Vercel Function được hiểu là tối đa 4,5 MB. Đo trên catalog hiện tại: output mỗi row từ ~186 KB đến ~505 KB (lớn nhất `EPL_4K_2audio.json`), trung bình ~316 KB. Một batch lớn không thể trả trong một request.
- Giới hạn đã áp dụng (`src/lib/batch/limits.ts`): tối đa 50 row mỗi batch; tối đa 5 row mỗi request (5 × ~0,5 MB ≈ 2,5 MB, còn dư cho chi phí mã hóa chuỗi JSON); ngân sách output 2,5 MB mỗi request (row chưa chạy được trả về Pending để gửi lại); concurrency mặc định 3, tối đa 4.
- Sinh cấu hình chủ yếu tốn CPU và một request fetch nội bộ mỗi row; concurrency cao không tăng nhiều thông lượng và làm tăng bộ nhớ. Trên máy phát triển, 54 row Live (kèm sinh đơn để so sánh) chạy dưới 0,3 giây; chưa đo trên Vercel.
- Thời gian chạy tối đa của function phụ thuộc plan và cấu hình; chưa đặt `maxDuration`. Chunk 5 row nhỏ hơn nhiều so với mọi mức giới hạn thông thường.
- Request đến Server Action chỉ chứa thông số row (rất nhỏ), thấp hơn nhiều giới hạn mặc định của Next.js.
- Server Action chưa có xác thực (Authentication chưa được duyệt), giống `generateJson`; trạng thái này kế thừa quyết định phạm vi phân phối hiện tại.

## 10. Đề xuất giao diện cho Phase 5B

- Route riêng (ví dụ `/batch`) trong nhóm Configuration, bật/tắt bằng `moduleVisibility` trong `src/lib/navigation.ts`; dùng App Shell và design tokens hiện có; không sửa Configurator.
- Bảng nhập row (Template, Site, IP Type, IP Output, Logo, Logo Position) với tùy chọn dùng chung cho nhiều row, nhân bản row, xóa row và đếm số row/giới hạn. Tùy chọn nhập CSV/dán bảng chạy trong browser, vẫn dùng cùng validation.
- Luồng: Validate toàn batch bằng `validateBatch` → hiển thị Error/Warning theo từng row → Generate: client chia row hợp lệ thành các chunk ≤ 5 và gọi `generateBatchChunk` tuần tự (hoặc song song 2) → gộp state, gọi `applyOutputOverlapWarnings` trên toàn batch → Retry failed và Resume pending.
- Cột trạng thái Pending/Processing/Success/Failed, thanh tiến độ, bộ đếm Success/Failed/Warning, bộ lọc theo trạng thái và mức độ.
- Vùng tải: từng file, tất cả JSON, ZIP, Summary CSV/JSON. Chỉ row Success có nút tải.
- Trạng thái batch giữ trong bộ nhớ trình duyệt; không lưu nội dung JSON lên server hay localStorage. Không ghi log nội dung.
- Accessibility: trạng thái không chỉ dựa vào màu, `aria-live` cho tiến độ, điều hướng bàn phím trên bảng.

## 11. Các quyết định cần chủ dự án phê duyệt

1. **Quy tắc validation:** trùng filename là Error cho mọi row trong nhóm; overlap IP/Port chỉ là Warning; Interface khác nhau trên cùng site được coi là network domain khác. Xác nhận hoặc điều chỉnh.
2. **Giới hạn:** 50 row/batch, 5 row/request, concurrency 3–4, ngân sách output 2,5 MB/request.
3. **ZIP:** giữ ZIP không nén tự viết, hay nén bằng `CompressionStream`, hay duyệt thêm `fflate` (cần kiểm tra `npm audit` trước khi cài). Không thêm dependency khi chưa có phê duyệt.
4. **Mirror lựa chọn Configurator:** giữ bản sao trong `src/lib/batch/` có test kiểm tra đồng bộ, hay refactor Configurator để dùng chung một nguồn (phải sửa mã Configurator, ngoài phạm vi Phase 5A).
5. **Trường chưa có:** Channel Name, audio settings, DRM key và trường động theo template không tồn tại trong Configurator; Phase 5B có thêm hay không.
6. **Cách nhập dữ liệu Phase 5B:** chỉ bảng nhập, hay thêm nhập CSV/dán bảng.
7. **Xác thực:** Batch Server Action mở như `generateJson`; xác nhận chấp nhận khi chưa có Authentication hoặc chờ Authentication/Authorization và rate limit.
8. **Phạm vi retry:** cho phép chỉnh row Failed rồi retry (`replacements`) hay chỉ retry nguyên trạng.
9. **Vị trí điều hướng và tên module** cho Batch Configuration, cùng thời điểm bật hiển thị.

---

# Phase 5B — Automatic Batch Configuration

## 12. Mục tiêu và phạm vi

Chủ dự án đổi hướng giao diện: không có bảng nhập từng row. Người dùng chọn Template, IP Type, IP Output (tùy chọn) và Target Sites; hệ thống tự sinh mọi tổ hợp Template × IP Output × Site bằng Batch Engine Phase 5A. Không triển khai: bảng nhập kiểu Excel, CSV import, dán từ Excel, Add/Duplicate Row, Bulk Edit, Channel Name, quản lý batch trong database. Không đổi template, IP Mapping, JSON output, Golden Master, JSON Template Standard V13, dependencies hay App Version (vẫn v0.4.0).

## 13. Giao diện `/batch`

`src/app/batch/page.tsx` và `src/components/batch-configuration.tsx`, dùng App Shell và design tokens hiện có; đăng ký trong navigation (nhóm Configuration, ngay sau TITAN Configurator) và Dashboard, bật bằng `moduleVisibility.batchConfiguration` trong `src/lib/navigation.ts`. Module Batch Configuration được chuyển từ danh sách Coming Soon sang route hoạt động.

- **Template:** single-select, bắt buộc; lấy từ `getTemplateOptions()` (Shared Template Catalog, chỉ template Enabled, hợp lệ, tương thích Configurator).
- **IP Type:** DRM / Non-DRM, bắt buộc, cùng giá trị và nhãn với Configurator.
- **IP Output:** multi-select không bắt buộc, có Search, Select All, Reset to All; danh sách đổi theo IP Type; bỏ trống nghĩa là toàn bộ IP Output của IP Type. Đổi IP Type xóa lựa chọn cũ.
- **Target Sites:** HN + HCM (mặc định), HN Only, HCM Only.
- **Advanced Options (Logo):** Logo và Logo Position như Configurator, áp dụng cho mọi file; có nút xóa lựa chọn.
- **Generation Summary:** Selected Template, IP Type, Selected IP Output Count, Target Sites, Expected JSON File Count, Valid/Invalid Combinations, Warning Count và tên ZIP. Số lượng tính động từ danh sách IP Output dùng chung và kết quả validation với IP Mapping thật; không có số hardcode.
- **Preview File List:** collapsible, nhóm theo HN và HCM, hiển thị tên file và trạng thái từng tổ hợp. Tổ hợp không hợp lệ được liệt kê riêng (site, IP Output, lý do) và không được sinh.
- **Generate & Download ZIP:** nút chính; khi có tổ hợp không hợp lệ nút đổi thành "Generate valid combinations & Download ZIP" để người dùng đã xem kết quả validation trước khi sinh phần hợp lệ.

Mọi thay đổi lựa chọn đều validate lại (debounce 250 ms) và xóa kết quả cũ; Generate bị khóa trong khi đang validate.

## 14. Shared Configurator Options

`src/lib/configurator-options.ts` là nguồn duy nhất cho Site, IP Type, IP Output (DRM/Non-DRM), Logo, Logo Position và `buildConfiguratorFilename()`. `ConfiguratorForm` chỉ đổi phần import và gọi hàm tên file; thứ tự, giá trị, nhãn và bố cục giữ nguyên. Batch (validation, combinations, engine) cùng dùng module này; `src/lib/batch/options.ts` đã bị xóa, `batch/filename.ts` chỉ còn kiểm tra tên file an toàn. Module không chứa IP Mapping.

Kiểm chứng: test khóa giá trị/thứ tự option và quy tắc tên file; test kiểm tra form import module dùng chung và không còn khai báo danh sách riêng; browser acceptance xác nhận Configurator vẫn tạo đúng file và tên file (mục 18). Kiểm tra import closure của `batch-configuration.tsx` và `configurator-form.tsx` cho thấy `ip-mapping-rules.json` và `server-template.ts` không vào client; tìm trong `.next/static` không thấy từ khóa cấu trúc mapping (`site_outputs`, `valueMap`, `input_pattern`).

## 15. Automatic Combination Engine

`src/lib/batch/combinations.ts`:

- `resolveIpOutputs()`: bỏ trống → toàn bộ IP Output của IP Type; có chọn → theo thứ tự danh sách Configurator, loại trùng. Giá trị ngoài danh sách của IP Type (ví dụ lựa chọn DRM còn sót khi sang Non-DRM) không bị bỏ qua mà đi vào validation và bị báo `IP_OUTPUT_NOT_ALLOWED`.
- `buildCombinationRows()`: Template × IP Outputs × Sites, nhóm theo site (HN trước HCM), `rowId` ổn định dạng `<Site>-<IPOutput>`.
- `splitLogicalBatches()`: chia theo giới hạn 50 row/logical batch, không bỏ row nào; `buildZipFileName()`: `Template_IPType_DualSite.zip`, `..._HNOnly.zip` hoặc `..._HCMOnly.zip`.

Với danh sách hiện tại DRM có 17 IP Output và Non-DRM có 16; số file kỳ vọng được tính từ danh sách (ví dụ DRM tất cả × 2 site = 34, Non-DRM = 32). Số này không được hardcode trong code.

## 16. Generation Workflow

`src/lib/batch/workflow.ts` điều phối ở client, gọi Server Action `validateBatch`/`generateBatchChunk` (IP Mapping chỉ đọc ở server):

1. Validate toàn bộ tổ hợp theo logical batch ≤ 50 row.
2. Sinh các tổ hợp hợp lệ theo chunk ≤ 5 row, tuần tự (Next.js tuần tự hóa Server Action gọi từ client); mỗi chunk dùng concurrency mặc định 3 (tối đa 4) và output budget 2,5 MB của Engine. Row bị trả về Pending do ngân sách được gửi lại; có chốt chặn nếu response không tiến triển.
3. Kết quả được gộp theo `rowId`; thông tin validation toàn batch được giữ, cảnh báo overlap được tính lại trên toàn batch.
4. Một chunk lỗi (mạng, giới hạn) chỉ đánh Failed các row của chunk đó; row Success giữ nguyên.
5. Retry chỉ validate lại và gửi các row Failed; row Success không được sinh lại và không đổi `attempts`.
6. Khi hoàn tất, nếu mọi tổ hợp thành công, ZIP được dựng và tải tự động. Nếu còn tổ hợp thất bại hoặc không hợp lệ, **không tự tải**: giao diện hiển thị cảnh báo "Partial result" nêu số file thất bại và nói rõ ZIP chỉ chứa các file thành công; người dùng chọn Retry hoặc "Download partial ZIP". Giao diện không báo thành công toàn bộ khi còn tổ hợp chưa xử lý.

Giao diện hiển thị tiến độ tổng thể, số file thành công/thất bại và trạng thái từng file trong Preview. Chưa có nút hủy giữa chừng; rời trang sẽ mất trạng thái (không lưu server hay localStorage).

## 17. ZIP

`buildBatchZip(state, { groupBySite: true })`: `HN/<file>.json`, `HCM/<file>.json`, `batch-summary.csv`, `batch-summary.json` ở thư mục gốc; chọn một site thì chỉ có thư mục site đó. Tên file giống tên tải từ Configurator đơn lẻ; nội dung là output của `generateJson()` không chỉnh sửa. ZIP writer Phase 5A được giữ, chỉ nới để cho phép đúng một cấp thư mục (tên an toàn, duy nhất, không `..`, không `\`); không thêm dependency. ZIP vẫn không nén: 34 file ≈ 13,8 MB.

## 18. Kiểm thử

| Lệnh | Kết quả |
|---|---|
| `npm.cmd run templates:sync` | PASS — không thay đổi (18 template, 18 Configurator-ready). |
| `npm.cmd run typecheck` | PASS |
| `npm.cmd run lint` | PASS — không có cảnh báo/lỗi ESLint. |
| `npm.cmd run test:regression` | PASS 91/91 (79 trước 5B; thêm 13 Business trong `batch-automatic.test.mjs`, bỏ 1 test mirror của 5A đã được thay bằng test nguồn dùng chung). |
| `npm.cmd run test:templates` | PASS 9/9 (thêm 2 Live template test). |
| `npm.cmd run build` | PASS; `/batch` 15,2 kB (First Load 175 kB); `/configurator` 20,9 kB. |

Golden Master không đổi (`tests/fixtures/` không bị sửa); hash batch tiếp tục khớp Golden Master của mọi template.

Test mới dùng cấu trúc 2 Job H265/H264 giống EPL_4KA_2audio và mapping tổng hợp bao phủ mọi IP Output; Live test dùng nội dung thật của EPL_4KA_2audio và mapping thật để kiểm tra từng template × IP Type × mọi IP Output × 2 site không có tổ hợp thiếu mapping. Phạm vi: DRM và Non-DRM với tất cả IP Output và hai site; một IP Output; nhiều IP Output; HN Only; HCM Only; IP Output động theo IP Type; lựa chọn cũ sau khi đổi IP Type; thiếu mapping theo site và theo IP Output; Multi-Job; ZIP phân thư mục; tên file và output bằng Configurator; nhiều request ≤ 5 row; partial failure; retry không sinh lại row thành công; Pending do ngân sách; logical batch; IP Mapping không vào client bundle; navigation.

**Browser acceptance trên production build cục bộ (`npm run start`):**

| Kịch bản | Kết quả |
|---|---|
| EPL_4KA_2audio + DRM + không chọn IP Output + HN/HCM | Summary 34 expected / 34 valid / 0 invalid / 0 warning; sinh 34/34; ZIP giải nén: `HN/` 17 file, `HCM/` 17 file, 2 file summary; mọi file có 2 Job (H264 và H265). |
| Chọn IP Output 31 | 2 file (một mỗi site). |
| Chọn 31, 32, 33 | 6 file (3 mỗi site). |
| Non-DRM + tất cả IP Output | 32 file (16 mỗi site). |
| Non-DRM chọn 17, 18, 48 + HN Only | 3 file, chỉ thư mục `HN/`. |
| Đổi IP Type | Lựa chọn IP Output được reset; danh sách chuyển giữa 17 giá trị DRM và 16 giá trị Non-DRM; Select All/Reset to All/Search hoạt động. |
| Đối chiếu Single Configurator | DRM HN 31, DRM HCM 77, Non-DRM HN 17, Non-DRM HCM 204 tạo từ `/configurator` giống từng byte (SHA-256) với file trong ZIP; tên file tải về của Configurator trùng tên trong ZIP. |
| Partial failure | Hủy một request chunk: giao diện báo "Partial result" 29/34, không tự tải ZIP, có Retry 5 failed và Download partial ZIP; Retry chỉ gửi 5 row lỗi, kết quả 34/34 và ZIP cuối có cùng kích thước với lần chạy hoàn chỉnh. |

Số request chunk/lượt: 34 tổ hợp cần 7 request; response mỗi chunk 5 row đo được khoảng 2,0 MB. Giới hạn của harness: không bắt được sự kiện lưu file hoàn tất của trình duyệt, nên ZIP được lấy bằng cách chặn Blob mà chính ứng dụng tạo cho thao tác tải (cùng hàm tải tự động) và giải nén/kiểm tra bên ngoài; chưa kiểm tra thao tác lưu file thật của người dùng. Chưa chạy trên Vercel.

## 19. Giới hạn Vercel (cập nhật)

- Response một chunk 5 row ≈ 2,0 MB cho EPL_4KA_2audio; template lớn nhất (EPL_4K_2audio, ~0,5 MB mỗi file sau khi định dạng) cho khoảng 2,5 MB/chunk, dưới mức 4,5 MB mà tài liệu Vercel quy định cho payload của Function (cần xác nhận với plan thực tế). Không gửi toàn bộ output qua một response.
- Mọi file nằm trong bộ nhớ trình duyệt đến khi tải xong (34 file ≈ 14 MB); batch tối đa tính theo danh sách hiện tại là 34 tổ hợp. Nếu danh sách IP Output tăng và số tổ hợp vượt 50, giao diện hiển thị số logical batch và vẫn xử lý toàn bộ, không bỏ sót.
- Nghiệm thu trên Vercel (preview/production) vẫn cần thực hiện: thời gian chạy mỗi request, payload, cold start và hành vi khi nhiều người dùng cùng chạy. Chưa đặt `maxDuration`.

## 20. Hạn chế hiện tại

- ZIP không nén; chưa có hủy giữa chừng; state mất khi rời trang.
- Tên ZIP theo mẫu yêu cầu nên các lần chạy với lựa chọn IP Output khác nhau có cùng tên (trình duyệt tự thêm hậu tố).
- Dashboard hiển thị Batch Configuration như một Active Tool (bố cục 2×2 được kiểm tra bằng browser); Planned Modules còn 11 mục.
- Chưa có test tự động cho component React; hành vi giao diện được nghiệm thu bằng browser thủ công như mục 18.

## 21. Quyết định cần chủ dự án phê duyệt (Phase 5B)

1. **Thiếu mapping là Error:** IP Output không có trong `valueMap` của nhóm mapping cần dùng giờ chặn row (Phase 5A chỉ cảnh báo). Xác nhận.
2. **ZIP một phần:** không tự tải khi còn tổ hợp lỗi, người dùng phải bấm tải; xác nhận hành vi này.
3. **ZIP không nén (~13,8 MB/34 file):** giữ nguyên, nén bằng `CompressionStream` của trình duyệt, hoặc duyệt `fflate` (kèm `npm audit`).
4. **Vị trí navigation và Dashboard** của Batch Configuration; có hiển thị trên Dashboard hay không.
5. **Authentication/rate limit** cho Server Action batch (hiện mở giống `generateJson`).
6. **Tên ZIP** có cần thêm thông tin lựa chọn IP Output để tránh trùng tên hay không.
7. **Phát hành:** App Version v0.5.0 và việc đưa vào `develop`/Production chưa được thực hiện, chờ phê duyệt sau nghiệm thu trên Vercel.
