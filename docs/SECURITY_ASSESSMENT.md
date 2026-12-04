# Đánh giá bảo mật — Phase 3.1

**Ngày đánh giá:** 2026-12-04
**Baseline ứng dụng:** Headend Studio v0.3.0, Next.js 15.5.9
**Phạm vi:** Đọc tài liệu và source hiện tại; kiểm tra advisory dependency bằng `npm audit` và `npm audit --omit=dev`. Chỉ đánh giá, không sửa code, cài/nâng dependency, thay template, đăng nhập, hoặc cấu hình deployment.
**Bảo mật thông tin:** Không ghi giá trị IP, URL vận hành, credential, nội dung template hay dữ liệu cấu hình vào báo cáo.

Phương án đăng nhập/phân quyền: [AUTH_ARCHITECTURE.md](AUTH_ARCHITECTURE.md). Các gate triển khai và test: [SECURITY_IMPLEMENTATION_PLAN.md](SECURITY_IMPLEMENTATION_PLAN.md).

## Addendum — Release v0.4.0

- Dependency remediation: Next.js được cập nhật lên `15.5.29`; `npm audit fix` chạy không dùng `--force`, và `tsx` được khai báo trực tiếp cho test scripts. Audit production sau remediation ghi nhận **0 CRITICAL, 11 HIGH, 63 MODERATE**; full dependency graph ghi nhận **0 CRITICAL, 15 HIGH, 63 MODERATE**. HIGH/MODERATE còn lại có các gói không có fix an toàn trong version range hiện hành; khả năng code path bị khai thác chưa được xác minh. Không tự chuyển các package qua major để ép sạch audit.
- Template distribution decision: chủ dự án cho phép người có liên kết ứng dụng sử dụng Configurator không cần đăng nhập. Template assets dưới `public/templates/` vẫn được truy cập trực tiếp; đây là chính sách phân phối được owner chấp thuận cho release này, không phải kỹ thuật bảo vệ. Domain/Vercel project protection và deployment IAM chưa được kiểm chứng.
- Server Actions không còn lấy destination host/protocol từ request headers để fetch template; template name được kiểm tra với shared catalog trước khi fetch tới host cấu hình tin cậy (`VERCEL_URL`, local fallback). Regression test kiểm tra host giả mạo và path traversal.
- Các findings về advisory còn lại, thiếu Authentication/Authorization, public static assets và các giới hạn upload/cache nêu bên dưới vẫn là security limitations; không tuyên bố ứng dụng đã được security-hardened.

## 1. Kết luận điều hành

Chưa đủ cơ sở để công bố ứng dụng cùng bộ template hiện tại lên một deployment Internet không có lớp bảo vệ. Trong ứng dụng chưa thấy đăng nhập/phân quyền; template nằm dưới `public/`; hai nhóm Server Actions dựng URL từ request headers và nhận tên template do caller cung cấp. Các endpoint có thể được truy cập qua Internet hay bị giới hạn bởi Vercel, proxy hoặc IAM bên ngoài **chưa được kiểm tra**. Vì vậy, báo cáo phân biệt rõ hành vi đã xác minh trong source với mức độ phơi lộ thực tế còn phụ thuộc môi trường.

Finding code có độ tin cậy cao nhất là rủi ro SSRF do lấy host/protocol từ request và ghép đường dẫn template do client kiểm soát. Trước khi deployment được mở cho người dùng ngoài mạng tin cậy, ưu tiên xác minh/khắc phục điểm này, xác nhận access boundary cho static assets, chọn mô hình đăng nhập, và xử lý advisory dependency. Không được coi Vercel Standard Protection là bảo vệ production domain.

