# Neon Postgres · Mô hình dữ liệu

[Client](../../src/server/db/client.ts) chọn kết nối theo môi trường. [Adapter](../../src/server/db/neon.ts) chuyển placeholder thành tham số PostgreSQL và chuẩn hóa kiểu trả về. SQLite trong bộ kiểm thử chỉ dùng cho fixture.

| Nhóm | Khóa và bất biến |
|---|---|
| Lịch | `workspace_events.id` định danh suất. Cùng tiêu đề hoặc URL có thể có nhiều giờ diễn. `workspace_evidence` và `workspace_offers` giữ bằng chứng và hạng vé. |
| Phát hành | `workspace_catalog_imports` gắn nguồn và occurrence key với ID, revision và review. Replay không tạo bản ghi thứ hai. |
| Địa điểm | `workspace_catalog_locations.event_id` vừa là khóa chính vừa tham chiếu lịch. Dùng số nguyên E6, ghép đúng venue và city, giới hạn hiệu lực. |
| Tìm kiếm | `workspace_quota` lưu bucket theo kỳ. `workspace_event_discovery_jobs` quản lý lần thử. Hàng chờ kiểm duyệt cần 0010 riêng. |
| Cá nhân | Session xác định chủ sở hữu. Đọc, sửa và xóa watchlist theo chủ. Kiểm tra quyền lại khi retry. |

[Định nghĩa SQL](../../migrations/neon/) · [Chi tiết workspace](../../src/server/db/README.md) · [Vận hành](../deployment/NEON.md)

Dữ liệu địa điểm dùng chung và nghệ sĩ của [#83](https://github.com/dinhvien04/EventLink_AI/pull/83) đã có trong code. [Hợp đồng 0011](CATALOG_RELATIONS.md) dùng ID suất cũ và quyền cho từng suất. Chỉ dùng view sau khi kiểm tra schema, quyền và cờ riêng.
