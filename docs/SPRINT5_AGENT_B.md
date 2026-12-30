# Sprint 5 · Agent B

Nhánh `feat/sprint5-interactive-map` phụ thuộc PR #61, nền `6d711072bf76f03ff1f4b9d6292c4a700ecf4665`. Main khi bắt đầu là `f9e3580`.

## Mốc 1 · Dữ liệu bản đồ

- `src/lib/event-map.ts` và `tests/ui/event-map.test.ts` bổ sung đọc catalog, lọc giờ Việt Nam, thành phố, khu vực, ngân sách, trạng thái lịch, cụm theo điểm ảnh và khoảng cách đường chim bay.
- Hợp đồng tọa độ đã được đồng bộ với PR #63 ở mốc 3.
- Kiểm tra đầu tiên đạt 5/5 bài unit. Chưa kiểm chứng giao diện tại mốc này.
- Tiếp theo làm route, chi tiết, vé, kiểm thử trình duyệt và cập nhật báo cáo. Không kích hoạt dịch vụ, migration hay chỉnh sửa production.

## Mốc 2 · [Draft PR #64](https://github.com/dinhvien04/EventLink_AI/pull/64)

Route `/map` dùng Leaflet 1.9.4 tải riêng. Chỉ thêm một mục vào `shell.tsx`, một trạng thái công khai ở `list-return.ts` và nhãn quay lại trong Event Detail. Chưa lưu vị trí người dùng vào history hay storage. Bộ lọc áp dụng trên các trang đã tải, mỗi lần đọc tối đa 4 trang × 20 sự kiện. Chọn tải thêm khi còn cursor. Chỉ đường chỉ truyền đích đến Google Maps.

- Nền tối cục bộ là dữ liệu [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) từ world-atlas 2.0.2, lớp đất và hình học Việt Nam ở tỷ lệ 1:50 triệu, cắt vùng và làm tròn. Xem `src/components/map/atlas-LICENSE.txt`. Bản đồ khái quát chỉ dùng để định hướng. Nhãn thành phố từ [GeoNames](https://www.geonames.org/) qua cities.json 1.1.67, chọn và Việt hóa theo [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Không dùng nhãn thay tọa độ sự kiện.
- Chỉ tải lớp đường phố khi người dùng bật. Xem [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/). Trình duyệt tải trực tiếp vùng đang xem, giữ cache HTTP và attribution, không tải hàng loạt. Cần xem lại nhà cung cấp trước khi có lưu lượng lớn.
- Playwright 3/3 đạt trên Chromium 158 với fixture. Kiểm tra cụm, chọn ghim, đồng ý theo dõi, quay lại, bộ lọc, cho phép/từ chối định vị, các bán kính, axe và chiều rộng từ 320 đến 1920px. Đã kiểm tra trực quan nền bản đồ trên desktop và mobile.

## Mốc 3 · Hợp đồng Agent C

Đã đối chiếu nhánh của Agent C tại `c2af62e`. Đọc song song GET catalog thường và POST `/api/catalog/map` với bbox toàn quốc cố định, từng luồng có cursor riêng. Không gửi vị trí cá nhân. Dùng `event.location` có latitude, longitude, sourceUrl HTTPS và verifiedAt hợp lệ. Chỉ ghép vị trí khi trùng ID, địa điểm, thành phố và ngày giờ. Cờ map tắt, 404, 503 hoặc chưa có tọa độ được duyệt vẫn xem được danh sách. Cần Principal tích hợp #63 và dữ liệu có quyền để có ghim thật. Đạt build, unit 5/5 và Playwright bản đồ 4/4 với fixture khớp hợp đồng.

## Mốc 4 · Chi tiết và vé

- `event-detail.tsx`, `map/venue.tsx`, `related-events.tsx`, `map/map.module.css` hiển thị bản đồ nhỏ khi xác nhận vị trí, chỉ đường, trạng thái và lịch liên quan. Khi nhấn xem lịch, chỉ đọc tối đa 3 trang catalog cùng danh mục. “Các suất khác” dựa vào cùng tên chuẩn hóa, khác giờ, không mâu thuẫn đơn vị tổ chức. Sự kiện tương tự ưu tiên cùng thành phố. Chưa có mã chuỗi chương trình để liên kết chắc chắn mọi suất.
- `concert-calendar.ts` và `concert-calendar-action.tsx` tái dùng bộ xuất RFC 5545 cho các loại sự kiện. Lịch mở bán vẫn chỉ dành cho concert có bằng chứng đúng. Không tự thêm giờ kết thúc.
- `event-pass.tsx` và CSS cục bộ giữ cảnh báo minh họa, thêm sao chép độc lập với Web Share, chỉ gắn ảnh mặt vé khi mở, ánh màu nhẹ theo con trỏ và tắt khi giảm chuyển động. Không sinh QR hoặc cấp vé.
- Liên kết đăng ký cần URL HTTPS trùng bằng chứng đúng hạng vé từ nguồn có thẩm quyền còn hiệu lực. Kiểm chứng bằng dữ liệu hiện có, không tự truy cập URL bên ngoài để thử đặt vé. Sự kiện đã kết thúc, qua ngày không rõ giờ kết thúc, hoãn hoặc hủy không hiển thị thao tác mua, tải lịch hoặc vé minh họa.
- Đã chạy `event-map.spec.ts` và `discovery.spec.ts`, 19/19 đạt, gồm thao tác chạm, giảm chuyển động và quay lại danh sách. Preview yêu cầu đăng nhập Vercel.
