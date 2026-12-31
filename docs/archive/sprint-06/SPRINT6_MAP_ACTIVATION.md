# Kích hoạt bản đồ · Sprint 6

Chỉ Principal và người vận hành được ủy quyền quyết định phát hành. Không chạy migration trong build, request hay cron. Thử trên Preview với DB riêng trước. API danh sách hoạt động độc lập với lớp tọa độ.

## 1. Đối chiếu đích trước khi thay đổi

Xác nhận project, branch và endpoint ở Neon, tên DB, role runtime và SHA trên Vercel. Lưu cấu hình đang chạy để rollback, không chép secret vào log. Chạy dưới tài khoản vận hành trên đúng database.

```sql
SELECT current_database(), current_user, pg_is_in_recovery(),
       to_regclass('public.workspace_events') AS events,
       to_regclass('public.workspace_evidence') AS evidence,
       to_regclass('public.workspace_catalog_imports') AS ledger,
       to_regclass('public.workspace_event_discovery_jobs') AS jobs,
       to_regclass('public.workspace_catalog_locations') AS locations,
       to_regclass('public.workspace_locations_bbox') AS bbox,
       to_regclass('public.workspace_discovery_review') AS review,
       to_regclass('public.workspace_review_pending') AS pending;
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls
FROM pg_roles WHERE rolname='eventlink_runtime';
SELECT has_column_privilege('eventlink_runtime','public.workspace_concert_sources','last_success_at','SELECT') AS concerts_sync;
SELECT has_table_privilege('eventlink_runtime', t, 'SELECT'), t
FROM unnest(ARRAY['public.workspace_events','public.workspace_evidence',
                  'public.workspace_offers','public.workspace_concert_meta']) AS t;
```

Dừng nếu sai đích, thiếu nền 0001–0008, role có quyền quản trị hoặc lược đồ hiện hữu lệch migration. Kiểm tra dưới đúng role thực tế. Không dùng tài khoản chủ làm runtime.

## 2. Thứ tự

1. Giữ cờ map tắt. Sau phê duyệt, chạy [0009](../../../migrations/neon/0009_catalog_locations.sql) rồi [quyền đọc](../../../ops/neon/catalog_location_grants.sql) trong cùng transaction với dừng khi lỗi. Không chạy lại toàn bộ runtime_role.sql trên role hiện hữu.
2. Chạy SQL sau migration. Kỳ vọng quyền đọc đủ tám cột, không đọc permission_ref, không ghi. Kiểm tra index hợp lệ. Đếm dòng có thể dùng làm ứng viên, API còn lọc vòng đời, bằng chứng và quyền nguồn.
3. Chạy dry-run theo [báo cáo dữ liệu](SPRINT6_DATABASE_READINESS.md). Chỉ nhập các điểm được duyệt riêng với chứng cứ hiện hành. Không tự đổi trạng thái, không dùng tọa độ tâm tỉnh. Khi chưa có điểm, xác nhận giao diện của B xử lý danh sách rỗng trước khi quyết định mở.
4. Server Vercel cần `WORKSPACE_DB_PROVIDER=neon`, `WORKSPACE_RUNTIME_DATABASE_URL` của role giới hạn, `EVENTLINK_CATALOG_DB_FIRST_ENABLED=1` và cuối cùng `EVENTLINK_CATALOG_MAP_ENABLED=1`. Đặt đúng scope. Không ghi URL vào NEXT_PUBLIC hay đổi DATABASE_URL cũ. URL runtime sai sẽ bị từ chối. Deploy lại đúng SHA sau thay đổi. Không mở rộng `EVENTLINK_MANUAL_CATALOG_URLS` để vượt qua kiểm duyệt.
5. [0010](../../../migrations/neon/0010_discovery_review.sql) và [quyền gửi đề xuất](../../../ops/neon/discovery_review_grants.sql) là bước riêng cho hàng chờ. Không bắt buộc cho map. Không bật `EVENTLINK_VN_DISCOVERY_ENABLED`, WATCH_CRON_ENABLED hoặc lịch cron.

```sql
SELECT bool_and(has_column_privilege('eventlink_runtime',
  'public.workspace_catalog_locations', c, 'SELECT')) AS reads_all_eight
FROM unnest(ARRAY['event_id','venue','city','latitude_e6','longitude_e6',
                  'source_url','verified_at','expires_at']) AS c;
SELECT has_column_privilege('eventlink_runtime','public.workspace_catalog_locations',
                            'permission_ref','SELECT') AS reads_notes,
       has_any_column_privilege('eventlink_runtime','public.workspace_catalog_locations',
                                'INSERT,UPDATE') AS writes,
       has_table_privilege('eventlink_runtime','public.workspace_catalog_locations','DELETE') AS deletes;
SELECT indisvalid, indisready FROM pg_index
WHERE indexrelid='public.workspace_locations_bbox'::regclass;
SELECT count(*) AS candidates
FROM workspace_catalog_locations g JOIN workspace_events e
  ON e.id=g.event_id AND e.venue=g.venue AND e.city=g.city
WHERE g.verified_at<=now() AND g.expires_at>now()
  AND (e.ends_at>now() OR (e.ends_at IS NULL AND
    e.starts_at >= (date_trunc('day',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
                    AT TIME ZONE 'Asia/Ho_Chi_Minh')));
```

## 3. Smoke test

Trên trang cùng origin đã xác thực Preview hoặc trang vừa phát hành, mở DevTools. Chỉ dùng vùng công khai, không dùng vị trí thiết bị.

```js
const page = async body => {
  const r = await fetch('/api/catalog/map', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify(body)
  });
  const payload = await r.json();
  console.log(r.status, r.headers.get('cache-control'), payload.data?.events.length, payload.error?.code);
  return payload.data;
};
const bbox = [102,8,110,24];
const first = await page({bbox, limit:1});
if (first?.nextCursor) await page({bbox, limit:1, cursor:first.nextCursor});
await page({bbox, limit:21});
```

Kỳ vọng 200, no-store, tối đa một marker mỗi trang, không lặp ID, 400 khi limit 21. 200 và events rỗng hợp lệ khi chưa có tọa độ. GET /api/catalog/events?limit=1 và /api/concerts?limit=1 phải vẫn trả 200. Trên Preview thử thêm tắt cờ → 503. Không thử quá tải trên production. Nếu 503, đọc nhãn catalog_unavailable của route map để phân biệt catalog_disabled, map_disabled, database_config, database_permissions, database_schema và lỗi truy vấn. 429 kèm Retry-After là giới hạn đồng thời trong một instance.

## 4. Rollback

Gỡ cờ map hoặc đặt 0 rồi redeploy, hoặc chuyển về deployment trước có cờ tắt. Xác nhận POST trả 503 có kiểm soát và hai GET vẫn 200. Giữ DB, ledger và dữ liệu. Nếu cần thu hồi riêng quyền vừa cấp sau khi dừng người dùng phụ thuộc, dùng REVOKE SELECT trên đúng tám cột của grant 0009. Không đụng quyền catalog cũ. Khi nguồn bị thu hồi, ngừng hiển thị ngay, cô lập chính xác các điểm liên quan dưới quyền operator và kiểm tra lại trước khi mở. Danh sách thu hồi của dry-run không tự thay đổi DB.
