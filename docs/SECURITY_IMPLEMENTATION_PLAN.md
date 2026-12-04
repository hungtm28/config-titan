# Kế hoạch triển khai bảo mật — chờ phê duyệt

**Trạng thái:** Chỉ là kế hoạch. Phase 3.1 không thay đổi source, authentication, template storage, JSON output, dependencies, App Version hoặc deployment.

Finding/baseline: [SECURITY_ASSESSMENT.md](SECURITY_ASSESSMENT.md). So sánh phương án auth và role proposal: [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md).

## 1. Nguyên tắc và release gate

- Không mở deployment Internet trước khi owner xác nhận data classification, deployment access boundary, provider/role và phương án template.
- Chuyển từng rủi ro thành thay đổi nhỏ, có test và review riêng; không gộp patch dependencies, auth, storage và nghiệp vụ trong một diff lớn.
- Server Actions/API là request boundary: xác thực + authorization trên từng operation, không dựa vào middleware/UI/Vercel Protection đơn lẻ.
- Không để template trong `public/`; không tin request `Host`/`x-forwarded-proto` để xác định nguồn dữ liệu.
- Không log hoặc gửi dữ liệu cấu hình lên dịch vụ AI/telemetry bên ngoài.
- Giữ nguyên routes, JSON Template V13 và JSON output. Baseline regression phải còn **Golden Master 40/40, regression 5/5, catalog 18/18**. Không cập nhật Golden Master để làm test xanh.
- Không chạy `npm audit fix`/`--force`, không auto-update; mọi thay đổi dependency cần được duyệt trước.

## 2. Trình tự công việc đề xuất

### Gate 0 — Quyết định và phân loại dữ liệu

**Cần owner quyết định trước khi code:**

1. Public/private/VPN deployment, Vercel plan, production domain và preview scope.
2. IdP (corporate OIDC/SAML hay Google allowlist) và người quản lý user/group.
3. Role/capability matrix và quyền Viewer.
4. Template/data classification; private function bundle hay private storage độc lập.
5. Upload size policy, server processing/local-first, retention, session lifetime, audit-log retention và ngân sách.

**Điều kiện qua gate:** Quyết định có owner, data classification cho từng loại dữ liệu và acceptance test được chấp thuận.

### Gate 1 — Dependency remediation có kiểm soát

1. Tạo inventory từ lockfile và `npm audit` trong CI; chạy cả full tree và `--omit=dev`, lưu kết quả đã làm sạch.
2. Dùng `npm explain` để tìm parent chain cho các critical/high transitive entries; phân biệt package có code path reachable với package chỉ nằm trong graph.
3. Ưu tiên bản vá tương thích cùng major cho Next; registry ngày 2026-12-04 đề xuất `15.5.29` thay cho `15.5.9`. Đây chưa phải quyết định nâng cấp; kiểm tra advisory, release notes, Node/Vercel matrix và compatibility trước.
4. Nâng parent dependency để kéo bản vá transitives, không sửa lockfile thủ công. Với `zod`/Genkit không có fix tự động được xác định trong audit hiện tại, xác nhận upstream path hoặc quyết định riêng việc giảm/bỏ Genkit stack đang chưa thấy được route sản phẩm sử dụng.
5. Mỗi change dependency có test build/typecheck/lint/regression, kiểm tra lockfile diff và SBOM. Không tạo override trừ khi có owner, range compatibility và test chứng minh.

**Điều kiện qua gate:** Không còn Critical chưa xử lý/exception được duyệt; High production có remediation owner, deadline hoặc risk acceptance được ghi nhận.

### Gate 2 — Authentication và session

1. Sau khi chốt IdP, thêm provider/callback/session theo phương án được duyệt; secrets ở deployment secret store, không commit `.env` thật.
2. Với Google: yêu cầu verified identity, exact allowlist/roster và deny-by-default; không dựa riêng vào domain hint.
3. Chuẩn hóa session cookie: Secure production, HttpOnly, SameSite phù hợp, session rotation/revocation và expiry theo policy đã duyệt.
4. Local: OAuth callback/test account hoặc provider emulator. Chỉ mock trong test; không có nhánh “bỏ qua auth” trong production.
5. Cấu hình riêng dev/preview/prod OAuth clients và callback origins; không sử dụng wildcard callback/redirect.

**Điều kiện qua gate:** Login/logout, session expiration, account bị thu hồi và unauthenticated requests đạt; không secret/token trong client bundle hoặc log.

### Gate 3 — Authorization cho route, Server Actions và data layer

1. Tạo server-only identity/capability policy, ví dụ `requireUser()`/`requireCapability()`; map IdP claim/user roster thành `Admin`, `Engineer`, `Viewer`.
2. Bảo vệ page, route/API (nếu bổ sung), mọi Server Action và data-access method. Middleware chỉ redirect/UX; các operation vẫn tự kiểm tra.
3. Mặc định từ chối. Kiểm tra object/template/site scope ở server; UI navigation visibility không phải security control.
4. Giới hạn các operation nhạy cảm: đọc template, generate JSON, compare với private reference, tải output, admin template/rule và module tương lai.
5. Vercel Deployment Protection: bảo vệ preview; xác minh production scope là `All Deployments` nếu dùng platform gate. Thử production domain, deployment aliases, static paths và cache; không chỉ kiểm tra domain chính.
6. Ghi audit metadata tối thiểu cho auth/role/admin operations; không lưu payload cấu hình.

