# Kiến trúc hiện tại và đề xuất modular

## 1. Kiến trúc hiện tại

Ứng dụng là một Next.js monolith dùng App Router. Phase 3 bổ sung ranh giới presentation dùng chung và navigation registry; ranh giới business domain/module vẫn chưa được tách rộng.

```text
Browser
  ├─ App Shell: Sidebar + Header + Status Bar + Theme Provider
  ├─ Dashboard: catalog count + project metadata + active/planned modules
  ├─ Configurator UI ── Server Actions ── public/templates + ip-mapping-rules.json
  ├─ Advanced Compare UI ── browser File API + public template fetch ── comparison engine
  ├─ Template Library ──── generated catalog metadata (read-only)
  ├─ Audit UI ───────── xử lý JSON/CSV cục bộ trong trình duyệt
  └─ /ateme ─────────── fetch static templates, edit thử và export
```

Route chính:

- `/` → Overview Dashboard.
- `/configurator` → `ConfiguratorForm`, gọi `getTemplateFileNames()` và `generateJson()`.
- `/compare` → ba comparison modes; file inputs parse/diff ở browser, template inputs fetch từ catalog public.
- `/template-library` → bảng metadata catalog chỉ đọc, có search/filter/sort/detail; không ghi settings hoặc template.
- `/audit` → xử lý tại client, không dùng server action.
- `/ateme` → trang editor cũ, được gắn nhãn Legacy và có link ở sidebar.
- `/settings` → tùy chọn theme Dark/Light/System.
- `/about` → hiển thị app version độc lập với JSON Template Standard.

`src/components/app-shell.tsx` ghép các thành phần dùng chung; `app-sidebar.tsx`, `app-header.tsx`, `app-status-bar.tsx` và `theme-provider.tsx` giữ phần trình bày/ưu tiên giao diện. `src/lib/navigation.ts` là registry điều hướng; mục Coming Soon không có `href`. Design tokens và media rules nằm trong `src/app/globals.css`. `src/lib/project-metadata.ts` lấy App Version từ package metadata và định nghĩa nhãn JSON Template Standard V13.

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
```

- User-uploaded files remain in browser memory; no upload API, Server Action or AI flow is used by this route.
- Template JSON continues to load from existing public catalog paths; storage/access policy was not changed in Phase 4A.
- Input mode (File vs Template, File vs File or Template vs Template) is independent of comparison strategy.
- TITAN Job-Aware is the default strategy. It treats each root-array item as a Job and a root object as one Job, pairs only on unique normalized `Name` / `Device.Template.Name` identities, and reports ambiguous/unmatched entries without dropping them. AVC/H264 and HEVC/H265 tokens are normalized for fallback identity matching; codec or index alone never pairs Jobs. Manual mappings are supported.
- Full JSON Structural compares the complete root including all array elements and preserves array order. Legacy First Job Only remains available with a visible warning.
- Objects compare by key independent of insertion order; arrays compare by index. Ignore rules are exact JSON Paths and are applied per comparison.
- Job-aware rows preserve separate original Source and Reference paths when paired Jobs have different root indices. Job coverage is based on paired Jobs, not text lines or row count; ignore rules do not change coverage.
- Input bounds are 10 MiB per file, 200,000 JSON values and depth 128. Results are paginated in the UI; diff rows and exports remain in browser memory. Exports include all paired rows plus unmatched/ambiguous Job status, independent of visible filters.
- Compare components/utilities do not import or modify Configurator generation, Audit extraction, IP mapping, templates or generated output.

## 2. Luồng dữ liệu/ranh giới tin cậy hiện tại

- Static template được fetch từ chính web app qua URL được dựng từ request headers. Cách này tạo phụ thuộc không cần thiết vào host/proxy config và khiến URL đầu vào cần được kiểm soát chặt.
- Tên file đi từ client tới server action; hiện chưa có kiểm tra allowlist rõ ràng tại lớp domain.
- File Compare gửi nguyên văn từ trình duyệt tới server action. File Audit được đọc cục bộ; CSV là file tải xuống do browser tạo.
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
| Trung bình | Audit ánh xạ profile theo index giữa muxer profile và output; CSV export từ `data` gốc | Có giả định về thứ tự; CSV không phản ánh sorting/filter hiện tại. |
| Trung bình | UI Audit không có cột PID; logic hiện tại không kiểm tra tính hợp lệ PID | Audit Profile không phải PID validator. |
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
- Theme state lưu bằng cookie `theme`; trạng thái sidebar dùng cookie `sidebar_state`. Đây chỉ là tùy chọn UX, không phải cơ chế authentication/authorization.
- Dashboard lấy số lượng template từ catalog import ở server component; phiên bản app lấy từ `package.json`. Nhãn V13 là chuẩn dự án, không được suy diễn từ `ApiVersion`.
- Không thay đổi server actions, template JSON, mapping, codec, PID, thuật toán Compare, Audit extraction hoặc cấu trúc JSON tạo ra.
