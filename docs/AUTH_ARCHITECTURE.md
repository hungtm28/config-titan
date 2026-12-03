# Kiến trúc Authentication và Authorization đề xuất

**Trạng thái:** Phương án để chủ dự án lựa chọn. Không có authentication, role, database hoặc dependency mới nào được triển khai trong Phase 3.1.

Finding hiện tại: [SECURITY_ASSESSMENT.md](SECURITY_ASSESSMENT.md). Trình tự và acceptance gates: [SECURITY_IMPLEMENTATION_PLAN.md](SECURITY_IMPLEMENTATION_PLAN.md).

## 1. Mục tiêu

- Ngăn người chưa được cấp quyền đọc template, gọi server actions, xem dữ liệu cấu hình hoặc dùng chức năng xử lý file.
- Tách **authentication** (xác minh danh tính), **session management** (duy trì đăng nhập) và **authorization** (quyết định capability cho từng thao tác).
- Giữ App Router và modular monolith; mọi API/Server Action phải có kiểm tra server-side, bất kể UI có ẩn nút hay Vercel đã có lớp protection.
- Hỗ trợ Vercel và local development mà không tạo đường bypass trong production.
- Thiết kế role/capability để module tương lai có thể dùng lại; không gửi file/template/IP/log lên AI bên ngoài.

## 2. So sánh phương án

| Phương án | Next.js hiện tại | Vercel | Local | Role/module authorization | PWA/Local Agent | Chi phí và giới hạn |
|---|---|---|---|---|---|---|
| **Firebase Authentication** | Dùng được với App Router, nhưng Server Actions/API phải xác minh ID token/session cookie phía server. Firebase client SDK đang có trong dependency tree; không thấy Firebase Auth được dùng trong source app. Firebase Admin/API verification cần thiết kế và có thể cần dependency/service account riêng. | Phù hợp; secrets và callback/domain cần cấu hình. Không tự bảo vệ mọi route/action nếu chỉ kiểm tra trạng thái ở client. | Auth Emulator hỗ trợ local; dùng demo project khi có thể để tránh chạm production. | Có thể map verified UID/email/custom claims sang role. Claims không thay thế check trong từng request; thay đổi role cần quản lý thời điểm refresh token. | SDK ecosystem tốt cho web/PWA; Local Agent vẫn cần token flow và scope riêng. | Firebase Auth có no-cost tier theo pricing hiện hành; giới hạn MAU/provider và SMS/SAML/OIDC khác nhau. Identity Platform có billing theo sản phẩm/region khi vượt mức. |
| **Auth.js + Google/OIDC** | Hợp với Next App Router; route handlers/session helpers và callbacks ở server. Auth.js hiện chưa là dependency. | Hỗ trợ serverless; cần secrets, OAuth client credentials và callback URLs riêng/được cấu hình theo môi trường. | Hỗ trợ local callback và provider test account. Có thể mock provider trong test, không tắt auth production. | Có thể dùng exact email allowlist hoặc claim/group mapping; role store ban đầu có thể là server-side config, database chỉ cần khi cần UI quản lý/audit lịch sử. | Chuẩn OIDC phù hợp. Local Agent nên dùng device authorization/PKCE, token ngắn hạn và scope riêng; không chia sẻ cookie browser. | Auth.js OSS, không có phí dịch vụ Auth.js; phí IdP/Google Workspace/hosting là riêng. Cần vận hành key/session và role map. |
| **Vercel Deployment Protection** | Không thay đổi app code để có gate ở platform; nhưng app vẫn cần authorization nếu cần role/module. | Có Vercel Authentication và các phương thức protection. `Standard Protection` bảo vệ deployment không production; muốn bảo vệ production phải dùng `All Deployments` và cấu hình method phù hợp. Vercel Auth phù hợp khi users được cấp quyền vào Vercel team. | Không bảo vệ local server; cần login app hoặc test provider riêng. | Không có role nghiệp vụ Admin/Engineer/Viewer; không thay thế check trong Server Actions/API. | Bảo vệ web URL, không cấp token cho Local Agent. PWA offline vẫn phải xử lý session riêng. | Standard Protection hiện có trên mọi plan nhưng không bao gồm production domain. Password Protection: Pro, $20/tháng cho mỗi protected project theo docs đã kiểm tra. Passport và Trusted IPs yêu cầu Enterprise. Giá/plan có thể đổi. |
| **Google Account Login + email allowlist** | Đây là policy dựa trên Google OIDC, không phải auth framework độc lập; cần Auth.js/Firebase hoặc implementation khác để tạo session. | Dùng OAuth callback và environment config; Deployment Protection có thể thêm lớp ngoài. | Dùng OAuth app/callback riêng cho localhost hoặc mock trong test. | Exact allowlist cho từng account có thể gán role, nhưng cần server-side check trên mọi request và quy trình cập nhật roster. Chỉ kiểm tra domain hoặc `hd` query hint không đủ làm allowlist. | OIDC có thể mở rộng tới PWA; agent dùng flow/capability riêng. | Không có phí riêng cho allowlist/Auth.js. Google Workspace license, OAuth policy và hosting tùy tổ chức. Cần owner duy trì danh sách. |
| **Hệ thống nội bộ / Corporate IdP** | Nếu có OIDC thì tích hợp qua Auth.js hoặc adapter hiện hành; SAML cần IdP bridge/solution hỗ trợ. Gateway có thể truyền danh tính nếu chỉ tin header được gateway tạo và chặn header spoofing ở edge. | Phù hợp nếu Vercel/IdP cho phép callback và policy tương ứng; Vercel Passport là lựa chọn enterprise theo docs hiện tại. | Cần VPN/truy cập IdP hoặc test tenant; có thể mock OIDC trong CI. | Thường tốt nhất nếu nhóm/role đã được quản trị tập trung; claim mapping cần owner. | Tốt nếu IdP hỗ trợ OAuth device flow/PKCE hoặc token exchange; không để Local Agent nhận service credential dài hạn. | Chi phí/độ phức tạp phụ thuộc license hiện có. Không xác minh được tổ chức đã có IdP nào trong phạm vi repository. |