**Điều kiện qua gate:** Mọi Server Action/API bị gọi trực tiếp bằng unauthenticated, Viewer và sai scope đều trả deny; role chính xác mới được phép.

### Gate 4 — Chuyển template ra khỏi public static

1. Tạo private server-only catalog và stable template ID/name allowlist. Không nối path từ input không tin cậy; không dùng `Host`/`x-forwarded-proto` để tạo upstream URL.
2. Đọc file local trong Next server function hoặc private storage qua adapter; chọn sau khi đánh giá dữ liệu và deployment artifact. Không làm template thành `NEXT_PUBLIC_*`, import vào Client Component hoặc URL static.
3. Nếu dùng file trong function artifact, cấu hình/kiểm chứng Next Output File Tracing cho `fs` và đường dẫn động (`outputFileTracingIncludes` nếu cần). Vercel runtime filesystem chỉ dùng để đọc artifact, không giả định có thể ghi.
4. Chạy production build/Vercel build và xác nhận function artifact có đủ 18 template; kiểm tra casing trên filesystem Linux; xác nhận runtime load được template thực tế mà không xuất nội dung ra log.
5. Thực hiện migration atomic: xác nhận catalog và authorization hoạt động trước; bỏ static path chỉ khi tất cả call sites đã dùng loader private. Purge CDN/cache cũ và test trực tiếp URL cũ trả 404/deny.
6. Giữ nguyên file contents, catalog semantics, Template V13 và output. So sánh hash/Golden Master trong môi trường được kiểm soát; không ghi JSON/hash nhạy cảm vào CI log công khai.
7. Không trả raw template cho client nếu flow chỉ cần generation/diff. Nếu user được cấp quyền cần tải template gốc, xem đó là explicit capability và chấp nhận rằng authenticated user có thể sao chép nội dung.

**Điều kiện qua gate:** Unauthorized direct asset access bị từ chối; authorized read theo allowlist; local + Vercel production artifact đọc đủ 18 templates; không thay đổi output contract.

### Gate 5 — File validation, cache, logging và privacy

1. Chọn max upload bytes sau khi đo file hợp lệ lớn nhất và xác định margin nghiệp vụ. Enforce trước khi đọc toàn bộ/parse ở client và server; cấu hình giới hạn Server Actions/HTTP body tương ứng.
2. Kiểm tra file type, UTF-8/JSON parse, root shape và schema tối thiểu; đặt giới hạn nesting/complexity nếu traversal sâu. Trả lỗi chung, không lộ filesystem/path/template values.
3. Rate-limit các action tốn CPU/bandwidth; đo timeout và concurrency trên Vercel. Không lưu upload; cleanup mọi temporary file nếu phát sinh.
4. Với Audit local-first, giới hạn file trước `FileReader`, reset state an toàn khi fail. Với Compare, thông báo khi JSON được gửi lên server để đối chiếu private reference.
5. Đặt private responses thành `private, no-store` phù hợp; rà soát React/Next cache, CDN, browser cache và Server Action responses. Không cache user-specific DTO trên shared cache.
6. Chỉ log actor ID, capability, template ID đã allowlist, timestamp, outcome và correlation ID; loại bỏ raw upload, generated JSON, URLs, IP, DRM, filenames nhạy cảm, cookie và tokens.
7. Kiểm tra export CSV chống formula injection trong change riêng, không đổi output ngoài acceptance đã duyệt.
8. Chặn AI/telemetry integrations truy cập dữ liệu kỹ thuật cho tới khi có opt-in/policy, minimization và consent.

**Điều kiện qua gate:** Invalid/oversized files bị reject nhanh; không payload trong logs; cache không chia sẻ dữ liệu giữa users; local-first flows không gửi file ra ngoài.

### Gate 6 — Release validation, monitoring và rollback

1. Chạy toàn bộ typecheck, lint, production build, regression suite, Golden Master, template catalog và browser acceptance theo `docs/TEST_CASES.md`.
2. Thêm automated authorization tests cho routes/actions, security tests cho template storage, file boundaries và access-control matrix.
3. Staging trên Vercel với production-like Deployment Protection, IAM, secrets và domains; test anonymous và từng role.
4. Kiểm tra bundle, RSC/Server Action responses, response/cache headers, logs và deployment artifact; dùng synthetic config, không dùng dữ liệu vận hành.
5. Rollout giới hạn user; theo dõi auth denials, rate-limit, server errors và resource use bằng metadata; không thu payload.
6. Có rollback deployment và cách revoke sessions/IdP access; sau rollback vẫn phải bảo đảm static template không bị public trở lại.