### Findings summary

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | `src/lib/actions.ts`; `src/lib/compare-actions.ts` | `8-11, 28-32, 214`; `7-10, 14-18, 92` | SSRF có điều kiện qua host/protocol từ request; tên template không được allowlist ở lớp server. Khả năng khai thác Internet phụ thuộc việc ingress có từ chối Host không tin cậy hay không. | 8/10 |
| 2 | 🟠 HIGH | `public/templates/**` | — | Template là static asset không qua auth của ứng dụng. Truy cập trực tiếp được xác nhận ở baseline local; khả năng truy cập Internet và mức độ nhạy cảm do owner quyết định, chưa kiểm tra deployment. | 9/10 (code path) |
| 3 | 🟠 HIGH | `src/lib/actions.ts`; `src/lib/compare-actions.ts` | `1, 15, 214`; `1, 92` | Không thấy auth/authorization trong các Server Actions; nếu deployment không có lớp bảo vệ ngoài ứng dụng, caller có thể dùng các chức năng server mà không có role gate. | 10/10 (source); tác động phụ thuộc deployment |
| 4 | 🟡 MEDIUM | `src/app/compare/page.tsx`; `src/app/audit/page.tsx` | `84`; `117-121` | Không thấy giới hạn kích thước do ứng dụng áp đặt trước khi đọc/parse file. Có thể gây tốn bộ nhớ/thời gian; giới hạn mặc định của platform và khả năng khai thác thực tế chưa kiểm tra. | 9/10 (source) |
| 5 | 🔴 CRITICAL | `package.json`; `package-lock.json` | — | `npm audit` đánh dấu `next@15.5.9` critical; Next là direct production dependency. Registry đề xuất bản vá cùng nhánh `15.5.29`; chưa cập nhật. Khả năng khai thác tùy từng advisory và cấu hình/runtime. | 10/10 (audit result) |
| 6 | 🔴 CRITICAL | `package-lock.json` | — | Sáu dependency bắc cầu khác trong production graph bị đánh dấu critical: `cross-spawn`, `fast-xml-parser`, `handlebars`, `protobufjs`, `proxy-addr`, `websocket-driver`. Không có bằng chứng source hiện tại gọi các đường mã bị ảnh hưởng; cần truy vết dependency và precondition trước khi kết luận exploitability. | 10/10 (audit result) |
| 7 | 🟠 HIGH | `package.json`; `package-lock.json` | — | High advisory cho direct production `@genkit-ai/next` và `zod`; direct dev `genkit-cli`; `postcss` là direct dev nhưng cũng xuất hiện trong production graph qua Next. Các dependency transitive khác được thống kê bên dưới. | 10/10 (audit result) |

Mức độ `CRITICAL/HIGH` của registry là mức severity advisory, không đồng nghĩa mọi lỗ hổng đã được khai thác hoặc mọi code path đều reachable. Không có kiểm thử khai thác, scan deployment, hoặc kiểm tra IAM trong phạm vi này.

## 2. Bề mặt ứng dụng và dữ liệu

### Routes, API và Server Actions

- Các trang App Router hiện có gồm `/`, `/configurator`, `/compare`, `/audit`, `/ateme`, `/settings` và `/about`. Không tìm thấy `route.ts`, middleware/proxy hoặc auth package trong source được khảo sát.
- `src/lib/actions.ts` export Server Actions cho catalog và generation; `src/lib/compare-actions.ts` export Compare action. Server Actions là ranh giới request phía server, không phải private chỉ vì không có URL REST đặt tên riêng.
- Không thấy auth/session/role check trong các action này. Cookie của App Shell chỉ lưu tùy chọn UI.
- Checklist mở tài liệu ngoài ứng dụng; quyền truy cập phải được kiểm soát tại hệ thống sở hữu tài liệu đó.

### Template, mapping, client bundle và server response

