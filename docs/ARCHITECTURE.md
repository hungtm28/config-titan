# Kiến trúc hiện tại và đề xuất modular

## 1. Kiến trúc hiện tại

Ứng dụng là một Next.js monolith dùng App Router. Phase 3 bổ sung ranh giới presentation dùng chung và navigation registry; ranh giới business domain/module vẫn chưa được tách rộng.

```text
Browser
  ├─ App Shell: Sidebar + Header + Status Bar + Theme Provider
  ├─ Dashboard: catalog count + project metadata + active/planned modules
  ├─ Configurator UI ── Server Actions ── public/templates + ip-mapping-rules.json
  ├─ Advanced Compare UI ── browser File API + public template fetch ── comparison engine
  ├─ Internal TITAN Configuration UI ── server-only DTO/actions ── synthetic read/mock deployment providers
  │   └─ optional Control read-only adapter (explicit mode; Inventory + approved Monitoring credentials; GET only)
  ├─ Template Library (Hidden/Inactive) ──── generated catalog metadata (read-only)
  ├─ Standard Profile Library (Hidden/Inactive) ── shared catalog + browser template fetch ── IndexedDB
  ├─ Audit Profile UI ── shared extraction ─ tổng hợp/CSV cục bộ
  └─ /ateme ─────────── fetch static templates, edit thử và export
```

Route chính:

- `/` → Overview Dashboard.
- `/configurator` → `ConfiguratorForm`, gọi `getTemplateFileNames()` và `generateJson()`.
- `/compare` → ba comparison modes; file inputs parse/diff ở browser, template inputs fetch từ catalog public.
- `/template-library` → route còn hoạt động trực tiếp; module Hidden/Inactive khỏi điều hướng. Shared catalog và dynamic discovery vẫn được dùng bởi các module khác.
- `/standard-profile-library` → route còn hoạt động trực tiếp; module Hidden/Inactive khỏi điều hướng. Extraction và CRUD/import/export snapshot cá nhân trong IndexedDB vẫn được giữ.
- `/audit` → upload JSON, trích xuất/tổng hợp profile, search/filter/sort/resize và CSV tại client. Không có Current Template/Saved Standard matching UI.
- `/ateme` → trang editor cũ, Hidden/Inactive khỏi điều hướng; route và logic Legacy vẫn được giữ.
- `/settings` → tùy chọn theme Dark/Light/System.
- `/about` → hiển thị app version độc lập với JSON Template Standard.

`src/components/app-shell.tsx` ghép các thành phần dùng chung; `app-sidebar.tsx`, `app-header.tsx`, `app-status-bar.tsx` và `theme-provider.tsx` giữ phần trình bày/ưu tiên giao diện. `src/lib/navigation.ts` là registry điều hướng và chứa `moduleVisibility`; `getVisibleNavigationSections()` lọc cùng registry cho Sidebar desktop/mobile, còn `dashboardModules` được suy ra từ các mục đã lọc. Chuyển giá trị visibility về `true` để bật lại module. Hidden/Inactive routes vẫn tồn tại và không được gán vào Coming Soon. Design tokens và media rules nằm trong `src/app/globals.css`. `src/lib/project-metadata.ts` lấy App Version từ package metadata và định nghĩa nhãn JSON Template Standard V13.

`actions.ts` đang gánh đọc template, phân loại URL, chọn rule, đổi VLAN/interface, đặt tên, sửa logo và serialize. `compare-actions.ts` giữ nguyên Server Action legacy và regression contract; route Compare hiện không gọi action này. `definitions.ts` chỉ mô tả một phần schema; phần lớn thao tác JSON dùng `any`. `public/templates` vừa là dữ liệu cấu hình gốc vừa là nguồn runtime.

## 1.2 Shared Template Catalog

```text
public/templates/*.json ──(read-only scan)──┐
config/template-catalog.settings.json ─────┼─ scripts/template-catalog.mjs
config/template-catalog.state.json ─────────┘          │
                                                       ├─ public/templates/index.json
                                                       ├─ TITAN Configurator
                                                       ├─ Advanced JSON Compare / Ateme
                                                       └─ Template Library (read-only)
```

- `config/template-catalog.settings.json` là manual source cho Enabled, Display Name, Display Order và chính sách tự bật template mới. Chủ dự án chỉnh file qua source code; website không ghi file này.
- `config/template-catalog.state.json` lưu SHA-256/revision để phát hiện overwrite, rename và delete. `public/templates/index.json` được sinh, vẫn giữ `templates: string[]` cho compatibility và bổ sung `entries` cùng `configuratorTemplates`.
- `scripts/template-catalog.mjs` quét JSON đệ quy, bỏ qua index/metadata/schema, xác thực root object/array và từng TITAN Job, phát hiện codecs và tạo metadata; script không sửa nội dung template.
- `templates` gồm template Enabled/hợp lệ; Configurator lọc thêm `configuratorCompatible`. Template Library hiển thị cả entry Disabled/Invalid để người phụ trách kiểm tra, nhưng chỉ đọc.
- Standard Profile Library nhận selector từ `getAvailableTemplateEntries()` và drift metadata từ `entries`; không tự scan thư mục hoặc sinh catalog riêng. File template chỉ được fetch để trích xuất whitelisted fields ở browser.
- Bộ Standard Profile cá nhân lưu snapshot kỹ thuật đã trích xuất trong IndexedDB browser-local. Không có API/Server Action ghi catalog hoặc database cloud; thao tác cá nhân không ảnh hưởng người dùng khác hay source template.
- `predev` và `prebuild` gọi `templates:sync`; các danh sách selection dùng chung metadata sinh ra. Future modules nên dùng catalog adapter/helper, không tự dò thư mục hoặc tạo catalog riêng.
- Template mới mặc định Disabled. File bị xóa không được sinh entry runtime; record settings/state cũ có thể giữ lại để bảo toàn lịch sử và thiết lập.
- App shell không cung cấp API/Server Action ghi catalog. Không dùng localStorage để thay đổi trạng thái chính thức. Authentication vẫn Deferred; không triển khai quản trị web.

