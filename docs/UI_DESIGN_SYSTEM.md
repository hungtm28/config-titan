# UI Design System

## Mục tiêu

Headend Studio dùng phong cách Engineering Workspace tối giản, mật độ thông tin cao, ưu tiên khả năng đọc bảng/form và dành phần lớn diện tích cho công việc. Desktop là ưu tiên, nhưng navigation và form phải dùng được trên mobile. Không thêm dependency giao diện trong Phase 3.

## Tokens và theme

- Design tokens được khai báo trong `src/app/globals.css` dưới dạng CSS custom properties HSL.
- Token nền tảng: `background`, `foreground`, `card`, `popover`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `input`, `ring`, `radius`.
- Sidebar và chart có bộ token riêng để giữ tương phản nhất quán với nội dung.
- Theme `dark` là mặc định; `light` đặt màu sáng; `system` sử dụng `prefers-color-scheme` và theo dõi thay đổi của hệ điều hành.
- Lựa chọn theme được lưu trong cookie same-site `theme`; trạng thái giao diện không phải cơ chế bảo mật hay user profile.
- App Version lấy từ `package.json`; JSON Template Standard V13 là metadata riêng, không suy luận từ API version trong template.

## Typography và mật độ

- Font ưu tiên system stack: Inter nếu sẵn có, sau đó ui-sans-serif/system-ui/Segoe UI; không tải font từ dịch vụ ngoài.
- Tiêu đề trang dùng `PageHeader` với eyebrow, title và mô tả ngắn.
- Dùng cỡ chữ nhỏ hơn cho nhãn bảng/trạng thái và `font-mono` cho dữ liệu kỹ thuật, tên file, giá trị khác biệt.
- Khoảng cách tập trung quanh nhóm form, bảng và hành động; không đặt `max-width` chung gây lãng phí vùng làm việc.

## Shared components

| Thành phần | Vai trò |
|---|---|
| `AppShell` | Ghép Sidebar, Header, vùng làm việc và Status Bar trên các route. |
| `AppSidebar` | Navigation registry theo nhóm, active route, external link, Legacy và Coming Soon. |
| `AppHeader` | Breadcrumb ngữ cảnh, sidebar trigger và theme selector gọn. |
| `AppStatusBar` | App Version và JSON Template Standard. |
| `PageHeader` | Cấu trúc tiêu đề thống nhất cho từng trang. |
| UI primitives hiện có | Form, Button, Card, Select, Table, Tooltip, toast và các primitives Radix/shadcn hiện có. |

## Navigation và responsive

- `src/lib/navigation.ts` là registry cho mục điều hướng, nhóm, icon, route và trạng thái capability.
- Mục `planned` không có `href`, hiển thị nhãn Coming Soon và không tạo đường dẫn giả.
- Checklist mở liên kết hiện hữu trong tab mới; `/ateme` giữ nguyên route và được đánh dấu Legacy.
- Sidebar hỗ trợ icon-only collapse, tooltip khi thu gọn, mobile sheet, đóng/mở từng nhóm và thu gọn danh sách Coming Soon. Trạng thái sidebar và nhóm được lưu trong cookie giao diện `sidebar_state` và `sidebar_sections`.
- Layout dùng breakpoint Tailwind hiện có; bảng rộng cuộn trong vùng dữ liệu, không ép toàn bộ trang mobile tràn ngang.
- Dashboard hiển thị active tools và planned modules trực tiếp từ navigation registry; không hardcode số lượng module hoặc dựng dữ liệu monitoring.

## Quy tắc UI sau đợt polish

- Dùng tiếng Anh cho nhãn, trạng thái và hướng dẫn giao diện; giữ nguyên các giá trị kỹ thuật được ghi vào JSON.
- Dashboard không lặp Active Tools dưới dạng Quick Actions; mỗi tool card mở trực tiếp route hiện hành. Planned Modules được thu gọn mặc định.
- Configurator dùng schema validation hiện tại để tính tiến độ các trường bắt buộc. Configuration Summary chỉ liệt kê các lựa chọn đã chọn, không hiển thị dữ liệu template.
- Compare JSON phân biệt Source JSON File và Reference Template, có empty state trước khi chạy và trạng thái không khác biệt sau khi so sánh. Không sửa thuật toán hay định dạng diff.
- Audit Profile giữ 14 cột, sort/filter, CSV export và resize; bảng dùng chiều cao workspace, cuộn ngang/dọc trong cùng vùng và sticky header. Mỗi cột có min-width để bảo đảm tiêu đề và filter dễ đọc.
- Ưu tiên border/section thay vì lồng nhiều Card cho cấu trúc JSON đệ quy của Ateme Editor.
- Scrollbar dùng token màu `border`/`muted-foreground` để tương thích Dark, Light và System.

## Interaction và accessibility

- Ưu tiên trạng thái hover/focus/active rõ ràng, focus ring từ token `ring`, nhãn accessible cho theme/sidebar/file input và `aria-current` trên route hiện hành.
- Animation chỉ dùng cho spinner trạng thái tác vụ đã có; không thêm hiệu ứng trang trí.
- Coming Soon là button disabled, không tạo affordance như một route đang hoạt động.
- Không hiển thị trạng thái thiết bị, metric hệ thống, alert hoặc dữ liệu monitoring mô phỏng.

## Quy tắc mở rộng

- Route mới đăng ký trong `src/lib/navigation.ts`; dùng `AppShell` hiện có thay vì tạo layout riêng, trừ khi có yêu cầu nghiệp vụ rõ ràng.
- Dùng shared tokens/primitives trước khi tạo biến thể component riêng.
- Module sở hữu UI đặc thù; business logic/data access không chuyển vào registry hay design system.
- Thay đổi UI không được sửa JSON Template V13, mapping, codec, PID, logo hoặc Golden Master.