### Đánh giá nhanh

- **Deployment Protection** hữu ích làm edge gate, nhất là preview; không giải quyết role hoặc local auth. Vercel docs phân biệt rõ Standard Protection với All Deployments; kiểm tra scope của production là bắt buộc.
- **Google login** là identity provider; email allowlist là authorization policy. Phải kiểm tra `email_verified`, issuer/provider và email chính xác đã chuẩn hóa, mặc định deny. Không chỉ dựa vào UI, email domain suffix hay query parameter.
- **Auth.js** là ứng viên linh hoạt cho Next.js + OAuth/OIDC, local development và tương lai agent, nhưng hiện chưa được cài và chưa có database. Mọi dependency addition cần được duyệt và kiểm tra advisory riêng.
- **Firebase Auth** có sẵn package client nhưng không thấy luồng auth hiện hữu. Việc dùng client SDK một mình không bảo vệ Server Actions; cần xác minh session/token ở server. Firebase Auth Emulator hữu ích cho local test.
- **Corporate IdP** nên được ưu tiên nếu đã có và cung cấp OIDC/claim groups; tránh tạo danh tính/allowlist trùng lặp. Repository không xác nhận sự tồn tại của IdP đó.

## 3. Phương án đề xuất — có điều kiện, chờ phê duyệt

1. **Nếu tổ chức đã có IdP OIDC:** tích hợp IdP đó bằng Auth.js hoặc adapter được phê duyệt; map claim/group sang capability phía server. Ưu điểm là lifecycle, MFA/offboarding và roster tập trung. Cần xác nhận IdP, callback, nhóm và chi phí/license trước.
2. **Nếu chưa có IdP dùng được:** Auth.js + Google OIDC với exact email allowlist và `email_verified=true` là ứng viên đơn giản cho nhóm nhỏ. Role map lưu server-side; không tạo self-signup.
3. **Nếu deploy trên Vercel:** bật Deployment Protection cho preview. Với production, chỉ dùng khi protection scope bao gồm production (`All Deployments`) và method đáp ứng cách cấp tài khoản của engineers. Đây là defense-in-depth, không thay app auth.
4. **Không chọn Firebase mặc định:** giữ làm phương án so sánh nếu tổ chức muốn Firebase IAM/emulator/custom claims; trước khi chọn cần rà soát dependency graph hiện đang có nhiều advisory và xác nhận kế hoạch server-side token verification.

Đây chưa phải quyết định kiến trúc đã chốt. Cần owner xác nhận IdP, deployment visibility, plan/budget, danh sách email/nhóm và policy quyền trước khi triển khai.

## 4. Kiến trúc đích

