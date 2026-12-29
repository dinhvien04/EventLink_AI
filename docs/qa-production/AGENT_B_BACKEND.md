# Backend QA · EventLink AI · 29/12/2026

**Đề xuất chặn phát hành cho đến khi kiểm tra lại B1 và B2.** Search có thể bỏ sót sự kiện đã lưu và AI có thể trả kết quả trái bộ lọc bắt buộc. Đã tái hiện bằng fixture, chưa xác nhận tần suất trên production.

- Mốc kiểm tra [main 6c80f7c](https://github.com/dinhvien04/EventLink_AI/commit/6c80f7ccd96629b4ec627d1d9882f53d5b94500d), nhánh `qa/agent-b-backend`. Chỉ thay đổi báo cáo.
- Node 24.24.0, Next.js 16.5.3, local production build. Dùng môi trường sạch, không có khóa hay kết nối DB ngoài. HTTP thật tới loopback, SQLite tạm cho luồng có dữ liệu, provider và Workers AI giả lập. Không gọi API tìm kiếm thật, không thay đổi Neon, không kích hoạt lịch chạy.
- Giới hạn kiểm chứng gồm dữ liệu thực tế, chất lượng suy luận của model thật, SQL PostgreSQL, tranh chấp đa tiến trình, hạ tầng và quota đang dùng trên production. Không dùng kết quả dưới đây để kết luận production tìm được concert hay còn vé.

## Kết quả thực thi

| Kiểm tra | Kết quả |
|---|---|
| Node, đủ 5 nhóm như CI | 246 ca, 234 đạt, 0 lỗi, 12 bỏ qua do cần Neon cô lập |
| Lint, typecheck, production build | Cả ba exit 0 |
| Playwright `api-boundaries.spec.ts` | 5/5 đạt, gọi handler Next thật |
| HTTP bổ sung | 17 đường dẫn, 26 cặp method và đường dẫn, 46 request. 46/46 đúng envelope và header. Một mã HTTP khác kỳ vọng ở B6 |
| SQLite và model giả lập | Lặp 3 lần với DB mới, cùng kết quả B1–B5. Chạy thêm một lượt đối chứng B2 |

## Phát hiện theo mức ưu tiên

### B1 · P1 · Trang đầu rỗng làm mất cơ hội tìm trong catalog

1. Dùng 13 concert synthetic cùng giờ, cùng thành phố Huế, ID tăng dần. 12 mục đầu từng có bằng chứng chính thức nhưng host không còn trong trust policy. Mục 13 dùng host được duyệt. Bật catalog-first, Tavily mock trả danh sách rỗng.
2. Với `{"keyword":"concerts","city":"Huế","locale":"vi"}`, gọi thẳng `queryCatalog` được 0 mục và có `nextCursor`. Truy vấn tiếp theo bằng cursor trả đúng 1 mục có quyền hiện hành.
3. Cùng input qua controller POST search trả HTTP 200, `searchSource=live`, 0 mục, mất cursor, 1 lần gọi Tavily. Không cần cạn quota để tái hiện.

[SQL và lọc sau phân trang](../../src/server/db/catalog-search.ts#L85-L105) cắt trang trước khi lọc quyền. [Gateway](../../src/server/db/event-gateway.ts#L85-L98) chỉ dừng khi trang đầu có kết quả. Đề nghị đọc tiếp có giới hạn theo số trang và deadline, giữ cursor nếu chưa duyệt hết. Ca hồi quy phải tìm được mục 13, không gọi provider và tuyệt đối không khôi phục 12 nguồn mất quyền.

### B2 · P1 · AI có thể bỏ ràng buộc miễn phí

Dữ liệu thử ở Hà Nội gồm hai concert cùng tên gốc, giá 0 và 50.000 VND. Gọi `runAssistant` bằng “Tìm đêm nhạc miễn phí Hà Nội” và “Find free concerts in Hanoi”, cùng `constraints={city:"Hà Nội",freeOnly:true}`. Model mock gọi `search_events` với `keyword:"concerts",city:"Hanoi"` và locale tương ứng nhưng bỏ `freeOnly`. Tool thật đi qua gateway SQLite.

| Trường hợp | Kết quả VI và EN |
|---|---|
| Model bỏ bộ lọc | 2 thẻ, giá [0, 50000], 2 persistedEventIds |
| Đối chứng thêm freeOnly=true vào tool | 1 thẻ, giá [0], 1 persistedEventId |

[guardedArgs](../../src/server/ai/assistant.ts#L42-L45) chuyển nguyên đối số tìm kiếm. [Vòng gọi tool](../../src/server/ai/assistant.ts#L140-L165) đưa constraints vào prompt nhưng không bắt buộc ở tool. Đề nghị áp dụng ràng buộc có cấu trúc trước truy vấn và từ chối đối số xung đột. Kiểm tra cả city, date, budget và categories. Khi công cụ trả đúng dữ liệu, phản hồi hai ngôn ngữ giữ ID, số lượng và cảnh báo chưa đảm bảo còn chỗ. Bản tóm tắt sự kiện gửi lại model chỉ có id, title và offers (id, status), thiếu giờ, nơi diễn và giá. Chưa đánh giá được khả năng trả lời câu hỏi tiếp nối về các trường này bằng model thật.

### B3 · P2 · Cụm tìm kiếm Việt và Anh có độ bao phủ khác nhau

Hai mục synthetic có tiêu đề `SYNTHETIC Ánh Dương 1/2` tại Hà Nội, một mục cùng tên ở Đà Nẵng. Thành phố được truyền riêng. Kết quả qua POST search với provider mock rỗng như sau.

| Keyword | City | Số mục | Nguồn | Lượt provider mỗi truy vấn |
|---|---|---:|---|---:|
| concerts | Hanoi | 2 | catalog | 0 |
| đêm nhạc | Hà Nội | 2 | catalog | 0 |
| hoa nhac | Ha Noi | 2 | catalog | 0 |
| Ánh Dương | Hà Nội | 2 | catalog | 0 |
| concerts anh duong | Hanoi | 2 | catalog | 0 |
| đêm nhạc Ánh Dương | Hà Nội | 0 | live | 1 |
| concerts in Hanoi | Hanoi | 0 | live | 1 |

[Chuẩn hóa từ khóa](../../src/server/db/catalog-search.ts#L65-L77) nhận cụm tiếng Việt đứng riêng và tiền tố concert(s) tiếng Anh. Truy vấn ghép còn buộc khớp các từ dư như “đêm nhạc” hoặc “in”. Nên xử lý tiền tố song ngữ và cụm địa danh trùng bộ lọc, giữ nguyên tên riêng. Trường hợp đơn giản `concerts` + `Hanoi` đạt trên fixture, chưa chứng minh được nguyên nhân của một kết quả trống trên dữ liệu thật.

### B4 · P2 · Bốn truy vấn trùng đồng thời tiêu tốn bốn lượt

Cùng một EventService, cache trống, 4 lần `searchEvents` giống hệt qua Promise.allSettled. Tavily mock chờ 25 ms rồi trả []. Cả 4 hoàn tất, 4 lần gọi, bộ đếm tháng tăng 4. Lần thứ 5 sau khi cache nóng tăng 0. [Search service](../../src/server/search/service.ts#L51-L90) đọc cache trước khi reserve và chỉ ghi sau khi có kết quả. Nên gộp request đang chờ theo cùng khóa và phạm vi quota, dọn sau lỗi và xử lý huỷ riêng từng người gọi. Trần 3.000 vẫn được bảo toàn trong test cạnh tranh ở phần dưới.

### B5 · P2 · Timeout hiển thị giống không có kết quả

Catalog miss và Tavily mock ném TIMEOUT. Gateway trả 200 với `CATALOG_EMPTY` và `CATALOG_PROVIDER_UNAVAILABLE`, không gọi Exa. Đưa phản hồi này qua AI thu được “Chưa tìm thấy sự kiện phù hợp từ nguồn truy cập được.” Mảng warnings vẫn giữ cả hai mã. [AI report](../../src/server/ai/assistant.ts#L93-L95) chỉ nhận diện SEARCH_UNAVAILABLE và NO_SEARCH_PROVIDER_CONFIGURED. Nên thông báo rõ nguồn tìm kiếm ngoài tạm thời không khả dụng và không kết luận về số sự kiện.

### B6 · P3 · Mã lỗi cursor phụ thuộc trạng thái DB

Bật catalog-first, không cấu hình DB, GET `/api/catalog/events?cursor=invalid` trả 503 SERVICE_UNAVAILABLE. Cùng cursor qua SQLite tạo InputError. Các lỗi limit, city lặp, freeOnly sai, tham số lạ và ngày không tồn tại trả 400 ngay. [Route](../../src/app/api/catalog/events/route.ts#L8-L10) khởi tạo DB trước khi [giải mã cursor](../../src/server/db/catalog-search.ts#L23-L31). Đề nghị xác thực cursor cùng các query param trước DB nếu muốn mã 400 ổn định. Đây là khác biệt thứ tự xử lý lỗi khi thiếu cấu hình.

## Ma trận HTTP local

Đặt `EVENTLINK_CATALOG_DB_FIRST_ENABLED=1` cho 46 request bổ sung. Kiểm tra JSON theo [contract](../API_CONTRACT.md), không có stack cấp gốc, không lẫn data trong lỗi, Cache-Control có no-store và X-Content-Type-Options là nosniff. Tổng cộng 2 phản hồi 200, 16 phản hồi 400, 5 phản hồi 403 và 23 phản hồi 503. Bảng ghi kết quả đầu tiên cho từng method, với ID sự kiện đúng định dạng, không cookie và body {} cho POST/PATCH. Các 503 thể hiện thiếu dịch vụ trong môi trường thử. Ma trận không xác nhận mọi đường thành công với DB thật.

| Đường dẫn dưới /api | Method và mã quan sát |
|---|---|
| assistant | POST 400 |
| catalog/events | GET 503 |
| catalog/events/[id]/history | GET 503 |
| concerts | GET 503 |
| concerts/[id]/history | GET 503 |
| concerts/cron | GET 503 |
| events/[id] | GET 503 |
| events/cron | GET 503 |
| events/search | POST 503 |
| events/verify | POST 400 |
| impact | GET, POST, PATCH, DELETE 503 |
| impact/workspace | DELETE 400 |
| notifications | GET 200, PATCH và POST 400 |
| planner | POST 400 |
| watchlist | GET, POST, PATCH, DELETE 503 |
| watchlist/cron | GET 503 |
| watchlist/notifications | GET, PATCH 503 |

20 request bổ sung gồm JSON hỏng trên search, verify và assistant (3), POST chéo nguồn (5), tham số catalog lỗi (7), ID sai (1), body hợp lệ khi thiếu dịch vụ cho verify, search và assistant (3), planner nhập tay hợp lệ (1). Playwright còn kiểm tra kích thước body, từ chối cron, xóa workspace chéo nguồn, thông báo ẩn danh và phân biệt chi phí chưa biết với số 0.

## Kiểm tra chính sách và độ tin cậy

- **Bộ lọc và phân trang**. Fixture cố định tại T0 của tests/workspace/fixtures.ts. freeOnly hoặc maxBudget=49999 chỉ lấy mục giá 0. Education trả 0. Khoảng 30/12/2026 lấy hai mục Hà Nội, dateTo=29/12 lấy 0. Phân trang limit=1 với hai mục cùng giờ trả hai ID khác nhau theo thứ tự, persistedEventIds khớp dữ liệu, trạng thái vé UNKNOWN. Không dùng giá 0 làm bằng chứng còn vé.
- **Tavily trước Exa**. [Test ưu tiên](../../tests/workspace/search-credit-priority.test.ts) dùng mock với thứ tự đăng ký đảo ngược. Không chuyển Exa vì không có kết quả, lỗi tạm thời, thiếu key, lỗi xác thực, hết ngân sách ngày hoặc giới hạn đọc HTTP. Khi Tavily từ chối tín dụng rõ ràng thì dùng Exa, ghi nhớ trong tháng UTC và không giả lập số đã dùng. Cache hit không tăng lượt. Kiểm tra theo gateway có quota, tránh nhầm với chính sách fallback chung của adapter.
- **Tranh lượt cuối**. Khởi tạo Tavily 999/1000, Exa 1999/2000, tổng 2998/3000. Bốn gateway cạnh tranh trên SQLite chỉ thực hiện thêm một lần mỗi provider, kết thúc ở 3000. Sang tháng quay về Tavily. [Test chia ngân sách](../../tests/workspace/nationwide-discovery.test.ts) kiểm tra giới hạn tháng 600 tự động và 2400 tương tác, cùng trần 120/ngày. Đây là số đếm trong DB thử.
- **Retry và timeout**. [Job tự động](../../tests/workspace/auto-discovery-job.test.ts) xử lý tám tác vụ, bảy hoàn thành và một chờ thử lại, không tạo trùng khi chạy lại. Bộ test giám sát kiểm tra giải phóng lease, backoff và không lưu thành công khi timeout. Deadline xác minh không chứng nhận tồn kho từ phản hồi muộn. [AI](../../tests/ai/assistant.test.ts) dừng khi hủy, không gọi model tiếp, ngăn tool riêng tư và không đưa sự kiện model tự tạo vào kết quả.

## Chạy lại

Tại commit đã nêu, dùng Node 24, dependencies theo lockfile, môi trường sạch không nạp .env, khóa provider, URL DB hay cấu hình Neon test. Các lệnh sau chạy bộ test có sẵn. Các phép thử bổ sung B1–B6 là kiểm tra thủ công bằng script tạm, không nằm trong số 246.

```sh
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run lint
npm run typecheck
NEXT_TELEMETRY_DISABLED=1 npm run build
CI=1 node_modules/.bin/playwright test api-boundaries.spec.ts
```

Để dựng lại B1–B5, dùng SqliteWorkspace mới và eventFixture từ tests/workspace. Gắn URL riêng theo ID cho event, offer và evidence, thêm claim event_identity cùng URL. Dùng clock cố định T0, cấu hình trust chỉ gồm workspace.fixture.example.org. Khi cần nguồn hết quyền, thay bằng revoked.fixture.example.org. Ghi bằng persistCatalogEvent, dùng cùng DB cho createWorkspaceEventGateway và createEventControllers với catalogFirst=true. Tiêm providers giả, chặn reader mạng. Với B2 và B5, model giả trả một lệnh search_events ở lượt đầu và không gọi tool ở lượt hai. B6 dùng bản build local với catalog bật, không gắn DB.

Sau khi sửa, ưu tiên biến B1 và B2 thành regression test bắt buộc. Kiểm tra lại trên Neon cách ly khi có cấu hình phù hợp trước khi xác nhận hành vi PostgreSQL.