## 1.1 Advanced Compare — ranh giới đã triển khai

```text
Compare page (selection, browser file read, template fetch)
  ├─ comparison/json-utils.ts   parse limits, JSONPath/value helpers
  ├─ comparison/diff-engine.ts  pure structured diff and summary
  ├─ comparison/types.ts        typed JSON, strategy, job, row and report contracts
  ├─ comparison/job-matching.ts identify, pair and account for TITAN Jobs
  ├─ components/compare/        mode controls, result views and interactions
  └─ comparison/export.ts       CSV/JSON report serialization

Standard Profile Library (local, read-only source)
  ├─ standard-profiles/extractor.ts      whitelisted Job / Track / Variant extraction
  ├─ standard-profiles/types.ts          strict snapshot/import schema
  ├─ standard-profiles/drift.ts          hash/revision/rename/missing status
  ├─ standard-profiles/repository.ts     IndexedDB-only personal persistence
  ├─ standard-profiles/import-export.ts  bounded JSON import/export
  └─ components/standard-profile-library.tsx
```

- User-uploaded files remain in browser memory; no upload API, Server Action or AI flow is used by this route.
- Template JSON continues to load from existing public catalog paths; storage/access policy was not changed in Phase 4A.
- Input mode (File vs Template, File vs File or Template vs Template) is independent of comparison strategy.
- Full JSON Structural is the default and compares the complete root, including every array element, preserving array order. TITAN Job-Aware is an advanced choice; Legacy First Job Only is confined to Advanced Options.
- Job-Aware first uses stable/normalized name identity, then verified codec plus Track/Variant/Format/Muxer structure. H264/AVC and H265/HEVC aliases are normalized; MPEG-4 remains distinct. Without codec/name evidence, fallback requires meaningful variant/muxer structure and a unique candidate. Bitrate/GOP are not pairing requirements; non-unique or unsupported candidates remain Ambiguous/Unmatched.
- Objects compare by key independent of insertion order; arrays compare by index. Ignore presets and custom paths are matched as parsed path tokens; `[*]` matches array indices only. Rules filter the already-computed diff and do not alter Job matching or coverage.
- Job-aware rows preserve separate original Source and Reference paths when paired Jobs have different root indices. Job coverage is based on paired Jobs, not text lines or row count; ignore rules do not change coverage.
- Input bounds are 10 MiB per file, 200,000 JSON values and depth 128. Results are paginated in the UI; diff rows and exports remain in browser memory. Exports include all paired rows plus unmatched/ambiguous Job status, independent of visible filters.
- Compare components/utilities do not import or modify Configurator generation, Audit extraction, IP mapping, templates or generated output.

## Standard Profile Library — Phase 4B

- Extractor nhận root object hoặc toàn bộ root array; từ Phase 4C, Smart Audit tái sử dụng trực tiếp extractor thay cho logic Audit cũ vốn chỉ đọc Job/Track/mapping/format đầu tiên.
- Cấu trúc snapshot giữ quan hệ Job → Video/Audio Track → Variant, cùng muxer profile và các mapping TrackIdx/VariantIdx. Mỗi field technical được lưu dưới trạng thái Known, Missing, Unknown hoặc Not Applicable.
- Chỉ snapshot các trường nằm trong whitelist như Codec, Bitrate (giữ nguyên raw value/đơn vị nguồn), Rate Control, Frame Rate, GOP, Resolution/Width/Height, audio codec/bitrate/language/PID, logo enabled và output mapping. Không copy nguyên template, Input, Outputs, State, UID hoặc DRM payload.
- Template Name, Job Name, Content Hash và Revision gắn với nguồn; template được fetch ở browser từ shared catalog. Drift so sánh filename/hash/revision, nhận diện rename duy nhất theo hash; source missing/ambiguous được hiển thị thay vì âm thầm bỏ.
- Snapshot độc lập với template sau extraction. So sánh source tạo báo cáo diff tạm thời; không auto-refresh/ghi đè snapshot, kể cả status Approved.
- `standard-profiles/repository.ts` lưu các bộ chuẩn cá nhân trong IndexedDB, chỉ trên browser hiện tại; import JSON kiểm tra schema/giới hạn dung lượng; không có API, Server Action hay localStorage cho catalog hoặc standard sets.
- Các technical codes không có mapping đáng tin cậy, như Progressive/Interlaced, CPU Tuning và DRM Enabled, được biểu thị Missing/Unknown thay vì suy diễn. Codec-specific audio bitrate branches không áp dụng được đánh dấu Not Applicable; Profile Name không có trong muxer profile hiện khảo sát nên mang trạng thái Missing.