**Điều kiện release:** Owner security/data approver chấp thuận; không còn P1 chưa có xử lý/exception; smoke/regression đúng baseline; không public asset hoặc direct-action bypass.

## 3. Kế hoạch dependency theo severity và source type

| Nhóm | Số package entries hiện tại | Xử lý đề xuất |
|---|---:|---|
| 🔴 CRITICAL trong production graph | 7 | Ưu tiên Next direct và parent chain của 6 transitives; xác minh advisory/precondition trước patch. |
| 🟠 HIGH trong production graph | 25 | Ưu tiên direct `@genkit-ai/next`, `zod`; xử lý các transitive qua parent package. `postcss` direct-dev nhưng production graph cần tính là production risk. |
| 🟠 HIGH dev-only | 10 | Ưu tiên `genkit-cli` và toolchain được dùng CI/dev; không ảnh hưởng request runtime trực tiếp nhưng ảnh hưởng build/developer workstation. |
| 🟡 MEDIUM trong production graph | 70 | Triage theo reachability, package owner và fix tương thích; không auto-fix cả tree. |
| 🟡 MEDIUM dev-only | 2 | Cập nhật theo chu kỳ maintenance đã duyệt. |
| ⚪ LOW trong production graph | 2 | Theo dõi hoặc cập nhật khi dependency parent được nâng có kiểm soát. |

Con số là snapshot registry ngày 2026-12-04; dùng `docs/SECURITY_ASSESSMENT.md` làm baseline audit, không phải SLA hoặc kết quả penetration test.

## 4. Security regression cases

| ID | Area | Test |
|---|---|---|
| AUTH-01 | Unauthenticated | GET từng route, static asset và gọi trực tiếp Server Actions/API không session; private data/action bị từ chối. |
| AUTH-02 | Allowlist | User chưa allowlist, email chưa verified, provider/issuer sai và callback sai đều deny. |
| AUTH-03 | Session | Session expired/revoked/cookie sai; đổi role có hiệu lực theo policy; logout vô hiệu session. |
| AUTH-04 | Role | Kiểm tra từng capability Viewer/Engineer/Admin tại UI và server boundary; thử bypass navigation/submit action trực tiếp. |
| AUTH-05 | Scope | User engineer ở site/team A không truy cập scope không được cấp; áp dụng cho module IP/Inventory tương lai. |
| TPL-01 | Direct access | Cũ/new URL template/index không trả private content cho anonymous; được authorized theo allowlist. |
| TPL-02 | Host/path input | Header/origin không tin cậy và template ID ngoài manifest không làm server fetch host/path tùy chọn. |
| TPL-03 | Vercel artifact | 18 files được trace/đọc trong deployment; không có file trong public/static bundle/source map. |
| FILE-01 | Size/type | Empty, wrong type, oversized file và vượt body limit bị từ chối có thông báo an toàn. |
| FILE-02 | JSON | Syntax sai, root/shape sai, null, deeply nested/large arrays không làm server/client treo hoặc để lại state cũ. |
| DATA-01 | Disclosure | Quét client chunks, HTML/RSC, action responses, errors, caches và logs bằng synthetic markers; không có secret/template/upload payload ngoài dự kiến. |
| DATA-02 | Cache/log | Hai users khác nhau không nhận cached config của nhau; log không chứa JSON/IP/DRM/token/raw path. |
| DEP-01 | Supply chain | `npm audit` full + production, lockfile diff, SBOM, runtime path review và exception/owner cho finding còn lại. |
| REG-01 | Business regression | Golden Master **40/40**, regression **5/5**, catalog **18/18**, routes cũ hoạt động; không thay đổi JSON Template V13 hoặc output. |
| DEPLOY-01 | Production boundary | Vercel previews, production domain, aliases, static assets, API/Server Actions và rollback đều nằm trong protection scope đã duyệt. |
| LOCAL-01 | Local development | Chạy local không phụ thuộc secret production; test provider/emulator không cho phép bypass production auth. |

Không dùng template/config thật trong test security public. Test SSRF và authorization chỉ chạy trong local/staging cô lập được phê duyệt, không dò địa chỉ hay dịch vụ mạng nội bộ.

## 5. Điều kiện dừng và thay đổi ngoài phạm vi

Dừng và xin duyệt riêng nếu remediation cần:

- Nâng Next.js/React hoặc dependency, thêm Auth.js/Firebase Admin/DB/rate limiter.
- Thay cấu trúc template, lưu trữ bên ngoài Vercel, đổi route hoặc JSON output.
- Ghi/lưu file upload, audit history, user profile hoặc IP/site mappings.
- Gửi dữ liệu lên Firebase/Google/Genkit, analytics hoặc bất kỳ third party nào.
- Thay đổi policy Viewer/Engineer/Admin, MFA, SSO, retention, budget hoặc production access.

## 6. Nguồn tham khảo

- [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication)
- [Next.js Data Security](https://nextjs.org/docs/app/guides/data-security)
- [Next.js Output File Tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- [Auth.js Deployment](https://authjs.dev/getting-started/deployment)
- [npm audit](https://docs.npmjs.com/cli/commands/npm-audit)
