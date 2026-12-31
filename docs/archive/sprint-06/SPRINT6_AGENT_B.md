# Sprint 6 · Agent B · Bản đồ và địa điểm

[PR #74](https://github.com/dinhvien04/EventLink_AI/pull/74) từ `feat/sprint6-map-experience` vào main. Base `35c1466f73b8ab8233d8ec029c74a62923084436`. Xem [commit mới nhất](https://github.com/dinhvien04/EventLink_AI/commits/feat/sprint6-map-experience) và [CI theo SHA](https://github.com/dinhvien04/EventLink_AI/pull/74/checks). Principal kiểm soát việc tích hợp và phát hành.

## Kết quả

- `5374b03` dùng chung quy tắc tỉnh và địa danh của catalog. Tìm tỉnh Quảng Ninh nhận cả các địa danh trực thuộc có trong bảng ánh xạ. Chiều ngược lại không tự gán thành phố. Lập chỉ mục ô 46 px để gom cụm, giữ điểm đầu và thứ tự khi các cụm giao nhau.
- `48741b4` thêm nút vừa khung các ghim trong kết quả đã tải. Nút toàn quốc đóng popup, ngừng chế độ gần tôi và giữ bộ lọc. Danh sách mobile có thể thu gọn. Chuyển suất cùng tọa độ từ popup. Giữ thao tác chi tiết, đồng bộ lựa chọn với danh sách và quay lại như #72.
- Giữ luồng GET catalog và POST bản đồ độc lập. Tối đa 4 trang × 20 mỗi luồng trong một lượt. 503 giữa chừng giữ trang đã tải và bộ lọc. Thử lại bản đồ từ cursor gặp lỗi do người dùng chủ động. HTTP 200 trống có thông báo riêng. Không tự lặp khi gặp lỗi hoặc 429. Chỉ hiện chỉ đường khi có tọa độ kèm nguồn.
- Tắt yêu cầu GPS khi thiếu điểm, đang tải hoặc lỗi bản đồ. Bỏ qua kết quả GPS đến muộn sau khi hủy hoặc chuyển sang bộ lọc thủ công. Tính và sắp xếp khoảng cách trên thiết bị với các bán kính 2/5/10/20/50 km. Vị trí cá nhân không nằm trong body, URL hoặc trạng thái quay lại. Chuyển chế độ định vị sẽ tạo lại khung bản đồ và tắt lớp đường phố.
- Giữ Leaflet và hình học cục bộ trong mô-đun tải động. Không thêm dependency, dịch vụ hoặc prefetch liên kết chi tiết. Lớp đường phố chỉ tải khi bật. Máy chủ tile có thể biết vùng đang xem khi người dùng bật lớp đó. Khi điểm đến từ OSM, ghi công OSM ngay trên nền cục bộ. Kiểm tra chồng nhãn theo tọa độ chiếu khi thay đổi mức zoom.
- `350b076` đối chiếu [tập địa điểm và quyền](SPRINT6_VENUE_COORDINATES.md). Trong 66 ID production, 13 lịch khớp 8 địa điểm, 53 lịch chờ nguồn. Tất cả nằm ngoài runtime. Chưa duyệt hoặc nhập tọa độ.

## Bằng chứng và giới hạn

| Kiểm tra | Kết quả |
| --- | --- |
| Production chỉ đọc, 31/12/2026 | GET 4 trang, 66 lịch. POST /api/catalog/map với bbox toàn quốc trả 503 SERVICE_UNAVAILABLE. Không truyền GPS |
| Cục bộ Node 24.24.0 | PASS npm ci, npm run lint, npm run typecheck, npm test 125/125, npm run build, git diff --check |
| Regression theo workflow | PASS 382, FAIL 0, SKIPPED 12 bài Neon cần DB riêng. Bộ npm test đã nằm trong số này |
| [CI 350b076](https://github.com/dinhvien04/EventLink_AI/actions/runs/52910622335) | PASS gồm 109/109 Playwright trước khi thêm ca kiểm tra nhãn. Kết quả của commit cuối ghi tại PR |
| Tích hợp #77 tại 6fb9cd0 trên bản ghép tạm | PASS 4/4 với SQLite bộ nhớ. Client mappedPage gọi handler POST thật qua fetch nội bộ. Tắt cờ trả 503, bật cờ trả 13 lịch, lọc Hà Nội còn 6. Đổi địa điểm và hết hạn loại ghim |
| Mô phỏng lại 66 lịch trên Chromium | PASS 320, 375, 390, 768, 1024, 1440, 1920 px, giảm chuyển động. Dùng snapshot public và 13 lịch có điểm trong phản hồi thử nghiệm. Không tràn ngang. Thử 503 rồi khôi phục, 4 GET và 2 POST, Quảng Ninh 9 lịch, chuyển giữa 4 suất xiếc, không có lỗi trang. Nhìn thấy chữ Hà Nội bị ghim che trước khi chỉnh nhãn |
| Vercel Preview | BLOCKED do /map trả 302 sang SSO. Trạng thái build không chứng minh dữ liệu đã hoạt động |
| Thiết bị thật và Neon | Chưa kiểm tra GPS trên thiết bị vật lý, Safari hoặc nhánh Neon cô lập. Không sửa production, cron, quota hoặc môi trường |

## Tệp trong PR

- `src/components/map/atlas.tsx`, `src/components/map/event-map.tsx`, `src/components/map/map.module.css`, `src/lib/event-map.ts`.
- `tests/ui/event-map.spec.ts`, `tests/ui/event-map.test.ts`, `tests/ui/sprint6-venues.test.ts`.
- `docs/data/sprint6/venues-verified.json`, `docs/data/sprint6/venues-osm.json`, `docs/data/sprint6/venues-pending.json`.
- `docs/archive/sprint-06/SPRINT6_VENUE_COORDINATES.md`, `docs/archive/sprint-06/SPRINT6_AGENT_B.md`.

## Kiểm tra lại và phát hành

1. Từ thư mục dự án chạy npm ci, npm run lint, npm run typecheck và npm test. Chạy `node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts`, npm run build, npm run test:e2e và git diff --check. Tập trung riêng bản đồ bằng `npm run test:e2e -- tests/ui/event-map.spec.ts`.
2. Theo [Agent C #77](https://github.com/dinhvien04/EventLink_AI/pull/77) khi điều tra #70, thiếu EVENTLINK_CATALOG_MAP_ENABLED và migration 0009. Frontend không thể kết luận nguyên nhân chỉ từ mã 503. Principal cùng Agent C kiểm tra schema, quyền đọc, cờ catalog và cờ map theo runbook backend trên DB thử. Đối chiếu lại dữ liệu đang hiệu lực và duyệt từng điểm trước dry run. Chỉ kiểm tra tiếp trên Preview có quyền, không kết nối tới Neon production.
3. Agent A kiểm tra #71 với 503, 200 rỗng, 200 có điểm, GPS bị từ chối và điều hướng chi tiết. POST nhận bbox [101,6,118,24], limit 20 và cursor tùy chọn. Đọc data.events[].location gồm latitude, longitude, verifiedAt, sourceUrl, distanceKm. Không đổi contract. Khi lượng lịch vượt số trang đã tải, bấm tải thêm để mở rộng tập lọc.
4. Nếu gặp lỗi sau tích hợp, Principal có thể tắt cờ map để giữ danh sách hoặc revert riêng PR #74 qua nhánh sửa lỗi. Tái kiểm tra danh sách và điều hướng. Không xóa bảng hay dữ liệu. Thay đổi quyền hoặc thu hồi điểm thuộc quy trình riêng của Agent C.
