# Sprint 8 · Dữ liệu và tự động hóa

Nhánh `feat/sprint8-data-automation` từ `3b606d7` sau PR #88. Báo cáo theo từng mốc. Không có thao tác trên production.

## 1. Giá và định danh

- Parser dùng chung cho JSON-LD trong HTML và JSON có cấu trúc. Đọc giá nguyên VND có nhóm hàng nghìn, PriceSpecification đơn giản và các hạng Offer lồng có tên. Từ chối giá mâu thuẫn, giá có điều kiện hoặc thiếu bằng chứng. Không suy ra loại chỗ từ GA/VIP, không kế thừa tồn vé từ AggregateOffer.
- Giữ hàm tạo ID và ưu tiên 12 mục cấp trên trước khi mở rộng hạng con. Không mở rộng đồ thị từ xa. Kiểm tra riêng 499.999, 500.000 và 500.001 với trần 499.999.
- 115/115 test events đạt ở mốc này. Dùng fixture tổng hợp. Discovery chỉ có quyền lịch vẫn loại vé. Bản sửa parser không tự điền giá vào 8 suất thiếu giá trên production.

## 2. Đồng bộ tăng dần

- Mở rộng 8 tác vụ hiện có. Luân phiên cụm địa danh giữa concert và sự kiện trong 14 ngày. Khóa theo ngày Việt Nam và shard, lease 120 giây, tối đa 3 worker, 9 lần claim mỗi invocation, 4 lần thử có backoff. Không đổi khóa hoặc migration.
- Cờ mới mặc định tắt. `EVENTLINK_DISCOVERY_DRY_RUN=1` trả kế hoạch sau xác thực, không mở DB. `EVENTLINK_DISCOVERY_RECHECK_ENABLED=1` luân phiên tối đa một URL cũ hơn 24h mỗi shard trong tối đa 512 URL cũ nhất, loại nguồn collector đã đăng ký, bắt buộc có quyền đọc định kỳ riêng. Dùng chung 6 request HTTP mỗi shard, 80 lượt/ngày. Không có cam kết đọc hết nếu nhiều URL bị chặn hoặc quá hạn. Hủy request dừng nhận việc và trả lease về retry trước khi commit, không thu hồi request đang chạy.
- Chỉ ghi hàng chờ 0010, gồm cả hoãn và hủy. Không xuất bản tự động. Số liệu từng invocation gồm lượt đọc, lỗi, ngoài vùng, ngoài thời gian, thiếu chứng cứ, xung đột, thiếu giá và tỷ lệ trùng nội bộ từng shard trên số bản ghi qua lọc. Không tính trùng chéo shard trong tỷ lệ này.

## 3. Tìm kiếm và AI

- Tìm concert theo thành phố và giá ở lượt đầu không cần cấu hình model. Nhận HN, TPHCM, tên không dấu và địa danh cũ. Dùng cùng quy tắc mở rộng tỉnh một chiều cho catalog và lọc kết quả. Không mở rộng truy vấn Phan Thiết ra toàn Lâm Đồng.
- Giữ nguyên trần giá nghiêm ngặt, kiểm tra chứng cứ giá tại bước chiếu catalog. Khi không có kết quả, bật catalog-first và còn thời gian, một lần đọc catalog tối đa 750 ms có thể trả tối đa ba lịch tham khảo theo đúng thành phố và ngày. Chỉ nhận lịch không có bất kỳ giá nào, loại tìm miễn phí. Chỉ gửi tiêu đề, thời gian và bằng chứng lịch, gắn nhãn nguồn thứ cấp nếu có. Không thêm vào events, ID lưu, ngữ cảnh chọn vé hoặc lập kế hoạch. Không gọi thêm provider.
- Giữ giới hạn bền vững 1.000 Tavily, 2.000 Exa, tổng 3.000 mỗi tháng UTC, 600 tự động, 2.400 tương tác. Hết quota chính hoặc tín hiệu hết credit mới dùng Exa. Không chuyển vì timeout hoặc kết quả rỗng. Giữ chia sẻ request đang chạy và cache hit có TTL, kiểm lại quyền và thời hạn trên catalog.
- Mốc kiểm thử cục bộ 760 đạt, 12 bỏ qua, không lỗi. Trong đó có fixture timeout, rỗng, chưa giá, đắt, hết hạn, từ chối nguồn và khớp không gọi provider.

## 4. Vận hành, HOLD và bản đồ

