# Sprint 6 · Kiểm tra production và Preview

Ngày 31/12/2026 theo giờ Việt Nam. Đối chiếu [main 35c1466](https://github.com/dinhvien04/EventLink_AI/commit/35c1466f73b8ab8233d8ec029c74a62923084436), [#70](https://github.com/dinhvien04/EventLink_AI/issues/70) và [#71](https://github.com/dinhvien04/EventLink_AI/issues/71). Không khẳng định SHA triển khai từ HTTP. Chưa đủ điều kiện xác nhận tính năng bản đồ trên production.

## Bằng chứng HTTP

Kiểm tra [production](https://eventlink-ai.vercel.app) bằng Node 24. Chỉ ghi nhãn, mã HTTP và số lượng. Mỗi API danh sách đọc tối đa hai trang. Kiểm tra trùng ID trong từng luồng, cùng một lịch có thể xuất hiện ở cả concert và catalog.

| Kiểm tra | Kết quả | Diễn giải |
|---|---|---|
| Trang chủ, Discover tại `/#catalog`, concert, lịch, bản đồ, trợ lý, theo dõi, ngân sách và tác động | PASS | HTML 200, nhận diện main và vùng catalog |
| GET `/api/catalog/events?limit=12` | PASS | 24 ID khác nhau trên 2 trang, không có lịch quá hạn theo quy tắc của Discover. `staleSnapshot=true` |
| GET `/api/concerts?limit=6` | PASS | 12 ID khác nhau trên 2 trang. Trang đầu có `lastSuccessfulSyncAt=null`, không suy ra đồng bộ thành công |
| GET chi tiết từ ID đầu của mỗi danh sách | PASS | 2 API 200 đúng ID, 2 trang chi tiết 200 |
| POST `/api/catalog/map` | FAIL | 503, `SERVICE_UNAVAILABLE`, `mapReady=false`. Dùng bbox công khai và limit 20, không gửi vị trí thiết bị |
| Preview nhánh #76 | BLOCKED | GET trang chủ trả 302 tới Vercel SSO. Script dừng tại đây, mã thoát 2. Không suy diễn trạng thái API sau SSO |

## Kiểm tra giao diện

Chromium 158 qua Playwright mở dữ liệu và tài nguyên thật cùng origin. Chromium trực tiếp gặp ERR_EMPTY_RESPONSE trong môi trường này, nên dùng Node fetch làm lớp vận chuyển cho request trình duyệt. Có cache trong bộ nhớ, không chuyển tiếp cookie, chặn bên thứ ba và prefetch RSC. Đây không phải phép đo độ trễ mạng người dùng hay xác minh toàn bộ Client Navigation. Không chạy thử tấn công, không bấm theo dõi, không gửi hội thoại hay dùng tọa độ thật.

- Đã mở `/` (gồm Discover), `/concerts`, `/concerts/calendar`, `/map`, `/assistant`, `/watchlist`, `/planner`, `/impact`, `/events/[id]` với ID thật và `/concerts/preview`. Cả 10 tài liệu trả 200. Trang chủ có 12 article. Bản đồ có 66 article, không có ghim, nút Gần tôi bị vô hiệu hóa. Quan sát 503 ở bản đồ và trên luồng chi tiết khi thiếu dữ liệu vị trí.
- PASS 140 lần kiểm tra chiều rộng của document trên 10 trang × VI/EN × 320, 375, 390, 768, 1024, 1440, 1920 px. Không phát hiện tràn ngang quá 1 px, lỗi JS không được xử lý, thông báo hydration hay yêu cầu GPS. Đổi ngôn ngữ kiểm tra nút chuyển trạng thái, chưa rà từng bản dịch.
- Axe ở EN 390 px, các nhóm WCAG 2 A/AA và 2.1 A/AA, không phát hiện vi phạm trên 10 trang trong trạng thái đã mở. Không thay thế kiểm tra trình đọc màn hình. Reduced motion trên trang video không tạo phần tử video. Video thật phát, lặp, tạm dừng, fallback, tiết kiệm dữ liệu và phím điều khiển được xác nhận riêng trong suite local.
- PASS kiểm tra riêng ở 320 px trên build local khi giả lập API trả 503. Cả 10 trang giữ color-scheme dark, nền khai báo #0b0b0e khi hệ điều hành ưu tiên sáng, không tràn ngang và không lộ chuỗi chẩn đoán.
- Hai test Playwright mới dùng fixture có chủ đích để trì hoãn phản hồi, kiểm tra skeleton, tìm không dấu, 503 rồi 200 rỗng, thử lại bằng Enter, quay lại qua history, giữ lọc, giữ trang đã tải và không yêu cầu GPS. Các test chạy local, không tiêm dữ liệu giả vào production.

## Lỗi và cách tái hiện

### P0 · Bản đồ chưa cấp dữ liệu ghim · Agent C và Principal

**Đối chiếu với [PR #77 của Agent C](https://github.com/dinhvien04/EventLink_AI/pull/77)**. Agent C báo đã kiểm tra production ở chế độ chỉ đọc và thấy thiếu `EVENTLINK_CATALOG_MAP_ENABLED` cùng migration 0009. Theo thứ tự thực thi của route, thiếu cờ chặn trước SQL. Chỉ bật cờ khi bảng chưa có sẽ vẫn trả 503. QA đã tái hiện độc lập cả hai nhánh lỗi trên fixture, không có quyền xác nhận trực tiếp ENV hay schema production. Cần chuẩn bị bảng và quyền trước khi xét bật cờ.

1. Truy cập `/map`. Xem request POST cùng origin, JSON `{"bbox":[101,6,118,24],"limit":20}`.
2. Quan sát 503 trong khi catalog vẫn trả 200. Khi sẵn sàng, API phải trả 200 với danh sách rỗng hoặc điểm hợp lệ. Không dùng vị trí trung tâm tỉnh.
3. Route ở main kiểm tra hai cờ rồi truy vấn DB. Cờ tắt, DB chưa cấu hình, thiếu bảng hoặc thiếu quyền có thể cho cùng phản hồi công khai. Không thể suy ra cờ map tắt chỉ từ HTTP. Catalog đang trả 200 cho thấy đường đọc catalog hoạt động tại lúc đo.
4. Test độc lập trên SQLite trong bộ nhớ tái hiện 503 khi tắt cờ map, khi bật nhưng không cấu hình Neon và khi thiếu bảng. Sau khi tạo 0009 trên DB thử nghiệm rỗng, cùng request trả 200, mảng rỗng và cursor null, không cần 0010 cho đọc bản đồ. Chưa thử quyền của role Neon thực.
5. Agent C đối chiếu cờ `EVENTLINK_CATALOG_DB_FIRST_ENABLED`, `EVENTLINK_CATALOG_MAP_ENABLED`, cấu hình kết nối và quyền SELECT cột trong `ops/neon/catalog_location_grants.sql` với deployment. 0010 liên quan hàng chờ duyệt. Chỉ kích hoạt khi đã xác minh quyền, dữ liệu và môi trường. Hai tọa độ trong Sprint 5 còn chờ duyệt.

### P1 · Gần tôi còn bật khi lỗi giữa các trang · Agent B

Trên main local, trả một ghim đã xác minh và cursor, sau đó 503 ở trang thứ hai. Lịch đã nhận còn hiển thị, nhưng Gần tôi vẫn bật khi dữ liệu chưa đầy đủ. Kỳ vọng tạm khóa cho tới khi thử lại thành công. Dùng ca `503 midway` từ #74 tại `48741b4` trên main, assertion `toBeDisabled` thất bại với `Received: enabled`. PASS cùng test trên bản ghép cục bộ có #74 và #75, sau retry hiển thị đủ hai ghim và bật lại Gần tôi. Khác với 503 ngay trang đầu đã được #72 xử lý.

### P1 · GET Watchlist có tác dụng ghi phiên · Chủ sở hữu workspace và Principal

Mở Watchlist ở phiên mới. Component tự gọi GET `/api/watchlist`, route gọi `workspaceRoute` mà không đặt `existingOnly`. Kiểm tra độc lập bằng SQLite trống, không cookie, gọi một lần cho kết quả 200 và có Set-Cookie. Số hàng session từ 0 lên 1, quota từ 0 lên 3. Không ghi giá trị cookie. Lượt trình duyệt production ban đầu đã cho phép GET này, nên có thể đã tạo phiên ẩn danh và ghi quota. Không kiểm tra trực tiếp DB production để xác định thay đổi, không lặp lại request hoặc xóa phiên. Script bàn giao chỉ đọc HTML Watchlist và có test giới hạn API. Đề nghị xem xét trả danh sách trống cho khách chưa có phiên và chỉ tạo phiên khi người dùng chủ động lưu.

### P2 · Khó phân biệt 503 và trạng thái đồng bộ · Agent C

Bật hoặc tắt cờ trong fixture và so với thiếu schema như trên. Cùng lỗi công khai là hợp lý để tránh lộ nội bộ, nhưng cần nhãn chẩn đoán cố định trong log máy chủ cho map giống catalog. Không log câu SQL, URL DB, body, GPS hay stack. Khi lịch còn hiển thị mà mốc đồng bộ trống, không suy ra vé còn bán.

## Review phòng thủ

- Chỉ thấy `.env.example` trong nhóm tệp env, pem, key do Git quản lý. Quét 31 file JS client của build local theo mẫu URL PostgreSQL chứa thông tin đăng nhập, private key và tiền tố token GitHub, OpenAI, Tavily, không có kết quả. Phạm vi mẫu hữu hạn, không chứng minh mọi bí mật đều an toàn.
- Map kiểm tra origin, JSON tối đa 24.576 byte, không query string. Kiểm tra bbox, bán kính, giới hạn 20 điểm và cursor ở server. SQL dùng tham số bind qua `catalog-map.ts` và `neon.ts`. Chưa xác nhận quyền trên Neon hoặc edge của Vercel.
- Workspace có kiểm tra chủ sở hữu, cookie HttpOnly, SameSite và giới hạn route theo instance. Route map gọi trực tiếp handler, chưa thấy bộ giới hạn riêng tại route. Giới hạn kích thước và số hàng không thay thế giới hạn tần suất. Đề nghị kiểm tra quy tắc edge bằng cấu hình, không thử tải trên production.
- Các bài kiểm tra xác thực cron, quyền riêng tư, consent, rate limit và quota đều dùng fixture local. Không đổi secret, cờ, cron hay cấu hình triển khai.

## Kiểm tra chéo bản sửa của B, C và D

Đã kiểm tra ở worktree riêng với B `350b076`, C `6fb9cd0`, D `edd2dcb`. Build đạt, 428 bài Node đạt, 12 bài Neon bỏ qua, 17/17 Playwright về bản đồ, trợ lý và QA đạt. Các test của C xác nhận log nhãn cố định, phân biệt cấu hình, schema và quyền trong fixture, chặn khi đã có 8 lượt đọc đồng thời trên một instance và giải phóng sau khi đọc. B bổ sung chặn GPS khi lỗi giữa các trang và bỏ kết quả GPS về muộn sau khi người dùng tự lọc. Các thay đổi ở nhánh thử nghiệm chưa chứng minh P0 đã hết trên production.
