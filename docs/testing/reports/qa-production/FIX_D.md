# Agent D — Assistant và DevOps · 29/12/2026

Hai nhánh độc lập từ [main 6c80f7c](https://github.com/dinhvien04/EventLink_AI/commit/6c80f7ccd96629b4ec627d1d9882f53d5b94500d). Mã AI tại [0bab9f3](https://github.com/dinhvien04/EventLink_AI/commit/0bab9f364eb7e057c0f7b05538794463daae5abf) trên `fix/qa-d-assistant`. Thay đổi Node tại [1ce7686](https://github.com/dinhvien04/EventLink_AI/commit/1ce76864e6333b073e098ab7a28976c2c9817e2e) trên `fix/qa-d-node24`. Không cần gộp từng nhánh trước để chạy CI của nhánh kia.

## A02 — HTTP 503

Agent A ghi nhận hai lời nhắc bị 503 trên production. Principal báo chưa thấy `EVENTLINK_AI_ENABLED` và `CLOUDFLARE_AI_API_TOKEN` trong danh sách tên biến. Mỗi biến thiếu đều đủ để từ chối tại modelConfig trước khi mở DB. Đây là nguyên nhân phù hợp với quan sát. Chưa xác nhận cấu hình thực tế, token, model hỗ trợ gọi công cụ hoặc kết nối Workers AI trên production.

Trên Next production build chạy loopback không có cấu hình AI, POST cả hai gợi ý tiếng Việt trả 503 SERVICE_UNAVAILABLE, no-store, không Set-Cookie. Hai bản ghi nội bộ có stage config và tên trường thiếu, không chứa câu hỏi. Mock xác nhận số lần mở DB bằng 0. Không tự bật AI hay trả lời bằng nội dung do model tự viết.

- `src/server/ai/workers-ai.ts` kiểm tra bốn biến, giữ endpoint [Workers AI Chat Completions](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/), giới hạn 64 KiB và thời hạn 9 giây dùng chung khi chờ header và đọc body. Trước đây timeout nội bộ có thể bị gộp thành 503/502.
- `src/server/ai/controller.ts` phân biệt request, config, database, session, quota, provider và tool bằng nhãn cố định. Chỉ ghi trạng thái, tên biến cấu hình hoặc mã HTTP upstream. Không ghi body, prompt, URL DB hay giá trị biến. Hạn tổng 24 giây. HTTP 429 cho quota hoặc rate limit, 504 cho timeout suy luận, 502 cho phản hồi sai, 503 cho provider từ chối hoặc mất kết nối. Giữ kết quả đã kiểm chứng nếu lượt model tiếp theo thất bại.
- `scripts/check-assistant-config.mjs` chỉ kiểm tra hình thức. Chạy trong môi trường server đã được cấp biến bằng `node --experimental-strip-types scripts/check-assistant-config.mjs`. Không truyền khóa qua dòng lệnh. Môi trường rỗng trả mã 1 và bốn tên thiếu. Mock hợp lệ trả mã 0 với hai danh sách rỗng. Cờ 0 vẫn giữ tính năng tắt và không đạt kiểm tra sẵn sàng.

## B2 và B5 — Bộ lọc và lỗi nguồn

`src/server/ai/constraints.ts` và `src/server/ai/assistant.ts` áp điều kiện người dùng trước khi gọi tool và lọc lại trước khi lập thẻ, dẫn chứng, ID lưu và tóm tắt cho model. Dùng lại quy tắc so khớp của dịch vụ sự kiện. Ngày xét theo giờ Việt Nam, tính cả hai đầu. Catalog concert chỉ nhận keyword, city, from, to. Giá và danh mục vẫn được kiểm tra ở đầu ra. Giá phải có bằng chứng từ đơn vị tổ chức hoặc bên bán được ủy quyền. Miễn phí đòi hỏi cả hai mức giá bằng 0. Loại hạng vé không phù hợp trên thẻ có nhiều hạng.

Hai lời nhắc nhanh VI/EN hiện gửi văn bản. Server nhận diện đúng mẫu, tự tính tuần sau từ thứ Hai đến Chủ nhật và giới hạn một tìm kiếm. Với tổng ngân sách, chỉ lọc được phần vé và nhắc cần chi phí đi lại. Bản VI dùng trần 100.000 đồng, bản EN dùng dưới 100.000 theo nguyên văn UI. Nếu đổi mẫu lời nhắc, cập nhật test hoặc chuyển UI sang gửi constraints. Với câu tự do, bảo đảm cưỡng chế áp dụng cho bộ lọc có cấu trúc. Không bảo đảm model trích xuất được mọi điều kiện từ văn bản.

CATALOG_PROVIDER_UNAVAILABLE được thông báo riêng ngay cả khi có một phần kết quả. Không dùng sự cố nguồn để kết luận không có sự kiện.

## Bằng chứng kiểm thử

12 ca hồi quy mới ban đầu đều đỏ trên main. Sau sửa, `tests/ai/qa-assistant.test.ts` có 19 ca mới. Bộ AI gồm 26 ca đạt. Fixture SQLite chạy gateway thật và công cụ catalog với model cố tình đổi thành phố, giá và category. Cả hai chỉ trả mục có giá 0, một ID, không gọi provider ngoài. Mock kiểm tra thêm giá 50.000, giá thiếu, ngoại tệ, vé nhiều mức, ranh giới UTC+7, lỗi nguồn, dữ liệu sai, quota, timeout và 2 gợi ý ở 2 ngôn ngữ.

| Nhánh | Lint, typecheck, production build | Test Node đạt / lỗi / bỏ qua | Playwright |
| --- | --- | --- | --- |
| AI | Đạt | 253 / 0 / 12 | 57 / 57 |
| Node 24 riêng, chưa gồm test AI mới | Đạt | 234 / 0 / 12 | 57 / 57 |

Lệnh chạy với Node 24.24.0, không cấp khóa thật, AI và watch cron tắt. Chromium 158 dùng qua PLAYWRIGHT_CHROMIUM_EXECUTABLE. 12 ca cần Neon cô lập thuộc phạm vi Agent C. CI GitHub và Preview theo dõi riêng theo SHA tại từng PR.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts
node --experimental-strip-types --test tests/{ai,workspace,events,search,ui}/*.test.ts
npm run build
npm run test:e2e
```

## Node 24 và bàn giao Principal

PR Node riêng chỉ đổi `package.json` và `package-lock.json`. CI đã chọn 24. Trần mở cũ khiến Vercel chọn 26.x. engines.node nay là 24.x và prebuild in phiên bản Node. [Preview Node](https://eventlink-pmydec3gy-dinhvien04s-projects.vercel.app) READY, deployment `dpl_55Ns6EEhcmcRBZ3fQL5eLXR5qyYH` cùng SHA 1ce7686 ghi `node --version` → `v24.24.0`. Đây là bằng chứng phiên bản lúc build. Preview riêng của AI vẫn kế thừa engines cũ đến khi tích hợp.

Principal kiểm tra cấu hình đúng scope, model hỗ trợ tool calling, quyền token và DB giới hạn quyền trên Preview cô lập. Gửi hai lời nhắc, đối chiếu stage đã lọc nếu lỗi, kiểm tra giá, nơi, ngày và ID của thẻ trước khi quyết định phát hành. Không đổi production, không chạy cron, không ghi Neon production và không nâng gói.

Bảo trì còn lại từ QA D gồm ghim GitHub Actions theo SHA, lên lịch nâng ESLint 9, xác minh kiểm tra phụ thuộc và secrets, giới hạn đa instance, SEO, cache trên CDN và p75 thực địa với công cụ hiện có.
