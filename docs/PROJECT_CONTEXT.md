# Bối cảnh dự án Headend Studio

## Mục đích và phạm vi khảo sát

Headend Studio là ứng dụng web kế thừa source và lịch sử Git của Titan Configurator, phục vụ thao tác với cấu hình thiết bị Headend/Titan dạng JSON. Release hiện tại là **v0.4.0 — Configuration Intelligence**. Các module hiển thị gồm Dashboard, TITAN Configurator, Compare JSON, Audit Profile, Checklist, Settings và About. Template Library, Standard Profile Library và Ateme Editor là Hidden/Inactive khỏi điều hướng nhưng routes và source vẫn được giữ; JSON Template Standard vẫn là V13.

Tài liệu này được lập từ source, cấu hình, danh mục template và lịch sử Git sẵn có tại thời điểm khảo sát. Không thực hiện thay đổi source nghiệp vụ, JSON template, mapping hay dependencies. Nội dung không sao chép địa chỉ mạng, VLAN, URL vận hành hoặc credential.

## Công nghệ và dependencies chính

- **Next.js 15.5.9**, App Router; **React 19**, TypeScript 5.
- Styling: Tailwind CSS 3, Radix UI và các component theo phong cách shadcn/ui; icon Lucide.
- Form/validation: React Hook Form, Zod, `@hookform/resolvers`.
- Bảng Audit: TanStack React Table.
- So sánh: `deep-object-diff`.
- Có dependencies Firebase, Genkit và Google GenAI; tuy nhiên trong source được khảo sát, không thấy luồng UI nghiệp vụ gọi Genkit/Firebase. `src/ai/genkit.ts` khởi tạo model và `src/ai/dev.ts` hiện chỉ là entrypoint trống.
- Package manager hiện thể hiện qua `package-lock.json`; scripts nằm trong `package.json`.