## Batch Configuration Engine — Phase 5A

- `src/lib/batch/` là lớp điều phối thuần TypeScript, không import UI. `engine.ts` nhận `generate` qua dependency injection; Server Action `batch-actions.ts` truyền `generateJson()` hiện có nên logic sinh cấu hình, IP Mapping và template fetch không bị sao chép hay sửa.
- `validation.ts` kiểm tra trước khi sinh (Error/Warning), `analysis.ts` kiểm tra Job/codec của output và overlap multicast sau khi sinh, `export.ts`/`zip.ts` tạo file tải xuống, summary và ZIP không cần thư viện ngoài. Giới hạn nằm ở `limits.ts`.
- Phase 5A không thêm route, navigation hay thay đổi Configurator; Server Action batch chưa được UI nào gọi.

## Phase 5B — Automatic Batch Configuration

- Nguồn lựa chọn dùng chung: `src/lib/configurator-options.ts` (Site, IP Type, IP Output theo IP Type, Logo, Logo Position, `buildConfiguratorFilename`). `ConfiguratorForm` và Batch cùng import; module này không chứa IP Mapping nên an toàn khi vào client bundle. Test duyệt import closure của hai component để chắc chắn `ip-mapping-rules.json` không vào client.
- `src/lib/batch/combinations.ts` tạo Template × IP Outputs × Sites (mặc định toàn bộ IP Output của IP Type), tên ZIP và chia logical batch. `src/lib/batch/workflow.ts` điều phối ở client: validate theo logical batch ≤ 50 row, sinh tuần tự các chunk ≤ 5 row qua Server Action (Next.js tuần tự hóa các Server Action từ client), merge kết quả, retry chỉ các row Failed.
- Mapping chỉ được đọc ở server: client gọi `validateBatch`/`generateBatchChunk`. Thiếu mapping (kể cả IP Output không có trong `valueMap` của nhóm cần dùng) là Error, row không được sinh.
- UI `/batch` (`src/components/batch-configuration.tsx`) là route được đăng ký trong navigation và `moduleVisibility.batchConfiguration`; ZIP dựng bằng ZIP writer Phase 5A (cho phép một cấp thư mục `HN/`, `HCM/`).

## Audit Profile and retained Smart Audit engines

```text
Actual JSON upload ── browser File API ── Audit Profile (/audit)
                                             │
                                             ├─ comparison/json-utils.ts (bounded JSON parse)
                                             ├─ standard-profiles/extractor.ts
                                             ├─ standard-profiles/audit-display.ts (legacy-compatible projection)
                                             └─ CSV download

Retained Smart Audit engines (UI comparison modes paused)
  ├─ standard-profiles/extractor.ts
  ├─ comparison/job-matching.ts
  ├─ smart-audit/engine.ts
  └─ smart-audit/export.ts
```

- `/audit` chỉ cần actual JSON; không tải template catalog, IndexedDB snapshot hay chạy Smart Audit comparison. File được parse tại browser bằng `parseJsonDocument` (10 MiB, 200.000 values, depth 128).
- Workspace gọi shared `extractStandardProfileJobs` cho root object/array và toàn bộ Jobs/Tracks/Variants/Format Configurations/Muxer Profiles/Track Mappings. `standard-profiles/audit-display.ts` chiếu dữ liệu thành bảng profile/variant tổng hợp, giữ các cột CSV legacy và bổ sung Audio/Output/Format fields.
- Audit UI có Search, Job/Codec filters, sorting, resize, horizontal scroll và CSV. Bảng giữ output summary (URL/Interface từ nhánh Outputs) để tương thích cột Audit cũ; không đưa Input, credentials, UID, State hoặc DRM keys vào hàng. CSV được tạo cục bộ; người dùng cần rà soát trước khi chia sẻ vì summary có thể chứa thông tin site.
- Smart Audit matching, coverage, category rules, Saved Standard access và CSV/JSON report engines vẫn được giữ độc lập để tái sử dụng, nhưng Current Template/Saved Standard comparison UI đang tạm hoãn khỏi `/audit`.
- Extractor giữ raw source values/units; không quy đổi bitrate/GOP/FPS hoặc tạo tolerance. Trường không có path/schema đủ căn cứ tiếp tục Missing/Unknown; codec MPEG-4 không bị suy diễn thành AVC.

## 2. Luồng dữ liệu/ranh giới tin cậy hiện tại

