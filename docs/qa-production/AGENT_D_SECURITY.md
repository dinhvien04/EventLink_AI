# Agent D — Security & DevOps QA

Ngày 29/12/2026 · [main tại 6c80f7ccd96629b4ec627d1d9882f53d5b94500d](https://github.com/dinhvien04/EventLink_AI/commit/6c80f7ccd96629b4ec627d1d9882f53d5b94500d) · Nhánh `qa/agent-d-security`

**Kết luận cho Principal Tech Lead** — Các kiểm tra build và hồi quy ngoại tuyến đều đạt trong phạm vi đã chạy. Chưa đủ bằng chứng để xác nhận quyền runtime, tính nguyên tử khi nhiều tiến trình cùng ghi Neon hay Core Web Vitals của người dùng thực. Giữ nguyên production.

## Việc cần xử lý theo thứ tự ưu tiên

| Ưu tiên | Chủ trì | Việc cần làm và tiêu chí xác nhận |
| --- | --- | --- |
| Trước khi kích hoạt ghi dữ liệu | Database + QA | Chạy 12 bài đang bỏ qua trên Neon dùng một lần với tài khoản runtime giới hạn. Ghi lại kết quả migration, quyền theo cột, phân tách chủ sở hữu, tranh chấp lượt cuối, khôi phục hàng đợi và xóa dữ liệu. Bài kiểm thử phải xác nhận đúng nhánh cô lập. |
| Trước lần phát hành kế tiếp | DevOps | CI dùng Node 24. Vercel cảnh báo chọn 26.x dù Project Settings đặt 24.x do `engines.node >=22.16.0`. Chọn cùng một major được hỗ trợ cho package, CI và Preview. Kiểm tra lại log build cùng SHA và chạy Playwright trên bản đó. |
| Trước khi tăng lưu lượng | Backend + DevOps | Đối chiếu giới hạn tại edge với lưu lượng nhiều instance và quota dùng chung ở Neon. Kiểm tra cảnh báo chi phí trên bảng điều khiển hiện có. Giới hạn trong một process không chứng minh được giới hạn toàn hệ thống. |
| Kỳ bảo trì kế tiếp | DevOps | Ghim checkout và setup-node bằng SHA đã duyệt, lên kế hoạch chuyển ESLint 9.39.5 vì npm cảnh báo hết hỗ trợ. Xác nhận trạng thái kiểm tra dependency và secret scanning của repository. |
| Kỳ cập nhật nội dung | Frontend | Tách metadata cho trang công khai, thống nhất ngôn ngữ, chọn URL chuẩn và quy định index cho trang cá nhân. Chỉ đưa các trang công khai phù hợp vào sitemap. |

## Phạm vi và bằng chứng

Đối chiếu 294 blob GitHub theo SHA, bao gồm cây mã nguồn, 17 route handler, tests, migration, ops, cấu hình và workflow. Rà theo luồng xử lý và cơ chế phòng vệ, không khẳng định đã chứng minh an toàn từng dòng. Chỉ chạy hồi quy có sẵn và đo trình duyệt cục bộ. Không thử khai thác, không tạo tải production, không đọc giá trị bí mật triển khai, không ghi database hay đổi cấu hình dịch vụ.

| Kiểm tra | Kết quả |
| --- | --- |
| Cài đặt sạch | Node 24.24.0, npm 11.21.3, `npm ci --ignore-scripts --no-audit --no-fund` thành công |
| Lint, typecheck, build | Cả ba trả mã 0. Next.js 16.5.3 Turbopack, tạo 10/10 trang tĩnh |
| Node unit và integration với fixture | 246 bài, **234 đạt, 0 lỗi, 12 bỏ qua**. Cả 12 đều yêu cầu Neon cô lập |
| Playwright | **57/57 đạt** trong 36,1 giây. Một worker, bản production build trên loopback. Do tải Chromium từ Playwright bị ngắt, dùng Chromium 158.0.8127.0 ngoài repo qua `PLAYWRIGHT_CHROMIUM_EXECUTABLE` |
| [EventLink CI #52490211466](https://github.com/dinhvien04/EventLink_AI/actions/runs/52490211466/job/162386177054) | Thành công trên main cùng SHA. Node 234 đạt, 12 bỏ qua. Chromium 57 đạt trong 24,4 giây |
| Vercel Production | `dpl_Gf3RL54WBcNa7DnwbDNWTZ535Pwj` ở trạng thái READY, cùng SHA. Build iad1 dùng 2 CPU, 8 GB RAM, khôi phục cache, hoàn tất trong 13 giây. 146,62 MB là cache build được tải lên, không phải dung lượng trang |

Các kết quả CI và deployment ở trên thuộc commit gốc. [Workflow](../../.github/workflows/eventlink-ci.yml) chạy khi push main, mở hoặc cập nhật PR vào main, hay chạy thủ công. Push riêng nhánh báo cáo không tự chạy workflow này. Quyền `contents: read`, checkout không lưu credential, hủy lượt cũ theo ref, giới hạn 15 phút, tắt AI và watch cron trong CI. Cài đặt CI dùng `--no-audit`. Không dùng trạng thái build thành công làm bằng chứng dịch vụ ngoài sẵn sàng.

## Đối chiếu cơ chế phòng vệ

| Hạng mục | Bằng chứng trong code và hồi quy đã qua | Giới hạn |
| --- | --- | --- |
| XSS và nội dung không tin cậy | [Kiểm thử giao diện concert](../../tests/ui/concert-experience.test.ts) loại URL không an toàn khi xuất lịch. Các bài UI kiểm tra đường dẫn và hợp đồng phản hồi. | Bằng chứng gián tiếp, chưa xác nhận riêng mọi ngữ cảnh render HTML/DOM. |
| SQL injection | [Neon adapter](../../src/server/db/neon.ts) tách tham số khỏi câu lệnh PostgreSQL. Bài parameter binding xác nhận giá trị riêng và từ chối placeholder sai. | Chưa chạy driver với role thật trong lần này. |
| SSRF | [Bộ kiểm thử URL và reader](../../tests/search/security.test.ts) xác nhận chính sách địa chỉ, giao thức, redirect, liên kết nguồn và robots. Collector giới hạn nguồn đã duyệt. | Fixture ngoại tuyến, chưa kiểm chứng chính sách egress hạ tầng. |
| Prompt injection | [Assistant](../../src/server/ai/assistant.ts) giới hạn tối đa 4 lượt công cụ, kiểm tra tên và tham số, gửi tóm tắt có cấu trúc. [Tests AI](../../tests/ai/assistant.test.ts) xác nhận mô hình không tự ghi dữ liệu, không gọi công cụ riêng tư và không tự thêm sự kiện. | Dùng mô hình giả lập, không gọi Workers AI thật. |
| CSRF và phân quyền | [Session](../../src/server/db/session.ts) kiểm tra Origin và Sec-Fetch-Site khi ghi. Cookie production dùng tiền tố `__Host-`, Secure, HttpOnly và SameSite=Lax. Bài HTTP xác nhận ghi cùng nguồn, tách cookie, consent, ownership và xóa dữ liệu. | Chưa đối chiếu header qua proxy production. |
| Rate limit | [LimitGate](../../src/server/search/limits.ts) mặc định 20 yêu cầu/phút mỗi process. [Quota chung](../../src/server/db/search-quota.ts) đặt trần theo ngày, tháng, provider và mục đích. Fixture kiểm tra quota, backoff, giới hạn đọc và dừng gọi khi hết ngân sách. | Chưa đo quota nhiều instance thực. Không gửi loạt request lên production. |

[SQL cấp quyền](../../ops/neon/runtime_role.sql) phân biệt quyền thao tác bảng và cập nhật cột, ví dụ chỉ cập nhật `expires_at` của session và `read_at` của notification trong các lệnh GRANT tương ứng. Đây là quyền dự kiến theo script. Cần kiểm chứng quyền thực nhận, kể cả quyền kế thừa, trên nhánh Neon cô lập.

### Bí mật và phụ thuộc

- Chỉ thấy `.env.example` trong nhóm tệp env được theo dõi. Git bỏ qua `.env*` trừ tệp mẫu. Trong 32 tên biến truy cập bằng cú pháp `env.NAME` có 9 tên chứa KEY, TOKEN, PASSWORD, SECRET hoặc DATABASE_URL. Không thấy 9 tên này hay tên `NEXT_PUBLIC_` cùng nhóm trong 20 tệp JS tĩnh của build cô lập. Các bài lỗi Cloudflare, provider 429 và phản hồi sai định dạng xác nhận thông báo được rút gọn.
- Kiểm tra trên chỉ so tên biến và hành vi lỗi. Giá trị có thể được nội tuyến khi build với cấu hình khác. Chưa xác nhận lịch sử Git, log hoàn chỉnh, giá trị thực hoặc trạng thái GitHub Secret Protection. Không ghi giá trị bí mật vào báo cáo.
- Lockfile v3 có 13 phụ thuộc trực tiếp và 418 mục ngoài root, trong đó 73 mục không mang cờ dev. Cả 418 có integrity và URL npm registry, không mục nào khai báo `hasInstallScript`. Đây là kiểm tra tính nhất quán khi cài đặt. Chưa có kết quả đối chiếu advisory/CVE trong lần chạy này.

## Khi dịch vụ ngoài gặp lỗi và ngân sách

- [Ưu tiên tìm kiếm](../../tests/workspace/search-credit-priority.test.ts) xác nhận Tavily đứng trước Exa. Luồng dùng quota chung không tự tiêu Exa chỉ vì Tavily trả rỗng hoặc lỗi tạm thời. Trần theo code là 120 lượt/ngày, 3.000/tháng UTC, Tavily 1.000 và Exa 2.000. Hai phần tự động 600 và tương tác 2.400 cùng nằm trong tổng đó. Chưa xác nhận số dư tài khoản.
- Mỗi yêu cầu tìm kiếm có 25 giây, tối đa 3 lần gọi tìm kiếm, 12 lượt đọc thường hoặc 32 lượt đọc discovery. [Cache tìm kiếm](../../src/server/search/service.ts) giữ tối đa 128 mục trong 5 phút. Kiểm thử cho thấy lỗi nguồn không biến dữ liệu vé cũ thành xác nhận còn vé.
- Khi không cấu hình DB, GET cục bộ `/api/catalog/events?limit=1` trả 503 và `no-store`. Adapter Neon có hạn 12 giây và chỉ thử lại tối đa hai lần với lỗi giao dịch đã rollback `40001` hoặc `40P01`. Không tự ghi lại khi mất mạng mà chưa rõ kết quả commit.
- [Hàng đợi thông báo](../../tests/workspace/notification-infra.test.ts) có hồi quy về hết hạn lease, từ chối xác nhận cũ, giới hạn lần thử và backoff. Test consent, thu hồi quyền và phát lại đã qua ở mức fixture. Khôi phục sau gián đoạn tiến trình trên Neon thật vẫn thuộc nhóm bỏ qua.
- API tổng hợp Vercel trả HTTP 402 cho Speed Insights Plus và Observability Plus. Chưa có p75 thực địa, CPU, băng thông và chi phí thực tế. Không nâng gói. Không suy ra hệ thống chắc chắn nằm trong gói miễn phí.

## SEO, cache và trải nghiệm trang chủ

Kiểm tra HTML ban đầu bằng GET trên `next start`. Cả 8 trang trả 200 và có một H1. Không trang nào trong mẫu có canonical. [Layout](../../src/app/layout.tsx) đặt ngôn ngữ vi nhưng mô tả mặc định bằng tiếng Anh.

| Đường dẫn | Metadata và cache quan sát cục bộ |
| --- | --- |
| `/`, `/assistant`, `/impact`, `/watchlist` | Cùng title EventLink AI, shell tĩnh `s-maxage=31536000` |
| `/planner` | Cùng title mặc định, `private, no-cache, no-store` |
| `/concerts`, `/concerts/calendar` | Title riêng, shell tĩnh cùng s-maxage |
| `/concerts/preview` | Title riêng, `noindex, nofollow`, shell tĩnh cùng s-maxage |
| `/robots.txt`, `/sitemap.xml` | 404 trên bản build này |

Cache của HTML tĩnh và phản hồi dữ liệu riêng là hai lớp khác nhau. Cần xác nhận header cuối tại CDN trên Preview. Không suy diễn thời gian lưu thực của CDN từ `next start`.

### Số đo phòng thử nghiệm

Chromium headless, web-vitals 6.2.3, ba browser context mới cho mỗi viewport, không giả lập CPU/mạng chậm, chặn kết nối ngoài loopback, mở trang chủ rồi bấm bộ lọc một lần. Báo cáo trung vị. Dung lượng là tổng transferSize từ Navigation Timing và Resource Timing, gồm tài nguyên tải trước trong thời gian quan sát.

| Viewport | LCP | INP | CLS | TTFB | Request | Tổng byte | Byte JS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 390 × 844 | 112 ms | 24 ms | 0 | 13,7 ms | 19 | 200.984 | 178.909 |
| 1366 × 768 | 100 ms | 24 ms | 0 | 8,8 ms | 30 | 224.387 | 194.280 |

Dùng các số trên làm mốc so sánh cùng điều kiện. Mẫu không có dữ liệu Neon thật, thiết bị di động vật lý hay mạng người dùng. [Core Web Vitals](https://web.dev/articles/vitals) đánh giá p75 thực địa theo nhóm thiết bị với LCP ≤ 2.500 ms, INP ≤ 200 ms, CLS ≤ 0,1. Chưa kết luận production đạt.

Trang preview có video di động 1.432.497 byte, desktop 2.694.073 byte và poster 20.020 byte. [Hero](../../src/components/cinematic-concert-hero.tsx) dùng preload none và hỗ trợ giảm chuyển động. Giữ phần video tách khỏi trang chủ để tránh tăng chi phí tải ban đầu.

## Chạy lại trên checkout sạch

Dùng môi trường cô lập không nạp cấu hình production. Lệnh test Node dưới đây bao phủ cả năm thư mục như workflow.

```bash
export NEXT_TELEMETRY_DISABLED=1 EVENTLINK_AI_ENABLED=0 WATCH_CRON_ENABLED=0
npm ci --ignore-scripts --no-audit --no-fund
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/{ai,workspace,events,search,ui}/*.test.ts
npm run build
# Cần Chromium của Playwright hoặc PLAYWRIGHT_CHROMIUM_EXECUTABLE trỏ đến Chromium cục bộ
npm run test:e2e
```

Tham chiếu vận hành [Node.js trên Vercel](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) và [GitHub Actions secure use](https://docs.github.com/en/actions/reference/security/secure-use). Báo cáo này không thay đổi runtime, cron, feature flags, quyền, migration hay mã ứng dụng.
