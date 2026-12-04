# Báo cáo kiểm chứng baseline — Phase 2

**Ngày kiểm tra:** 2026-12-04
**Phạm vi:** Kiểm tra trạng thái repository, toolchain/dependencies, scripts hiện có, route, template catalog và bề mặt truy cập dữ liệu. Không thay đổi logic nghiệp vụ, template, dependencies, route hay JSON output.

## 1. Kết luận tóm tắt

| Hạng mục | Kết quả |
|---|---|
| Git | Branch `develop`, worktree sạch khi bắt đầu và sau kiểm tra. |
| Toolchain | Node.js `v26.14.0`; npm `11.21.3` qua `npm.cmd` do PowerShell chặn `npm.ps1`. |
| Dependencies | `npm.cmd ls --depth=0` thành công; không báo thiếu/invalid dependency. |
| Build script | `npm.cmd run build` thất bại trên Windows do script dùng cú pháp đặt biến môi trường POSIX. |
| Next build trực tiếp | Thành công khi đặt `NODE_ENV` theo PowerShell rồi gọi Next CLI; build bỏ qua type validation và lint theo `next.config.ts`. |
| Typecheck | Thất bại: TypeScript không tìm thấy type definition `webpack-env` được khai báo trong `tsconfig.json`. |
| Lint | Không hoàn tất: `next lint` mở trình hướng dẫn cấu hình ESLint tương tác; không có cấu hình được chọn/tạo. |
| Routes | Các route App Router hiện có phản hồi qua production server local; `/` chuyển hướng tới `/configurator`. |
| Template catalog | Catalog có 18 mục; 17 URL HEAD trả 200, một mục trả 404 do sai khác hoa/thường với filename thật. |
| Bảo mật dữ liệu | Template trong `public/` truy cập được không xác thực ở production server local. Mapping không có URL static trực tiếp; marker mapping không thấy trong bundle JS client. |
| Regression tests | Chưa có test script/suite hiện hữu; cần thêm characterization/Golden Master sau khi xử lý dữ liệu test an toàn. |

Build trực tiếp xác nhận Next compile/render được trong môi trường này nhưng **không chứng minh typecheck hoặc lint đạt**. Build output báo rõ hai bước đó bị bỏ qua.

## 2. Git và môi trường

- Branch: `develop`, upstream hiển thị `origin/develop`.
- Commit đầu kỳ: `7747096` (`docs: establish Headend Studio project context`).
- Worktree sạch trước khi kiểm tra; lệnh lint không tạo ESLint config; build artifacts nằm trong `.next/` bị ignore.
- `node --version`: `v26.14.0`.
- `npm --version` qua `npm.cmd`: `11.21.3`. Gọi `npm` trong PowerShell bị Execution Policy chặn vì resolve `npm.ps1`; không thay đổi policy.
- `package.json` khai báo Next.js `15.5.9`, React/React DOM `19.2.1`, TypeScript range `^5`; lock/install hiện resolve TypeScript `5.7.3`. Các thư viện chính khác gồm Tailwind CSS, Radix UI, React Hook Form, Zod, TanStack Table, `deep-object-diff`, Firebase và Genkit.
- `npm.cmd ls --depth=0` hoàn tất với exit code 0 và không báo package thiếu/invalid. Không có dependency nào được cài/nâng/hạ trong kiểm tra.

## 3. Kết quả scripts

| Lệnh | Trạng thái | Chi tiết |
|---|---|---|
| `npm.cmd run build` | **Fail trên Windows** | `build` script gọi `NODE_ENV=production next build`; `cmd.exe` không hiểu cú pháp POSIX đặt biến môi trường. |
| `$env:NODE_ENV='production'; .\node_modules\.bin\next.cmd build` | **Pass, có giới hạn** | Next.js compile, generate static pages và finalize build thành công. `next.config.ts` bật `ignoreBuildErrors` và `ignoreDuringBuilds`, nên Next bỏ qua TypeScript/lint. |
| `npm.cmd run typecheck` | **Fail** | `TS2688`: không tìm thấy type definition `webpack-env`; `tsconfig.json` yêu cầu type này. |
| `npm.cmd run lint` | **Không hoàn tất** | `next lint` hiện cảnh báo deprecated và yêu cầu tương tác chọn cấu hình ESLint; kiểm tra không chọn cấu hình và không tạo file. |