- Static template được fetch từ chính web app qua URL được dựng từ request headers. Cách này tạo phụ thuộc không cần thiết vào host/proxy config và khiến URL đầu vào cần được kiểm soát chặt.
- Tên file đi từ client tới server action; hiện chưa có kiểm tra allowlist rõ ràng tại lớp domain.
- Compare và Audit đọc/parsing/diff/extraction file upload trong browser; không gửi actual JSON tới Server Action hoặc dịch vụ AI. CSV/JSON là file tải xuống do browser tạo.
- Không thấy xác thực/ủy quyền, database, audit log nghiệp vụ hoặc phân quyền theo site trong source được khảo sát.
- Các template JSON là dữ liệu có khả năng chứa cấu hình vận hành nhạy cảm; không coi `public/` là vùng lưu trữ kín.

## 3. Nguyên tắc thiết kế đích

Đây là kiến trúc đề xuất cho giai đoạn sau, không phải việc đã triển khai:

1. **Giữ Next.js làm shell/UI trước mắt.** Không cần chuyển framework để tách module.
2. **Tách domain thuần TypeScript khỏi React/server actions.** Các use case nhận input có kiểu, trả kết quả có kiểu; UI chỉ điều phối và hiển thị.
3. **Dùng schema/adapters theo phiên bản template.** Phân biệt version ứng dụng, version định dạng template và version/API thiết bị. Không tự chuyển đổi JSON không tương thích.
4. **Bảo toàn đầu ra.** Configurator hiện tại phải giữ nguyên cấu trúc JSON, thứ tự/giá trị các field không chủ động sửa và hành vi legacy đã được xác nhận.
5. **Tách dữ liệu quy tắc khỏi thuật toán.** Catalog/rules có schema kiểm tra, metadata nguồn và review; không nhúng topology hoặc thông tin mạng nhạy cảm vào tài liệu/UI.
6. **Ưu tiên xử lý cục bộ cho file nhạy cảm.** Nếu cần server processing, quy định rõ kích thước, quyền truy cập, retention và logging.
7. **Tách độc lập thao tác chỉ đọc và tạo/thay đổi cấu hình.** Audit/Compare không ghi lại template nguồn.
8. **Module là capability, không nhất thiết là microservice.** Dùng route/use-case/adapter boundaries trong cùng ứng dụng cho tới khi có nhu cầu vận hành cụ thể.

## 4. Đề xuất cấu trúc module

```text
src/
  app/                         # shell, route composition, navigation
  modules/
    titan-configurator/
      application/             # generate configuration use case
      domain/                  # selections, policies, output contract
      ui/
    compare-json/
      application/ domain/ ui/
    smart-profile-audit/
      application/ domain/ ui/
    standard-profile-library/
    dual-site-auditor/
    batch-configuration/
    ip-multicast-manager/
    debug-package-analyzer/
    mpeg-ts-inspector/
    signal-flow-mapper/
    sop-checklist/
    knowledge-base/
  shared/
    device-config/             # versioned types, schema, safe JSON utilities
    template-catalog/          # allowlisted metadata + loading adapter
    rules/                     # typed, reviewed rule contracts
    file-io/                   # guarded import/export
    ui/
```

Tên trên là hướng tổ chức mục tiêu; không tạo sẵn thư mục/module trong giai đoạn tài liệu. Có thể bắt đầu bằng tách use-case thuần và test contract trong module Configurator hiện hữu, sau đó dịch chuyển dần từng tính năng.

### Quy tắc dependency đề xuất

- `app` được phép phụ thuộc vào `modules` để ghép trang; module không phụ thuộc vào route của module khác.
- `modules/*/domain` không phụ thuộc Next.js, React, filesystem, Firebase hoặc Google GenAI.
- `modules/*/application` gọi domain và các interface port; adapters hiện thực việc đọc catalog/file.
- `shared/device-config` cung cấp types/schema nền, không chứa policy riêng của module.
- Shared không được trở thành nơi gom mọi logic nghiệp vụ. Logic đặc thù nên ở module sở hữu.
- Quy tắc site/network chỉ được nạp từ nguồn đã phê duyệt, giới hạn truy cập phù hợp và không công bố trong log/docs.

## 5. Tái sử dụng được

- Shell/sidebar, card/form/table/toast UI và Tailwind conventions.
- React Hook Form + Zod cho kiểm tra input; TanStack Table cho các màn hình audit.
- `definitions.ts` là điểm khởi đầu để chuẩn hóa schema, nhưng chưa bao phủ đầy đủ JSON thiết bị.
- `ip-mapping-rules.json` là nguồn dữ liệu rule tách khỏi code; cần typed schema/versioning trước khi dùng chéo module.
- Helpers đọc nested path trong Audit và Compare thể hiện nhu cầu có utility chung, nhưng nên viết theo kiểu an toàn và test trước khi gom.
- Template catalog và cấu trúc `Device.Template`, `Tracks`, `FormatConfigurations`, `TSMuxer`, `Input`, `Outputs` là đầu vào có thể tái dùng sau khi thống nhất schema/phiên bản.
- Import/export JSON, CSV BOM, UI table sorting/filtering và kiểm tra đầu ra có thể làm nền cho Batch, library và auditor; chưa nên copy logic hiện hữu nguyên trạng vì có giới hạn đã ghi nhận.
- Không thấy bằng chứng cần thiết phải tích hợp Genkit/Firebase vào các module dự kiến; tránh coupling trước khi có use case và chính sách dữ liệu rõ.

## 6. Technical debt và rủi ro

