# Quy tắc JSON template và xử lý cấu hình

## 1. Khái niệm version

- **JSON Template V13** là phiên bản template/định dạng cấu hình thiết bị theo yêu cầu dự án; **không phải phiên bản ứng dụng**.
- Version ứng dụng, version schema/template và metadata/API version bên trong JSON là các khái niệm độc lập. Không tự đổi nhãn ứng dụng theo version template hoặc migration field chỉ vì số version khác nhau.
- Giao diện hiện có nhãn `Ateme Titan Configurator V14`; đó là chuỗi hiển thị trong source, không phải bằng chứng về version của mọi template.
- Template cần được xem là cấu hình thiết bị có thể chứa dữ liệu vận hành nhạy cảm. Tài liệu này cố ý không chép địa chỉ, interface/VLAN hay URL thực tế.

## 2. Danh mục và shape

- File template nằm trong `public/templates/`; thiết lập hiển thị chính thức nằm trong `config/template-catalog.settings.json`.
- `public/templates/index.json` là catalog runtime được đồng bộ, giữ `templates: string[]` tương thích với danh sách cũ và bổ sung metadata entries.
- Chạy `npm.cmd run templates:sync`; lệnh này tự chạy trước dev/build. Sync chỉ đọc template files, không sửa nội dung JSON.
- Danh mục hiện có 18 JSON cấu hình, có root dạng array. Một số file chứa nhiều job trong array, số khác chứa một job.
- Shape thường gặp gồm `Name`, `Device.Template`, `Input`, `Outputs`, `Tracks`, `FormatConfigurations`, `TSMuxer` và `State`; không phải field nào cũng đồng nhất giữa các file.
- Mỗi template có nhiều profile/track/output. Không giả định mọi template cùng số lượng hoặc cùng index mapping.
- Filename catalog đã được đồng bộ casing với file thực tế trong Phase 2.1; 18/18 URL trả HTTP 200 trong production server local. Giữ kiểm tra casing chính xác để tránh tái phát trên filesystem phân biệt hoa/thường. Xem [BASELINE_VALIDATION.md](BASELINE_VALIDATION.md).
- Đọc file trong repository cần được thực hiện có kiểm soát; không dán nội dung template nguyên bản vào tài liệu, issue công khai, prompt ngoài phạm vi hoặc log.

## 3. Luồng tạo JSON hiện tại

`src/lib/actions.ts` là nguồn hành vi:

1. Nạp template theo filename từ `values.template`; UI chỉ đưa template Enabled/hợp lệ/tương thích từ shared catalog vào danh sách.
2. Xác định merged template từ các marker trong tên file và xác định variant A/B từ tên.
3. Với từng entry của root array, thu thập các IP đầu vào để giữ nguyên URL thuộc danh sách `Input[].IPInputList`.
4. Dựng tên job mới bằng site + tên template + output + codec suy từ tên item. Nếu tên file thuộc nhóm EPL thì thêm prefix EPL.
5. Với DRM, lập map trạng thái logo theo variant; nối muxer profile tới variant qua `TracksMapping.VideoTrackList[0].VariantIdx`; từ đó gắn capture URL tới rule logo/không-logo.
6. Duyệt đệ quy object; nếu gặp thuộc tính string `Url`, gọi rule processor. URL không đúng dạng dự kiến hoặc không khớp rule thì được giữ nguyên.
7. Khi URL đã sinh bị trùng và không phải DRM, thử lại với site đối diện. Tập URL đã thấy tồn tại xuyên suốt vòng lặp entry.
8. Gán `Interface` khi rule cung cấp giá trị tương ứng.
9. Cập nhật `Device.Template.Name` nếu field tồn tại.
10. Nếu có logo selection và có ít nhất một logo enable trong variant, thay `FileName` cho logo enable có tên không thuộc nhóm marker bị loại trừ; nếu có position, đặt tọa độ.
11. Serialize cả JSON bằng indent 2 và trả về client.

Không có bước validate toàn bộ schema thiết bị hay kiểm tra hậu điều kiện trước khi tải.

Template catalog validation không thay thế validation đầy đủ schema thiết bị. Root object một Job có thể được nhận diện và dùng bởi công cụ đọc, nhưng chỉ root array tương thích với luồng generation hiện tại mới xuất hiện trong Configurator.

## 4. Quy tắc IP/URL và interface đang khai báo

Rule data nằm trong `src/lib/ip-mapping-rules.json`. Nhóm hiện có:

