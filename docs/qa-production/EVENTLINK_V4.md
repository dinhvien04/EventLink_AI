# EventLink V4 · bàn giao giao diện

Nhánh `feat/eventlink-v4-discovery` phát triển từ `607b382e79bf7f43c76c5591eea7bd4295d042d5`. Principal duyệt trước khi merge. Không cần migration, biến môi trường mới, cron, dịch vụ hình ảnh hay gói npm mới.

## Hành vi cần giữ

- Trang chủ bắt đầu với phạm vi toàn quốc. `Stage` chứa form tìm kiếm cũ, hỗ trợ ba cảnh, vuốt, tạm dừng và giảm chuyển động. Nút Xem lịch dẫn đến danh mục hoặc kết quả đang mở.
- `DiscoveryCatalog` lấy 12 lịch mỗi trang bằng GET /api/catalog/events. Chọn chủ đề sẽ bỏ cursor cũ. Tải thêm giữ các lịch đã đọc khi lỗi, gộp theo ID và không gộp lịch khác giờ chỉ vì trùng tiêu đề. Chỉ khi trang đầu không lọc trả 404 hoặc 503 mới chuyển sang GET /api/concerts (6 lịch). Không gọi nhà cung cấp tìm kiếm khi duyệt danh mục.
- Dải ảnh lấy tối đa một lịch cho mỗi ảnh minh họa ở trang đầu. Nếu có ít hơn hai ảnh khác nhau, ẩn dải này. Tiêu điểm chọn một chương trình âm nhạc hoặc văn hóa trên trang đầu. Đây là lựa chọn trình bày, không phải xếp hạng theo lượt xem. Lịch đầy đủ vẫn duyệt được bên dưới.
- Các liên kết từ Khám phá đặt `?from=discover` để quay lại đúng trang. Chi tiết lấy dữ liệu theo ID và giữ kiểm tra giá, nguồn, trạng thái xác minh, theo dõi và ngân sách. Vé 3D chỉ là minh họa, chỉ hiện sau khi máy chủ trả sự kiện, không có chức năng phát hành hoặc thanh toán.
- Trợ lý, ngân sách và theo dõi dùng các route hiện có. Giao diện dùng tiếng Việt và tiếng Anh. Chế độ tiết kiệm dữ liệu bỏ ảnh trang trí và hiệu ứng nặng.

## Tài nguyên và quyền sử dụng

Ảnh WebP trong public/v4 là minh họa cục bộ. Sân khấu, concert, múa lân và chạy bộ lấy từ mẫu do chủ dự án cung cấp. Piano, pháo hoa, đồ ăn, đèn lồng và sân khấu kịch là hình minh họa tạo cho thiết kế. Inter và Playfair Display kèm giấy phép trong public/v4/OFL.txt. Trước phát hành, chủ dự án cần xác nhận quyền phân phối ảnh gốc của mẫu.

Không tải poster từ đường dẫn bằng chứng và không suy ra thông tin vé từ hình. Muốn thêm ảnh chính thức cần xác nhận đúng sự kiện cùng quyền hiển thị, lưu và biến đổi ảnh. `src/lib/event-artwork.ts` hiện chỉ chọn tài nguyên nội bộ. Không có dữ liệu ví dụ trong mã chạy thật.

## Kiểm tra

Dùng Node 24. Chạy npm run lint, npm run typecheck, lệnh node --experimental-strip-types --test của EventLink CI, npm run build rồi npm run test:e2e. Bộ unit và integration cục bộ có 272 bài đạt và 12 bài Neon bỏ qua vì không cấu hình database cô lập. Playwright dùng Chromium và dữ liệu kiểm thử qua API giả lập hoặc kho cục bộ. Các bài V4 trong tests/ui/discovery.spec.ts kiểm tra retry, cursor, trùng ID, đổi chủ đề, ba cảnh, chuyển trang, vé minh họa và chế độ tiết kiệm dữ liệu.

Trên Preview, đối chiếu dữ liệu với danh mục đã cấp quyền cho môi trường đó. Nếu không có database, kiểm tra trạng thái lỗi, không trỏ Preview vào production để tạo dữ liệu. Kiểm tra thêm Safari/iOS và hiệu năng trên máy thật trước khi phát hành. Chưa xác minh Core Web Vitals thực địa.

## Hoàn tác

Đóng PR nếu chưa merge. Nếu đã phát hành, revert commit giao diện qua PR mới và build lại. Không cần thay đổi dữ liệu.