| Mức ưu tiên xem xét | Quan sát | Tác động |
|---|---|---|
| Cao | URL template lấy theo `host`/`x-forwarded-proto`, file name chưa được allowlist ở lớp nghiệp vụ | Ranh giới request không rõ; rủi ro fetch sai origin/tên đường dẫn nếu ứng dụng public. |
| Cao | Template là static public asset; JSON có dữ liệu thiết bị/mạng | Không phù hợp để chứa dữ liệu cần bảo mật khi deploy công khai. |
| Cao | Chưa thấy xác thực, phân quyền hoặc giới hạn upload | Dữ liệu và tài nguyên xử lý không được ràng buộc theo người dùng; JSON lớn có thể gây tải. |
| Trung bình | Rule xử lý IP, logo, naming và serialization tập trung trong `actions.ts` | Khó test, review thay đổi và mở rộng module độc lập. |
| Trung bình | Danh sách lựa chọn IP và vị trí logo hardcode ở UI; `valueMap` có dữ liệu lặp giữa nhiều rule; một số nhánh áp dụng URL lặp cách thay placeholder | Dễ lệch giữa UI/rule; thay đổi mapping cần rà soát nhiều nơi. |
| Trung bình | `getBaseUrl()` và tải template được lặp ở hai server-action files; helper đọc nested path được cài riêng ở Compare và Audit | Dễ drift behavior/error handling; nên hợp nhất sau khi có test characterization. |
| Trung bình | JSON traversal dùng `any`; interface chỉ bao phủ một phần cấu trúc | Thiếu kiểm tra compile-time, lỗi template có thể thành output sai. |
| Đã khắc phục Phase 4A.1 | Compare trước đây cắt root array về phần tử đầu ở File vs Template; chưa có Job coverage/matching | Job-aware là mặc định, full structural giữ nguyên toàn cây, Legacy First Job Only có cảnh báo. Ambiguous/unmatched được giữ lại và chặn trạng thái coverage 100%. |
| Đã khắc phục Phase 4C | Audit cũ chỉ đọc Job/Video Track/mapping/Format Configuration đầu tiên | `/audit` dùng shared extractor để tổng hợp toàn bộ hierarchy; Smart Audit matching engines vẫn độc lập và UI comparison đang tạm hoãn. |
| Còn giới hạn Audit Profile | Không có validator PID độc lập; Audit hiện là bảng trích xuất, không kiểm định reference | Chưa xác minh tính hợp lệ PID theo quy hoạch/thiết bị; dùng Advanced Compare để đối chiếu JSON. |
| Còn giới hạn Phase 4C | CPU Tuning, DRM Enabled và Progressive/Interlaced thiếu path mapping đáng tin cậy trong nguồn đã xác thực | Hiển thị Missing/Unknown; không có PASS suy diễn. |
| Trung bình | Editor `/ateme` không render phần tử object bên trong array; scalar đổi thành string | Không phù hợp với shape template hiện có; không nên coi là editor tổng quát tin cậy. |
| Đã khắc phục Phase 2.1 | Filename template catalog từng khác casing; đã đổi casing filename, giữ nguyên nội dung JSON | 18/18 entry chính xác và được kiểm tra bởi regression test/production local smoke test. |
| Thấp | Genkit/Firebase dependencies và config chưa gắn với luồng sản phẩm đang thấy; README còn starter text | Bề mặt dependency/bảo trì dư thừa và tài liệu nền chưa cập nhật. |
| Đã khắc phục Phase 2.1 | Build trước đây bỏ qua TS/lint; chưa có regression script | Build hiện chạy lint/type validation; có regression suite Golden Master cơ bản, nhưng chưa có browser e2e cho mọi chức năng. |

Rủi ro CSV: trường lấy từ JSON không tin cậy có thể được Excel/ứng dụng bảng tính diễn giải như công thức. Nếu mở rộng export, cần escaping theo threat model và test an toàn.

Shared chart primitive hiện tạo CSS bằng `dangerouslySetInnerHTML` từ `ChartConfig`; không thấy chart được dùng trong các route nghiệp vụ hiện tại. Nếu tái sử dụng với cấu hình do người dùng cung cấp, cần giới hạn/escape giá trị CSS trước khi render.

## 7. Lộ trình chuyển đổi an toàn

Thực hiện theo các gate trong [ROADMAP.md](ROADMAP.md): trước tiên đặc tả hành vi/contract, sau đó kiểm thử characterization; chỉ refactor khi người phụ trách duyệt. Mỗi bước phải chứng minh JSON generated trước/sau tương đương cho các trường không được phép đổi.

## 8. UI Foundation đã triển khai

