# Sprint 5 · Agent B

Nhánh `feat/sprint5-interactive-map` phụ thuộc PR #61, nền `6d711072bf76f03ff1f4b9d6292c4a700ecf4665`. Main khi bắt đầu là `f9e3580`.

## Mốc 1 · Dữ liệu bản đồ

- `src/lib/event-map.ts` và `tests/ui/event-map.test.ts` bổ sung đọc catalog, lọc giờ Việt Nam, thành phố, khu vực, ngân sách, trạng thái lịch, cụm theo điểm ảnh và khoảng cách đường chim bay.
- Agent C có thể bổ sung `Event.coordinates = { latitude, longitude, sourceUrl }` với số WGS84 và nguồn HTTPS cho đúng địa điểm, hoặc `latitude`, `longitude`, `coordinateSourceUrl` trên Event. Cả catalog và detail cần cùng phép chiếu. Thiếu tọa độ chỉ có danh sách. Không suy tọa độ từ thành phố.
- Kiểm tra đầu tiên đạt 5/5 bài unit. Chưa kiểm chứng giao diện tại mốc này.
- Tiếp theo làm route, chi tiết, vé, kiểm thử trình duyệt và cập nhật báo cáo. Không kích hoạt dịch vụ, migration hay chỉnh sửa production.
