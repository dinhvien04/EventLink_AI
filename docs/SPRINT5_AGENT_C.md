# Sprint 5 · Agent C

Nhánh `feat/sprint5-data-engine`, phụ thuộc PR #60 tại `735f462de2420a777610d8303d266d24d8663aa7`. Không merge trước PR nền.

## Preview và quota

Principal xác nhận log #60 ghi catalog_disabled và database_config. Cần đặt riêng scope Preview với EVENTLINK_CATALOG_DB_FIRST_ENABLED=1, WORKSPACE_DB_PROVIDER=neon và WORKSPACE_RUNTIME_DATABASE_URL cho role tối thiểu ở DB test. Không dùng URL production. [Fixture V4](AGENT_C_V4_HANDOFF.md) không cần URL thật. Không thay cấu hình hoặc bật cron.

Tám truy vấn mỗi ngày, luân phiên đủ 34 tỉnh trong bảy ngày. Tháng hiện tại và kế tiếp theo ngày Việt Nam. Có kiểm tra hạn sự kiện trước khi nhận. Giữ cache tìm kiếm 5 phút, hạn 120/ngày, 600 tự động và 2.400 tương tác trong 3.000 lượt/tháng UTC. Bổ sung điều kiện trước khi dùng provider thật cho discovery tự động. Operator kiểm tra gói và trừ phần sử dụng ngoài hệ thống, đặt EVENTLINK_AUTO_DISCOVERY_ACCOUNT_LIMITS dạng JSON có checkedAt ISO UTC mili giây tháng hiện tại, tavily và exa là trần nguyên dương cho tổng lượt của ứng dụng tháng đó. Thiếu xác minh thì không chạy provider đó. Trần thấp hơn không tự cấp phép chuyển Exa. Không có số dư tài khoản thật trong fixture.

Đã kiểm tra 29 test discovery, quota, retry và dead-letter. Đang triển khai kiểm duyệt lịch, API bản đồ và nghiên cứu.

## API bản đồ cho Agent B

[PR phụ thuộc #63](https://github.com/dinhvien04/EventLink_AI/pull/63) · mốc discovery `8d3ec1f6`. Thêm migration Neon 0009 và grants SELECT trong ops/neon/catalog_location_grants.sql. API chỉ chạy khi catalog bật và EVENTLINK_CATALOG_MAP_ENABLED=1 sau migration. Chưa có điểm thực được duyệt, không điền tâm tỉnh. Dùng danh sách GET cũ nếu 503 hoặc chưa có điểm.

POST /api/catalog/map, cùng origin, application/json, không query string. Truyền bbox [west,south,east,north] và/hoặc near {latitude,longitude,radiusKm} sau khi người dùng cho phép. Bán kính 2/5/10/20/50 km. filters nhận SearchEventsRequest, limit 1–20, cursor từ data.nextCursor. Đặt lại cursor khi đổi vị trí hoặc bộ lọc. Trả data.events theo contract catalog với location {latitude,longitude,sourceUrl,verifiedAt,distanceKm}. distanceKm null nếu chỉ lọc hộp. Sắp xếp theo khoảng cách rồi ID, chỉ hộp thì theo ID. Có thể có trang thưa do kiểm tra quyền. Không lưu tọa độ cá nhân, không session, no-store.

Chỉ operator ghi tọa độ địa điểm đã kiểm chứng (đơn vị một phần triệu độ) kèm địa chỉ khớp lịch, URL HTTPS, mã quyền, ngày kiểm tra và hết hạn. Gỡ điểm khi thu hồi. Mốc này đã qua typecheck và 5 bài V4/map trong SQLite. Chưa áp migration Neon.

## Kiểm tra vị trí sau c2af62e

[Hai điểm chờ Principal duyệt](data/sprint5/locations.json) gắn đúng ID, thành phố và tên địa điểm của batch 04 và 05. Sân Mỹ Đình lấy P625 từ [Wikidata](https://www.wikidata.org/wiki/Q1150956), đổi độ/phút/giây sang phần triệu độ theo [CC0 cho dữ liệu có cấu trúc](https://www.wikidata.org/wiki/Wikidata:Licensing). [Sân bay Vân Đồn](https://ourairports.com/airports/VVVD/) dùng dữ liệu [Public Domain](https://ourairports.com/data/). Các điểm đại diện cho địa điểm, không chỉ lối vào hoặc sân khấu. Hạn kiểm tra đặt đến nửa đêm Việt Nam sau ngày diễn ra. Không có đường nhập tự động hoặc quyền đọc thông tin phê duyệt.

Đã chạy tests/workspace/sprint5-locations.test.ts trên SQLite. Chạy thêm PostgreSQL 17.12 local trống trong transaction, migration 0001–0009, runtime_role.sql, catalog_location_grants.sql, nhập lại hai batch bằng importer và đặt hai điểm bằng quyền chủ fixture. SET LOCAL ROLE eventlink_runtime đọc được hai điểm, tìm gần Mỹ Đình được một, sau hạn còn Vân Đồn, thu hồi nguồn còn 0. Không có INSERT trên bảng vị trí hoặc SELECT cột permission_ref. ROLLBACK và dừng instance thử nghiệm. Đây là kiểm tra SQL trực tiếp, chưa kiểm tra Neon HTTP. Giữ cờ bản đồ tắt đến khi duyệt.

## Nghiên cứu và dry-run · 31/12/2026

Sau [mốc vị trí](https://github.com/dinhvien04/EventLink_AI/commit/6f779ec19b6cca4d71970217c8c3549d17ab10c7), [lô Sprint 5](data/sprint5/events.json) có 124 ứng viên ở 19 tỉnh thành, 43 lịch bắt đầu tháng 1. Có 112 trận thuộc hai giải VPF vòng 14–21, hai hội xuân Chơn Thành và Yên Phong, 10 triển lãm SECC tháng 6. Lịch thiên về thể thao, không bao phủ hết các tháng hoặc tỉnh. Mỗi trận có mã riêng kèm giải. Không tách triển lãm nhiều ngày thành nhiều suất. Mỗi sourceId dẫn đến URL, thời điểm và phương pháp đối chiếu. Không tìm thấy xác nhận quyền lưu, hiển thị hoặc tự động thu thập từ 5 nguồn này. Hai hội xuân chỉ kiểm tra được chỉ mục, lịch dự kiến. Không suy ra giá, vé miễn phí hay khả năng mua vé.

HOLD 124, APPROVED 0, REJECTED 0 trong lô. Đối chiếu với 665 dòng nghiên cứu trước, cả HOLD, pending và các batch release. Loại khỏi lô các lịch trùng như hội hoa Nha Trang, giao lưu Tân Tri, hội chợ Hà Tĩnh, HawaExpo, ProPak và HortEx. So khớp tên chuẩn hóa và ngày không bắt được mọi bí danh. Cần kiểm tra thông báo điều chỉnh, địa điểm và giấy phép trước khi Principal chuyển từng lịch sang manifest riêng.

PASS `node --experimental-strip-types --test tests/workspace/sprint5-review.test.ts`. Thử riêng từng dòng với importer khi chưa có đăng ký nguồn được duyệt trong SQLite. Cả 124 bị chặn SOURCE_NOT_REVIEWED. Không ghi event, ledger hay quota. Không coi đây là kiểm tra nhập thành công hoặc cho phép tải tự động.