- Shared UI/App Shell áp dụng trên tất cả App Router pages, giữ nguyên route nghiệp vụ cũ.
- Navigation/module registry tách cấu hình route hoạt động, external checklist, legacy route và mục Coming Soon.
- `moduleVisibility` trong `src/lib/navigation.ts` là cấu hình source-code duy nhất cho việc ẩn/hiện Configurator, Compare, Audit, Template Library, Standard Profile Library, Ateme Editor và Checklist. Navigation và Dashboard đều lấy danh sách đã lọc từ registry; visibility không lưu ở localStorage.
- Theme state lưu bằng cookie `theme`; trạng thái sidebar dùng cookie `sidebar_state`. Đây chỉ là tùy chọn UX, không phải cơ chế authentication/authorization.
- Dashboard lấy số lượng template từ catalog import ở server component; phiên bản app lấy từ `package.json`. Nhãn V13 là chuẩn dự án, không được suy diễn từ `ApiVersion`.
- Audit Profile chỉ trích xuất/tổng hợp; các Smart Audit engines được giữ độc lập. Compare/Audit không thay đổi Configurator generation, JSON đầu ra, templates, IP mapping hoặc codec/PID business logic.

## 9. Phase 6A - Live Event Topology architecture proposal

Phase 6A là khảo sát và thiết kế cho Live Event Topology; chưa có implementation hoặc dependency mới. Báo cáo đầy đủ tại [LIVE_EVENT_TOPOLOGY_PHASE6A.md](LIVE_EVENT_TOPOLOGY_PHASE6A.md).

Kiến trúc module đề xuất tách:

```text
Checklist Source Adapter
  -> XLSX Parser / Event Discovery
  -> Device + Job Mapping
  -> Topology Template Engine
  -> Topology Generator
  -> Manual Override Manager
  -> Monitoring Wall
       ├─ Device State Provider
       ├─ Signal State Provider
       ├─ Alarm Engine
       └─ Event Rotation Engine
```

Các boundary bắt buộc:

- Source snapshot, generated topology và manual overrides là ba lớp dữ liệu độc lập.
- Checklist, XLSX bytes, credential, IP/VLAN và source notes nhạy cảm không vào client/public bundle, log hoặc fixture.
- `LocalXlsxEventProvider` và `MockDeviceProvider` là ưu tiên đầu của Phase 6B; Google Drive/Sheets chỉ đọc sau khi auth, retention và security policy được duyệt.
- Google Drive native Sheets và XLSX trên Drive cần adapter khác nhau; file source không được hardcode theo ID trong business logic.
- Link suy ra từ planning phải phân biệt với link được live API xác minh. Không dùng trạng thái xanh khi chưa có state provider.
- Physical Device ID và Event Job ID không đồng nhất; device state được chia sẻ giữa Event, còn Job/Signal alarm giữ scope riêng.
- `@xyflow/react` chỉ là ứng cử viên topology library; chưa được duyệt hoặc thêm dependency trong Phase 6A.

Các model ban đầu gồm `ChecklistSource`, `SourceSnapshot`, `Event`, `EventAllocation`, `Device`, `DeviceRole`, `Job`, `TopologyTemplate`, `TopologyNode`, `TopologyEdge`, `ManualOverride`, `MappingConflict`, `DeviceState`, `SignalState`, `Alarm` và `EventHealth`.

Checklist thực tế và editor cũ chưa được xác minh: Google Drive yêu cầu đăng nhập trong môi trường khảo sát; website editor tham chiếu chỉ hiện được màn hình nhập tên và source chưa tồn tại trong workspace. Phase 6B phải bắt đầu từ workbook/fixture đã khử nhạy cảm và source/license editor cũ, không suy schema hoặc reuse từ giao diện công khai.

### Phase 6B đã triển khai

- Quyết định tái sử dụng editor cũ bị hủy; Topology Editor mới được xây bằng `@xyflow/react`.
- Route hoạt động gồm `/topology`, `/topology/editor` và `/topology/settings`.
- `read-excel-file` đọc workbook ở browser; import hỗ trợ các block HN/HCM/Satellite, thời gian dạng `08h00`, date trong title và nội dung đa dòng. Workbook bytes và Event import không được ghi LocalStorage.
- `LocalStorage` trong prototype chỉ lưu settings non-secret, layout position, manual node/edge và history cục bộ. Không lưu credential hoặc raw workbook.
- Nếu tab còn mở và đã chọn file XLSX, “Đồng bộ ngay” xử lý lại file trong memory; scheduler browser kiểm tra lúc 05:00 `Asia/Ho_Chi_Minh`. Đồng bộ nền khi tab đóng vẫn cần server job.
- Module giữ provider boundary cho Event, Device và Signal; Phase 6B chỉ dùng Local XLSX và Mock/Simulation provider.

### Phase 6B.1 - sửa mapping và rendering

- XLSX parser đổi từ một header dùng xuyên sheet sang state machine theo block: HN, HCM và Satellite.
- Site chỉ nhận `HN`, `HCM` hoặc `Unknown`; Satellite được giữ riêng dưới `contributionType`.
- Header quyết định mapping cột. Chỉ hai schema cũ `RX Studio / Titan Encoder / Titan backup / Job` dùng thêm content signature đã xác minh (`GW`, `De`, `Cabin`, `Enc`) để phân vai trò.
- Credential, BISS, raw network address và route detail không tạo node label. Các giá trị chưa đủ căn cứ được ẩn dưới generic role hoặc Mapping Warning.
- Generator hoàn toàn data-driven: không tạo placeholder cho role không có trong allocation; thiếu Job không làm mất node thiết bị.
- Monitoring Wall và Editor dùng chung `TopologyFlow`/`topologyToFlow`. Canvas có React Flow provider, kích thước cố định, fit view và empty state.
- LocalStorage chỉ lưu layout và topology override đã sanitize; workbook/Event import tiếp tục chỉ tồn tại trong memory.
- Workspace cung cấp `saveTopology()` để Editor lưu override và Monitoring Wall nhận phiên bản đã chỉnh sửa ngay trong cùng session.