Không tự sửa các nguyên nhân trên, không tạo script mới, không chạy codemod và không thêm dependency.

## 4. Routes

Route inventory trong `src/app/` và trạng thái HTTP từ production server local:

| Route | Kết quả |
|---|---|
| `/` | `307` → `/configurator`. |
| `/configurator` | `200`. |
| `/compare` | `200`. |
| `/audit` | `200`. |
| `/ateme` | `200`. |
| `/_not-found` | Có trong build output; route dự phòng của Next.js. |

Checklist là liên kết ngoài từ sidebar, không phải route trong ứng dụng. Không truy cập dịch vụ spreadsheet bên ngoài; quyền truy cập của tài liệu đó chưa được xác minh và độc lập với ứng dụng.

## 5. Template catalog và casing

- `public/templates/index.json` liệt kê 18 cấu hình; các file có mặt trong thư mục tương ứng.
- Kiểm tra HTTP HEAD đối với 18 tên trong index: **17 trả 200, một trả 404**.
- Mục bị lỗi có khác biệt chữ hoa/thường trong filename so với file thực tế. URL dùng đúng tên trong catalog không được Next static server hiện tại resolve; vì vậy đây không chỉ là rủi ro riêng của Linux. Môi trường Linux vẫn cần được xác nhận riêng sau khi có CI/deploy phù hợp.
- Không đổi tên file hoặc sửa index trong Phase 2; đây là lỗi cần owner duyệt trước khi sửa vì nó tác động tới template hiện có.

## 6. Phạm vi truy cập dữ liệu

Đây là kiểm tra trên production server chạy **cục bộ**, không phải xác nhận trạng thái của một deployment Internet cụ thể.

- `public/templates/index.json` trả HTTP 200 không cần đăng nhập; endpoint liệt kê filename.
- Template JSON đặt trong `public/templates/` được static server phục vụ trực tiếp, không có lớp auth trong ứng dụng. Nội dung template có thể chứa cấu hình vận hành nhạy cảm; không trích xuất hay chép giá trị đó vào báo cáo. Nếu cùng artifact được deploy ở môi trường công khai, dữ liệu sẽ có nguy cơ bị tải xuống trực tiếp.
- Đường dẫn HTTP trực tiếp tới `ip-mapping-rules.json` và source path không trả file. Kiểm tra các bundle JavaScript client đã build không thấy marker của rule mapping. Kết luận này chỉ nói về static exposure của build local, không thay thế review hosting, server actions hoặc deployment.
- Tính năng Configurator vẫn dùng server action để áp dụng mapping và trả JSON sinh ra cho client; người dùng có quyền sử dụng tính năng có thể quan sát kết quả hoạt động. Ứng dụng hiện không có authentication/authorization theo source đã khảo sát.
- Không kiểm tra deployment, CDN, IAM, log, proxy hoặc quyền chia sẻ spreadsheet ngoài ứng dụng. Cần xác minh riêng trước khi tuyên bố dữ liệu production đã được bảo vệ.

## 7. Danh sách lỗi/rủi ro theo ưu tiên

Mức độ dưới đây là ưu tiên xử lý đề xuất, không phải khẳng định đã bị khai thác.

### P1 — Cao

