# Bàn giao Agent B · Chẩn đoán lỗi công cụ AI

[PR #87](https://github.com/dinhvien04/EventLink_AI/pull/87) xuất phát từ `9fc5a7d2bd6c7da71bb41d5181f6813859caa93a`. Phạm vi là backend. Không sửa các file Agent A phụ trách, migration, secrets hoặc lịch chạy.

## Kết luận từ mã nguồn và fixture

1. Controller cũ gán 503 cho mọi lỗi ngoài WorkspaceError. JSON.parse ném SyntaxError, bộ kiểm tra dữ liệu sự kiện ném InputError, tầng truy xuất ném RetrievalError. Cả ba đều có thể tạo cùng log cũ. Các lỗi phát sinh trước execute cũng cần đối chiếu với toolTrace. Tên thực của ba lần lỗi cũ chưa thể khôi phục.
2. Lời chào trước đây có thể đi vào vòng lập kế hoạch và gọi công cụ. Lời chào độc lập khớp chính xác ở lượt đầu hiện trả về nội dung hướng dẫn sau kiểm tra origin và payload, không mở phiên hoặc gọi model.
3. Truy vấn có hậu tố giá trước đây không khớp mẫu concert theo thành phố. Với “Tìm concert ở Hà Nội dưới 500k”, controller hiện giữ Hà Nội, concert và trần 499.999 VND. “Tối đa 500k” cho phép đúng 500.000 VND. Lượt này vẫn kiểm tra cấu hình AI và phiên nhưng không tiêu lượt suy luận. Truy vấn có nghệ sĩ, yêu cầu phức tạp hoặc lịch sử vẫn do planner xử lý.
4. Lỗi đọc catalog từng thoát trước nhánh dự phòng. Gateway nay tiếp tục khi lỗi đọc cho phép, bắt buộc còn cấp được quota. Kết quả rỗng hoặc lỗi ở search_concert_catalog có thể chuyển sang search_events với cùng ràng buộc. Công cụ catalog gốc vẫn chỉ đọc. Không dùng lỗi quota, validation hoặc hủy yêu cầu làm lý do cấp quyền mới.
5. Với 10 hit và 20 lượt đọc giả lập bị từ chối hoặc không khả dụng, tái hiện được extracted=0, matched=0, events=0, leads=0. robots.txt và chuyển hướng cũng có thể tiêu lượt đọc. Một hit không chứng minh đã lấy được HTML. Khi giới hạn giá, liên kết chưa kiểm chứng không đủ điều kiện hiển thị.
6. Parser cũ bỏ qua MIME JSON-LD có tham số charset UTF-8 và có thể nhận nhầm data-type. Parser mới nhận đúng thuộc tính type và chuẩn hóa mã tiền tệ về chữ hoa. Không suy ra VND khi thiếu currency. Không dùng thông tin listing để xác nhận mức giá hay tồn vé.

## Luồng và giới hạn

- [Controller](../../src/server/ai/controller.ts) → [runtime](../../src/server/ai/reliability/runtime.ts) → [integration](../../src/server/db/integration.ts) → [gateway](../../src/server/db/event-gateway.ts) → [dịch vụ sự kiện](../../src/server/events/service.ts). Luồng hướng dẫn và luồng hội thoại phía client có thể trả lời trước khi vào tool.
- Catalog theo cờ cấu hình, cache hit tìm kiếm 5 phút và tài liệu discovery 30 giây, sau đó mới gọi nhà cung cấp khi cần. Cache trang không dùng để xác nhận vé. Kết quả cùng truy vấn trong một request được dùng lại kể cả khi lỗi. Request song song có thể dùng chung lượt truy xuất. Hủy một waiter không hủy công việc đang phục vụ waiter khác.
- [Quota dùng chung](PROVIDER_QUOTA.md) vẫn giới hạn Tavily trước Exa. Không đổi provider vì lỗi mạng, 429 tạm thời, thiếu khóa, trần ngày hoặc ít kết quả. Mỗi lượt assistant có tối đa hai vòng model, bốn lần gọi tool do planner chọn. Runtime tích hợp giới hạn tám thao tác kể cả dự phòng. Deadline controller là 24 giây.
- Loại sự kiện hết hạn, giữ đúng giờ Việt Nam, lọc từng hạng vé cùng bằng chứng. Lỗi một hàng không xóa kết quả hợp lệ khác. Không tạo ID đã lưu nếu ghi thất bại. Không tự xác nhận tồn vé từ snapshot.

## Đọc log

Ví dụ minh họa hình dạng metadata, không phải log production mới.

```json
{"stage":"tool","tool":"search_concert_catalog","status":503,"errorCode":"CATALOG_UNAVAILABLE","durationMs":120,"fallbackUsed":true}
```

`assistant_failure` ghi thất bại từng thao tác. `assistant_tool_result` ghi kết quả rỗng hợp lệ. Status là mã phân loại của thao tác. HTTP ngoài cùng có thể là 200 nếu còn kết quả hoặc lời giải thích hữu ích. fallbackUsed cho biết đã chuyển sang nhánh dự phòng, không đảm bảo có kết quả. Tên lạ được thay bằng unknown_tool. Lỗi trước khi vào runtime có thể có durationMs bằng 0.

| errorCode | Kiểm tra tiếp |
|---|---|
| INVALID_ARGUMENTS | Schema, tham số thiếu, JSON hoặc dữ liệu sai kiểu |
| TOOL_NOT_ALLOWED | Tên ngoài danh sách, thao tác bị chặn hoặc không được phép |
| TOOL_UNAVAILABLE | Lỗi chạy hoặc chuyển đổi dữ liệu chưa phân loại |
| DATABASE_UNAVAILABLE | Khởi tạo, session hoặc truy cập bộ đếm quota |
| CATALOG_UNAVAILABLE | Truy vấn catalog và nhánh fallback |
| PROVIDER_UNAVAILABLE | Cấu hình, phản hồi lỗi hoặc sai định dạng |
| RATE_LIMITED | Ngân sách, trần gọi hoặc upstream 429 |
| TIMEOUT | Deadline hoặc AbortSignal |
| EMPTY_RESULT | Catalog rỗng hoặc provider không trả hit |
| NO_VERIFIABLE_EVENT_FOUND | Có thể có đầu mối nhưng chưa đủ bằng chứng phù hợp |

Ở `event_discovery`, đối chiếu hits với checks.pages rồi kiểm tra emptyPages, malformed, invalidDate, listings, hidden và priceRejected. Các bộ đếm có thể giao nhau. pages gồm cả tài liệu cache. hidden bao gồm lịch đã ẩn. priceRejected chỉ đếm hàng qua bộ lọc khác trước khi xét giá. Không ghi câu hỏi, đối số tool, header, URL, token, nội dung trang hoặc ngoại lệ thô.

## Biến môi trường Principal cần đối chiếu

- `EVENTLINK_AI_ENABLED`, `EVENTLINK_AI_MODEL`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_API_TOKEN`
- `WORKSPACE_DB_PROVIDER`, `WORKSPACE_RUNTIME_DATABASE_URL`, `DATABASE_URL`
- `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_D1_API_TOKEN`, `CLOUDFLARE_API_TOKEN`
- `EVENTLINK_CATALOG_DB_FIRST_ENABLED`, `EVENTLINK_MANUAL_CATALOG_URLS`
- `EVENTLINK_OFFICIAL_ORGANIZER_HOSTS`, `EVENTLINK_AUTHORIZED_SELLER_HOSTS`
- `TAVILY_API_KEY`, `EXA_API_KEY`, `EVENTLINK_REQUESTS_PER_MINUTE`, `EVENTLINK_PROVIDER_CALLS_PER_DAY`, `EVENTLINK_PROVIDER_CALLS_PER_MONTH`

## Smoke test production dành cho Principal

1. Gửi “Chào bạn, bạn có thể giúp gì cho mình?” với lịch sử rỗng. Kiểm tra lời chào, toolTrace rỗng, không mở phiên mới.
2. Gửi “Tìm concert ở Hà Nội dưới 500k”. Kiểm tra từng vé có bằng chứng và không vượt 499.999 VND, hoặc có lời giải thích khi không có kết quả. So sánh với “tối đa 500k” và “miễn phí”.
3. Thử một lịch có sẵn và còn hiệu lực. Xác nhận catalog trả trước web, không phát sinh lượt provider khi đã khớp. Kiểm tra lịch qua đêm và sự kiện đã kết thúc.
4. Dùng một truy vấn chưa có lịch, xem stage, tool, errorCode và counters. Nếu nguồn từ chối, tôn trọng chính sách. Không cố tạo 429, làm cạn quota, tắt dịch vụ hoặc thay secrets trên production.
5. Thử một lượt hỏi tiếp và một yêu cầu bị hủy. Kiểm tra không lặp truy vấn cùng tham số, không mất thẻ còn hợp lệ và không tiết lộ dữ liệu phiên trong log.

Chưa xác minh được cấu hình, quyền của role, độ phủ catalog, số dư provider, nội dung từng trang hoặc trạng thái dịch vụ production. Các fixture chứng minh khả năng xảy ra lỗi, không xác định nguyên nhân duy nhất của sự cố cũ.

## Kiểm thử

- [Tool reliability](../../tests/ai/tool-reliability.test.ts) và [search fallback](../../tests/ai/search-fallback.test.ts) thêm 68 ca kiểm thử, gồm hai câu production, các trường hợp lỗi và kiểm tra rò rỉ thông tin. Dùng SQLite biệt lập, model mô phỏng, provider và trang nguồn bằng fixture.
- Bộ Node chạy theo workflow của repo có 661 ca, đạt 649, lỗi 0, bỏ qua 12 ca Neon cần database riêng. Đã chạy lại sau khi bổ sung xử lý hàng sai định dạng và thông báo khi mọi công cụ đều thất bại.
- [GitHub Actions trên fb86f1e](https://github.com/dinhvien04/EventLink_AI/actions/runs/53124814648) đạt docs:check, cài đặt, lint, typecheck, build, Node và 127/127 Playwright Chromium. [Checks của PR](https://github.com/dinhvien04/EventLink_AI/pull/87/checks) theo dõi kết quả theo commit mới nhất.

```sh
npm ci --no-audit --no-fund
npm run docs:check
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
```