### Phase 6B.2 - Signal Source khi không dùng Gateway

- `EventAllocation`/`TopologyNode` phân biệt `device` và `signal-source`.
- Source `IP/Port/VLAN/URL` chỉ trở thành logical node khi Event không có Gateway hoặc Gateway content signature đã xác minh.
- Khi Gateway tồn tại, Source Data và Raw Input chỉ là metadata tiềm năng; không tạo node trước Gateway.
- Parser hỗ trợ IPv4, IP:Port, multicast, UDP/SRT/RTP URL và reference rút gọn `9.xxx`, `10.xxx`.
- `9.xxx` map VLAN 62 và `10.xxx` map VLAN 50 theo ngữ cảnh source column. Không bổ sung octet để suy diễn full IP.
- Signal source dedupe theo reference, branch và VLAN; không gộp hai source cùng reference nhưng khác vai trò/VLAN.
- Generator nối source tới role thiết bị kế tiếp thực tế; có thể bỏ qua Decoder/Cabin và nối trực tiếp tới Transcoder/Origin.

### Phase 6B.2 - Event Lifecycle, soft delete và mapping TITAN

- LocalStorage chỉ lưu lifecycle metadata `{ eventId, status, updatedAt }`; workbook, credential và mapping payload không được lưu.
- Event ID stable theo source/sheet/block/row; re-import cùng workbook áp dụng lại trạng thái ended/deleted thay vì tạo Event mới.
- `ended`/`deleted` không được tính trong Alarm hoặc Auto Switch. Ended Event vẫn được chọn thủ công, hiển thị OFF theo Event; không điều khiển nguồn điện thiết bị.
- Delete là soft delete và có restore trong Settings, kể cả khi Event chưa được load lại sau reload.
- Transcoder cell được nhóm theo physical TITAN ID. Một TITAN node giữ danh sách H264/H265/A/B Jobs; NEA-Live node giữ nhiều Channel.
- Job continuation line không tạo thiết bị mới; không tạo node từ operation note như `Main: OK` hoặc `(BK): OK`.

### Phase 6C.3b - Server sync và HN First

- `src/instrumentation.ts` khởi động `DriveSyncManager` trong Node runtime. Timer độc lập browser và dùng metadata check mặc định 5 phút.
- `DriveSyncManager` cung cấp single-flight, timeout, exponential backoff, stale/no-data state và một in-memory rolling cache. Không có SQLite, database hay raw-workbook persistence.
- `GoogleDriveEventProvider` tiếp tục là metadata-first boundary; parser chỉ được gọi sau change detection. Kết quả được reconcile theo identity rồi retention tại application layer.
- Rolling cache tính operational day theo `Asia/Ho_Chi_Minh` và cutoff 05:00; giữ current day, hai ngày trước, future và active exception.
- Workspace giữ nguyên parser snapshot nhiều site, nhưng `visibleEventsForSite()` đặt Event Site mặc định HN cho Monitoring Wall, list, editor và rotation/counters. Device Site không dùng bộ lọc Event Site, nên cross-site backups của Event HN còn trong topology.
- Session HttpOnly giữ Viewer/Operator/Admin. Chỉ Admin đổi source config; Operator sync; Viewer đọc status. Connector vẫn read-only.

### Phase 6D.1 - Device Inventory & Resolver

- `src/modules/device-inventory/` tách domain schema, synthetic adapter, local server loader, resolver và provider capability boundary.
- Local inventory chỉ được `inventory-loader.ts` đọc từ absolute server path ngoài repository/public. Client không gửi path, credential hay raw config; endpoint yêu cầu Viewer+.
- Resolver phân biệt Device Site/Event Site và chỉ nhận exact management address, contextual suffix trong site/block hoặc explicit alias. Không fuzzy-match, không dùng multicast để suy control IP.
- `GeneratedTopology` nhận inventory tùy chọn để gắn canonical device ID/address/display identity. Kết quả unresolved/ambiguous giữ allocation gốc cùng reason.
- Monitoring provider interfaces chỉ khai báo capability; TITAN Live/PILOT/NEA broker/DVR là `prepared`, TITAN Edge Direct và Grafana Temperature là `deferred`. Không có HTTP connector trong phase này.
- HCM Decoder/Encoder nằm ngoài active inventory. KUMO là physical-only, không thuộc monitoring inventory.

### Phase 6D.1b - Deterministic classification