- `IPTV`
- `OTT`
- `DRM`
- `CaptureLogo`
- `CaptureNoLogo`
- `Mono`
- `IPTV_4K`

Processor kiểm tra một hoặc nhiều IP prefix, tùy chọn port, site, template codec/variant và lựa chọn `ipOutput`. Một rule có thể định nghĩa `site_outputs` hoặc URL trực tiếp kèm `valueMap`; placeholder được thay bằng giá trị đầu ra đã map. Rule trả URL mới và có thể trả interface/VLAN.

Danh sách `ipOutput` được khai báo riêng trong UI cho từng loại IP; dữ liệu `valueMap` có một số đoạn lặp trong file rule. Đây là nguồn hardcode hiện tại, không phải catalog được derive tự động từ một schema duy nhất.

Thứ tự tìm mặc định trong source là `IPTV_4K`, `IPTV`, `OTT`, `DRM`, `CaptureLogo`, `CaptureNoLogo`, `Mono`. Khi caller chỉ định rule cụ thể (ví dụ capture/DRM), chỉ nhóm đó được xét.

Các quy tắc bổ sung:

- URL phải bắt đầu theo scheme/shape mà processor nhận diện; URL bất thường giữ nguyên.
- So khớp prefix, không phải parse/validate IP đầy đủ bằng thư viện địa chỉ mạng.
- Port có thể là điều kiện bắt buộc của rule.
- Site thay thế được xác định từ site người dùng và dùng cho nhánh xử lý URL trùng.
- Codec/variant trong filename là điều kiện cho một số rule, chủ yếu trên template merged.
- DRM có điều kiện chọn codec theo site ở các URL liên quan và rule value map.
- Input URL đã thu thập bị giữ nguyên để tránh đổi nhầm nguồn đầu vào.
- Không đưa giá trị thật từ mapping vào tài liệu hoặc ví dụ. Rule file là dữ liệu vận hành cần kiểm soát quyền truy cập/review.

`ipType` điều khiển các nhóm output trong UI và đường xử lý capture/DRM, nhưng không phải mọi loại URL đều nhận một allowlist riêng theo `ipType`: các URL khác vẫn đi qua thứ tự rule mặc định.

## 5. Logo

- Tên logo được chọn từ danh sách hardcode ở `configurator-form.tsx`; đây là string filename dùng trong JSON, không phải file upload.
- Chỉ logo insertion đang `Enable === true` mới được xét thay thế.
- Logo có một số marker trong filename hiện hữu được giữ nguyên.
- Các tọa độ hiện được hỗ trợ:

| `logoPosition` | Left | Top |
|---|---:|---:|
| `top-right` | 830 | 60 |
| `bottom-right` | 830 | 858 |
| `top-left` | 72 | 60 |
| `bottom-left` | 72 | 858 |
| `epl` | 836 | 810 |

Nếu không có position, không sửa tọa độ đang có. Nếu server nhận position không nằm trong map, fallback là top-right. Không có validate asset existence.

## 6. Codec, audio, PID và JSON output

- Codec được nhận diện bằng cách tìm chuỗi `H265` hoặc `H264` trong tên template/job; không phân tích codec từ mọi stream/profile.
- Track/profile/audio/video/PID/ProgramNumber không được sinh hoặc cập nhật bởi `generateJson()`. Giá trị đó đi theo template gốc, trừ khi một thay đổi URL/interface tác động field tương ứng.
- `Outputs` và các object `Url` được duyệt đệ quy; các key khác bảo toàn theo dữ liệu đầu vào.
- JSON output phải tiếp tục là cùng root shape như template, không đổi array/object, không bỏ field hoặc đổi tên field.
- Compare và Audit là công cụ phân tích; không ghi lại JSON template.

## 7. Quy tắc bảo toàn khi thay đổi về sau

1. Dùng fixture đã được làm sạch dữ liệu, không dùng thông tin mạng vận hành trong test public.
2. So sánh trước/sau theo JSON tree; xác nhận chỉ field được cho phép mới khác nhau.
3. Kiểm tra template đơn job và nhiều job, HD/4K/EPL, có/không logo, có/không variant mapping.
4. Xác nhận input URL, PID, track mapping, muxer profiles và metadata không bị biến đổi ngoài yêu cầu.
5. Xác nhận build trong filesystem phân biệt hoa-thường.
6. Không “sửa cho đẹp” hay normalize template gốc trong cùng thay đổi logic mà chưa được duyệt.
