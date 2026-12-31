# Sprint 7 · Agent A

Nhánh `feat/sprint7-data-intelligence` từ main `f9ed072`. [PR #80](https://github.com/dinhvien04/EventLink_AI/pull/80) và [báo cáo dữ liệu](SPRINT7_DATA_QUALITY.md). Không thay UI, schema, cấu hình cron hoặc triển khai.

## Chạy từ thư mục gốc với Node 24

```sh
node --experimental-strip-types scripts/review-holds.ts 2026-12-31T06:30:00.000Z > /tmp/review-s7.json
cmp /tmp/review-s7.json docs/data/sprint7/review.json
node --experimental-strip-types scripts/dry-run-discovery.ts
node --experimental-strip-types --test tests/events/sprint7-*.test.ts tests/workspace/sprint7-*.test.ts
```

Bỏ mốc UTC để rà theo thời điểm chạy. Khi đã có quyết định độc lập, truyền thêm hai tham số sau mốc UTC là đường dẫn JSON và URL commit đã duyệt. JSON có `reviewRef` trùng URL commit đầy đủ và `decisions` gồm 1–12 phần tử. Mỗi phần tử phải có `candidateId`, `rightsRef`, `expiresAt` UTC, `verified`, `storeAllowed`, `displayAllowed` đều được xác nhận và `item` theo ReviewedCatalogItem. Người duyệt phải kiểm tra quyền và nội dung commit ngoài công cụ. Script không xác thực danh tính người ký.

Công cụ đối chiếu hồ sơ, nguồn đã đăng ký, lịch, trùng lặp rồi chạy importer insert-only trên SQLite trong bộ nhớ. `READY_IMPORT` là danh sách ID qua kiểm tra, `release` là manifest đề xuất. Số liệu tổng hợp mô tả đầu vào. `evidence` chỉ giữ hồ sơ còn chờ. Không ghi database thật.

## Quy tắc

- Xếp hạng tiêu đề chính xác, tiền tố và các trường tìm kiếm trước phân trang. Hỗ trợ tên địa phương cũ và mới, từ đồng nghĩa, lỗi gõ nhẹ ở từ khóa đầu thuộc từ điển giới hạn. Giữ bộ lọc có sẵn, giao khoảng thời gian và áp trần ngân sách thấp hơn. Vé đứng cần bằng chứng đúng loại còn mới. Tám truy vấn mẫu có kiểm thử SQLite trong sprint7-search.test.ts.
- Điểm đối chiếu tối đa 100 gồm tên 40, ngày 10, giờ 20, địa điểm 20 và thành phố 10. Chỉ MATCH chắc chắn mới gộp. Khác ngày hay trận được tách. Khác nghệ sĩ hoặc thiếu thông tin chuyển review khi đủ tương đồng.
- Asia/Ho_Chi_Minh, UTC+7. Trong 7 ngày trước giờ mở màn là UPCOMING, xa hơn là SCHEDULED. Chỉ khẳng định HAPPENING_NOW khi có mốc kết thúc. Thiếu giờ kết thúc giữ UNKNOWN sau giờ bắt đầu, ẩn từ ngày địa phương kế tiếp. CANCELLED và POSTPONED được ẩn. SOLD_OUT là trạng thái vé độc lập.
- Dùng tiếp SearchProvider và quota dùng chung theo tháng UTC. Tavily 1.000 trước, Exa tối đa 2.000 sau khi Tavily hết hạn mức. Lỗi mạng không mở Exa. Trần chung 3.000, làn tự động 600, tương tác 2.400, trần ngày 120. Hợp nhất tác vụ đồng thời trong một retriever, cache kết quả tìm kiếm 5 phút, kiểm lại quyền khi đọc nguồn.
- Dry-run tiêm hai provider giả lập và bộ đọc fixture, dùng hàng đợi SQLite. 8 tác vụ, 7 hoàn tất, 1 lỗi cố ý sau 4 lần thử, có DISCOVERY_DEAD_LETTER. Chạy lại nhận 0 tác vụ. Một bản ghi PENDING và 0 ghi catalog. Test hai suất chung URL giữ cả hai dưới CONFLICT. Khi vận hành, kiểm tra health.dead và last_error trong workspace_event_discovery_jobs trước khi xử lý thủ công. Không bật cron.

## Kiểm thử

Bộ Node gồm AI, workspace, events, search và UI có 445 ca đạt, 12 ca Neon bỏ qua, 0 lỗi. Báo cáo JSON khớp từng byte với đầu ra tái tạo. Kết quả build và Playwright xem tại PR.