```text
Browser / PWA
  └─ IdP OIDC login ──> Session cookie (Secure, HttpOnly, SameSite)
                               │
Next.js App Router             ├─ Middleware: UX redirect / route-level gate
  ├─ Server Components         ├─ Server Actions/API: authenticate + authorize mỗi request
  └─ DAL (`server-only`)       ├─ Capability policy: default deny
       ├─ TemplateCatalog      └─ output DTO tối thiểu; no-store cho dữ liệu private
       └─ Config/Compare use cases
             └─ Private template files included in server deployment artifact

Vercel Deployment Protection (nếu được duyệt): edge layer bổ sung
Local Agent (tương lai): OAuth device/PKCE hoặc token exchange ngắn hạn, scopes riêng
```

### Quy tắc triển khai

- Middleware chỉ hướng dẫn/redirect; **không** là chỗ duy nhất bảo vệ action. Mọi Server Action, API Route và DAL gọi `requireUser()`/`requireCapability()` ở server.
- Bảo vệ tất cả route và static/data paths nhạy cảm; không để direct link hoặc alias bypass deployment policy.
- DAL là module `server-only`, trả DTO tối thiểu; secrets chỉ được đọc tại tầng server.
- Role/capability nằm trong server-side policy. Hiding navigation/button là UX, không phải authorization.
- Session cookie: `Secure` trong production, `HttpOnly`, `SameSite=Lax` hoặc chặt hơn nếu flow cho phép, rotate/revoke theo provider. TTL/idle timeout phải được owner duyệt.
- Log chỉ metadata phục vụ audit (actor id, action/capability, timestamp, outcome); không log file contents, generated JSON, token, template values hoặc raw URL/IP.
- API dành cho PWA/Local Agent phải xác thực riêng; không chia sẻ session cookie hoặc Vercel build credential. Token ngắn hạn, audience/scope giới hạn, có revoke.
- Không thêm AI processing. Mọi AI/third-party processing cần consent, data classification và policy riêng.

## 5. Role và capability đề xuất

| Module/operation | Viewer | Engineer | Admin | Ghi chú |
|---|---|---|---|---|
| Dashboard, About, theme settings | Được | Được | Được | Không chứa operational data. |
| Configurator: đọc private template và generate/export | Không mặc định | Được | Được | Output JSON được xem là dữ liệu nhạy cảm. |
| Compare JSON với private reference | Chỉ khi file/reference không nhạy cảm và owner cho phép | Được | Được | Server chỉ trả diff cần thiết; diff có thể tiết lộ template values. |
| Audit Profile trên file người dùng | Được nếu xử lý local-first | Được | Được | Không tự upload hoặc lưu file; export CSV theo cùng policy. |
| Legacy `/ateme` editor/export | Không mặc định | Được tạm thời | Được | Dùng private template; duy trì chỉ tới khi owner quyết định thay thế. |
| Template Library (future) | Chỉ profile đã phân loại public-to-internal | Đọc approved | Quản lý/version/review | Thay đổi template cần approval và Golden Master. |
| IP/Multicast Manager, Device Inventory | Xem dữ liệu đã cấp | Chỉnh theo site/capability | Quản trị | Phải có scope theo site và audit log, không chỉ role chung. |
| Log/Debug Analyzer | Không mặc định | Được khi authorized case | Được | File nhạy cảm; retention ngắn, xử lý trong vùng được duyệt. |
| Local Agent | Không | Chỉ khi được cấp agent capability | Cấp/revoke device identity | Tách khỏi quyền Engineer mặc định; agent có thể truy cập network nội bộ. |
| User/role/template/rule administration | Không | Không | Được, có audit/review | Admin không đồng nghĩa template changes không cần review. |
| Checklist external | Quyền theo hệ thống ngoài | Quyền theo hệ thống ngoài | Quyền theo hệ thống ngoài | Ứng dụng không kiểm soát quyền spreadsheet. |

Đây là baseline least-privilege để thảo luận, không phải role đã tạo. Các quyền Viewer đối với Compare/reference và các module tương lai cần owner xác nhận.

## 6. Private template storage và privacy

