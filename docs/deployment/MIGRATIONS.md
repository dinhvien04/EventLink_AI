# Thứ tự migration

Đọc file thực trong [migrations/neon](../../migrations/neon/) và [quyền tách riêng](../../ops/neon/). Số file trong Git không xác nhận trạng thái của một database.

| Mốc | Phạm vi | Kiểm tra |
|---|---|---|
| 0001–0002 | Workspace và concert | Phiên, chủ sở hữu và quan hệ dữ liệu |
| 0003–0006 | Notifications, snapshot và queue | Dedupe, retry và quyền khi mất theo dõi |
| 0007–0008 | Catalog và discovery jobs | Registry, ledger và replay, [phê duyệt cũ](../archive/discovery/PRINCIPAL_CATALOG_PRODUCTION_ACTIVATION_2026-12-29.md) |
| 0009 | Địa điểm công khai | Index bbox, quyền cột, hạn và nguồn |
| 0010 | Duyệt discovery | Tách người gửi và người quyết định. Không cần cho map |
| 0011 | [Quan hệ catalog](../architecture/CATALOG_RELATIONS.md) | Cần 0001, 0002, 0007 và 0009. Đối chiếu ID và quyền khi backfill, cờ mặc định tắt |

Trước thay đổi, kiểm tra drift và điểm khôi phục. Thử thứ tự, chạy lại và rollback trên môi trường cô lập. Đối chiếu số hàng, ID, index và quyền dưới runtime. Dừng khi có khác biệt. Không chạy migration trong CI ứng dụng, request hoặc build. Schema mới và quyền production phải được phê duyệt riêng.
