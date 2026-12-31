# Agent C · Database và dữ liệu · 29/12/2026

Base main `6c80f7ccd96629b4ec627d1d9882f53d5b94500d`. Commit dữ liệu, SQL và test [b51fdff271745489f6fa3c5d743c3820c19e6295](https://github.com/dinhvien04/EventLink_AI/commit/b51fdff271745489f6fa3c5d743c3820c19e6295). Báo cáo này nằm ở commit kế tiếp trên `fix/qa-c-neon`.

## Hạn sử dụng của catalog

Chạy [catalog_health.sql](../../../../ops/neon/catalog_health.sql) bằng tài khoản chỉ đọc trong Neon SQL Editor. Một SELECT, mỗi nguồn một dòng và một dòng ALL. Đếm suất có lịch còn hiển thị, gồm cả lịch tương lai, không phải số suất bắt đầu trong 24 hay 72 giờ. Đối chiếu ledger, URL chính xác và bằng chứng nhận diện theo danh sách mặc định của bản phát hành. Nếu có override hoặc nguồn tự động, phải đối chiếu lại chính sách runtime. Loại bản ghi không xác định được mốc ẩn khỏi dự báo và báo riêng ở undated.

Production chỉ SELECT. Tại 21:27:39 ICT, 29/12 có 29 suất, 13 concert, 10 thiếu giờ kết thúc gồm 4 concert, 0 không xác định mốc ẩn. Sổ nhập có 29 dòng, 29 event_id khác nhau và 29 cặp nguồn–suất khác nhau. Lần giảm kế tiếp lúc 22:30 ngày 30/12. Bảy trong 11 nguồn hết trong 72 giờ. Nguồn cuối là danang-2027-new-year-announcement.

| Mốc ICT | Còn hiển thị | Sau 24h | Sau 72h | Cảnh báo ALL |
|---|---:|---:|---:|---|
| 29/12/2026 21:27:39, đọc thực | 29 | 29 | 13 | OK |
| 01/01/2027 22:30, mô phỏng | 10 | 4 | 0 | DEPLETES_72H |
| 02/01 22:30 | 4 | 0 | 0 | DEPLETES_24H |
| 03/01 22:29:59 | 2 | 0 | 0 | DEPLETES_24H |
| 03/01 22:30:00 | 0 | 0 | 0 | EMPTY |

Tái hiện bằng cách thay `now()` trong CTE clock bằng mốc có offset, ví dụ `TIMESTAMPTZ '2027-01-03 22:30:00+07'`. Cùng truy vấn trên DB thử trống trả ALL bằng 0, EMPTY. Đây là báo cáo theo yêu cầu, không gửi thông báo. Đề xuất kiểm tra mỗi ngày, báo người duyệt khi còn dưới 72 giờ, ưu tiên khẩn khi dưới 24 giờ hoặc rỗng. Đọc cả cảnh báo từng nguồn kể cả khi ALL còn OK.

### Rà 10 suất thiếu giờ kết thúc

Đọc lại 5 URL ngày 29/12. Giữ nguyên cả 10 giá trị null. Nếu thiếu end, ứng dụng dùng 00:00 ICT ngày kế sau ngày bắt đầu làm mốc ẩn. Đây không phải giờ kết thúc đã xác minh.

| Suất | Bắt đầu ICT | Kết quả đối chiếu |
|---|---|---|
| [Concert Văn Quán](https://hanoigo.hanoi.gov.vn/event/chuong-trinh-countdown-chao-nam-moi-2027) | 31/12 21:30 | Nội dung xác nhận giờ bắt đầu. Không dùng 23:59 ở tiêu đề. |
| [Văn nghệ Bách Thuận](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) | 31/12 19:30 | Pháo hoa 21:00 là hoạt động khác. |
| [Countdown Cần Thơ](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) | 31/12 20:00 | Pháo hoa giao thừa không chứng minh giờ kết. |
| [Countdown Bách Thuận](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) | 01/01 00:00 | Chính mốc này bắt đầu suất mới. Ẩn lúc 00:00 ngày 02/01. |
| [Lễ công nhận làng nghề Bách Thuận](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) | 31/12 15:30 | Không suy ra từ giờ văn nghệ. |
| [Pháo hoa cầu Nguyễn Văn Trỗi](https://danang.gov.vn/web/dng/van-ban-chi-dao-ho-tro-phap-ly/-/to-chuc-2-diem-ban-phao-hoa-ky-niem-30-nam-ngay-thanh-pho-da-nang-truc-thuoc-trung-uong) | 01/01 00:00 | Tối đa 10 phút chỉ là giới hạn. |
| [Nghệ thuật Bình Dương](https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm) | 31/12 19:30 | Khung pháo hoa của thành phố không áp dụng cho sân khấu. |
| [Drone Ninh Kiều](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) | 30/12 21:00 | Chỉ có giờ bắt đầu. |
| [Hai suất nghệ thuật và 3D Cần Thơ](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) | 01/01 và 02/01, đều 19:00 | Tách ngày, không lấy giờ của hoạt động kế tiếp. |

Ba concert bắt đầu tối 31/12 có nguy cơ bị ẩn sớm nếu thực tế kéo qua giao thừa. Ngược lại, pháo hoa có thể còn hiển thị quá lâu. Ưu tiên xin giờ kết cụ thể từ đơn vị tổ chức.

### Batch 04

[Hồ sơ chờ duyệt](../../../data/research/nationwide-research-2026-12-29/pending/batch-04/REVIEW.md) có 7 READY_REVIEW, trong đó 2 concert, và 7 HOLD ghi riêng. SHA-256 của catalog-batch-04.json là `b317533a98fbf8cde053da91d4697ac5854b8cc1f06035a45a0d81bbf1b64f39`. Đã so 36 suất của 4 batch. SQLite thử riêng 6 suất lịch công lập với danh sách URL cục bộ trong tiến trình test, nhập lại cho kết quả replay. Suất báo chí bị chặn đúng trước khi Principal duyệt quyền secondary. Không thêm nguồn vào release, không import Neon. Batch chưa làm thay đổi dự báo trên.

## Durable Retry và dead-letter

Production không có dòng nào trong workspace_event_discovery_jobs ở lần đọc. Kết quả dưới đây là mô phỏng SQLite dùng store và worker hiện có với đồng hồ cố định qua năm mới, không gọi nhà cung cấp.

- Lịch ngày một lần ở 06:00 ICT. Ngày đầu 8 job lỗi tạm thời. Ngày hai 9 lượt claim gồm 8 job cũ, 1 job mới. Còn 7 job mới chưa thử. Ngày ba, 8 job đầu hết hạn sau 2 lần thử. Claim chuyển chúng sang dead nên report.dead bằng 0 nhưng health.dead bằng 8 và có DISCOVERY_DEAD_LETTER.
- Thử tách tạo kế hoạch khỏi xử lý. Seed 8 job lúc 06:00, seed lại thêm 0. Worker kiểm tra mỗi phút, khởi tạo lại adapter. Lỗi liên tục cho 8 lượt mỗi mốc phút 0, 1, 3, 7. Cả 8 vào dead ở lần thứ 4 trong TTL 48 giờ. Sau phục hồi, 8/8 job hôm sau hoàn tất ngay lần đầu và không chạy lại. Cảnh báo tồn đọng vẫn còn.
- Đề xuất chỉ tạo kế hoạch lúc 23:00 UTC ngày trước, xử lý riêng job đến hạn mỗi phút khi còn backlog. Giữ lease, giới hạn 9 lượt mỗi lần gọi, hạn dùng, Retry-After và quota hiện tại. Theo dõi health.dead và nhóm trạng thái qua [event_discovery_status.sql](../../../../ops/neon/event_discovery_status.sql), kể cả khi report.dead bằng 0. Không tự mở lại dead. Cần duyệt chi phí và kiểm tra độ trễ thực trước triển khai. Chưa đổi worker hoặc bật cron.

## Neon cô lập

Đã tạo và xóa đúng branch qa-c-neon-sprint-test, kiểm tra lại danh sách branch sau khi xóa. Dùng 6 DB mới, migration 0001–0008, guard theo từng bộ. Quyền quản trị fixture tách khỏi login runtime. Tên biến URL dưới đây đều có tiền tố EVENTLINK_ và trỏ tới tệp riêng, không dùng DATABASE_URL.

| DB và nhóm test | Guard hoặc nhận dạng | Biến tệp và điều kiện | Neon đạt |
|---|---|---|---:|
| eventlink_catalog_test_qac · catalog-database | workspace_catalog_test_guard = eventlink-catalog-test-v1 | CATALOG_TEST_URL_FILE | 1 |
| qa_c_common · neon.integration, gateway-cron, privacy-readiness | workspace_neon_test_guard = workspace-schema-test, SET LOCAL ROLE workspace_issue4_runtime cho ca giới hạn | NEON_TEST_URL_FILE, NEON_TEST_LIMITED_ROLE=1 | 5 |
| qa_c_runtime · runtime-role | workspace_neon_test_guard = workspace-runtime-role-test, login pooled qa_c_restricted riêng cùng DB | NEON_TEST_URL_FILE, NEON_RUNTIME_LOGIN_TEST_URL_FILE, NEON_TEST_RUNTIME_ROLE=1 | 3 |
| qa_c_smart · smart-neon.integration | workspace_smart_neon_test_guard = sprint4-notification-infra-test | SMART_NEON_TEST_URL_FILE | 1 |
| eventlink_integrated_verify_20261228 · nationwide-neon.integration | workspace_nationwide_test_guard = integrated-review-only, eventlink_runtime_p1_verify | NATIONWIDE_NEON_URL_FILE | 1 |
| lead2_sprint4_p1_verify · search-quota-neon.integration | current_user và session_user đều là eventlink_runtime_p1_verify qua pool | SEARCH_QUOTA_NEON_URL_FILE | 1 |

Lệnh theo từng dòng là `node --test --test-concurrency=1 tests/workspace/<tên>.test.ts`, truyền đủ tệp cùng dòng. Tổng 26 pass, 0 fail, 0 skip, gồm 12/12 ca Neon trước đây bị skip. Có kiểm tra rollback batch khi câu sau lỗi, tranh chấp lượt quota cuối, quyền DML và trigger, cách ly và xóa dữ liệu chủ sở hữu, replay ledger, gián đoạn giữa ghi queue và fanout, lease cũ và thu hồi consent. Không nới guard. Đã xóa tệp chứa thông tin kết nối.

### Kiểm tra migration và quyền

Đọc pg_class và pg_index. Production có 16 bảng workspace. DB qa_c_smart có 23 bảng ứng dụng và 1 guard. Chênh lệch 7 bảng ứng dụng, không chỉ riêng 2 bảng concert.

1. 0003 thêm artist_subscriptions, notification_delivery_preferences, notification_outbox và notification_attempts. Kiểm tra FK, opt-in, chỉ mục due.
2. 0004 thêm smart_notification_preferences, thay đổi ràng buộc notifications, khóa chủ sở hữu của watch, consent và unique dedupe. Cần kiểm tra dữ liệu cũ trước khi thay đổi ràng buộc.
3. 0005 thêm concert_notice_snapshots với PK nguồn và suất. 0006 thêm concert_notice_queue với PK candidate, hai chỉ mục từng phần due và expiry. Trên DB test có lần lượt 1 và 3 index hợp lệ. Cả hai bảng đều vắng trên production.
4. Đề xuất Principal rà soát trên bản sao mới, chạy đúng thứ tự 0003 → 0006 bằng role migration, đối chiếu quyền theo ops/neon và chạy lại bộ runtime qua pool trước khi phê duyệt. Không cấp DDL cho runtime. Không chạy DDL, GRANT hay thay đổi cờ production.

## Kiểm tra và phạm vi

- Node 24.24.0. Bản sao kiểm thử lấy mã nguồn và test tại SHA base, cài từ package.json bằng `npm install --no-audit --no-fund --fetch-retries=1 --fetch-timeout=25000 --ignore-scripts` do giới hạn tải lockfile. Không đưa lockfile sinh cục bộ vào PR. CI theo lockfile của repo vẫn cần xác nhận.
- `npm run lint`, `npm run typecheck`, `npm run build` đều exit 0.
- `node --no-warnings --test tests/workspace/{catalog-batch04,reviewed-schedule-release,catalog-activation,catalog-trust-revocation,auto-discovery-job,discovery-cadence,nationwide-discovery,notification-api,notification-infra,smart-notification-store,concert-release-integration,concerts}.test.ts` đạt 43 pass, 0 fail, 0 skip. Hai nhóm chạy tổng cộng 69 pass. Không có luồng giao diện thay đổi nên không chạy Playwright.
- Còn chờ Principal duyệt quyền nguồn, giờ kết thúc còn thiếu, lịch worker và migration. Không gửi cảnh báo thật, không deploy hoặc merge.

### Tệp trong PR

- `tests/workspace/discovery-cadence.test.ts`
- `tests/workspace/catalog-batch04.test.ts`
- `ops/neon/catalog_health.sql`
- `docs/data/research/nationwide-research-2026-12-29/pending/batch-04/REVIEW.md`
- `docs/data/research/nationwide-research-2026-12-29/pending/batch-04/catalog-batch-04.json`
- `docs/data/research/nationwide-research-2026-12-29/pending/batch-04/sources.json`
- `docs/testing/reports/qa-production/FIX_C.md`
