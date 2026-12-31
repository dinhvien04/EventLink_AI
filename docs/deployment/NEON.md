# Neon · Kiểm tra chỉ đọc

Xác nhận đúng project, branch, database và role trước khi thực hiện bất kỳ thao tác nào. Với fixture dùng SQLite. Với bài tích hợp thật, dùng nhánh thử nghiệm riêng. Không đặt tài khoản chủ làm runtime.

```sql
SELECT current_database(), current_user,
       to_regclass('public.workspace_events') AS events,
       to_regclass('public.workspace_catalog_locations') AS locations,
       to_regclass('public.workspace_discovery_review') AS review;
```

Câu lệnh chỉ xác nhận đối tượng tồn tại. Đối chiếu tên cột, index hợp lệ, quyền đọc và quyền bị từ chối. [Quyền bản đồ](../../ops/neon/catalog_location_grants.sql) giới hạn tám cột, loại permission_ref. [Kịch bản kiểm tra](../archive/sprint-06/SPRINT6_MAP_ACTIVATION.md) có SQL chi tiết.

[Client](../../src/server/db/client.ts) ưu tiên WORKSPACE_RUNTIME_DATABASE_URL. Khi cấu hình này tồn tại nhưng sai, hệ thống từ chối kết nối. Không chuyển sang quyền cao hơn để né lỗi. Xem [lược đồ](../architecture/DATABASE.md) và [các mốc migration](MIGRATIONS.md).
