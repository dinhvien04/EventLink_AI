# Agent C · Sprint 6 · READY_FOR_REVIEW

[PR #77](https://github.com/dinhvien04/EventLink_AI/pull/77) · [Issue #70](https://github.com/dinhvien04/EventLink_AI/issues/70) · [các thay đổi](https://github.com/dinhvien04/EventLink_AI/pull/77/files) · [HEAD hiện hành](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint6-map-api-recovery).

## Nguyên nhân 503

Ngày 31/12/2026, deployment production 35c1466 có GET catalog và concerts trả 200. POST /api/catalog/map với bbox hợp lệ và origin cùng miền trả 503 SERVICE_UNAVAILABLE. Metadata cấu hình Vercel không có EVENTLINK_CATALOG_MAP_ENABLED. Route yêu cầu cả cờ này và EVENTLINK_CATALOG_DB_FIRST_ENABLED bằng 1 trước khi truy vấn. Thiếu cờ map đủ để tái hiện lỗi. Không đọc giá trị secret.

Kiểm tra Neon chỉ đọc xác nhận production còn thiếu 0009 và index bbox. Bật cờ ngay sẽ gặp lỗi schema. Thiếu 0010 ảnh hưởng hàng chờ tự động, không phải nguyên nhân lỗi bản đồ. Thiếu tọa độ trong bảng hợp lệ cho kết quả 200 rỗng.

Không đổi production, merge, bật cron, dùng dịch vụ tìm kiếm tính phí hoặc ghi điểm chưa duyệt lên Preview. Bản sửa bổ sung nhãn lỗi cố định phía server, chặn từ lượt đọc đồng thời thứ 9 mỗi instance với 429 và Retry-After 2 giây, sửa sai số ở mép bbox. Giữ nguyên giới hạn 20 điểm, cursor, no-store và phản hồi 503 chung. Không log body hay tọa độ người dùng.

## Kiểm thử

| Mục | Kết quả |
| --- | --- |
| npm ci, lint, typecheck, build, git diff --check | PASS |
| 5 nhóm Node như CI, gồm 6 test mới | PASS 384, FAIL 0, SKIPPED 12 trong lượt mặc định |
| 12 test opt-in trên Neon riêng | PASS 12 sau chạy lại, gồm schema 5, runtime 3, smart, catalog, nationwide và quota mỗi nhóm 1 |
| npm run test:e2e | PASS 106/106, dùng Chromium qua PLAYWRIGHT_CHROMIUM_EXECUTABLE tại local |
| GitHub Actions | [PASS trên 8791e1a](https://github.com/dinhvien04/EventLink_AI/actions/runs/52911547616), xem Checks của PR cho commit tài liệu tiếp theo |
| API với Neon riêng | Tắt 503, bảng rỗng 200, hai điểm fixture 200, hai trang limit 1 khác ID, bán kính 2 km quanh Mỹ Đình còn 1, limit 21 trả 400, hết hạn hoặc thu hồi nguồn còn 0 |
| [Vercel Preview 8791e1a](https://eventlink-43v11ieh6-dinhvien04s-projects.vercel.app/map) | GET /map, /api/catalog/events?limit=1 và /api/concerts?limit=1 đều 200. POST map 200 rỗng và 400 khi limit 21 |

Một lượt scheduler ghi nhận 3 lần gọi thay vì 2 trên DB đã chạy dở còn ba watch. Chạy lại nguyên bài trên s6_clean có guard riêng đạt. Đây là dấu hiệu nhiễu fixture, chưa đủ kết luận loại trừ mọi race. Login chủ không được SET ROLE sang runtime thừa kế. Đã dùng login kiểm thử giới hạn để kiểm tra thật. Fixture trên Neon dùng đúng hai lịch 04/05 và hai điểm Sprint 5, đã gỡ hai điểm sau kiểm tra. Chỉ còn hai lịch công khai trong DB của Preview.

## Bàn giao

- [Trạng thái DB, dry-run, phê duyệt, quota và nguồn](SPRINT6_DATABASE_READINESS.md). B chưa có điểm được duyệt, D chưa có delta đủ quyền. Cần B kiểm tra UI rỗng và D duyệt từng nguồn. A có thể chạy smoke trên Preview.
- [Kích hoạt và rollback](SPRINT6_MAP_ACTIVATION.md). Principal duyệt migration 0009, quyền cột, điểm và phiên bản phát hành. Giữ cờ tắt nếu chưa sẵn sàng. Tắt cờ và redeploy để phục hồi, không xóa bảng.
- Preview ban đầu thiếu cấu hình. Chỉ trên nhánh feat/sprint6-map-api-recovery đã tạo bốn biến Preview nêu trong runbook, dùng login chỉ đọc riêng của Neon sprint6-c-map-20261231. GET concerts cần thêm SELECT(last_success_at) trên workspace_concert_sources, đã kiểm tra lại sau cấp đúng cột. Không dùng nhánh này để thử ghi workspace. Login Preview hết hạn 07:00 ngày 02/01/2027 giờ Việt Nam. Sau review, gỡ cấu hình nhánh và thu hồi môi trường thử theo quy trình của Principal. Nếu cần thử lâu hơn, dùng credential mới của DB thử, không dùng production.
- BLOCKED cho phát hành production tới khi Principal cho phép. Không có blocker cho review mã. Số dư thực tế của tài khoản Tavily và Exa chưa được xác minh.