- `public/templates/index.json` và các template JSON là static files. Người dùng có thể yêu cầu đường dẫn static trực tiếp nếu host/deployment cho phép. Baseline xác nhận truy cập được trên production server chạy local; không xác nhận Internet, CDN, Vercel Protection hay domain production.
- `/ateme` fetch template ở client. Configurator và Compare tải template phía server qua Server Actions, nhưng template vẫn có đường truy cập static độc lập do đặt trong `public/`.
- `src/lib/ip-mapping-rules.json` được import trong `src/lib/actions.ts`, không phải static path public theo baseline. Quét 30 client JS chunks của build hiện có không tìm thấy marker mapping đã kiểm tra. Đây không phải bảo đảm cho mọi artifact/deployment; JSON được tạo trả lại cho client vẫn chứa kết quả các mapping đã áp dụng.
- Compare gửi nội dung file người dùng lên Server Action và trả về các khác biệt; giá trị trong response có thể phản ánh nội dung template/config. Không có bằng chứng file được ghi lưu bền vững trong luồng này.
- Configurator trả JSON sinh ra để người dùng tải; đây là hành vi chức năng nhưng phải giới hạn cho người có quyền vì output có thể chứa cấu hình nhạy cảm.

### File upload, validation, download

- Compare đọc file thành text trong trình duyệt rồi gửi nội dung đến Server Action. `accept=".json"` chỉ gợi ý cho file picker; không thay thế validation server.
- Audit dùng `FileReader` trong trình duyệt và parse JSON cục bộ. Không thấy app-level byte limit/depth limit.
- Compare có parse JSON và kiểm tra một phần cấu trúc; không thấy schema đầy đủ cho toàn bộ file. Configurator schema kiểm tra chuỗi không rỗng ở form, nhưng không thấy kiểm tra runtime tương đương tại Server Action.
- Configurator/Ateme download qua browser; Audit tạo CSV phía client. Không thấy upload tới dịch vụ file bên thứ ba trong các luồng này.
- Không đánh giá các giới hạn mặc định của Next.js/Vercel bằng runtime. Các giới hạn đó không thay thế kiểm tra theo chính sách ứng dụng.

### Environment, Firebase, Genkit, logs và cache

- Không thấy file `.env*` ở thư mục gốc hoặc credential hard-code trong các vị trí source đã khảo sát. Nội dung environment của máy/deployment, secrets manager, CI và Vercel project **không được kiểm tra**; kết quả không phải xác nhận rằng deployment không có secret lộ.
- Genkit có cấu hình đọc khóa từ environment trong `src/ai/genkit.ts`; không thấy route/Server Action sản phẩm gọi flow AI, và `src/ai/dev.ts` không có flow hoạt động. Không tìm thấy việc dùng Firebase SDK trong source ứng dụng đã khảo sát. Dữ liệu cấu hình không được phép gửi tới AI bên ngoài khi chưa có chính sách/đồng ý.
- Fetch template trong Server Actions hiện đặt `cache: 'no-store'`. Template dưới `public/` vẫn là static content có thể được host/CDN phân phối; cache headers và CDN thực tế chưa được kiểm tra.
- Log source được khảo sát tập trung vào lỗi; có ghi tên template do caller cung cấp trong nhánh lỗi, nhưng không thấy log trực tiếp toàn bộ JSON file hoặc credential. Không kiểm tra sink, retention, access control hoặc log do platform tạo.

## 3. Dependency advisory

**Nguồn/điều kiện đo:** `npm.cmd audit --json` và `npm.cmd audit --omit=dev --json`, ngày 2026-12-04, Node.js 26.14.0, npm 11.21.3, theo package lock hiện có. Hai lệnh chỉ truy vấn advisory; không chạy `npm audit fix`, không cài đặt/nâng cấp package. Exit code 1 là do phát hiện advisory. Kết quả phụ thuộc thời điểm và registry; chạy lại để cập nhật.

Các con số dưới đây là số **package entry bị npm audit đánh dấu**, không phải số CVE/advisory độc lập. “Production graph” nghĩa package còn xuất hiện khi bỏ qua dependency chỉ-dev; không tự chứng minh code vulnerable có thể được gọi từ request.

| Severity | Toàn bộ cây | Còn trong production graph | Dev-only | Direct | Transitive |
|---|---:|---:|---:|---:|---:|
| 🔴 CRITICAL | 7 | 7 | 0 | 1 | 6 |
| 🟠 HIGH | 35 | 25 | 10 | 4 | 31 |
| 🟡 MEDIUM | 72 | 70 | 2 | 2 | 70 |
| ⚪ LOW | 2 | 2 | 0 | 1 | 1 |
| **Tổng** | **116** | **104** | **12** | **8** | **108** |

