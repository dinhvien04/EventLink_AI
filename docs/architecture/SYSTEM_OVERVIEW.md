# Từ câu hỏi đến một lịch có nguồn

1. [Next.js App Router](../../src/app/) hiển thị lịch và giữ trạng thái bộ lọc. [Kiểu dữ liệu chung](../../src/contracts/eventlink.ts) xác định các trường có thể thiếu.
2. [API](../../src/app/api/) kiểm tra đầu vào và quyền. [Catalog](../../src/server/db/catalog-search.ts) lọc vòng đời, địa điểm, chủ đề, giá và phân trang trước khi trả kết quả.
3. [Bản đồ](../../src/components/map/) có hai luồng đọc độc lập. GET catalog vẫn phục vụ danh sách khi POST map bị tắt, bị giới hạn hoặc không có điểm.
4. [Trợ lý](../ai/AI_ARCHITECTURE.md) dùng các công cụ có ràng buộc. [Planner](../../src/server/planner/) phân biệt dự toán cá nhân với giá do nguồn công bố.
5. [Discovery](../../src/server/auto-discovery/) quản lý tác vụ. Một đề xuất chưa đủ để phát hành. Đọc [quyền dữ liệu](../security/DATA_PERMISSIONS.md) trước khi xét importer.

## Khi một thành phần lỗi

| Triệu chứng | Nơi lần theo |
|---|---|
| Có sự kiện nhưng không có ghim | [Bộ lọc tọa độ](../../src/server/db/catalog-map.ts), hạn và tên chính xác |
| Chi tiết khác danh sách | [Vòng đời](../../src/server/db/catalog-lifecycle.ts), thời điểm chụp và ID suất |
| Tìm kiếm ngoài bị từ chối | [Phân bổ hạn mức](../ai/PROVIDER_QUOTA.md) |
| Thông báo lặp hoặc treo | [Queue status](../../ops/neon/concert_notice_queue_status.sql), quyền người theo dõi và lần thử |

[Database](DATABASE.md) · [API](API_CONTRACT.md) · [Trở về](../README.md)