Các scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test:regression`, `test:templates`, `templates:sync`, `genkit:dev`, `genkit:watch`. Build chạy typecheck và lint; lint dùng preset Next.js Core Web Vitals. Business regression dùng fixtures synthetic; live template validation chạy riêng. Golden Master chỉ lưu hash output.

## Kiến trúc và cấu trúc thư mục

| Đường dẫn | Vai trò hiện tại |
|---|---|
| `src/app/` | Route App Router, layout/sidebar và giao diện từng trang, gồm `/standard-profile-library`. |
| `src/components/` | `configurator-form.tsx`, icon ứng dụng và các component UI dùng chung. |
| `src/lib/actions.ts` | Server actions: lấy các template Configurator-compatible từ shared catalog và tạo JSON. |
| `src/lib/template-catalog.ts` | Types, catalog parsing và bộ lọc lựa chọn template dùng chung. |
| `src/lib/standard-profiles/` | Profile types/schema, extraction đa Job/Track/Variant, drift, IndexedDB repository và import/export cá nhân. |
| `scripts/template-catalog.mjs` | Discovery/validation, sync state, hash/revision và sinh runtime catalog. |
| `config/template-catalog.settings.json` | Manual source cho Enabled, Display Name, Display Order và auto-enable policy. |
| `src/lib/compare-actions.ts` | Server action đọc template, so sánh và định dạng khác biệt. |
| `src/lib/definitions.ts` | Zod schema form và một số interface JSON Titan. |
| `src/lib/ip-mapping-rules.json` | Quy tắc chuyển URL/IP và interface theo loại rule, site, codec/biến thể. |
| `src/hooks/` | Hook toast và nhận biết kích thước màn hình. |
| `src/ai/` | Cấu hình Genkit; chưa tham gia luồng người dùng chính. |
| `public/templates/` | JSON cấu hình do chủ dự án sở hữu; `index.json` là generated catalog runtime. |
| `config/template-catalog.state.json` | Generated sync state để nhận diện thay đổi file và revision. |
| `docs/blueprint.md` | Blueprint cũ, tên Ateme Titan Configurator; chưa phản ánh đầy đủ mã hiện tại. |

`src/app/page.tsx` hiển thị Overview Dashboard tại `/`. `AppShell` cung cấp Header, Sidebar, vùng làm việc và Status Bar dùng chung. `src/lib/navigation.ts` giữ registry và cấu hình `moduleVisibility` tập trung; module ẩn không xuất hiện ở desktop/mobile Sidebar hoặc Dashboard. Routes `/configurator`, `/compare`, `/audit`, `/ateme`, `/template-library` và `/standard-profile-library` được giữ nguyên; ba route cuối trong danh sách module ẩn có thể được truy cập trực tiếp. Module chưa triển khai chỉ được liệt kê là Coming Soon. `/settings` cung cấp theme; `/about` phân biệt version ứng dụng, release name và JSON Template Standard.

## Luồng dữ liệu hiện tại

1. Trình duyệt tải route Next.js; các trang tương tác và form là React Client Components.
2. Script đồng bộ đọc settings và template files; `predev`/`prebuild` bảo đảm runtime `index.json` được tạo trước khi khởi động/build. Configurator, Compare và Ateme lấy lựa chọn từ cùng catalog; Configurator lọc thêm business compatibility.
3. Configurator gửi lựa chọn form tới `generateJson()`. Server action fetch static JSON template, thay đổi bản sao trong bộ nhớ, serialize bằng `JSON.stringify(..., null, 2)` và trả chuỗi JSON cho trình duyệt tải xuống.
4. Compare đọc file/template trong trình duyệt, parse và tính structured diff ở client; Ignore Rules lọc kết quả diff đã có. Không gửi actual upload tới Server Action.
5. Audit Profile đọc file trong trình duyệt, dùng shared Profile Extraction Engine để tổng hợp mọi Job/Track/Variant/Format/Muxer, rồi search/filter/sort và tạo CSV cục bộ.
6. Trang `/ateme` tải template đã chọn trực tiếp qua `fetch` phía trình duyệt, cho phép thử chỉnh sửa scalar fields rồi export.
7. Template Library đọc metadata `entries` từ runtime index để tìm kiếm, lọc, sắp xếp và xem chi tiết; không có khả năng ghi catalog/template.
8. Standard Profile Library đọc cùng catalog, fetch template tại browser, trích xuất whitelisted snapshot đa Job/Track/Variant và lưu vào IndexedDB của browser hiện tại. Không lưu nguyên template, gửi file/snapshot lên dịch vụ ngoài hoặc ghi catalog chính thức.

Không thấy database, API nghiệp vụ riêng, đăng nhập/ủy quyền hoặc lưu lịch sử cấu hình trong source hiện tại. Không nên giả định rằng file người dùng đưa lên đã được lưu ngoài trình duyệt/server action trong thời gian xử lý.

## Dữ liệu cấu hình thiết bị, codec, IP và PID

- Danh mục được discovery động; khảo sát ban đầu ghi nhận các nhóm HD, 4K và EPL, một số biến thể theo số audio/nhánh cấu hình. Mỗi template là JSON gốc của thiết bị và phải được bảo toàn ngoài đúng những field mà logic hiện tại chủ động thay đổi.
- JSON có metadata phiên bản/API và các cấu trúc `Device.Template`, `Tracks`, `FormatConfigurations`, `TSMuxer`, `Input`, `Outputs`, `State` cùng những nhánh khác. Số lượng profile/track khác nhau giữa các template.
- PID/ProgramNumber đã có trong template ở các nhánh video/audio và MPEG-TS/muxer. Không thấy code hiện tại sinh, chuẩn hóa hay sửa PID. Configurator sao chép chúng từ template; Compare có thể hiển thị thay đổi nếu PID khác; Audit hiện không có cột PID.
- Logic codec hiện tại suy ra `H264`/`H265` từ tên template/job khi áp dụng một số rule. Không thấy codec được thay đổi bởi Configurator.
- Quy tắc chuyển IP/URL được khai báo trong `src/lib/ip-mapping-rules.json` và thực thi trong `src/lib/actions.ts`. Các giá trị cụ thể là cấu hình vận hành; không lặp lại chúng trong tài liệu này.
- “JSON Template V13” là phiên bản template cấu hình thiết bị theo quy ước dự án, không phải version ứng dụng. Trong source có nhãn giao diện `V14` và field metadata của thiết bị; không suy ra quan hệ tăng phiên bản giữa chúng.

## Chức năng đang có

- Overview Dashboard hiển thị số lượng entry theo catalog, App Version, JSON Template Standard và các module đang có/được đề hoạch; không hiển thị số liệu monitoring giả.
- App Shell có Sidebar thu gọn/mở rộng, active state theo route, tooltips khi thu gọn, menu responsive và trạng thái sidebar được ghi nhớ.
- Dark/Light/System theme được lưu theo lựa chọn; mặc định Dark. System đồng bộ với tùy chọn hệ điều hành.
- Configurator tạo/tải JSON từ template; giao diện nhóm lựa chọn site, loại IP/output, logo và tùy chọn cấu hình.
- Compare JSON mặc định Full JSON Structural, có Job-Aware nâng cao, token-based wildcard Ignore Rules, Job overview và report export. Audit Profile là extraction-only, giữ legacy summary columns/CSV; Smart Audit comparison engines vẫn có nhưng UI Current Template/Saved Standard tạm hoãn.
- `/ateme`, Template Library và Standard Profile Library là Hidden/Inactive khỏi điều hướng; route và logic được giữ. Catalog discovery/settings/revision tracking, extraction/repository/IndexedDB và Ateme legacy editor không bị xóa.
- Standard Profile snapshots có thể được quản lý cục bộ nếu module được bật lại; content hash/revision dùng drift state, snapshot không tự ghi đè và Missing/Unknown không bị suy diễn.
- Checklist tiếp tục mở spreadsheet hiện hữu ở tab mới.

JSON Template Standard V13 là nhãn metadata theo quy ước dự án; không được suy ra từ field API của từng thiết bị. Version ứng dụng được lấy từ `package.json`.

Chi tiết thao tác, giới hạn và các trường hợp chưa được hỗ trợ nằm trong [FEATURES.md](FEATURES.md).

## Rủi ro kỹ thuật được quan sát

- Server actions tin vào tên template truyền vào và dựng URL fetch dựa trên `host`/`x-forwarded-proto` của request. Cần coi đây là ranh giới tin cậy cần hardening trước khi public rộng; dùng danh mục allowlist và origin cấu hình đáng tin cậy thay vì đầu vào request.
- File JSON upload chưa thấy giới hạn kích thước/độ phức tạp. Parse sâu hoặc diff file lớn có thể tiêu tốn bộ nhớ/thời gian.
- Dữ liệu cấu hình có thể chứa thông tin vận hành nhạy cảm. Cần hạn chế log, truyền tải và retention; không đưa nội dung file lên dịch vụ AI/telemetry bên ngoài nếu chưa có chính sách được duyệt.
- Lỗi casing của template catalog đã được sửa bằng cách đổi casing filename, không đổi nội dung JSON; 18/18 URL catalog trả HTTP 200 trong production server local. Xem [BASELINE_VALIDATION.md](BASELINE_VALIDATION.md).
- Vẫn còn `any` trong một số luồng JSON/client legacy; logic domain còn tập trung trong server action. Đây là technical debt chưa được xử lý trong Phase 2.1.

Danh sách technical debt và đề xuất modular chi tiết tại [ARCHITECTURE.md](ARCHITECTURE.md) và [ROADMAP.md](ROADMAP.md).

## Baseline kiểm tra sau UI Foundation

```text
npm run typecheck
npm run lint
npm run test:regression
npm run build
```

Phase 3 UI Foundation được kiểm tra với typecheck, lint, regression (5/5, gồm Golden Master 40/40), production build và browser smoke test các route chính; 18/18 template entry khớp tên file theo regression suite. Browser smoke test bao gồm theme persistence, sidebar cookie state, các route cũ/mới và viewport mobile không tràn ngang. Đây không thay thế kiểm thử nghiệp vụ thủ công cho mọi trường hợp.