> **Điều chỉnh cách đọc direct/transitive:** npm `isDirect` đánh dấu dependency khai báo trực tiếp ở một trong hai section; các nhóm count direct/transitive trên được phân loại theo field này. Direct dev `postcss` vẫn có mặt trong production graph qua dependency khác, nên “dev-only” được tính bằng phép trừ từ kết quả `--omit=dev`, không phải chỉ dựa trên section khai báo.

### Package ưu tiên

- **Critical, production graph (7):** `next` (direct production); `cross-spawn`, `fast-xml-parser`, `handlebars`, `protobufjs`, `proxy-addr`, `websocket-driver` (transitive).
- **High direct production:** `@genkit-ai/next`, `zod`.
- **High direct development:** `genkit-cli` (dev-only); `postcss` (khai báo ở devDependencies nhưng cũng có mặt trong production graph).
- **High transitive:** production graph có 22 package entries; dev-only có 9. Ví dụ gồm parser/transport/tooling dependencies. Xem advisory hiện hành trước khi đưa ra kết luận code path.
- **Moderate/Low:** 70 moderate và 2 low entries thuộc production graph; 2 moderate entries dev-only. Nhiều entries nằm trong nhánh Genkit/Google Cloud/OpenTelemetry dù hiện không thấy flow sản phẩm gọi AI.

NPM audit đề xuất `next@15.5.29` như bản vá cùng major/minor line cho một số advisory; kết quả audit cũng liệt kê nhiều package transitive có fix. `@genkit-ai/next` và `zod` không có fix tự động được xác định trong graph hiện tại. Đây là dữ liệu để lập change riêng, không phải sự cho phép cập nhật dependency.

### Ưu tiên xử lý advisory

1. Rà soát advisory của Next và compatibility của bản vá 15.5.x; xác nhận deployment/runtime/precondition rồi lập PR thay đổi riêng, chạy build và toàn bộ regression.
2. Dùng `npm explain <package>` để xác định parent của các critical/high transitive. Ưu tiên update parent theo patch/minor tương thích thay vì sửa hàng loạt lockfile.
3. Rà soát Genkit stack vì không thấy user-facing flow nhưng vẫn mở rộng production dependency graph. Chỉ cân nhắc gỡ khi owner duyệt và xác nhận không có consumer khác.
4. Theo dõi `zod` và `@genkit-ai/next` upstream; không ép major hoặc dùng override chưa kiểm thử để làm xanh audit.
5. Thiết lập lịch audit/SBOM và review severity theo reachability, không auto-fix.

## 4. Mức ưu tiên và phạm vi ảnh hưởng

| Ưu tiên | Rủi ro | Thành phần ảnh hưởng | Bằng chứng/trạng thái |
|---|---|---|---|
| P1 — trước khi mở truy cập rộng | SSRF/tải nguồn template từ origin do request ảnh hưởng | `src/lib/actions.ts`, `src/lib/compare-actions.ts` | Source đã xác minh; exploit Internet phụ thuộc ingress/Host policy. |
| P1 — trước deployment public | Static template exposure và không có auth/role bên trong app | `public/templates/`, routes và Server Actions | Source/static behavior đã xác minh; deployment access chưa kiểm tra. |
| P1 — dependency remediation | Advisory critical/high trong Next và production graph | `package.json`, `package-lock.json`, dependency tree | `npm audit` ghi nhận; code path vulnerable chưa được xác minh cho từng transitive. |
| P2 — hardening | Upload size/JSON resource limit, schema validation và rate limit | Compare, Audit, Configurator action | Thiếu app-level limit đã xác minh; runtime/platform limits chưa xác minh. |
| P2 — data handling | Cache/CDN, environment secrets, logs và external checklist | Vercel/CI/provider/Spreadsheet | Không có quyền/khả năng kiểm tra cấu hình ngoài repository. |

## 5. Ranh giới dữ liệu và nguyên tắc privacy

