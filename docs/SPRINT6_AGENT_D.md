# Sprint 6 · Agent D
Nhánh feat/sprint6-event-data-recovery từ main 35c1466f73b8ab8233d8ec029c74a62923084436. Đọc bàn giao A/B/C/D và Tech Lead 2, #70, #71, #73. Đã đối soát đủ [124 lịch](SPRINT6_HOLD_REVIEW.md). Chưa thay đổi DB. Tiếp theo kiểm tra AI và concert mới.

## [PR #75](https://github.com/dinhvien04/EventLink_AI/pull/75) · sau đối soát 8e0f194

Review #73 giữ nguyên ràng buộc URL bài báo gắn đúng ID trong catalog, chỉ dùng cho lịch. Kiểm thử phát hiện 10 ca lỗi trong 17 ca mới. Tên cũ và tên mới chưa được ánh xạ đủ và vé đứng từng có thể dùng giá ghế ngồi để vượt bộ lọc. Đã sửa trong src/lib/{catalog-location,concierge,concierge-runtime}.ts và kiểm thử tests/ui/sprint6-concierge.test.ts. catalog-location.ts dùng chung với truy vấn catalog. Ánh xạ theo province-map.json, chỉ mở rộng từ cấp tỉnh hiện tại tới nhãn cũ, không trả ngược cả tỉnh khi hỏi địa phương cụ thể. Kiểm tra lại từng hạng vé đứng với giá trần và bằng chứng mới. Không đổi API, schema, CSS hay model.

PASS npm ci, lint, typecheck, npm test 138, regression 396 đạt và 12 Neon SKIPPED, build, Playwright 106/106, git diff --check. Dùng mock, không gọi Workers AI. Tiếp tục rà concert, giữ nhánh tách biệt với #70 và #71.