1. **Template cấu hình được public static:** `public/templates` phục vụ index và JSON trực tiếp không xác thực. Rủi ro cao nếu template chứa thông tin nội bộ và ứng dụng được deploy công khai.
2. **Catalog có filename không truy cập được:** một trong 18 mục trả 404 do casing mismatch; chức năng chọn và nạp template đó không ổn định.
3. **Server actions chưa có auth/allowlist rõ ràng:** tài liệu trước đã ghi nhận tên template/request headers là đầu vào có ảnh hưởng tới fetch; cần xem xét threat model và phân quyền trước khi mở rộng truy cập. Chưa thực hiện khai thác.

### P2 — Trung bình

4. **Typecheck không đạt:** thiếu type `webpack-env`; hiện không có cơ sở kiểm tra compile-time sạch.
5. **Lint chưa cấu hình:** script mở wizard, không chạy lint non-interactive.
6. **Build script không tương thích Windows:** script fail trước khi gọi Next CLI. Lệnh CLI tương đương build được, nhưng Next config bỏ qua type/lint.
7. **Không có automated regression suite:** refactor có thể đổi JSON output mà không bị phát hiện.
8. **Upload JSON chưa thấy giới hạn kích thước/độ sâu:** Compare/Audit có thể tiêu tốn bộ nhớ/thời gian với file lớn.

## 8. Regression test plan

### Configurator và JSON Generation

- Thử đủ 18 template; phân nhóm root array một job/nhiều job, HD/4K/EPL, có/không merged variant.
- Thử lựa chọn site, DRM/NonDRM và output hợp lệ; xác nhận UI reset output khi đổi loại.
- Kiểm tra thứ tự rule, loại URL/port, input URL preservation, URL không khớp, duplicate URL và nhánh site thay thế.
- Kiểm tra capture có logo/không logo, missing variant map, logo enable/disable, marker được giữ và năm logo positions.
- So sánh output: root type, số entry, array order, key, kiểu dữ liệu, PID/ProgramNumber, track, muxer, metadata; chỉ allowlist field được thay đổi mới khác.
- Kiểm tra tên trong catalog có thể nạp được trong filesystem phân biệt hoa-thường.
- Test file name không có trong catalog và form input ngoài danh sách; server phải xử lý theo policy đã duyệt.

### Compare JSON

- JSON giống template; thêm/xóa/cập nhật nested scalar; array rỗng/nested array; root object và root array nhiều job.
- JSON sai cú pháp/null/shape không hợp lệ; lỗi template load; file lớn/lồng sâu.
- Xác nhận formatter path/value, toast, loading state, array semantics và hành vi nhiều job.

### Audit Profile

- Một/nhiều job, một/nhiều muxer profile, variant mapping hợp lệ/thiếu, resolution custom và dimensions thiếu.
- Logo variant/track enable/disable; không có Multi TS/profiles; JSON sai.
- Lọc/sort/resize; CSV UTF-8 BOM, quote/comma/newline và spreadsheet formula safety.
- Chốt policy export: toàn bộ dữ liệu hay chỉ các hàng sau filter/sort; giữ hành vi cũ cho tới khi được duyệt.

### Checklist, Logo, IP Mapping, AVC/HEVC, Export JSON

- Checklist: kiểm tra link hiển thị, mở tab mới và `rel` an toàn; quyền truy cập spreadsheet là kiểm tra riêng, cần chủ tài liệu cho phép.
- Logo: kiểm tra đủ lựa chọn filename, trạng thái enable, exclusions, vị trí và không sửa logo khi không chọn.
- IP Mapping: test từng rule group và điều kiện site/port/output, unmatched URL, input preservation, URL trùng; fixture và kết quả phải giả lập/được bảo vệ.
- Codec AVC/HEVC: test nhận diện codec từ filename/name, nhánh DRM/capture gắn codec/variant và trường hợp không nhận diện.
- Export JSON: parse output, root/shape/order giữ nguyên, encoding/indent theo behavior hiện tại, filename tải xuống và không tạo output thành công khi lỗi.

## 9. Golden Master Testing

Mục tiêu là bảo đảm refactor không làm thay đổi JSON generated ngoài các field đã được chủ sở hữu cho phép.