- Resolver phân biệt `siteEvidence=explicit|inherited`. R1 chỉ override inherited Event Site cho Backup Transcoder có unique verified HCM address/suffix; explicit conflict giữ Unresolved.
- KUMO được phân loại bằng raw role/source column/candidate thành `physical-only`; Nimble/logical source thành `logical-signal`.
- NEA generic không được ép thành physical device. `LogicalDeviceGroup` giữ channel identity/evidence, candidate physical IDs và verified physical IDs riêng; association state `PendingDiscovery|MissingChannelIdentity|Resolved|Ambiguous|NotFound`.
- Physical Resolution Rate chỉ chia trên eligible physical allocations. Classification Coverage tính category đã nhận diện; LogicalGroup không được cộng vào Resolved.
- `NeaChannelProvider` là interface chuẩn bị cho discovery/multi-device association; chưa có implementation HTTP/polling.

### Phase 6D.2a - Monitoring Core

- `src/modules/monitoring-core/` tách domain, policy, normalization, state cache, scheduler, provider contracts, fake adapter và server runtime.
- State tách Reachability, Health, Workload, Freshness, Capability và MonitoringStatus; missing metric giữ `null/unknown`, không đổi thành zero/healthy.
- Policy chỉ tạo task từ verified inventory physical identity. HN + HCM Gateway/NEA là continuous; HCM Transcoder là event-driven và dedupe theo device/provider/capability.
- Scheduler server singleton được dependency-injected; single-flight, bounded concurrency, timeout/abort, retry/backoff+jitter, throttling và graceful stop. Google Drive scheduler độc lập.
- Cache RAM theo device/capability/source chỉ giữ latest valid observation, attempt/success/error/freshness/failure count. Out-of-order observation bị từ chối.
- Monitoring API là cache projection Viewer+, không expose raw payload/config và không trigger real polling.

Phase 6D.3c keeps capability execution inside `PollingScheduler`, but adds a
device-level collection boundary: only one capability task may run per device.
Jobs observations control the Active/Idle/Unknown collection mode; Input/Output
and Alarms tasks become no-op skips outside Active mode. TITAN provider response
caching is limited to validated service metadata/state and never stores raw
payloads.
- Real connectors/polling/UI integration/Shared Workspace State không nằm trong Phase 6D.2a.

### Phase 6D.2b - Shared Workspace State

- `src/modules/shared-workspace/` là source of truth cho lifecycle, tombstone, override delta và canonical Drive source. State JSON nằm ngoài repository/public qua server-only directory env.
- Repository dùng schema validation, serialized mutations, revision CAS, atomic temporary file + rename; corrupt file trả unavailable và không bị thay bằng empty.
- Viewer đọc; Operator mutate lifecycle/override/import; Admin thêm source configuration. Same-origin và schema validation chạy backend.
- Browser refresh nhẹ theo 5s/focus; mutation chỉ apply UI sau server success. Conflict trả state mới, không silent last-write-wins.
- Drive sync re-applies tombstones và active exceptions sau reconcile. Restart bootstrap source chỉ từ allowlisted persisted config.
- Monitoring policy đọc lifecycle canonical; future/ended/deleted Events không trực tiếp kích hoạt HCM event-driven polling, một device còn Event active khác vẫn eligible.

### Phase 6D.2c - Monitoring UI Integration

- `MonitoringClientProvider` ở root đọc `/api/topology/monitoring` một request single-flight mỗi interval, giữ last-valid projection khi lỗi và không trigger polling.
- Monitoring projection keyed bằng canonical physical device ID được share giữa Inventory và Topology. React Flow graph/draft/workspace state độc lập khỏi monitoring refresh.
- KUMO/Nimble/NEA LogicalGroup/Unresolved không lookup physical observation. Missing/unsupported/no-data giữ Unknown/dash, không Normal/zero.
- Settings chỉ hiển thị engine/policy/cache read-only; không có start polling hay connector control.

### Phase 6D.1c - Dual-site Encoder and navigation

- Physical inventory scope is 56 devices across HN/HCM; monitoring policy is
  separate from provider availability. Continuous policy includes 36 devices
  and 20 HCM Transcoders remain event-driven.
- Encoder Checklist allocations preserve physical suffix, channel names and
  abbreviated output references. Multiple channel allocations aggregate into one
  physical node; output VLAN metadata never becomes device identity.
- Management URLs are resolved centrally from verified inventory metadata.
  Components never construct host-specific URLs or initiate device requests.

### Phase 6D.3b - TITAN Live Single Device Connector

- Adapter server-only `monitoring-core/adapters/titan-live/` tách configuration,
  HTTP transport, Zod validators, normalization và provider. Provider tái sử dụng
  `PollingScheduler` và `MonitoringStateCache`; không có scheduler hoặc database riêng.
- Allowlist cứng giai đoạn hiện tại chỉ nhận `hn-transcoder-191`. Base URL phải
  khớp management address đã hydrate từ private inventory; Basic credential và
  URL chỉ đọc process environment server-side.
- Chỉ API GET được dùng. Mọi transport/auth/endpoint/schema failure được chuyển
  thành provider failure riêng; lỗi một capability không biến device/unrelated
  provider thành offline.
- Provider normalization giữ missing CPU/RAM là null, configured service khác
  running service, alarm severity chưa xác minh vẫn conservative và input/output
  status lạ không được suy thành healthy.
- Real polling vẫn mặc định disabled. Khi được bật, instrumentation khởi tạo
  một provider, concurrency 1; Monitoring API vẫn chỉ đọc cache.
