# Báo cáo Phase 3 – UI Foundation

## Tóm tắt

Phase 3 thay lớp presentation bằng Engineering Workspace dùng chung, giữ nguyên các route và chức năng nghiệp vụ hiện có. Dashboard là trang `/`; Configurator, Compare JSON, Audit Profile và Ateme Editor tiếp tục ở URL cũ. App Version được nâng lên v0.3.0 sau khi production build trước bump thành công và được kiểm tra lại sau khi cập nhật metadata.

Không thay đổi JSON Template V13, template catalog contents, logic generation/mapping, codec, PID, logo, Compare algorithm, Audit extraction, dependencies hoặc cơ chế truy cập template. Không commit, push hay deploy.

## Phần giao diện đã triển khai

- App Shell dùng chung: Sidebar, Header/breadcrumb, workspace full-width và Status Bar.
- Navigation registry theo nhóm yêu cầu; các module chưa làm chỉ là Coming Soon, Checklist vẫn mở liên kết hiện hữu và `/ateme` được giữ như Legacy.
- Theme Dark/Light/System, Dark mặc định, theme preference và sidebar state được ghi nhớ.
- Overview Dashboard có quick actions, module hiện hoạt, planned modules, catalog count thực tế và hai version được phân biệt.
- Settings chỉ cung cấp theme preference đang hoạt động; About nêu rõ App Version và Template Standard tách biệt.
- Configurator form được nhóm lại theo ngữ cảnh; Compare trình bày rõ source/reference và vùng diff; Audit giữ toàn bộ cột/controls; Ateme Editor đồng bộ giao diện nhưng giữ nguyên hành vi legacy.
- Không có telemetry giả; không bổ sung dependency.

## Kiến trúc presentation

- Navigation/configuration: `src/lib/navigation.ts`.
- Metadata: `src/lib/project-metadata.ts`.
- Shell: `src/components/app-shell.tsx`, `app-sidebar.tsx`, `app-header.tsx`, `app-status-bar.tsx`.
- Theme/page building blocks: `src/components/theme-provider.tsx`, `theme-preference-select.tsx`, `page-header.tsx`.
- Design tokens: `src/app/globals.css`.
- Các route mới: `/settings`, `/about`; root `/` là Dashboard.

## Kiểm thử và kiểm chứng

- `npm.cmd run typecheck`: PASS.
- `npm.cmd run lint`: PASS, không có warning/error lint. Next.js cảnh báo `next lint` sẽ bị bỏ ở Next 16; không đổi script/dependency trong phase này.
- `npm.cmd run test:regression`: PASS, 5/5; Golden Master 40/40; catalog 18/18.
- `npm.cmd run build`: PASS với Next.js 15.5.9; kiểm tra lặp lại sau khi bump app version.
- Production browser smoke test trên build cô lập: `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/settings`, `/about` đều trả đúng page/heading; không có page error; viewport 390px không tràn ngang toàn trang.
- Browser kiểm tra Dark → Light, persistence sau reload, System, Sidebar collapse state cookie. Checklist external link được giữ trong navigation registry.
- Browser screenshot của Overview Dashboard được chụp trong quá trình kiểm tra. Không có browser e2e test được thêm vào project.

HTTP/render smoke test không chứng minh mọi luồng nghiệp vụ. Kết quả acceptance browser bổ sung và giới hạn kiểm tra download được ghi trong phần UI Polish bên dưới và [TEST_CASES.md](TEST_CASES.md).

## Giới hạn và rủi ro còn lại

- Template tiếp tục nằm trong `public/templates`; Phase 3 không thêm authentication/authorization hoặc đổi storage.
- Golden Master tự động so hash trên fixture đã sanitize; browser regression nghiệp vụ đầy đủ chưa có.
- Theme/sidebar cookie chỉ lưu tùy chọn UI, không phải session/auth.
- Audit và `/ateme` giữ nguyên các giới hạn kỹ thuật legacy đã ghi trong [FEATURES.md](FEATURES.md).
- Lint script `next lint` được Next.js cảnh báo deprecated cho Next 16; chưa migrate vì không thuộc scope và không cập nhật tooling.
- Package name còn giá trị cũ, không thuộc mục tiêu UI; chỉ app version được cập nhật.

