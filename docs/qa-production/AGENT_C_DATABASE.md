# Database QA · EventLink AI · Agent C

**29/12/2026, 21:01–21:07 giờ Việt Nam** (mẫu production, 14:01–14:07 UTC). Đối chiếu [main tại 6c80f7c](https://github.com/dinhvien04/EventLink_AI/commit/6c80f7ccd96629b4ec627d1d9882f53d5b94500d) với Neon main, database `neondb` theo [biên bản kích hoạt](../PRINCIPAL_CATALOG_PRODUCTION_ACTIVATION_2026-12-29.md).

**Danh mục hiện tại đạt kiểm tra toàn vẹn. Chưa đủ cơ sở xác nhận sẵn sàng chạy tự động.** Cả 29 sự kiện, gồm 13 concert, khớp dữ liệu đã duyệt. Nếu không bổ sung lịch mới, danh mục này sẽ hết sự kiện hiển thị lúc **22:30 ngày 03/01/2027 ICT**. Đây là kết quả mô phỏng trên 29 dòng hiện tại.

Production chỉ dùng SELECT, truy vấn metadata và EXPLAIN ANALYZE trên SELECT. Các mẫu lấy ở nhiều thời điểm, không giữ giao dịch dài. Không đọc dữ liệu người dùng, không lấy chuỗi kết nối, không gọi nhà cung cấp, không bật cron. Ghi thử trên SQLite cô lập và nhánh Neon tạm `qa-agent-c-db-test` (PostgreSQL 17). Đã xóa nhánh tạm và kiểm tra lại danh sách nhánh. Không thay đổi ứng dụng, migration hoặc quyền production.

## Ưu tiên xử lý

| Mức | Phát hiện và tác động | Đề xuất, tiêu chí kiểm tra lại |
|---|---|---|
| P1 trước khi bật discovery | Lịch [mẫu](../../ops/vercel/nationwide-cron.example.json) chạy một lần mỗi ngày lúc 06:00 ICT. Khi lỗi liên tục, cả 8 job ngày đầu hết hạn sau 2 lần thử. Job cũ chiếm chỗ của job mới. | Tách lịch tạo 8 job khỏi nhịp xử lý lại. Kiểm tra quota và quyền trước khi quyết định tần suất. Mô phỏng khả năng thử đủ 4 lần trong 48 giờ, không bỏ đói ngày mới. Cảnh báo theo số dead trong DB. |
| P1 trước khi bật thông báo concert | Production thiếu `workspace_concert_notice_queue` và `workspace_concert_notice_snapshots`. Hàng đợi discovery không thay thế luồng này. | Giữ tính năng phụ thuộc ở trạng thái tắt. Duyệt các migration 0003–0006, grants, quyền nguồn và kiểm thử đầu cuối trong staging trước khi triển khai. Đây là giới hạn của phạm vi kích hoạt hiện tại. |
| P1 vận hành nội dung | 29 sự kiện tập trung vào 30/12–03/01, 10 thiếu giờ kết thúc, trong đó 4 concert. Countdown chưa có giờ kết thúc có thể biến mất đúng giao thừa. | Rà nguồn để xác nhận giờ kết thúc. Không tự thêm giờ. Đặt cảnh báo số suất còn hiệu lực trong 24/72 giờ và chuẩn bị batch kế tiếp trước 03/01. |
| P2 dữ liệu | Trên bản sao, runtime ghi trực tiếp được dòng có tên trắng, category lạ, múi giờ sai, end trước start. Dòng thiếu cả hai mốc vượt qua riêng bộ lọc thời gian. | Chặn tại đầu vào và cân nhắc CHECK sau khi rà dữ liệu cũ. Kiểm tra tên sau trim, category, múi giờ, end > start khi có đủ mốc. Tách lead chưa có lịch khỏi danh mục công khai. |
| P2 quan sát và phân quyền | Chưa xác nhận endpoint pooled của deployment. Không có RLS trên 16 bảng workspace. Runtime có quyền sửa các dòng catalog. | Kiểm tra cấu hình đã che bí mật, theo dõi chờ kết nối khi tải cao. Rà phân tách role đọc và nhập. Duy trì kiểm thử cách ly người dùng ở repository. |

## Dữ liệu, quan hệ và sổ nhập

Đối chiếu bằng LEFT JOIN từ events tới imports, sources, meta và evidence. So theo ID với [ba batch và sources.json](../nationwide-research-2026-12-29/release/). Kiểm tra thêm số dòng từng bảng để phát hiện join nhân dòng hoặc thiếu liên kết. Tính lại SHA-256 từ từng item bằng quy tắc JSON sắp khóa của [importer](../../src/server/db/catalog-import.ts), trước chuẩn hóa. So mã blob GitHub tại review_ref với main.

| Batch | Dòng | Commit được ledger tham chiếu | SHA item khớp |
|---|---:|---|---:|
| 01 | 12 | [d7a283c](https://github.com/dinhvien04/EventLink_AI/commit/d7a283c12531ed27bbd69df8b3990e9aa6cc4c9c) | 12 |
| 02 | 11 | d7a283c | 11 |
| 03 | 6 | [c282d3e](https://github.com/dinhvien04/EventLink_AI/commit/c282d3ece429541a731440fc55993c2efcc88abc) | 6 |

- 29 ID khác nhau, 13 concert và 16 culture. Khớp tên, loại, đơn vị tổ chức, giờ, địa điểm, city, VN, Asia/Ho_Chi_Minh và URL. Không có end ≤ start, tiêu đề hay địa điểm trắng. Không thấy dòng nằm ngoài batch. Kiểm tra này xác nhận tính nhất quán với bản duyệt, không xác minh lịch trực tiếp tại địa điểm.
- 29 ledger, 0 mồ côi. Khớp source, occurrence, observed_at, review_ref và revision. updated_at khớp observed_at, observed_at ≤ imported_at. Khóa chính (source_id, occurrence_key), UNIQUE (source_id, event_id). Không có UNIQUE toàn cục theo suất giữa các nguồn. Xóa event sẽ cascade sang ledger nên không dùng ledger làm nhật ký bất biến.
- 11 nguồn loại event đều tắt đồng bộ và không giữ lease. 29 bằng chứng event_identity đúng URL, loại, thời điểm và nội dung so với manifest, gồm 23 official_organizer và 6 secondary. 13 meta khớp concert và nguồn, không có giờ mở bán hay bằng chứng nghệ sĩ trong meta. Không có offers, observations hoặc concert runs. Không thể suy ra giá, miễn phí hay tồn vé.
- 29 nhóm theo title, venue, city qua workspace_catalog_fold và starts_at, 0 nhóm trùng. Nếu chỉ so nơi, thành phố và giờ thì có 5 cặp ở phố đi bộ Bạch Đằng. Mỗi ngày có một không gian ẩm thực và một không gian văn hóa quốc tế cùng giờ. Giữ riêng. Chưa loại trừ mọi trường hợp đổi tên hoặc bí danh địa điểm.
- 16 bảng workspace, 45 index. 17 FK đã xác thực, 0 constraint chưa validate. 26 index trên 9 bảng catalog, concert, evidence, offers và jobs đều valid và ready. Cột thời gian chính dùng timestamptz, session QA là GMT. Ledger có CHECK độ dài revision 64, không tự tính lại mã. Jobs có PK (local_day, task_key), CHECK attempts 0–4, saved 0–12 và ràng buộc trạng thái với lease, finished_at.

## Tự ẩn, múi giờ và lịch qua đêm

[Quy tắc](../PRINCIPAL_EVENT_LIFECYCLE_2026-12-29.md) trong [TypeScript](../../src/lib/event-lifecycle.ts) và [SQL](../../src/server/db/catalog-lifecycle.ts) dùng end > now. Thiếu end thì giữ đến hết ngày bắt đầu theo UTC+7. Nếu thiếu cả hai mốc, riêng điều kiện này chấp nhận dòng vô thời hạn. Không có dòng như vậy trong production. Điều kiện bằng chứng còn áp dụng riêng ở catalog.

Tái nhập 3 batch vào SQLite và so tập ID từ queryCatalog phân trang 5 dòng với isDiscoveryVisible. Đếm listConcerts cùng giờ. Đối chiếu thêm SQL chỉ đọc trên Neon với thời điểm giả lập, không đổi đồng hồ hệ thống. Cột Neon ghi số sự kiện / concert.

| Thời điểm ICT | Catalog | Concert | Neon |
|---|---:|---:|---|
| 29/12/2026 21:02:44.593 | 29 | 13 | 29 / 13 tại thời điểm rà |
| 31/12 23:59:59.999 | 23 | 12 | 23 / 12 |
| 01/01/2027 00:00 | 18 | 9 | 18 / 9 |
| 01/01 00:10 | 17 | 8 | Chỉ test local |
| 01/01 00:14:59.999 | 17 | 8 | 17 / 8 |
| 01/01 00:15 | 13 | 4 | 13 / 4 |
| 03/01 22:30 | 0 | 0 | Chỉ test local |
| 04/01 00:00 | 0 | 0 | Chỉ test local |

Năm suất qua giao thừa có giờ kết thúc xác định. Một suất ẩn lúc 00:10, bốn suất ẩn lúc 00:15. Suất bắt đầu đúng 00:00 ngày 01/01 và thiếu end thuộc ngày mới. Các bộ lọc ngày rõ ràng vẫn lọc theo **ngày bắt đầu**, vì vậy lọc riêng 01/01 có thể bỏ qua suất diễn từ đêm trước. Sau khi tất cả ẩn, SQLite còn đủ 29 dòng, foreign_key_check không báo lỗi. Không đánh giá đồng hồ giao diện.

## Ghi thử, transaction và Durable Retry

| Thử nghiệm | Kết quả thực đo |
|---|---|
| Import ứng dụng trên SQLite | 29 imported, chạy lại 29 replayed. Mô phỏng lỗi bằng trigger chặn ledger ở item thứ hai. Sau lỗi còn đúng 1 event, 1 evidence và 1 ledger của item đầu. Bỏ trigger rồi nhập lại cho 1 replayed và 1 imported. Atomic theo **từng item**, không theo toàn tệp. Việc giữ quota nằm trước batch. |
| Neon tạm, rollback | INSERT event rồi INSERT ledger tham chiếu nguồn không tồn tại trong cùng transaction trả 23503. Truy vấn sau lỗi có 0 event thử còn sót. UPSERT lại 29 ledger với điều kiện observed_at mới hơn thay đổi 0 dòng. Tổng vẫn 29. Đây là SQL kiểm tra riêng, không phải chạy driver nhập trên Neon. |
| Neon tạm, discovery bằng eventlink_runtime | Seed hai lần cùng ngày và task chỉ tạo 1 dòng. Thử nhận sớm trả 0. Sau khi hết lease, token B bị từ chối khi C đã nhận. Sau lần 4 và hết lease, trạng thái dead, không nhận lại. Hai yêu cầu claim gửi song song trên một job khác với SKIP LOCKED cho 1 kết quả và 1 rỗng. |
| Neon tạm, thông báo | Chỉ tạo cấu trúc [0006](../../migrations/neon/0006_concert_notice_queue.sql) trên bản sao cho thử SQL riêng. Trùng candidate_key chỉ thêm một lần. Trạng thái pending, attempts=1, FANOUT_RETRY tồn tại sang transaction tiếp. Đặt trực tiếp biên lần 8, token cũ cập nhật 0 dòng, token mới đưa vào dead với RETRY_EXHAUSTED. Không còn dòng đến hạn. Không chạy chuỗi gửi thực tế, không gửi thông báo. |

[Discovery](../../src/server/auto-discovery/job.ts) và [store](../../src/server/db/discovery/store.ts) có lease 120 giây, tối đa 4 lần, TTL 48 giờ, 8 task/ngày và tối đa 9 lượt nhận mỗi invocation. Lỗi quyền hoặc quota xác định có thể vào dead ngay. [Queue thông báo](../../src/server/notifications/queue.ts) có giới hạn 8, thời hạn 24 giờ. Độ trễ cơ sở hai luồng bắt đầu 60 giây và tăng gấp đôi tới 1 giờ. Đây là thời điểm đủ điều kiện, cần worker gọi lại.

**Kịch bản lỗi liên tục** dùng runAutoDiscovery với retriever giả luôn ném lỗi, lúc 06:00 ICT ngày 30/12, 31/12 và 01/01. Lần lượt nhận 8, 9 và 9 job. Ngày hai có 7 job mới chưa được thử. Ngày ba có 8 job lứa đầu dead ở attempts=2 do hết hạn. Bộ đếm report.dead của lần chạy là 0 vì thao tác dọn diễn ra trong claimDue. Theo dõi health.dead và cảnh báo DISCOVERY_DEAD_LETTER, không chỉ report.dead. Production có 0 discovery jobs lúc rà. Không suy ra cấu hình lịch thực từ tệp mẫu. [Retention](../../ops/neon/event_discovery_retention.sql) là thao tác quản trị thủ công sau 30 ngày, chưa chạy.

## Hiệu năng và quyền

EXPLAIN (ANALYZE, BUFFERS) trên SELECT tương ứng phần chọn ứng viên, 1 mẫu mỗi truy vấn. Dữ liệu nhỏ, không phải p95 hay thời gian HTTP.

| Truy vấn | Thực thi | Kế hoạch |
|---|---:|---|
| Lọc thời gian, sắp starts_at và id, LIMIT 13 | 0,886 ms | Index Scan workspace_catalog_start, 7 hit và 1 read |
| [Catalog](../../src/server/db/catalog-search.ts) có EXISTS bằng chứng và danh sách URL secondary, LIMIT 13 | 0,149 ms | Seq Scan 29 evidence, tra PK events, top-N 26 kB, 64 hit |
| [Concert](../../src/server/db/concerts/catalog.ts) LEFT JOIN meta, LIMIT 21 | 0,113 ms | workspace_concert_events_start và meta PK, quicksort 26 kB, 32 hit |

Chưa có căn cứ thêm index ngay. [getCatalogEvents](../../src/server/db/catalog.ts) đọc theo nhóm tối đa 40 ID với 3 SELECT thay vì truy vấn theo từng dòng. Khi tăng dữ liệu, đo lại tỷ lệ quét lịch cũ, chi phí sort CASE của concert, tìm kiếm LIKE và GIN, cùng truy vấn có cursor. Cân nhắc thử ORDER BY starts_at NULLS LAST, id cho Postgres trong staging. Không xóa index chỉ vì bảng nhỏ.

- [Driver](../../src/server/db/neon.ts) dùng HTTP Neon serverless, không có Pool TCP do app quản lý trong adapter. Timeout 12 giây. Batch đọc dùng RepeatableRead, batch ghi Serializable. Helper thử lại tối đa 2 lần cho 40001/40P01. Không tự thử lại timeout có kết quả commit chưa rõ ở lớp driver. Chưa ép phát sinh hai SQLSTATE đó.
- max_connections=112. Mẫu 14:02 UTC có 2 client backend ở database và 0 idle in transaction. Mẫu khác lúc 14:06 có 3 phiên runtime. Không cộng hai mẫu. Chưa đo tải, chờ pool hoặc xác nhận host của biến triển khai. [Cách nhận diện endpoint pooled của Neon](https://neon.com/docs/connect/connection-pooling). [client.ts](../../src/server/db/client.ts) ưu tiên WORKSPACE_RUNTIME_DATABASE_URL, có thể dùng DATABASE_URL khi biến đầu vắng mặt. Xác minh role hiệu lực sau deployment, không ghi URI vào log.
- eventlink_runtime không sở hữu bảng workspace, không superuser, BYPASSRLS, CREATEDB, CREATEROLE hay CREATE ở DB/schema public. Có SELECT/INSERT/UPDATE trên events, không DELETE hoặc TRUNCATE. Không có quyền bảng ledger. UPDATE nguồn giới hạn 5 cột vận hành, không có enabled hay url. Discovery được SELECT/INSERT và UPDATE 8 cột trạng thái, không DELETE. Hai phép thử ở nhánh tạm trả 42501 khi đọc ledger và UPDATE enabled với WHERE false.
- Không bảng workspace nào bật [RLS](https://www.postgresql.org/docs/17/ddl-rowsecurity.html). Chưa kiểm thử xuyên tài khoản trên production. Không cấp credential runtime cho trình duyệt. Quyền cập nhật rộng làm tăng tác động của lỗi ghi nhầm dù importer có chặn dữ liệu sai.

## Phạm vi tái lập

Node 24.24.0 trên bản trích từ SHA nêu trên. Tám tệp test trong [tests/workspace](../../tests/workspace) chạy với node --test, gồm auto-discovery-job, event-lifecycle, catalog-database, catalog-trust-revocation, nationwide-discovery, nationwide-neon.integration, notification-infra và smart-notification-store. **24 pass, 0 fail, 2 skip**. Hai ca Neon yêu cầu URL database có guard riêng, không dùng URL production thay thế. Sandbox thiếu gói @neondatabase/serverless nên bộ local dùng module chặn kết nối, ném lỗi nếu gọi driver. Không sửa mã nguồn dự án. Các kiểm tra Neon thật dùng connector SQL riêng. Các ca đối soát batch, thời gian, lỗi trigger và nhịp chạy ba ngày ở trên là kiểm tra bổ sung ngoài 26 ca.

Để kiểm tra lại số lượng theo từng mốc ở trên, thay hằng UTC trong truy vấn chỉ đọc sau. Đây là điều kiện thời gian riêng, chưa áp dụng kiểm tra quyền nguồn.

```sql
WITH clock AS (SELECT timestamptz '2026-12-31 17:15:00+00' AS t)
SELECT count(*) AS visible,
       count(*) FILTER (WHERE category = 'concert') AS concerts
FROM workspace_events CROSS JOIN clock
WHERE ends_at > t
   OR (ends_at IS NULL AND
       (starts_at IS NULL OR starts_at >= date_trunc('day', t, 'Asia/Ho_Chi_Minh')));
```
