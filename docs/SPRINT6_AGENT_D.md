# Sprint 6 · Agent D
Nhánh feat/sprint6-event-data-recovery từ main 35c1466f73b8ab8233d8ec029c74a62923084436. Đọc bàn giao A/B/C/D và Tech Lead 2, #70, #71, #73. Đã đối soát đủ [124 lịch](SPRINT6_HOLD_REVIEW.md). Chưa thay đổi DB. Tiếp theo kiểm tra AI và concert mới.

## [PR #75](https://github.com/dinhvien04/EventLink_AI/pull/75) · sau đối soát 8e0f194

Review #73 giữ nguyên ràng buộc URL bài báo gắn đúng ID trong catalog, chỉ dùng cho lịch. Kiểm thử phát hiện 10 ca lỗi trong 17 ca mới. Tên cũ và tên mới chưa được ánh xạ đủ và vé đứng từng có thể dùng giá ghế ngồi để vượt bộ lọc. Đã sửa trong src/lib/{catalog-location,concierge,concierge-runtime}.ts và kiểm thử tests/ui/sprint6-concierge.test.ts. catalog-location.ts dùng chung với truy vấn catalog. Ánh xạ theo province-map.json, chỉ mở rộng từ cấp tỉnh hiện tại tới nhãn cũ, không trả ngược cả tỉnh khi hỏi địa phương cụ thể. Kiểm tra lại từng hạng vé đứng với giá trần và bằng chứng mới. Không đổi API, schema, CSS hay model.

PASS npm ci, lint, typecheck, npm test 138, regression 396 đạt và 12 Neon SKIPPED, build, Playwright 106/106, git diff --check. Dùng mock, không gọi Workers AI. Tiếp tục rà concert, giữ nhánh tách biệt với #70 và #71.

## Bàn giao cuối · 31/12/2026

Mốc AI `edd2dcb0a5dc7be3dbf913e94388ad08b66a67fe` đã qua [CI](https://github.com/dinhvien04/EventLink_AI/actions/runs/52910443929). Preview lúc đó /assistant HTTP 200 có tiêu đề, GET /api/catalog/events?limit=1 HTTP 503 SERVICE_UNAVAILABLE. Không suy ra nguyên nhân từ mã HTTP. Xem [đầu nhánh](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint6-event-data-recovery) và mô tả PR #75 để lấy SHA và trạng thái CI cuối.

- [42 concert](SPRINT6_NEW_CONCERTS.md) chỉ phục vụ nghiên cứu. Đã bổ sung kiểm tra tên ghép Bà Rịa - Vũng Tàu để không tự thu hẹp thành Vũng Tàu. Nếu không có hạng đứng phù hợp, không hiện thẻ vé khác và giữ ngữ cảnh để hỏi tiếp.
- Các tệp bàn giao gồm ba tài liệu Sprint 6 của D, docs/data/sprint6/{hold,ready-import,concerts}.json, tests/events/sprint6-recovery.test.ts và bốn tệp AI đã liệt kê ở mốc trên. Không sửa dữ liệu Sprint 5, code bản đồ, API hay migration.
- PASS Node 24.24.0, npm ci --no-audit --no-fund, npm run lint, npm run typecheck, npm test 139 đạt, npm run build, npm run test:e2e 106/106, git diff --check. Bộ Node của CI gồm tests/{ai,workspace,events,search,ui}/*.test.ts chạy với node --experimental-strip-types --test, 398 đạt, 0 lỗi, 12 SKIPPED cần Neon cô lập. Có 18 ca trợ lý và 2 ca dữ liệu mới. Test trình duyệt dùng Chromium 158 ngoài repo và fixture, tắt model và cron. Không cộng chồng bộ npm test vào tổng regression.
- BLOCKED kiểm chứng hội thoại với dữ liệu Preview cho tới khi API catalog sẵn sàng. Đã đối chiếu chỉ đọc 69 lịch đã nhập trong Neon. Không thay cấu hình và không kiểm thử trả phí. Chưa kiểm tra trực tiếp Workers AI. Tên trùng địa danh trong ngôn ngữ tự nhiên và thay đổi lịch nguồn vẫn là rủi ro.
- Agent A kiểm tra độc lập các dòng HOLD và chạy smoke #71. Agent C xác minh cấu hình Preview cô lập, kiểm tra hàng đợi trống rồi dừng, không gọi importer. Principal kiểm tra lại thay đổi dùng chung trong catalog-location.ts khi ghép nhánh. Kiểm tra lại lịch, quyền lưu và hiển thị từng nguồn, quyền thu thập tự động riêng. Không có lô nào để kích hoạt. Không bật cờ hay cron.
- Khi Preview có dữ liệu, thử “Quảng Ninh có concert nào?” rồi hỏi lại địa điểm, kiểm tra báo chí chỉ có lịch và không có hành động vé. Thử miễn phí và giới hạn nhóm trước khi hỏi vé đứng. Để rollback, đóng PR hoặc revert riêng các commit của PR qua nhánh mới, không xóa bản ghi, không cần SQL.
