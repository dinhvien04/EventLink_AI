# Agent D · Gợi ý cá nhân hóa V4

Nhánh `feat/v4-ai-personalization` tách từ `main` tại `f9e3580`. Không cần migration, biến môi trường mới hoặc thay đổi quota. Không thêm dependency vào dự án.

## Luồng sử dụng

- Nút **Gợi ý cho tôi** trên trang chủ mở bảng chọn tại chỗ. Trang Assistant dùng chung bảng chọn và giữ hội thoại riêng. Có giao diện tiếng Việt và tiếng Anh.
- Chọn thành phố, một hoặc nhiều thể loại, khoảng rảnh theo UTC+7, mức giá tối đa mỗi vé bằng VND, loại vé và thông tin tiếp cận. Không chọn thể loại nghĩa là xem tất cả. Khoảng ngày được tính lại khi gửi.
- Kết quả ghi rõ AI hoặc danh mục, lý do khớp, giờ, địa điểm, giá và nguồn. **Đổi lựa chọn** giữ bộ lọc trong lần mở hiện tại. Từ Assistant, **Hỏi thêm** điền trước tên sự kiện nếu ô chat trống. Người dùng kiểm tra và tự gửi câu hỏi.
- **Chi tiết** và **Lập ngân sách** dùng mã sự kiện và bộ nhớ đệm của tab hiện có. Planner vẫn yêu cầu nhập chi phí. Chỉ bật lưu theo dõi trực tiếp với ID đã được máy chủ xác nhận. Sau thao tác đồng ý, kiểm tra đúng ID và trạng thái bật trong phản hồi. Các ID khác mở chi tiết để kiểm tra.
- **Ghi nhớ lựa chọn** mặc định tắt. Khi người dùng đồng ý và gửi, trình duyệt lưu các lựa chọn vào `eventlink.personalization.v1` trong localStorage, bao gồm bộ lọc tiếp cận. Bỏ chọn sẽ xóa bản lưu. **Xóa sở thích** đặt lại cả biểu mẫu. Xóa workspace thành công cũng xóa khóa này. Lịch sử chat và danh sách kết quả không ghi vào khóa này.

## Nguồn dữ liệu và giới hạn

1. Gửi một yêu cầu tới `POST /api/assistant` qua luồng Workers AI sẵn có. Dùng các sự kiện có cấu trúc từ công cụ. Tách lịch sử gợi ý khỏi chat. Giới hạn chờ phía trình duyệt là 12 giây.
2. Khi AI lỗi hoặc còn thiếu kết quả, bổ sung từ `GET /api/catalog/events`. Dừng ở 5 kết quả khác ID, hết cursor, cursor lặp hoặc sau 4 trang, tối đa 20 dòng mỗi trang và 5 giây mỗi lần đọc. Nếu chat thông thường lỗi có thể chọn lọc danh mục trực tiếp. Đóng bảng chọn hủy yêu cầu tìm kiếm đang chờ.
3. Giữ thứ tự từ Assistant trước rồi đến catalog. Kiểm tra bộ lọc ở cả hai nguồn. Chỉ hiện lịch có nguồn HTTPS và giờ bắt đầu rõ múi giờ. Tuân theo quy tắc vòng đời hiện có khi thiếu giờ kết thúc. Có thể trả dưới 3 kết quả nếu không đủ dữ kiện.
4. Chỉ so giá với khoảng giá đầy đủ của cùng một hạng vé, có nguồn liên kết từ nhà tổ chức hoặc bên bán được phép và còn hiệu lực trong 6 giờ. Giá chưa biết không đạt bộ lọc giá. Dữ liệu lịch không xác nhận còn vé.
5. Nhu cầu tiếp cận chỉ lọc trên thiết bị. Lựa chọn xe lăn yêu cầu thông tin đã xác minh có đề cập xe lăn và hiển thị chi tiết để người dùng đánh giá cả các hạn chế. Tính năng này phụ thuộc vào dữ liệu tiếp cận đã có trong kết quả.

## Kiểm thử

Chạy trên Node 24 với AI và cron tắt, không dùng thông tin đăng nhập production. Đã cài dependency bằng `npm ci` theo lockfile. Trình duyệt cục bộ dùng Chromium 158 từ gói npm đặt ngoài repo qua `PLAYWRIGHT_CHROMIUM_EXECUTABLE` vì thiếu tệp Chromium hệ thống và CDN Playwright trả HTTP 403.

- Test tích hợp dùng SQLite trong bộ nhớ và lịch đã duyệt từ `catalog-batch-01.json`. Tại mốc 30/12/2026, khi mô phỏng AI trả 503, bộ lọc Hanoi, concert và 7 ngày trả về đúng 4 lịch Hà Nội kèm nguồn, không gán giá. Kiểm tra lại ngày 03/01/2027 không còn lịch nào trong nhóm này.
- Playwright dùng dữ liệu tổng hợp ghi nhãn TEST FIXTURE. Kiểm tra mobile, axe, bàn phím, chuyển ngôn ngữ, nguồn và giá thiếu, hội thoại nhiều lượt, đồng ý lưu, xóa, theo dõi và liên kết planner.
- Chưa gọi Workers AI thật, kiểm tra dữ liệu Neon production hoặc phát hành. Khi duyệt trên môi trường có catalog, kiểm tra thêm độ trễ của Workers AI và số sự kiện có bằng chứng giá, tiếp cận còn hiệu lực. Nguồn chỉ công bố lịch sẽ không khớp khi bật các bộ lọc này.

| Kiểm tra cục bộ | Kết quả |
| --- | --- |
| Lint, typecheck, production build | Đạt |
| Unit và integration theo lệnh CI | 281 đạt, 12 bài Neon có điều kiện được bỏ qua, 0 lỗi |
| npm test | 38/38 đạt, đã tính trong nhóm trên |
| Playwright toàn bộ trước sửa tiêu điểm cuối | 78/78 đạt |
| Playwright riêng cho cá nhân hóa sau sửa tiêu điểm và thêm ca quota | 4/4 đạt, gồm 3 ca chạy lại |
