# Khôi phục khi phát hành lỗi

Ghi thời điểm, target, SHA, route và mã lỗi đã lọc. So sánh với deployment tốt gần nhất. Không đưa thông tin kết nối, cookie hay tọa độ thiết bị vào biên bản.

| Sự cố | Hành động của người vận hành sau phê duyệt |
|---|---|
| UI hỏng sau deploy | Chọn deployment tương thích schema, khôi phục alias, kiểm tra SHA và smoke |
| Map lỗi | Giữ danh sách, cô lập cờ map, kiểm tra grants và bbox theo [runbook](../archive/sprint-06/SPRINT6_MAP_ACTIVATION.md) |
| Nhập sai | Dừng lô tiếp theo, giữ manifest và ledger, xác định ID bị ảnh hưởng. Không tự xóa hoặc phát lại lô |
| Queue retry bất thường | Kiểm tra [trạng thái](../../ops/neon/concert_notice_queue_status.sql), tách lỗi tạm thời khỏi dead-letter, xác minh quyền trước retry |

Rollback ứng dụng không tự hủy migration, dữ liệu hay thay đổi ENV. So sánh số dòng và quyền sau phục hồi. Ghi kết quả trong PR cùng [bàn giao](../agents/README.md).
