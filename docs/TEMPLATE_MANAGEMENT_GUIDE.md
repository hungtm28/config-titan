# Hướng dẫn quản lý Template Catalog

## Quyền sở hữu và nguyên tắc

- Chủ dự án là người duy nhất thay đổi template và danh sách hiển thị chính thức thông qua source code trong VSCode/GitHub.
- Chủ dự án có thể thêm, ghi đè, đổi tên hoặc xóa file template bất kỳ lúc nào. Người đóng góp/AI không tự khôi phục hoặc rollback thay đổi đó.
- Website chỉ đọc catalog và metadata. Không có thao tác upload, xóa, ghi đè, đổi Display Name, bật/tắt, đổi Display Order hoặc nhập catalog settings.
- Không có API hoặc Server Action ghi template/catalog. Không dùng localStorage để thay đổi catalog chính thức.
- Chưa cần Authentication cho module read-only; không bổ sung quyền quản trị website khi chưa có Authentication và Authorization phù hợp.

## Các file nguồn

| File | Mục đích |
|---|---|
| `public/templates/*.json` | Template JSON do chủ dự án quản lý. Script đồng bộ chỉ đọc các file này. |
| `config/template-catalog.settings.json` | Thiết lập thủ công: `autoEnableNewTemplates`, `enabled`, `displayName`, `displayOrder`. Chủ dự án chỉnh file này bằng source code. |
| `config/template-catalog.state.json` | State sinh bởi sync script để so sánh SHA-256, phát hiện thay đổi và tính Template Revision. Không chỉnh thủ công. |
| `public/templates/index.json` | Catalog runtime sinh bởi sync script. Giữ `templates: string[]` tương thích với cấu trúc cũ; bổ sung metadata `entries` và danh sách `configuratorTemplates`. Không chỉnh thủ công sau migrate. |

`config/template-catalog.settings.json` giữ nguyên danh sách ban đầu theo thứ tự của `public/templates/index.json` cũ. Tất cả entry cũ tiếp tục Enabled; Display Name mặc định bỏ phần `.json`, Display Order theo thứ tự cũ. Template mới mặc định Disabled (`autoEnableNewTemplates: false`) để chờ chủ dự án duyệt. Có thể đặt trường này thành `true` nếu muốn tự bật template mới hợp lệ.

Ví dụ thiết lập cho một file mới:

```json
{
  "enabled": false,
  "displayName": "Example profile",
  "displayOrder": 18
}
```

Giữ nguyên cấu trúc JSON hiện có trong template; JSON Template V13 là phiên bản định dạng template thiết bị, không phải App Version.

## Đồng bộ

Chạy thủ công:

```powershell
npm.cmd run templates:sync
```

Trên Linux/macOS:

```sh
npm run templates:sync
```

Lệnh `npm run dev` tự chạy `predev`; `npm run build` tự chạy `prebuild`. Nếu sync thất bại, dev/build không tiếp tục. Không cần thêm dependency.

Script quét đệ quy `public/templates`, bỏ qua `index.json`, các file catalog/metadata/schema đã quy ước và chỉ đọc file JSON thường (không theo symlink). Các đường dẫn trong catalog dùng `/` để kết quả nhất quán Windows/Linux.

Kết quả sync:

- Nhận diện file mới, nội dung bị ghi đè (SHA-256 thay đổi), đổi tên (hash duy nhất hoặc chỉ khác casing) và file bị xóa.
- Template đổi tên giữ record settings của tên cũ để chủ dự án tự quyết định cấu hình cho tên mới; tên mới nhận policy mặc định, không âm thầm kế thừa hay ghi đè lựa chọn thủ công.
- File bị xóa không còn trong `entries`, `templates` hoặc danh sách chọn; record cấu hình cũ được giữ để tránh mất thiết lập nếu file được khôi phục.
- Báo cáo file JSON không hợp lệ hoặc có shape không hỗ trợ. Không in nội dung JSON, hash template hoặc giá trị cấu hình ra terminal.
- Không ghi, normalize hoặc sửa nội dung template. Chỉ cập nhật catalog runtime và sync state.
- Không ghi đè `config/template-catalog.settings.json` đã tồn tại. Nếu file settings chưa có, lần chạy đầu migrate tên và thứ tự từ legacy `index.json`.

Lần sync đầu tạo state/hash hiện tại, do đó không thể biết các chỉnh sửa đã xảy ra trước khi bật quản lý catalog; từ lần sau trở đi hash khác được nhận diện là nội dung đã thay đổi.

## Thao tác thường ngày của chủ dự án

