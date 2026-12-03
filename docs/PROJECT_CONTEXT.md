# Bối cảnh dự án Headend Studio

## Mục đích và phạm vi khảo sát

Headend Studio là ứng dụng web kế thừa source và lịch sử Git của Titan Configurator, phục vụ thao tác với cấu hình thiết bị Headend/Titan dạng JSON. Repository hiện tại chứa các chức năng Configurator, Compare JSON, Audit Profile và một trang chỉnh sửa template cũ; đây chưa phải bộ công cụ modular hoàn chỉnh.

Tài liệu này được lập từ source, cấu hình, danh mục template và lịch sử Git sẵn có tại thời điểm khảo sát. Không thực hiện thay đổi source nghiệp vụ, JSON template, mapping hay dependencies. Nội dung không sao chép địa chỉ mạng, VLAN, URL vận hành hoặc credential.

## Công nghệ và dependencies chính

- **Next.js 15.5.9**, App Router; **React 19**, TypeScript 5.
- Styling: Tailwind CSS 3, Radix UI và các component theo phong cách shadcn/ui; icon Lucide.
- Form/validation: React Hook Form, Zod, `@hookform/resolvers`.
- Bảng Audit: TanStack React Table.
- So sánh: `deep-object-diff`.
- Có dependencies Firebase, Genkit và Google GenAI; tuy nhiên trong source được khảo sát, không thấy luồng UI nghiệp vụ gọi Genkit/Firebase. `src/ai/genkit.ts` khởi tạo model và `src/ai/dev.ts` hiện chỉ là entrypoint trống.
- Package manager hiện thể hiện qua `package-lock.json`; scripts nằm trong `package.json`.

