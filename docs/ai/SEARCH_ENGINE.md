# Tìm lịch theo tiếng Việt

[Truy vấn](../../src/server/db/catalog-intent.ts) và [địa danh](../../src/lib/catalog-location.ts) xử lý tên cũ, tên mới và bộ lọc. Dùng [mapping](../data/research/nationwide-research-2026-12-29/province-map.json) khi rà địa danh. Tên tỉnh không cung cấp tọa độ.

1. Ưu tiên lịch trong Neon. So khớp từ khóa và lọc khung giờ theo múi giờ Việt Nam. Giữ giá trị trần chặt hơn khi nhiều điều kiện cùng áp dụng.
2. Xếp hạng trước phân trang. Khi đổi điều kiện, bỏ cursor cũ. Theo dõi ID suất và kiểm tra trang tiếp khi trang hiện tại ít kết quả.
3. Khi cần bổ sung, [dịch vụ tìm kiếm](../../src/server/search/service.ts) phải tuân thủ [quota](PROVIDER_QUOTA.md) và [quyền đọc](../../src/server/auto-discovery/permissions.ts). Phát hiện URL chưa cấp quyền lưu hay hiển thị.

Để điều tra kết quả thiếu, kiểm tra ngày kết thúc, alias, loại sự kiện, giới hạn giá và quyền nguồn theo thứ tự. So sánh với [ca tìm kiếm](../../tests/workspace/sprint7-search.test.ts) trước khi thay đổi xếp hạng.