1. **Chốt input baseline:** mỗi template cùng bộ lựa chọn đại diện; trước tiên chạy toàn bộ template với tổ hợp chuẩn, sau đó bao phủ riêng hai site, DRM/NonDRM, nhóm rule, AVC/HEVC, merged variants, logo/no-logo và duplicate URL. Tránh tích Descartes mọi giá trị nếu không tăng coverage.
2. **Tạo expected output bằng implementation hiện tại:** chỉ sau khi business owner xác nhận kết quả là chuẩn. Ghi rõ commit, template version, options và runtime.
3. **Bảo vệ fixtures:** template/output có thể chứa cấu hình nội bộ. Lưu fixture đầy đủ trong kho test hạn chế quyền hoặc CI secure artifact; không commit vào repository công khai, không in diff nhạy cảm vào CI log. Dùng fixture tổng hợp đã khử nhạy cảm khi kiểm tra logic chung.
4. **So sánh hai tầng:** (a) byte-for-byte JSON để phát hiện thay đổi formatting/order; (b) parsed structural diff bảo toàn key/type/array order/PID, chỉ allowlist path thay đổi. Không normalize array hoặc xóa field động trừ khi có policy được phê duyệt.
5. **Tạo report đã làm sạch:** chỉ hiện pass/fail, đường dẫn field không nhạy cảm và số lượng khác biệt; che giá trị URL/IP/credential.
6. **Quy trình nâng baseline:** thay đổi expected output phải có lý do, review owner template, diff trong môi trường hạn chế và changelog. Không tự cập nhật golden snapshot để làm test xanh.
7. **Gắn CI gate:** không merge refactor nếu có diff ngoài allowlist; artifact test phải có quyền truy cập tối thiểu và retention định kỳ.

Golden Master là regression oracle, không chứng minh cấu hình đúng về nghiệp vụ; cần review domain cho baseline ban đầu.

## 10. Kiến trúc modular đề xuất

Giữ Next.js App Router và modular monolith; không chuyển framework hay tạo microservice trong bước này.

```text
src/
  app/                          # route giữ nguyên, shell/layout composition
  modules/
    titan-configurator/
      application/ domain/ ui/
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
    device-config/              # types/schema theo version
    template-catalog/           # allowlist + adapter dữ liệu
    rules/                      # rule contract, validation
    file-io/                    # import/export có guardrails
    ui/
```

`domain` thuần TypeScript, không phụ thuộc React/Next; `application` là use case; `ui` phụ thuộc application; `app` chỉ lắp route/module. Giữ nguyên URL `/configurator`, `/compare`, `/audit`, `/ateme`; không chuyển/đổi tên route trong baseline hoặc Phase 3. Dữ liệu template nhạy cảm phải có storage/access policy độc lập với `public/`.

## 11. Phase 3 — UI Foundation: kế hoạch triển khai

Không triển khai trong báo cáo này.

### Bước đề xuất

1. **Design/acceptance:** chốt tên sản phẩm, palette, font, trạng thái active, theme mặc định, breakpoint và hành vi mobile. Không gắn version V13 của template vào version ứng dụng.
2. **Theme tokens:** chuẩn hóa CSS variables cho background/foreground/surface/border/primary/accent/focus; cung cấp light/dark mode và contrast/focus states. Không thêm dependency nếu có thể dùng CSS/context hiện có.
3. **App Shell + Navigation:** trích shell từ layout; navigation registry có label/icon/href/accessibility; đánh dấu route hiện hành; giữ mọi route hiện tại và link Checklist.
4. **Responsive Sidebar/Header:** desktop sidebar cố định/collapsible; mobile drawer có nút mở/đóng, focus management, Escape và aria labels; content không tràn ngang.
5. **Dashboard:** dùng `/` làm dashboard thay vì redirect, với cards chỉ liên kết các chức năng hiện hữu; module tương lai phải hiển thị “planned/disabled”, không giả vờ đã hoạt động. Giữ các route công cụ nguyên tên và hoạt động độc lập.
6. **Validation:** kiểm tra route/status, theme persistence/hydration, keyboard, screen reader labels, viewport nhỏ/lớn, contrast, screenshot review. Không thay đổi server actions, template hay business page behavior.

