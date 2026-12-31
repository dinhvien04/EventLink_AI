# Lộ trình

| Mốc | Kết quả | Bằng chứng |
|---|---|---|
| Nền tảng đến Sprint 4 | Workspace, concert, đồng bộ và retry thông báo | [Hợp đồng](archive/sprint-04/SPRINT4_NOTIFICATION_DATA_CONTRACT.md) |
| Discovery và Sprint 5 | Catalog ưu tiên DB, nghiên cứu toàn quốc, V4 | [Tích hợp](archive/discovery/) · [Giao diện](archive/sprint-05/) |
| Sprint 6 | Khôi phục map và kiểm soát quyền nhập | [Biên bản](archive/sprint-06/SPRINT6_INTEGRATION_REPORT.md) |
| Sprint 7 | Tìm kiếm tiếng Việt, vòng đời và trải nghiệm đa màn hình | [Hồ sơ](archive/sprint-07/) |

## Sprint 7.5

Giữ một trang trạng thái, một bảng việc và một file mỗi vai trò. PR cần qua kiểm tra liên kết, checksum, dry-run và CI. [Trạng thái](PROJECT_STATUS.md) ghi riêng dữ liệu đã xác minh.

## Đề xuất sprint kế tiếp

1. Ưu tiên quyền dữ liệu và độ phủ ghim. Đo bằng số lịch có chứng cứ còn hạn, tách khỏi tổng số ứng viên.
2. Rà triển khai schema sau [#83](https://github.com/dinhvien04/EventLink_AI/pull/83) trên DB thử nghiệm. So sánh ID vé, watchlist và hai lượt backfill trước khi cân nhắc phát hành.
3. Kiểm tra inference khi được duyệt quota. Giảm số lần đọc ở lịch cá nhân mà vẫn giữ quyền theo chủ sở hữu.

## Quyết định của Principal

Chọn phạm vi schema, bằng chứng quyền nguồn và quy trình duyệt từng lô. Quyết định riêng về thử nghiệm cron, giới hạn chi phí và rollback. Về dài hạn, theo dõi độ mới của nguồn, độ phủ theo tỉnh và thời gian xử lý dead-letter. Chưa có lịch cam kết cho các đề xuất này.