- [Báo cáo offline](../data/sprint8/offline.json) lúc 07:00 ICT 01/01/2027. Chạy lại 69 bản ghi từ release 01–07 trong SQLite được 49 lịch còn hiển thị, 8 concert, 0 có giá. Khi provider giả lập trả rỗng, truy vấn Hà Nội dưới 500k qua concierge và controller có hai lịch tham khảo từ release, không có kết quả đạt giá. Không xác nhận tồn vé. Mốc production 2/49 điểm do Principal cung cấp. Offline không nạp quyền tọa độ nên báo 0.
- Đối chiếu 166 hồ sơ với 69 lịch đã nhập và 665 dòng từ 8 manifest nghiên cứu cũ. Nhóm hiện tại gồm 132 thiếu quyền, 32 chưa xác minh, 2 thiếu ngày. Cả 166 thiếu quyền lưu và hiển thị, 4 thiếu giờ, không có lịch xác định hết hạn tại mốc kiểm tra. Cặp s5-c-79-121 và s5-c-79-124 là Grindtech và Coatings cùng giờ và địa điểm, giữ riêng để duyệt. Không có hồ sơ đủ điều kiện tạo READY_IMPORT. Không cộng trạng thái cũ vào hàng đợi.
- Web chỉ đối chiếu mẫu. [VPF TB9](https://vpf.vn/wp-content/uploads/2026/12/2026-12-19-Lich-thi-dau-kem-theo-TB-340-Thong-bao-so-9-Giai-VDQG-2026-27.pdf) có lịch vòng đấu. [Chơn Thành](https://chonthanh.dongnai.gov.vn/vi/news/van-hoa-xa-hoi/phuong-chon-thanh-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-nam-2027-1785.html) ghi lịch dự kiến. [Chính sách VNSO](https://www.vnso.org.vn/vi/chinh-sach-ve) đề cập hoàn hủy vé. Chưa tìm thấy quyền tái sử dụng tương ứng. Trang Duy Mạnh của Trixie chuyển về trang chủ, Yên Phong không truy cập được. Không cấp grant.
- Bản đồ dùng cursor tối đa 20 điểm/trang và danh sách khi thiếu điểm, khớp tên địa điểm và thành phố với suất diễn. Giữ kiểm tra nguồn, thời hạn và digest từng suất kể cả khi tái sử dụng venue 0011. Chạy dry-run bên dưới cho 3 hồ sơ điểm được 2 PENDING_REVIEW và 1 MISSING_OR_INACTIVE, mã thoát 2 đúng cơ chế chặn. Principal đối chiếu hồ sơ hiện hành, giấy phép, revision và tọa độ chính xác, duyệt digest theo eventId và thời hạn, chạy lại trước khi áp dụng. Không điền tâm tỉnh.
- Báo cáo đếm venue theo bộ tên và thành phố, kiểm tra tối đa 100 trang mỗi lượt danh sách và bản đồ. Nếu truncated thì số đếm chưa đầy đủ. Hạn mức trên sổ nội bộ là trần riêng, không cộng các cột, không thay thế số dư tài khoản. Báo cáo nguồn gồm collector đã bật, lỗi, lần thành công gần nhất, các lượt thất bại và trạng thái hàng đợi còn lưu. Xem thêm log tổng hợp EVENTLINK_AUTO_DISCOVERY cho lý do loại và tỷ lệ trùng theo lượt. Không lưu hội thoại.

```sh
node scripts/sprint8-report.ts --offline 2027-01-01T00:00:00.000Z
node scripts/review-holds.ts 2027-01-01T00:00:00.000Z
node scripts/dry-run-catalog.ts docs/data/sprint6/venues-verified.json docs/data/sprint6/ready-import.json
node scripts/dry-run-discovery.ts
```

## 5. Principal và rollback

1. Không có migration mới. Trên Neon thử nghiệm độc lập kiểm tra schema hiện có đến 0010, đặc biệt 0008 jobs, 0009 locations, 0010 review và quyền tối thiểu trong ops/neon. 0011 chỉ dùng sau backfill và xác nhận nếu bật `EVENTLINK_CATALOG_RELATIONS_ENABLED`. Không cấp quyền duyệt cho cron. Chạy 12 test Neon cách ly với các guard của repo và `node scripts/sprint8-report.ts --read-only` bằng `WORKSPACE_RUNTIME_DATABASE_URL` có quyền SELECT chuyên biệt. Môi trường phải có cùng cấu hình tin cậy với ứng dụng.
2. Trên Vercel Preview riêng xác nhận `EVENTLINK_CATALOG_DB_FIRST_ENABLED`, `EVENTLINK_MANUAL_CATALOG_URLS`, `EVENTLINK_OFFICIAL_ORGANIZER_HOSTS`, `EVENTLINK_AUTHORIZED_SELLER_HOSTS`. Chạy scripts/smoke-preview.ts. Đối chiếu quyền hiển thị, thu thập tự động, vé và địa điểm riêng biệt. Hai khóa `TAVILY_API_KEY`, `EXA_API_KEY` không thuộc PR. Giữ `EVENTLINK_PROVIDER_CALLS_PER_MONTH` tối đa 3000 và `EVENTLINK_PROVIDER_CALLS_PER_DAY` tối đa 120, tắt tính phí vượt mức.
3. Sau phê duyệt cấu hình `EVENTLINK_AUTO_DISCOVERY_PROVIDER_GRANTS` cho scheduled_search, `EVENTLINK_AUTO_DISCOVERY_SOURCE_GRANTS` cho scheduled_read_store_display và `EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS` với checkedAt ISO tháng UTC hiện tại cùng giới hạn tavily, exa đã kiểm toán. Kiểm tra lại hàng tháng. Dùng `CRON_SECRET` server-only. Trước khi đặt lịch, thử GET /api/events/cron có bearer với dry-run và `EVENTLINK_VN_DISCOVERY_ENABLED=1`. Khi đủ quyền mới tắt dry-run, thử một lượt, xem review và quota, rồi Principal quyết định lịch 23:00 UTC cho 06:00 ICT và lượt xử lý retry trong hạn 48 giờ. Dry-run không xác nhận kết nối hay grant.
4. Cập nhật giá và trạng thái qua collector hiện có với registry duyệt từng nguồn, `EVENTLINK_CONCERT_COLLECTION_PERMISSIONS` và `CONCERT_CRON_ENABLED` cho /api/concerts/cron. Không kích hoạt nguồn chỉ được phép đăng lịch. Lịch kết thúc ẩn theo endsAt hoặc hết ngày Việt Nam nếu thiếu giờ kết thúc. Hoãn và hủy cần bằng chứng, khôi phục cần lịch rõ ràng mới hơn. Giữ ID lịch, vé và watchlist. Chưa kiểm thử provider thật, cron, quyền Neon hay Vercel.
5. Dừng bằng cách tắt lịch, đưa cả hai cờ cron và recheck về 0, chờ lease hết hạn, xem dead-letter cùng ops/neon/event_discovery_status.sql. Không reset quota, không xóa lịch hay phát lại hàng loạt. Có thể khôi phục bản #88, không phải hạ schema. Nếu đã duyệt dữ liệu ngoài PR cần xử lý theo ledger riêng.

## 6. Đối chiếu 9 issue mở

| Issue | Bằng chứng và đề xuất |
|---|---|
| #1 | Có integration.ts, gateway và cron bearer, gateway-cron.test.ts. Đề xuất đóng phần điều phối. |
| #2 | frontend.spec.ts, workspace-privacy.spec.ts và qa-a.spec.ts kiểm tra chi tiết, xóa và truy cập. Đề xuất đóng phạm vi giao diện sau xác nhận của Principal. |
| #3 | event-gateway.ts, catalog-database.test.ts và gateway-cron.test.ts kiểm tra đọc lại, lưu, xác minh. Đề xuất đóng phần backend GitHub. |
| #4 | Giữ mở chờ bằng chứng vai trò Neon, xóa dữ liệu và quota trên DB độc lập. |
| #7 | Gateway đã dùng catalog có kiểm tra quyền, giữ mở kiểm tra Neon với role giới hạn. |
| #10 | concerts.spec.ts kiểm tra Hub, lịch, lịch sử giá và liên kết. Có thể đóng phần UI, giữ kiểm tra hành trình thật trong #12. |
| #12 | Giữ mở cho collector đã cấp quyền, theo dõi giá, thông báo và vận hành thật. |
| #70 | Giữ mở vì chưa có quyền nhập thêm concert hay phê duyệt điểm mới. |
| #71 | Đã có smoke-preview.ts và sprint6-production.spec.ts, giữ mở đến khi có Preview và DB cách ly cho đúng SHA. |

## 7. Tệp và kiểm thử

- Sửa src/server/events/{extraction,service}.ts, ai/{constraints,controller,unpriced}.ts, auto-discovery/{plan,refresh,job,port,retrieve}.ts, db/{catalog-search,discovery/review}.ts và src/lib/{catalog-location,concierge,concierge-runtime}.ts. Thêm tên cấu hình trong .env.example, scripts/sprint8-report.ts, docs/data/sprint8/offline.json, cập nhật chỉ mục dữ liệu, trạng thái và bảng việc.
- Regression tại tests/events/sprint8-pricing.test.ts, tests/ai/sprint8-schedules.test.ts và tests/workspace/sprint8-{sync,report}.test.ts. Lint, typecheck, build đạt. Node 765 đạt, 12 Neon tự bỏ qua, 0 lỗi. npm test 174 đạt đã gồm trong Node. Chromium 128/128 ở lượt đầu. Xem Actions của SHA cuối cho lượt xác nhận.
- RAG offline recall@5 18/18, đúng hướng dẫn và URL 17/18, intent tĩnh 27/28. Audit từ chối đầu vào rỗng và nhận 2/2 dòng fixture từ hướng dẫn công khai. Không đo chất lượng model thật.