### Files dự kiến

| File | Hành động dự kiến | Ghi chú |
|---|---|---|
| `src/app/layout.tsx` | Sửa | Ghép App Shell, metadata và theme provider; giữ các page routes. |
| `src/app/page.tsx` | Sửa | Thay redirect bằng Dashboard; không ảnh hưởng URL các tool route. |
| `src/app/globals.css` | Sửa | Design tokens, theme variants, focus/responsive styles. |
| `tailwind.config.ts` | Có thể sửa | Chỉ nếu cần mapping token mới; không đổi dependency. |
| `src/components/app-shell.tsx` | Tạo | Khung navigation/header/content. |
| `src/components/app-sidebar.tsx` | Tạo | Sidebar từ registry và trạng thái active. |
| `src/components/app-header.tsx` | Tạo | Mobile trigger/breadcrumb/theme control nếu được duyệt. |
| `src/components/theme-provider.tsx` | Tạo nếu cần | State theme/persistence; tránh hydration flash. |
| `src/components/theme-toggle.tsx` | Tạo nếu cần | Accessible light/dark/system toggle. |
| `src/lib/navigation.ts` | Tạo | Route registry có type, nhóm, trạng thái current/planned. |
| `src/components/ui/sidebar.tsx` | Chỉ sửa nếu cần | Ưu tiên tái sử dụng primitive hiện có, không viết lại nếu đáp ứng accessibility. |
| `src/app/configurator/page.tsx`, `src/app/compare/page.tsx`, `src/app/audit/page.tsx`, `src/app/ateme/page.tsx` | Không dự kiến sửa | Giữ route và business UI trong phase UI Foundation. |

Test files/CI chưa liệt kê là deliverable cho Phase 3 vì repository chưa có test runner; cần quyết định riêng trước khi thêm tooling. Không cập nhật dependencies trong Phase 3 nếu chưa được phê duyệt.

## 12. Giới hạn kiểm tra

- Không truy cập hệ thống deployment/production, external spreadsheet hoặc mạng nội bộ.
- Public reachability được xác minh bằng HTTP local với Next production server, không phải Internet scan.
- Không chạy test suite vì chưa có; không cài dependency hoặc chọn cấu hình ESLint.
- Không sửa lỗi đã phát hiện, không commit/push/deploy.

---

# PHASE 2.1 — Kết quả stabilization

**Baseline source:** `7747096abb1ea41ea2e23ff32ab48ada2ab7d5ec` trên branch `develop`.
**Phạm vi:** Sửa lỗi build/typecheck/lint và casing; thiết lập regression tests; không đổi business behavior, JSON Template V13 hay cấu trúc JSON output.

## 1. Kết quả trước và sau

| Kiểm tra | Trước sửa | Sau sửa |
|---|---|---|
| `npm.cmd run build` | Fail trên Windows vì cú pháp `NODE_ENV=production` | **Pass** với `next build`; production build hiện chạy lint và type validation. |
| `npm.cmd run typecheck` | Fail do khai báo type `webpack-env` không được cài | **Pass**; type không được source sử dụng nên đã bỏ khỏi `tsconfig.json`. |
| `npm.cmd run lint` | Mở wizard, chưa có cấu hình/package | **Pass**, một cảnh báo font từ `src/app/layout.tsx`; `next lint` thông báo deprecated nhưng còn chạy với Next 15. |
| Golden Master | Chưa có | **Pass**, toàn bộ 40 hash case không đổi sau sửa. |
| Catalog | 17/18 URL catalog trả 200; sai casing | **Pass**, 18/18 filename khớp chính xác và 18/18 URL trả HTTP 200 trên production server local. |
| App Router | Route smoke test trước sửa có 4 page trả 200 và `/` redirect | **Pass** sau sửa: `/` trả 307; `/configurator`, `/compare`, `/audit`, `/ateme` trả 200. |
| Mapping static path | Không được phục vụ như static asset trong baseline local | **404** sau build; không thay đổi vị trí hoặc cơ chế truy cập mapping. |

