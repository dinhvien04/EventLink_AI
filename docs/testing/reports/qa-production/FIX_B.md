# Agent B · Sửa xác minh vé và tìm kiếm · 29/12/2026

[PR #47](https://github.com/dinhvien04/EventLink_AI/pull/47) từ `fix/qa-b-catalog` vào `main`. Mốc kiểm thử `6c80f7ccd96629b4ec627d1d9882f53d5b94500d`. Phân công theo [NEXT_SPRINT](https://github.com/dinhvien04/EventLink_AI/blob/principal/qa-fixes-20261229/docs/qa-production/NEXT_SPRINT.md). B2 và B5 thuộc Agent D.

| Commit trên GitHub | Phạm vi |
|---|---|
| [197b047b9c695ba3d9c72c9a66a4ed267184b7b9](https://github.com/dinhvien04/EventLink_AI/commit/197b047b9c695ba3d9c72c9a66a4ed267184b7b9) | A01 và B1 |
| [4cfb7cee2ffb8b1173580a506f4f893a095f5bc5](https://github.com/dinhvien04/EventLink_AI/commit/4cfb7cee2ffb8b1173580a506f4f893a095f5bc5) | B3, B4 và B6 |

## Trước và sau

**A01.** POST `/api/events/verify` với eventId Bách Thuận `event_1f7fce6320b1b83afb141249` và Đồng Nai `event_d94500479b6a12a60cf187d7` đều tái hiện 400 trước khi sửa. [prepareVerification](../../../../src/server/db/event-gateway.ts) từ chối nguồn không có quyền xác minh vé, controller chuyển lỗi 400 thành BAD_REQUEST. Hai ID hợp lệ chỉ có dữ kiện lịch. Sau sửa cả hai trả HTTP 200 với cùng nội dung sau.

```json
{"ok":true,"data":{"status":"UNKNOWN","checkedAt":null,"evidence":[],"warnings":["TICKET_VERIFICATION_UNAVAILABLE"]}}
```

- Chỉ áp dụng khi event lưu có URL chính xác còn được duyệt thủ công, nguồn đăng ký loại event đang tắt đồng bộ, không offer và chỉ có bằng chứng nhận diện đúng loại, URL và thời gian. Nhánh này dừng trước khi đặt lượt đọc hoặc gọi mạng. Không cho phép dùng lịch để so sánh vé. Không cấp quyền bán vé cho nguồn báo chí.
- URL thay thế, ID sai định dạng, quyền lịch bị thu hồi hoặc bản ghi nguồn sai trạng thái vẫn bị từ chối. Offer đúng định dạng nhưng không thuộc sự kiện giữ 404. Test xác minh với nguồn vé được phép vẫn đạt.
- Tài khoản runtime chỉ cần SELECT trên bảng nguồn đã cấp theo [runtime_role.sql](../../../../ops/neon/runtime_role.sql). Thử nghiệm đọc bảng quản trị imports bị 503 khi thiếu quyền đã được loại bỏ. Test mô phỏng bằng cách bỏ bảng này **trong SQLite tạm** sau khi import và trước khi xác minh.

**B1.** [catalog-search.ts](../../../../src/server/db/catalog-search.ts) và gateway chỉ tiếp tục khi trang rỗng sau lọc mà có cursor. Trước sửa, 12 nguồn mất quyền đứng trước mục hợp lệ khiến gateway gọi Tavily, bỏ sót mục 13. Sau sửa, trả đúng mục 13 và 0 lượt provider. Giới hạn 4 trang, kiểm tra 1.500 ms giữa các lượt đọc, không ngắt câu SQL đang chạy. Sau 48 mục bị loại hoặc hết thời gian, giữ nextCursor và cảnh báo CATALOG_SCAN_INCOMPLETE thay vì CATALOG_EMPTY. GET vẫn theo từng trang. Chỉ fallback khi đã hết catalog và chưa có kết quả.

**B3.** Trước sửa, truy vấn ghép “đêm nhạc Ánh Dương” trả rỗng trên fixture. Đã xử lý cụm thể loại đầu câu và địa danh trùng bộ lọc, giữ từ trong tên riêng như “Lost In Hanoi”. Không tự bỏ địa danh khác bộ lọc. Playwright HTTP chạy controller thật trên 3 batch lịch đã duyệt của repo tại 29/12/2026 16:00 UTC. “đêm nhạc tại Hà Nội” và “concerts in Hanoi” cùng bộ lọc Hanoi trả cùng 4 ID theo cùng thứ tự, không gọi mạng ngoài.

**B4.** [controller.ts](../../../../src/server/events/controller.ts) dùng lại adapter an toàn cho cùng DB, chuyển tín hiệu hủy cho gateway. Bốn request trùng đồng thời từ 4 lượt Tavily xuống 1. Hủy một request chỉ ngừng chờ ở request đó, ba request còn lại trả 200. Dọn khóa cả khi lỗi để lần thử tiếp theo chạy được. Chỉ gộp phần live của tìm kiếm tương tác trong cùng tiến trình, DB, service, ngày UTC và tham số đã parse. Tách khỏi tác vụ tự động. Không bảo đảm gộp qua nhiều instance.

**B6.** Kiểm tra cursor khi phân tích tham số trước khi mở DB, giữ xác thực trong truy vấn trực tiếp. Trên Next build local với catalog bật, không có DB, cursor sai và cursor rỗng trả 400 BAD_REQUEST, truy vấn hợp lệ limit=1 vẫn báo 503 khi thiếu DB. Trước sửa cursor sai trả 503.

## Kiểm thử

Hai file mới [qa-b-catalog.test.ts](../../../../tests/workspace/qa-b-catalog.test.ts) và [qa-b-concurrency.test.ts](../../../../tests/workspace/qa-b-concurrency.test.ts) có 9 ca đạt. Trước sửa 4 ca P1 thất bại, sau đó 4 ca hồi quy B3/B4/B6 thất bại trên bản chỉ có P1. Không hạ điều kiện của test có sẵn.

```sh
node --experimental-strip-types --test tests/workspace/qa-b-*.test.ts
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run lint
npm run typecheck
NEXT_TELEMETRY_DISABLED=1 npm run build
node_modules/.bin/playwright test api-boundaries.spec.ts discovery.spec.ts concerts.spec.ts
npm run test:e2e
```

- Local Node 24.24.0, 255 ca, 243 đạt, 0 lỗi, 12 bỏ qua do cần Neon cô lập. Lint, typecheck, build và git diff --check đạt. Các test quota giả lập vẫn giữ Tavily 1000 trước Exa 2000, trần chung 3000/tháng, 600 tự động, 2400 tương tác, 120/ngày. Không chuyển Exa do timeout, 429 tạm thời hay hết lượt đọc nguồn.
- Playwright local chọn 17 ca, 5 ca API đạt và 12 ca lỗi lúc khởi động trình duyệt do thiếu Chromium. CDN cài headless shell trả 403. Kiểm tra bổ sung bằng Playwright APIRequestContext và HTTP loopback đạt cho hai ID, hai URL thay thế, hai truy vấn VI/EN cùng ba trường hợp cursor và DB. Kiểm tra A01/B3 dùng controller với SQLite, B6 dùng Next trên máy local.
- [GitHub Actions trên 4cfb7ce](https://github.com/dinhvien04/EventLink_AI/actions/runs/52540629290) đã cài được Chromium và chạy toàn bộ bộ Playwright bằng lệnh cuối. Kết quả 57 đạt, 0 lỗi, 0 bỏ qua. Node có 243 đạt, 0 lỗi, 12 bỏ qua. Lint, typecheck và build đều đạt.

## Còn cần xác nhận

Principal cần kiểm tra hai ID trên Preview với quyền DB runtime và dữ liệu thực tại thời điểm đó. Kết quả ở đây không xác nhận tình trạng vé hoặc hành vi production. Không dùng khóa thật, không thay đổi Neon, cấu hình triển khai, quyền nguồn hoặc cron. Không gọi API tìm kiếm trả phí.