1. **Thêm:** đặt file JSON mới trong `public/templates`, chạy `npm.cmd run templates:sync`, đọc báo cáo và kiểm tra Validation Status. Thêm thiết lập cho filename vào `config/template-catalog.settings.json`; đặt `enabled: true` chỉ khi muốn đưa template hợp lệ vào danh sách sử dụng.
2. **Sửa/ghi đè nội dung:** chỉnh file template trong source, chạy sync để ghi nhận revision/hash mới, rồi chạy `npm.cmd run test:templates`. Không sửa file catalog runtime bằng tay.
3. **Đổi tên:** đổi tên file bằng Git/source control rồi chạy sync. Kiểm tra báo cáo Rename; cấu hình display của tên cũ không tự chuyển sang tên mới. Thêm/điều chỉnh record settings cho filename mới, rồi xác nhận template được bật theo ý định.
4. **Xóa:** xóa file khỏi `public/templates`, chạy sync và kiểm tra rằng file không còn trong `entries` hay selector. State/settings lịch sử có thể giữ tombstone; không khôi phục file tự động.
5. **Ẩn/hiện và sắp xếp:** chỉnh `enabled`, `displayName` hoặc `displayOrder` cho đúng filename trong settings; chạy sync. Không dùng website hoặc `index.json` để chỉnh các giá trị chính thức.

Sau thay đổi, chạy `npm.cmd run test:regression` cho business logic synthetic độc lập với nội dung template và `npm.cmd run test:templates` cho catalog/template đang dùng. Gắn test mới tiền tố `Business:` hoặc `Live template:` để được chạy trong suite phù hợp. Golden Master template output chỉ được cập nhật theo từng filename khi chủ dự án xác nhận thay đổi, diff chứng minh chỉ vector đó bị ảnh hưởng, và mọi case khác vẫn giữ nguyên; không có cập nhật hàng loạt.

## Validation và danh sách dùng chung

Template hợp lệ phải parse thành JSON root object đơn Job hoặc root array không rỗng; mỗi Job phải là object TITAN có `Device.Template` và ít nhất một định danh `Name`/`Device.Template.Name`. Job count lấy từ root object/array; codec phát hiện từ các chuỗi codec trong cây JSON và hiển thị dạng H264/H265.

`index.json` có ba trường chính:

- `entries`: mọi file được phát hiện, kể cả Disabled/Invalid; gồm filename, display name/order, trạng thái, kích thước, SHA-256, Job count, codec, compatibility và revision.
- `templates`: mọi file Enabled và hợp lệ, dùng chung cho Compare, Ateme Editor và các module đọc catalog.
- `configuratorTemplates`: tập con Enabled/hợp lệ có root array và các trường định danh Job cần thiết cho Configurator.

Configurator chỉ đưa `configuratorTemplates` vào danh sách chọn. Compare và Ateme chỉ đưa `templates` vào danh sách chọn. Template Library hiển thị mọi file được phát hiện để chủ dự án xem trạng thái, không cho sửa catalog.

`Template Revision` bắt đầu từ 1 và tăng khi bytes file đổi theo SHA-256. Rename nội dung không đổi giữ revision; file mới bắt đầu ở revision 1. Không đưa thời gian file hệ thống vào metadata để kết quả đồng bộ ổn định giữa nền tảng.

## Template Library — read-only

Route `/template-library` chỉ hiển thị filename, Display Name, Enabled/Disabled, Display Order, File Size, Content Hash, Job Count, Detected Codecs, Validation Status và Template Revision. Có tìm kiếm, lọc, sắp xếp và phần xem chi tiết.

Các control của trang chỉ thay đổi state trong bộ nhớ của trang để lọc/sắp xếp/xem chi tiết. Chúng không ghi source code, settings, template files hoặc localStorage. Không có Server Action/API catalog write.

## Kiểm thử và thay đổi template

- `npm.cmd run test:regression` kiểm tra business logic bằng fixture synthetic và các luồng comparison; nó không lấy nội dung live template làm Golden Master.
- `npm.cmd run test:templates` kiểm tra output Golden Master cho template hiện có baseline, catalog/file consistency và khả năng self-compare. Template mới không tự thêm Golden Master hash; template bị xóa/đổi tên không còn bị yêu cầu giữ baseline cũ.
- Kiểm tra sync discovery/settings riêng bằng các test catalog synthetic trong regression suite; cập nhật hash template chỉ theo quy trình được nêu ở trên, không tự động.
- Test fixture dùng JSON tổng hợp; không đưa địa chỉ mạng, topology, credential hoặc nội dung template vận hành vào tài liệu, log hay fixture.
- Khi kiểm tra diff source, bảo toàn các thay đổi template đang có trong worktree; không tự restore hoặc checkout template.