Toolchain tại thời điểm kiểm chứng: Node.js `v26.14.0`, npm `11.21.3`, Next.js `15.5.9`. `npm.cmd ls --depth=0` pass. Phiên bản Node của deployment thực tế/Vercel chưa được xác minh độc lập.

## 2. Golden Master và regression

- Golden Master được chốt lần đầu trước khi sửa source, gắn với baseline commit ở trên. Trong quá trình hoàn thiện harness, các giá trị synthetic được chuẩn hóa về IPv4 TEST-NET hợp lệ và manifest được tái tạo/rexác minh; không sửa logic tạo JSON nghiệp vụ.
- Manifest chỉ chứa SHA-256; template được sanitize trong bộ nhớ. Mapping test dùng rule synthetic và dải địa chỉ dành riêng cho tài liệu; không ghi cấu hình/IP/credential vận hành vào fixture hoặc output.
- 40 case: output trên 18 template; 9 mapping behavior synthetic; ma trận codec/site/IP type 8 trường hợp; 5 vị trí logo.
- Sau sửa, `npm.cmd run test:regression`: **5 tests passed, 0 failed**. Golden Master match hoàn toàn. Ngoài ra có test Compare JSON unchanged/nested update, cấu trúc rule catalog, đủ 18 file JSON và route page files.
- Kiểm tra độc lập sau case-only rename xác nhận Git blob của template trùng với blob tại baseline; nội dung JSON không đổi.
- Bộ test chưa mô phỏng giá trị mapping production và chưa tự động hóa Audit UI, Checklist hay download/export UI. Các trường hợp này được giữ trong [TEST_CASES.md](TEST_CASES.md) dưới dạng kế hoạch regression thủ công.

## 3. Lỗi đã khắc phục và file thay đổi

| File/nhóm | Thay đổi |
|---|---|
| `package.json`, `package-lock.json` | Sửa build script sang `next build`; thêm script `test:regression`; thêm đúng `eslint@8.57.1` và `eslint-config-next@15.5.9` đã được duyệt. Không thêm production dependency hoặc cập nhật hàng loạt dependency có chủ đích. |
| `.eslintrc.json` | Thêm preset `next/core-web-vitals`; lint chạy không tương tác. Kiểm tra TypeScript vẫn do `tsc --noEmit` và Next build thực hiện. |
| `next.config.ts` | Bỏ cờ bỏ qua lỗi TypeScript và ESLint để build không che lỗi. |
| `tsconfig.json` | Bỏ `webpack-env` không tồn tại/không được source sử dụng. |
| `src/lib/actions.ts`, `src/lib/compare-actions.ts` | `await headers()` theo API async của Next 15. |
| `src/lib/definitions.ts` | Khai báo cấu trúc type tối thiểu cho `FormatConfigurations`/TSMuxer mapping đang được đọc. |
| `src/components/ui/calendar.tsx` | Dùng `Chevron` component API hiện hành của `react-day-picker@9.11.3`, thay API `IconLeft`/`IconRight` cũ. |
| `public/templates/4K_3audio.json` → `4K_3Audio.json` | Chỉ đổi casing filename khớp catalog; không đổi bytes/nội dung JSON. |
| `tests/regression/generation-golden.test.mjs`, `tests/fixtures/generation-golden.json` | Thêm hash-only Golden Master và regression checks dùng fixture synthetic. |
| `AGENTS.md`, `docs/PROJECT_CONTEXT.md`, `docs/TEST_CASES.md`, `docs/CHANGELOG.md` | Cập nhật scripts, test coverage, tình trạng build và changelog. |

