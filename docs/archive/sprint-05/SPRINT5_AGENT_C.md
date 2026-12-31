# Sprint 5 · Agent C

Nhánh `feat/sprint5-data-engine`, phụ thuộc PR #60 tại `735f462de2420a777610d8303d266d24d8663aa7`. Không merge trước PR nền.

## Bàn giao cho Principal · 31/12/2026

[PR #63](https://github.com/dinhvien04/EventLink_AI/pull/63) · [commit mã cuối a4636e8](https://github.com/dinhvien04/EventLink_AI/commit/a4636e8de44d5238570918fbd51cfe6dae7e4c6e) · [danh sách tệp thay đổi](https://github.com/dinhvien04/EventLink_AI/pull/63/files). Đầu nhánh hiện hành có tại [lịch sử commit](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint5-data-engine). Phần thay đổi gồm route map, auto-discovery, db, events, migrations 0009 và 0010, SQL vận hành, 6 tệp test sprint5, dữ liệu và tài liệu. Không đổi package, frontend, AI, cron schedule hay cấu hình production.

- **PASS** npm ci, lint, typecheck, npm test (29), build, git diff --check, bộ Node theo CI (285 đạt). Chạy thử phần chênh từ c2af62e trên bản sao #69 tại 9b7e35a, áp dụng sạch, 14/14 bài Sprint 5 và V4 đạt. Bộ Node toàn dự án trên bản ghép đạt 376, bỏ qua 12 bài Neon. Playwright trên nhánh #63 đạt 75/75 bằng Chromium 158 cài tạm ngoài repo sau khi trình duyệt hệ thống thiếu tệp thực thi và CDN Playwright trả 403. Không ghi vào nhánh tích hợp.
- **SKIPPED** 12 bài cần thông tin xác thực Neon thử nghiệm riêng. GitHub Actions chỉ kích hoạt PR vào main, nhánh này nhắm #60.
- **BLOCKED** Vercel báo thành công ở a4636e8. Hai GET trên alias Preview chuyển hướng đăng nhập, chưa xác minh HTTP 200 hoặc thay đổi cấu hình. Principal ghi nhận cấu hình catalog của Preview giới hạn ở nhánh cũ. Cần xác nhận phạm vi của cả ba biến trên đúng nhánh và chỉ dùng database thử nghiệm.
- **Tiếp tục** Principal lấy phần chênh sau c2af62e vào #69, giữ thay đổi Agent B và kiểm tra lại app phối hợp. Rà quyền từng nguồn, hai điểm, quyền runtime và giới hạn tài khoản trước khi cân nhắc kích hoạt. Chạy lại CI, không gắn Neon production vào Preview.
- **Rollback** Giữ cờ bản đồ và discovery tắt. Trở về bản ứng dụng trước thay đổi, không tự xóa bảng hay lịch sử. Nếu đã cấp quyền thử, thu hồi riêng quyền mới trên workspace_catalog_locations và workspace_discovery_review. Không bật lại cron cũ khi chưa rà đường ghi trực tiếp.

## Preview và quota

Principal xác nhận log #60 ghi catalog_disabled và database_config. Cần đặt riêng scope Preview với EVENTLINK_CATALOG_DB_FIRST_ENABLED=1, WORKSPACE_DB_PROVIDER=neon và WORKSPACE_RUNTIME_DATABASE_URL cho role tối thiểu ở DB test. Không dùng URL production. [Fixture V4](../v4/AGENT_C_V4_HANDOFF.md) không cần URL thật. Không thay cấu hình hoặc bật cron.

Tám truy vấn mỗi ngày, luân phiên đủ 34 tỉnh trong bảy ngày. Tháng hiện tại và kế tiếp theo ngày Việt Nam. Có kiểm tra hạn sự kiện trước khi nhận. Giữ cache tìm kiếm 5 phút, hạn 120/ngày, 600 tự động và 2.400 tương tác trong 3.000 lượt/tháng UTC. Bổ sung điều kiện trước khi dùng provider thật cho discovery tự động. Operator kiểm tra gói và trừ phần sử dụng ngoài hệ thống, đặt EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS dạng JSON có checkedAt ISO UTC mili giây tháng hiện tại, tavily và exa là trần nguyên dương cho tổng lượt của ứng dụng tháng đó. Thiếu xác minh thì không chạy provider đó. Trần thấp hơn không tự cấp phép chuyển Exa. Không có số dư tài khoản thật trong fixture.

Tavily tối đa 1.000 lượt trước Exa tối đa 2.000 lượt. Kết quả ít, lỗi tạm thời hoặc thiếu khóa không mở Exa. Đã thử tranh lượt cuối, backoff, thu hồi lease và dead-letter bằng fixture.

## API bản đồ cho Agent B

[PR phụ thuộc #63](https://github.com/dinhvien04/EventLink_AI/pull/63) · mốc discovery `8d3ec1f6`. Thêm migration Neon 0009 và grants SELECT trong ops/neon/catalog_location_grants.sql. API chỉ chạy khi catalog bật và EVENTLINK_CATALOG_MAP_ENABLED=1 sau migration. Chưa có điểm thực được duyệt, không điền tâm tỉnh. Dùng danh sách GET cũ nếu 503 hoặc chưa có điểm.

POST /api/catalog/map, cùng origin, application/json, không query string. Truyền bbox [west,south,east,north] và/hoặc near {latitude,longitude,radiusKm} sau khi người dùng cho phép. Bán kính 2/5/10/20/50 km. filters nhận SearchEventsRequest, limit 1–20, cursor từ data.nextCursor. Đặt lại cursor khi đổi vị trí hoặc bộ lọc. Trả data.events theo contract catalog với location {latitude,longitude,sourceUrl,verifiedAt,distanceKm}. distanceKm null nếu chỉ lọc hộp. Sắp xếp theo khoảng cách rồi ID, chỉ hộp thì theo ID. Có thể có trang thưa do kiểm tra quyền. Không lưu tọa độ cá nhân, không session, no-store.

Chỉ operator ghi tọa độ địa điểm đã kiểm chứng (đơn vị một phần triệu độ) kèm địa chỉ khớp lịch, URL HTTPS, mã quyền, ngày kiểm tra và hết hạn. Gỡ điểm khi thu hồi. Mốc này đã qua typecheck và 5 bài V4/map trong SQLite. Chưa áp migration Neon.

## Kiểm tra vị trí sau c2af62e

[Hai điểm chờ Principal duyệt](../../data/sprint5/locations.json) gắn đúng ID, thành phố và tên địa điểm của batch 04 và 05. Sân Mỹ Đình lấy P625 từ [Wikidata](https://www.wikidata.org/wiki/Q1150956), đổi độ/phút/giây sang phần triệu độ theo [CC0 cho dữ liệu có cấu trúc](https://www.wikidata.org/wiki/Wikidata:Licensing). [Sân bay Vân Đồn](https://ourairports.com/airports/VVVD/) dùng dữ liệu [Public Domain](https://ourairports.com/data/). Các điểm đại diện cho địa điểm, không chỉ lối vào hoặc sân khấu. Hạn kiểm tra đặt đến nửa đêm Việt Nam sau ngày diễn ra. Không có đường nhập tự động hoặc quyền đọc thông tin phê duyệt.

Đã chạy tests/workspace/sprint5-locations.test.ts trên SQLite. Chạy thêm PostgreSQL 17.12 local trống trong transaction, migration 0001–0009, runtime_role.sql, catalog_location_grants.sql, nhập lại hai batch bằng importer và đặt hai điểm bằng quyền chủ fixture. SET LOCAL ROLE eventlink_runtime đọc được hai điểm, tìm gần Mỹ Đình được một, sau hạn còn Vân Đồn, thu hồi nguồn còn 0. Không có INSERT trên bảng vị trí hoặc SELECT cột permission_ref. ROLLBACK và dừng instance thử nghiệm. Đây là kiểm tra SQL trực tiếp, chưa kiểm tra Neon HTTP. Giữ cờ bản đồ tắt đến khi duyệt.

## Nghiên cứu và dry-run · 31/12/2026

Sau [mốc vị trí](https://github.com/dinhvien04/EventLink_AI/commit/6f779ec19b6cca4d71970217c8c3549d17ab10c7), [lô Sprint 5](../../data/sprint5/events.json) có 124 ứng viên ở 19 tỉnh thành, 43 lịch bắt đầu tháng 1. Có 112 trận thuộc hai giải VPF vòng 14–21, hai hội xuân Chơn Thành và Yên Phong, 10 triển lãm SECC tháng 6. Lịch thiên về thể thao, không bao phủ hết các tháng hoặc tỉnh. Mỗi trận có mã riêng kèm giải. Không tách triển lãm nhiều ngày thành nhiều suất. Mỗi sourceId dẫn đến URL, thời điểm và phương pháp đối chiếu. Không tìm thấy xác nhận quyền lưu, hiển thị hoặc tự động thu thập từ 5 nguồn này. Hai hội xuân chỉ kiểm tra được chỉ mục, lịch dự kiến. Không suy ra giá, vé miễn phí hay khả năng mua vé.

HOLD 124, APPROVED 0, REJECTED 0 trong lô. Đối chiếu với 665 dòng nghiên cứu trước, cả HOLD, pending và các batch release. Loại khỏi lô các lịch trùng như hội hoa Nha Trang, giao lưu Tân Tri, hội chợ Hà Tĩnh, HawaExpo, ProPak và HortEx. So khớp tên chuẩn hóa và ngày không bắt được mọi bí danh. Cần kiểm tra thông báo điều chỉnh, địa điểm và giấy phép trước khi Principal chuyển từng lịch sang manifest riêng.

PASS `node --experimental-strip-types --test tests/workspace/sprint5-review.test.ts`. Thử riêng từng dòng với importer khi chưa có đăng ký nguồn được duyệt trong SQLite. Cả 124 bị chặn SOURCE_NOT_REVIEWED. Không ghi event, ledger hay quota. Không coi đây là kiểm tra nhập thành công hoặc cho phép tải tự động.

## Hàng chờ và vòng đời

Sau [mốc dữ liệu d769e72](https://github.com/dinhvien04/EventLink_AI/commit/d769e722e0bd0b6e9f631d3a2552d5b2feb88e69), đường cron mặc định chuyển sang chế độ chờ duyệt. Trước khi thử cron trên DB cô lập cần 0010 và ops/neon/discovery_review_grants.sql. Cron vẫn tắt. API tìm kiếm và bản đồ không cần 0010. Store gọi trực tiếp không có reviewOnly vẫn giữ hành vi cũ cho luồng nhập đã cho phép. Chỉ đường cron dùng reviewOnly mặc định.

- Khi lease hợp lệ, ghi đề xuất và hoàn tất job cùng transaction. Trùng nội dung cùng ngày, URL, quyền và phiên bản đối chiếu chỉ lưu một lần. Đợt sau có thể quan sát lại để có lịch sử. DIRECT chỉ mô tả nguồn tổ chức trực tiếp có địa điểm. Mọi đề xuất đều PENDING. Phân biệt NEW, CHANGE, PAUSE và CONFLICT. Không nhận nội dung HTML, giá hoặc tồn kho vào hàng chờ. Cột saved chỉ đếm bản ghi catalog, xem số đề xuất qua discovery_review_status.sql.
- Operator đối chiếu nguồn, quyền còn hạn và từng suất, kể cả nhiều suất cùng URL. Nếu đổi lịch, giữ sourceId, occurrenceKey và event.id của suất được xác nhận. Tạo manifest riêng kèm reviewRef ở commit duyệt, observedAt mới hơn và chứng cứ được kiểm tra lại. Dùng importReviewedCatalog hiện có. Không dùng ID tự sinh mới chỉ vì đổi giờ. Với nguồn chỉ cho phép hiển thị lịch, không tự thêm quyền trạng thái. Chỉ sau nhập, dùng discovery_review_confirm.sql với bốn tham số đã nêu trong tệp. Lệnh không tự nhập và chỉ khớp dữ kiện đã ghi. Nếu mất phản hồi, xem ledger và decision trước khi thử lại.
- Hạn đề xuất tối đa 30 ngày hoặc hạn quyền nếu sớm hơn. Operator chạy discovery_review_retention.sql sau khi kiểm tra số lượng. Nếu quyền rút sớm, dừng đọc, xóa các dòng theo permission_ref bị thu hồi và đánh giá lại quyền hiển thị. Giữ lịch sử nghiệp vụ riêng. Runtime không có quyền đọc, quyết định hoặc xóa đề xuất.
- Lịch hủy/hoãn có chứng cứ chính thức bị loại trước phân trang, kể cả bản đồ, concert. Chỉ chứng cứ lên lịch lại mới hơn từ cùng nguồn phục hồi. Vẫn đọc được lịch sử. Không suy hủy từ hết vé hoặc từ lỗi nhà cung cấp. Truy vấn web bỏ lịch hoãn/hủy và trạng thái mâu thuẫn. Đồng bộ các thay đổi khác dùng quy trình duyệt phía trên, không tự ghi đè từ kết quả tìm kiếm.

Đã kiểm thử lỗi hủy còn hiện trước khi sửa và xác nhận sau sửa. 10/10 fixture Sprint 5 đạt. PostgreSQL 17.12 local chạy 0001–0010, kiểm tra runtime chỉ INSERT các cột cho phép, hai job trùng cho một đề xuất, không chấp nhận trước import, chỉ xác nhận một lần sau import fixture và rollback. Đã thử lỗi thiếu bảng, phục hồi lease, đổi địa điểm, thu hồi nguồn và hoãn lịch. Không dùng DB hay quota thật.
