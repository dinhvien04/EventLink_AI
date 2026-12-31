# Agent C · Độ tin cậy của catalog V4

Ngày 30/12/2026 · Nhánh `fix/v4-catalog-reliability` từ [main f9e3580](https://github.com/dinhvien04/EventLink_AI/commit/f9e3580a385d9f0a074b787d6348f0e400d7e460).

## Hai lỗi 503 trên Preview

**Tái hiện được cả hai lỗi khi thiếu cấu hình DB.** [Preview của PR #59](https://github.com/dinhvien04/EventLink_AI/pull/59) chuyển sang đăng nhập Vercel. Chưa đọc được biến hoặc log riêng của deployment, nên chưa thể khẳng định nguyên nhân trên Preview. Hai mã lỗi công khai không đủ để phân biệt biến thiếu với lỗi quyền, schema hoặc kết nối.

| Điều kiện | GET /api/catalog/events?limit=12 | GET /api/concerts?limit=6 |
|---|---|---|
| Cờ catalog khác chuỗi `1` | 503 SERVICE_UNAVAILABLE trước khi mở DB | Không phụ thuộc cờ |
| Cờ bật, provider Neon thiếu URL | 503 SERVICE_UNAVAILABLE | 503 WORKSPACE_UNAVAILABLE |
| Cờ bật, URL runtime trống hoặc sai định dạng | 503 SERVICE_UNAVAILABLE | 503 WORKSPACE_UNAVAILABLE |
| Cờ bật, fixture 69 suất ở thời điểm kiểm thử | 200, 12 dòng trang đầu | 200, 6 dòng trang đầu |
| Cờ bật, cursor rỗng, kể cả khi thiếu DB | 400 BAD_REQUEST | 400 BAD_REQUEST |

V4 chỉ chuyển sang concert khi trang danh mục đầu không lọc trả 404/503. Hai đường dùng chung `getWorkspaceDb()`, nên chuyển API không khắc phục được mất DB. Thiếu dữ liệu trả 200 với danh sách rỗng. GET không cần khóa Tavily, Exa hay AI. Không trả fixture khi DB lỗi.

## Thao tác của người quản trị Preview

1. Kiểm tra đúng project, scope **Preview** và override theo nhánh. Đặt `EVENTLINK_CATALOG_DB_FIRST_ENABLED=1`, `WORKSPACE_DB_PROVIDER=neon`. Dùng `WORKSPACE_RUNTIME_DATABASE_URL` của role tối thiểu trên database thử nghiệm riêng. `DATABASE_URL` chỉ được đọc khi biến runtime **không tồn tại**. Xóa biến runtime rỗng nếu chủ đích sử dụng URL dự phòng của chính DB thử nghiệm. Không gắn URL production, credential chủ DB hay biến NEXT_PUBLIC.
2. Trên DB thử nghiệm sạch, kiểm tra [migrations Neon 0001–0008](../../../migrations/neon) và đối chiếu [quyền runtime](../../../ops/neon/runtime_role.sql). Hai API cần CONNECT, USAGE schema public, SELECT trên workspace_events, workspace_offers, workspace_evidence, workspace_concert_meta và workspace_concert_sources cùng EXECUTE trên public.workspace_catalog_fold(text) cho bộ lọc. Không cần quyền đọc ledger để duyệt. Không tự chạy lại script tạo role trên DB có sẵn.
3. Để trống theo nghĩa **không khai báo** `EVENTLINK_MANUAL_CATALOG_URLS` nếu dùng danh sách đã duyệt trong Git. `[]` thu hồi quyền hiển thị lịch thủ công. Không nới quyền nguồn để làm đầy trang. Không bật cron. Nếu cần dữ liệu đối chiếu, dùng fixture dưới đây trong bộ nhớ, không nhập vào deployment.
4. Sau khi thay đổi cấu hình, tạo lại **Preview** và gọi hai URL trong bảng bằng phiên có quyền. Tìm `catalog_unavailable` trong log máy chủ theo route và stage. `catalog_disabled` báo cờ tắt, `database_config` báo lỗi khởi tạo, `database_read` báo lỗi sau khởi tạo. Reason `database_schema` chỉ bảng, cột hoặc hàm thiếu, `database_permissions` chỉ quyền, `database_auth` chỉ xác thực, `database_cancelled` chỉ lệnh bị hủy. Với `database_operation`, kiểm tra endpoint, trạng thái Neon và kết nối trước khi kết luận. Không chia sẻ giá trị biến hay chuỗi kết nối. Log chỉ chứa nhãn cố định.

## Đối chiếu dữ liệu và hiệu năng

[Regression V4](../../../tests/workspace/v4-catalog.test.ts) dùng SQLite trong bộ nhớ, SQL migrations và adapter kiểm thử của dự án. Đồng hồ cố định **13:00 ICT ngày 30/12/2026** trước suất đầu tiên. Nguồn là bảy batch release trong Git, không đọc dữ liệu người dùng hay đếm trực tiếp trên production.

- Hai registry trùng 2 ID có cùng URL, còn 24 nguồn. Nhập và phát lại từng batch qua importer, kiểm tra 69 ID và 69 cặp nguồn/suất duy nhất. Đọc đủ 6 trang catalog (12 × 5 + 9) và 3 trang concert (6 × 3), đối chiếu thứ tự thời gian rồi ID. Bốn suất David Larible giữ bốn mốc giờ riêng.
- Tìm không dấu, TPHCM, Hà Nội, lọc concert Đà Nẵng. Quảng Ninh trả 9 lịch, Hạ Long trả 2. Mở rộng một chiều cho các địa danh có trong batch của Quảng Ninh, Điện Biên, Đắk Lắk và Lạng Sơn. Chưa có ánh xạ mọi địa danh toàn quốc. Neon cần hàm fold của 0007. Concert trên D1 giữ cách tìm cũ vì không có hàm tùy biến này.
- Hai API cùng lọc trước phân trang. Cần Thơ thiếu giờ kết thúc ẩn lúc 00:00 ICT ngày 01/01/2027. Đồng Nai qua giao thừa vẫn hiện đến sát 00:15 và ẩn đúng mốc đó. Đổi quyền sang [] và khôi phục cho kết quả mới ngay. Không lưu cache phản hồi hay trạng thái vé.
- Giữ index sẵn có, không migration. Sắp xếp concert theo starts_at ASC NULLS LAST rồi id phù hợp workspace_concert_events_start(category, starts_at, id). EXPLAIN QUERY PLAN trên SQLite dùng index này và không tạo bảng sắp xếp tạm. Neon 0007 có index ngày, thành phố chuẩn hóa, GIN văn bản và bằng chứng. Chưa đo EXPLAIN ANALYZE trên PostgreSQL. Tìm chuỗi con concert vẫn có thể quét trong nhóm concert.
- Gộp thời điểm đồng bộ và trang concert vào một batch, giảm 3 xuống 2 lượt truy cập DB cho trang có kết quả, gồm lượt nạp chi tiết. Gom giá và bằng chứng theo event_id một lần. Cache duy nhất một tập URL theo giá trị override. Dữ liệu nghệ sĩ lỗi định dạng bị ẩn an toàn.

| GET handler | p50 trước → sau (ms) | p95 trước → sau (ms) |
|---|---:|---:|
| catalog limit 12 | 5,90 → 3,11 | 11,05 → 5,28 |
| concerts limit 6 | 11,65 → 2,06 | 17,63 → 3,68 |

Một lần so sánh local Node 24.24.0 trên cùng fixture, 10 lần làm nóng rồi 100 lần gọi tuần tự mỗi route, tính đến khi đọc xong JSON. Số đo phụ thuộc tải máy, không bao gồm mạng, Neon, Vercel hay cold start. Adapter Neon HTTP và chế độ read-only RepeatableRead cho batch SELECT được giữ nguyên.

## Quota và kiểm thử

GET chạy khi fetch bị chặn, không có lần gọi mạng hay tăng quota retrieval. [Test ưu tiên provider](../../../tests/workspace/search-credit-priority.test.ts) xác nhận hạn tháng UTC tối đa 3.000, Tavily 1.000 trước Exa 2.000. Từ chối do hết tín dụng đã xác nhận có thể mở Exa sớm mà không tự cộng đủ 1.000. Thiếu key, lỗi tạm, lỗi xác thực, kết quả trống hay chạm trần ngày không mở Exa. Trần chung 120/ngày, 600 tự động và 2.400 tương tác mỗi tháng. Đã kiểm tra tranh lượt cuối, reset tháng và cache hit. Không tiêu quota thật, không xác nhận số dư nhà cung cấp.

```sh
node --experimental-strip-types --test tests/workspace/v4-catalog.test.ts tests/workspace/search-credit-priority.test.ts
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e -- tests/ui/api-boundaries.spec.ts tests/ui/discovery.spec.ts
```

- Lint, typecheck và build Next.js đạt. Bộ Node có 275 đạt, 0 lỗi, 12 bỏ qua theo guard Neon vì chọn fixture cô lập. Không đánh dấu các bài Neon là đạt.
- Smoke HTTP với bản build local và provider Neon không có URL tái hiện hai 503, hai cursor rỗng trả 400, cả bốn đều no-store. Playwright API 5/5 đạt. Năm bài Discovery không khởi chạy được ở máy local do thiếu Chromium, tải trình duyệt gặp lỗi mạng. Xem thêm trạng thái CI trên PR.
- Không đổi UI, AI, secret, cron, schema, dữ liệu hoặc deployment production. Có thể hoàn tác bằng revert commit qua PR, không cần rollback DB.