ESLint ban đầu với preset TypeScript bổ sung phát hiện các `any` legacy ở nhiều luồng UI/domain. Không thêm `any`, `ts-ignore` hay tắt rule để che lỗi; cấu hình lint dùng preset Next Core Web Vitals, còn TypeScript strict được kiểm tra độc lập. Việc loại bỏ toàn bộ `any` legacy nằm ngoài stabilization tối thiểu và cần kế hoạch refactor riêng.

Lệnh cài ESLint ghi nhận cảnh báo npm audit ở dependency tree hiện tại: **116 advisory (2 low, 72 moderate, 35 high, 7 critical)**. Không chạy `npm audit fix`/không nâng dependency để tránh thay đổi ngoài phạm vi; cần review riêng trước khi triển khai public.

## 4. Security assessment — chỉ ghi nhận và đề xuất

Kiểm chứng giới hạn trên production server local:

- `/templates/index.json` trả 200 không cần đăng nhập; 18 template đều được static server phục vụ trực tiếp với HTTP 200.
- Mapping JSON không được phục vụ tại static path đã kiểm tra (HTTP 404). Điều này không chứng minh mapping không thể quan sát qua kết quả tính năng; server action vẫn trả JSON đã tạo cho client.
- Ứng dụng hiện chưa có authentication/authorization trong source. Tất cả kết luận reachability ở trên là cho build local; không thực hiện Internet scan hoặc kiểm tra deployment thực tế.
- Không đưa URL/IP/credential/cấu hình template vào báo cáo. Không thay đổi cơ chế truy cập trong Phase 2.1.

**Đề xuất trước khi công khai hoặc mở rộng người dùng:**

1. Xác nhận với owner liệu template là dữ liệu được phép công khai. Nếu không, chuyển chúng khỏi `public/` sang storage server-side và chỉ đọc qua server action/API có kiểm soát.
2. Dùng catalog allowlist phía server, kiểm tra đầu vào tên template và không dựng origin tin cậy từ `Host`/`x-forwarded-proto` tùy ý; thiết lập cache/no-store phù hợp với độ nhạy dữ liệu.
3. Chọn SSO/OIDC hoặc nhà cung cấp identity được tổ chức duyệt; áp dụng authorization theo role/nhóm cho routes và server actions, không chỉ ẩn link UI.
4. Bảo vệ cả các route hiện tại (`/configurator`, `/compare`, `/audit`, `/ateme`), static template paths, server actions, CDN/cache và mọi bản triển khai legacy qua gateway/identity policy; xác minh bằng deployment test được cấp quyền.
5. Thực hiện threat model và kiểm tra log/retention/upload-size trước khi đưa dữ liệu cấu hình lên môi trường dùng chung.

## 5. Rủi ro còn lại và Phase 3 readiness

**Ưu tiên cao:** template vẫn public static và app chưa có auth; cần quyết định security policy trước khi public. **Trung bình:** 116 npm audit advisories cần review; một cảnh báo font ESLint và deprecation `next lint`; Node runtime deployment chưa được xác nhận; còn `any` legacy; Audit/Checklist/export chưa có automated UI tests; regression harness dùng Node test runner với `tsx` đang có trong dependency tree.

**Đánh giá:** ổn định kỹ thuật baseline đã đạt (build/typecheck/lint/regression xanh, route và catalog hoạt động), nên có thể bắt đầu thiết kế Phase 3 trên nhánh riêng sau khi chốt yêu cầu bảo vệ template/auth. Đây **không** phải xác nhận sẵn sàng công khai production và không có phần nào của Phase 3 được triển khai ở đây.

Phase 3 vẫn giữ kế hoạch App Shell, Sidebar, Dashboard, Navigation, Theme và Responsive Layout trong tài liệu Phase 2; không đổi route/UX trong Phase 2.1. Không commit, push hoặc deploy.