| Dữ liệu | Phân loại đề xuất | Nguyên tắc |
|---|---|---|
| Template JSON V13 | Nội bộ/hạn chế | Không đặt trong static public; đọc bằng server-only catalog allowlist; chỉ trả output tối thiểu cho role được phép. |
| JSON cấu hình do người dùng chọn/upload | Nhạy cảm | Ưu tiên local-first; nếu phải xử lý trên server, thông báo rõ, chỉ xử lý trong request, không lưu hoặc log payload. |
| Debug package/log | Rất nhạy cảm | Không gửi ra ngoài/AI; giới hạn file, scan archive an toàn và xóa theo retention đã duyệt. |
| IP/Multicast/network topology | Nội bộ hạn chế | Không đưa vào browser bundle, analytics, issue công khai hoặc log; chỉ trả cho capability được cấp. |
| DRM/credential/token | Bí mật | Không lưu trong template nếu có thể; secrets server-side, không bao giờ trả client hoặc log. |
| Dữ liệu người dùng | Theo chính sách tổ chức | Thu thập tối thiểu; retention, xóa và audit truy cập được định nghĩa trước triển khai. |

## 6. Kiểm tra bảo mật cần có trước/ sau triển khai

| ID | Kiểm tra | Điều kiện đạt |
|---|---|---|
| SEC-01 | Truy cập chưa đăng nhập tới mọi route và static asset | Bị chặn theo policy; không có trang hoặc file private được trả qua alias/domain khác. |
| SEC-02 | Truy cập trực tiếp template/index sau khi chuyển khỏi `public/` | Không xác thực bị từ chối; authorized read chỉ theo catalog allowlist. |
| SEC-03 | Gọi trực tiếp từng Server Action/API khi chưa đăng nhập và bằng từng role | Mỗi action tự kiểm tra session/capability; không dựa vào việc nút bị ẩn. |
| SEC-04 | Host/protocol không tin cậy và template ID ngoài catalog | Không tạo outbound request tới origin khác; reject trước khi đọc file. Thực hiện trong môi trường test cô lập, không dò mạng thật. |
| SEC-05 | Session hết hạn, cookie thiếu/sai, sign-out và thay đổi role | Server từ chối ngay tại request boundary; quyền cũ không được giữ qua cache/session. |
| SEC-06 | File rỗng, JSON sai, shape không hỗ trợ, file vượt giới hạn và lồng sâu | Từ chối rõ ràng, không treo, không log payload, không tạo file thành công giả. |
| SEC-07 | Bundle, HTML/RSC, Server Action response, error, cache và logs | Không chứa template đầy đủ, credential, IP/topology hoặc upload vượt mức cần thiết. |
| SEC-08 | Configurator/GMs sau thay đổi auth/storage | Golden Master không đổi 40/40; regression 5/5; catalog 18/18; giữ nguyên route và JSON Template V13. |
| SEC-09 | Vercel preview, production domain, deployment aliases và static/CDN paths | Mọi host thuộc scope bảo vệ đều được kiểm tra; không chỉ kiểm tra HTTP 200 của homepage. |
| SEC-10 | Dependency audit sau remediation | `npm audit`/SBOM được review, remaining findings có owner/exception và test compatibility. |
| SEC-11 | Chạy local không có credential production | Dùng provider emulator/test account; không có auth bypass bật trong production build. |

## 7. Nguồn tham khảo

- [Next.js Authentication](https://nextjs.org/docs/app/guides/authentication)
- [Next.js Data Security](https://nextjs.org/docs/app/guides/data-security)
- [Next.js Output File Tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/output)
- [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
- [npm audit](https://docs.npmjs.com/cli/commands/npm-audit)
- [NPM/GitHub advisory links for Next.js](https://github.com/advisories/GHSA-h25m-26qc-wcjf), [cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [proxy-addr](https://github.com/advisories/GHSA-jqcg-44mw-7w3h)

Đây là đánh giá code/configuration trong repository. Không thay thế penetration test, Vercel/IAM review, xác nhận quyền spreadsheet hoặc phê duyệt data classification.