- Di chuyển JSON/index khỏi `public/` sang server-only catalog, ví dụ thư mục private được trace vào Next.js function bundle. Không ghép path tự do từ client; dùng ID/name allowlist lấy từ manifest được kiểm tra.
- Loader dùng filesystem/local server data hoặc adapter private storage; không fetch lại origin dựng từ `Host`/`x-forwarded-proto`.
- Vercel Output File Tracing phân tích `import`/`fs`; với đường dẫn dynamic có thể cần `outputFileTracingIncludes`. Phải build/deploy kiểm tra artifact chứa đủ 18 template, không có URL static tới chúng, và runtime đọc được. Nếu deployment artifact không đáp ứng policy dữ liệu, chọn private object storage với identity riêng thay vì public bucket.
- Nếu danh sách tên template cũng nhạy cảm, chỉ trả metadata cần thiết cho user đã authorize. Catalog count trên Dashboard không cần expose tên hay nội dung template.
- Server action generation/Compare kiểm tra role rồi chỉ trả output/diff cần thiết. Thiết kế acceptance phải công nhận generated JSON/diff vẫn tiết lộ một phần dữ liệu cho user được phép.
- Mọi response chứa file/cấu hình private phải tránh shared cache; kiểm tra CDN, browser cache, alternate domain/alias và purge cache public cũ sau chuyển đổi.
- Template file bundle vẫn được truy cập bởi người có quyền đọc deployment artifact (CI/platform admins); nếu threat model không chấp nhận điều đó, cần tách storage/IAM.
- Bảo toàn 18 template, casing, byte/content và JSON Template V13; kiểm tra hash bảo vệ ở môi trường kiểm soát, không đưa hash/diff chứa thông tin nhạy cảm vào log public nếu owner chưa duyệt.

## 7. Data handling

1. **Local-first:** Audit và parse file phía browser/worker khi chức năng không cần reference server. Với Compare có private reference, chỉ chuyển file lên server nếu owner chấp nhận; không ghi disk/database/log.
2. **No AI by default:** Không đưa template, thiết bị JSON, debug package, log, DRM, IP, topology hay dữ liệu người dùng lên Genkit/Google hoặc dịch vụ AI khác nếu chưa được cho phép bằng chính sách rõ ràng.
3. **Minimize and retain:** Không lưu upload; nếu tương lai cần case history, chốt mục đích, encryption, access, retention/deletion và audit trước.
4. **Secret separation:** Credential/token không được nằm trong JSON/template, client `NEXT_PUBLIC_*`, logs, CSV hoặc error response; secrets chỉ ở runtime secret store.
5. **Export:** JSON/CSV download vẫn là dữ liệu nhạy cảm; UI cần cảnh báo phù hợp với policy nội bộ và không tự gửi file tới analytics.
6. **Telemetry:** Tắt payload collection; event chỉ chứa metadata tối thiểu, không chứa file name nếu file name có thể chứa thông tin khách hàng/mạng.

## 8. Các quyết định cần owner phê duyệt

- Deployment target/domain; ứng dụng public, private hay chỉ qua VPN/identity gateway? Vercel plan và protection scope nào?
- Corporate IdP nào tồn tại (OIDC/SAML), có MFA/group claims và quy trình offboarding không?
- Nếu không dùng IdP nội bộ: Google account allowlist theo exact users hay Workspace group? Ai duy trì roster?
- Role matrix cho Viewer, đặc biệt quyền Compare theo template, Audit/CSV, và `/ateme`.
- Template có được phép đóng gói cùng server deployment hay bắt buộc storage/IAM riêng? Ai có quyền xem artifact?
- Policy upload: file tối đa (đo theo lớn nhất hiện có), depth/complexity, xử lý server hay browser, retention bằng 0 hay có case storage?
- TTL/idle timeout/session revocation; audit event retention; quyền Admin và dual approval template/rules.
- Chi phí chấp nhận cho Vercel Protection/Passport, Google Workspace, Firebase Identity Platform hay IdP hiện hữu.
- Có cần PWA/Local Agent trong giai đoạn gần không; agent dùng device identity và capability nào?

## 9. Nguồn tham khảo

- [Auth.js Google Provider](https://authjs.dev/getting-started/providers/google)
- [Auth.js Deployment / Environment Variables](https://authjs.dev/getting-started/deployment)
- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- [Firebase Authentication](https://firebase.google.com/docs/auth)
- [Firebase Pricing](https://firebase.google.com/pricing)
- [Firebase Authentication Emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- [Vercel Pricing](https://vercel.com/pricing)
- [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication)
- [Next.js Data Security](https://nextjs.org/docs/app/guides/data-security)
- [Next.js Output File Tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)

Giá/plan là snapshot tham khảo ngày 2026-12-04; kiểm tra lại với nhà cung cấp trước khi ký hợp đồng/triển khai.