Các scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test:regression`, `genkit:dev`, `genkit:watch`. Build chạy typecheck và lint; lint dùng preset Next.js Core Web Vitals. Golden Master/regression dùng fixture tổng hợp và chỉ lưu hash output.

## Kiến trúc và cấu trúc thư mục

| Đường dẫn | Vai trò hiện tại |
|---|---|
| `src/app/` | Route App Router, layout/sidebar và giao diện từng trang. |
| `src/components/` | `configurator-form.tsx`, icon ứng dụng và các component UI dùng chung. |
| `src/lib/actions.ts` | Server actions: liệt kê/đọc template và tạo JSON. |
| `src/lib/compare-actions.ts` | Server action đọc template, so sánh và định dạng khác biệt. |
| `src/lib/definitions.ts` | Zod schema form và một số interface JSON Titan. |
| `src/lib/ip-mapping-rules.json` | Quy tắc chuyển URL/IP và interface theo loại rule, site, codec/biến thể. |
| `src/hooks/` | Hook toast và nhận biết kích thước màn hình. |
| `src/ai/` | Cấu hình Genkit; chưa tham gia luồng người dùng chính. |
| `public/templates/` | 18 JSON cấu hình cùng `index.json` dùng làm danh mục. JSON được phân phối như static assets. |
| `docs/blueprint.md` | Blueprint cũ, tên Ateme Titan Configurator; chưa phản ánh đầy đủ mã hiện tại. |

`src/app/page.tsx` chuyển hướng `/` sang `/configurator`. Layout tạo sidebar điều hướng Configurator, Compare JSON, Audit Profile và liên kết checklist bên ngoài. Route `/ateme` không nằm trong sidebar.

## Luồng dữ liệu hiện tại

1. Trình duyệt tải route Next.js; các trang tương tác và form là React Client Components.
2. Configurator/Compare lấy tên template qua server action `getTemplateFileNames()`. Server action tạo URL từ request headers rồi fetch `/templates/index.json`.
3. Configurator gửi lựa chọn form tới `generateJson()`. Server action fetch static JSON template, thay đổi bản sao trong bộ nhớ, serialize bằng `JSON.stringify(..., null, 2)` và trả chuỗi JSON cho trình duyệt tải xuống.
4. Compare đọc file do người dùng chọn trong trình duyệt, gửi nội dung chuỗi và template đã chọn tới server action `compareFiles()`, nhận các dòng khác biệt.
5. Audit Profile đọc file hoàn toàn ở trình duyệt, trích xuất profile vào bảng, lọc/sắp xếp và tạo CSV cục bộ.
6. Trang `/ateme` tải template trực tiếp qua `fetch` phía trình duyệt, cho phép thử chỉnh sửa scalar fields rồi export.

Không thấy database, API nghiệp vụ riêng, đăng nhập/ủy quyền hoặc lưu lịch sử cấu hình trong source hiện tại. Không nên giả định rằng file người dùng đưa lên đã được lưu ngoài trình duyệt/server action trong thời gian xử lý.

## Dữ liệu cấu hình thiết bị, codec, IP và PID

- Danh mục có 18 template; gồm các nhóm HD, 4K và EPL, một số biến thể theo số audio/nhánh cấu hình. Mỗi template là JSON gốc của thiết bị và phải được bảo toàn ngoài đúng những field mà logic hiện tại chủ động thay đổi.
- JSON có metadata phiên bản/API và các cấu trúc `Device.Template`, `Tracks`, `FormatConfigurations`, `TSMuxer`, `Input`, `Outputs`, `State` cùng những nhánh khác. Số lượng profile/track khác nhau giữa các template.
- PID/ProgramNumber đã có trong template ở các nhánh video/audio và MPEG-TS/muxer. Không thấy code hiện tại sinh, chuẩn hóa hay sửa PID. Configurator sao chép chúng từ template; Compare có thể hiển thị thay đổi nếu PID khác; Audit hiện không có cột PID.
- Logic codec hiện tại suy ra `H264`/`H265` từ tên template/job khi áp dụng một số rule. Không thấy codec được thay đổi bởi Configurator.
- Quy tắc chuyển IP/URL được khai báo trong `src/lib/ip-mapping-rules.json` và thực thi trong `src/lib/actions.ts`. Các giá trị cụ thể là cấu hình vận hành; không lặp lại chúng trong tài liệu này.
- “JSON Template V13” là phiên bản template cấu hình thiết bị theo quy ước dự án, không phải version ứng dụng. Trong source có nhãn giao diện `V14` và field metadata của thiết bị; không suy ra quan hệ tăng phiên bản giữa chúng.

## Chức năng đang có

- Tạo/tải JSON từ template; lựa chọn site, loại IP/output và tùy chỉnh logo/position.
- So sánh file JSON với một template, hiển thị thêm/xóa/cập nhật.
- Audit profile sang bảng có lọc/sắp xếp/resize cột và xuất CSV.
- Trang `/ateme` chỉnh sửa/export template ở mức generic nhưng có giới hạn với JSON dạng array; trang không được liên kết trong sidebar.
- Điều hướng tới checklist dạng spreadsheet bên ngoài.

Chi tiết thao tác, giới hạn và các trường hợp chưa được hỗ trợ nằm trong [FEATURES.md](FEATURES.md).

## Rủi ro kỹ thuật được quan sát

- Server actions tin vào tên template truyền vào và dựng URL fetch dựa trên `host`/`x-forwarded-proto` của request. Cần coi đây là ranh giới tin cậy cần hardening trước khi public rộng; dùng danh mục allowlist và origin cấu hình đáng tin cậy thay vì đầu vào request.
- File JSON upload chưa thấy giới hạn kích thước/độ phức tạp. Parse sâu hoặc diff file lớn có thể tiêu tốn bộ nhớ/thời gian.
- Dữ liệu cấu hình có thể chứa thông tin vận hành nhạy cảm. Cần hạn chế log, truyền tải và retention; không đưa nội dung file lên dịch vụ AI/telemetry bên ngoài nếu chưa có chính sách được duyệt.
- Lỗi casing của template catalog đã được sửa bằng cách đổi casing filename, không đổi nội dung JSON; 18/18 URL catalog trả HTTP 200 trong production server local. Xem [BASELINE_VALIDATION.md](BASELINE_VALIDATION.md).
- Vẫn còn `any` trong một số luồng JSON/client legacy; logic domain còn tập trung trong server action. Đây là technical debt chưa được xử lý trong Phase 2.1.

Danh sách technical debt và đề xuất modular chi tiết tại [ARCHITECTURE.md](ARCHITECTURE.md) và [ROADMAP.md](ROADMAP.md).

## Lệnh làm việc

```text
npm run dev
npm run typecheck
npm run lint
npm run build
```

Chưa chạy test tự động vì repository không khai báo test script. Không chạy build/lint trong bước phân tích tài liệu này; việc tạo tài liệu không thay đổi runtime code.