## Phase 3 – UI Polish & Acceptance (App v0.3.0)

### Tinh chỉnh

- Sidebar hỗ trợ đóng/mở từng nhóm, ghi nhớ qua cookie giao diện, gom Coming Soon, giảm khoảng cách và hiện tooltip tên đầy đủ khi thu gọn.
- Dashboard bỏ Quick Actions trùng lặp, dùng tool cards mở trực tiếp route; planned list thu gọn, số lượng lấy từ navigation registry.
- Configurator dùng layout form/summary hai cột trên desktop; required progress theo schema hiện có; Summary chỉ hiện lựa chọn đã nhập.
- Compare có source/reference rõ ràng, empty/no-difference states và vùng kết quả cuộn; không thay đổi compare algorithm.
- Audit giữ 14 cột, sort/filter/resize/CSV; mỗi cột có min-width, sticky headers, trạng thái rỗng rõ ràng và một vùng scroll ngang/dọc.
- Ateme Editor giảm Card lồng nhau, giữ nguyên route và cách sửa/export.
- Đồng nhất các nhãn UI sang tiếng Anh; scrollbar theo theme tokens. Trên mobile, Sidebar dialog có title/description accessible và nút đóng.

### Acceptance browser

- Bảy route `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/settings`, `/about` render được; Checklist vẫn mở external link theo cấu hình hiện hành.
- Dashboard hiển thị ba active tools, planned list đóng mặc định, catalog count thực tế 18; không thêm monitoring data.
- Dark, Light, System; sidebar group state/persistence, thu gọn và tooltip đều được kiểm tra.
- Configurator chọn đủ trường cần thiết: progress 4/4, Summary có đúng các trường đã chọn và không hiển thị placeholder, server action thành công, success toast và JSON export anchor được gọi.
- Compare đã kiểm tra synthetic diff và identical-template no-difference state.
- Audit với 12 profile synthetic: upload/extraction, filter, sort, resize, sticky header, horizontal scroll và mobile no-overflow đều đạt.
- Ateme: template được tải, trường có thể sửa, JSON export anchor được gọi.
- Mobile Sidebar mở/đóng accessible, không còn lỗi thiếu Dialog title/description; viewport 390px không tràn ngang.
- Ảnh browser của Dashboard, Compare empty state và Audit với dữ liệu synthetic được chụp trong lượt polish này.

Integrated browser không phát download event cho `blob:`/`data:` anchor của Configurator, Audit hay Ateme. Đã xác nhận server action/toast (Configurator) và lời gọi export anchor, nhưng không khẳng định file đã được lưu thành công; cần xác nhận download bằng browser thủ công trước release. Nội dung template và cấu hình không được đưa vào báo cáo.

### Kiểm thử code

- `npm.cmd run typecheck`: PASS.
- `npm.cmd run lint`: PASS; Next 15 nhắc `next lint` sẽ deprecated trong Next 16.
- `npm.cmd run test:regression`: PASS 5/5, Golden Master 40/40, catalog 18/18.
- `npm.cmd run build`: PASS với Next.js 15.5.9 trên bản sao cô lập có đầy đủ các thay đổi cuối, tránh ghi đè `.next` của server đang chạy trên port 3000; các route App Router đều được build.
- Không cập nhật dependencies, không đổi route/JSON/template/logic; App Version giữ v0.3.0.

## Sẵn sàng tiếp theo

Phase 3 UI Foundation và UI Polish hoàn tất trong phạm vi presentation; Phase 3.1/Phase 4 chưa bắt đầu. Acceptance download vẫn cần kiểm tra bằng browser thật trước release. Mọi thay đổi template, business logic, security/storage, dependency hoặc module mới cần yêu cầu/phê duyệt riêng và không được hợp thức hóa bằng cách cập nhật Golden Master ngoài quy trình review.
