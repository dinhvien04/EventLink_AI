# Sprint 7 · Đánh giá giao diện

Đối chiếu V4 tại `f9ed072` với giao diện Sprint 7 tại `8eb3dc1`. Ảnh Chromium local ở 1360 × 870, thời gian cố định 15 giờ ngày 31/12/2026 (UTC+7). Máy kiểm thử phát lại các batch catalog 01–07 từ repo và hai địa điểm đã xác minh của Sprint 6. Số lượng trong ảnh chỉ phản ánh lần chạy này. Các khoản ngân sách do người kiểm thử nhập. Ảnh minh họa dùng lại từ dự án.

| Màn hình | Trước | Sau |
| --- | --- | --- |
| Khám phá | [![Hero V4](../../design/screenshots/sprint7-ui/before/home.jpg)](../../design/screenshots/sprint7-ui/before/home.jpg) | [![Hero với nút video và lọc nhanh](../../design/screenshots/sprint7-ui/after/home.jpg)](../../design/screenshots/sprint7-ui/after/home.jpg) |
| Bản đồ | [![Bản đồ V4](../../design/screenshots/sprint7-ui/before/map.jpg)](../../design/screenshots/sprint7-ui/before/map.jpg) | [![Thẻ ghim và bộ chuyển chế độ](../../design/screenshots/sprint7-ui/after/map.jpg)](../../design/screenshots/sprint7-ui/after/map.jpg) |
| Ngân sách | [![Dự toán V4](../../design/screenshots/sprint7-ui/before/planner.jpg)](../../design/screenshots/sprint7-ui/before/planner.jpg) | [![Biểu đồ theo số tiền đã nhập](../../design/screenshots/sprint7-ui/after/planner.jpg)](../../design/screenshots/sprint7-ui/after/planner.jpg) |

## Quyết định thiết kế

- **Trang chủ.** Giữ ba cảnh, chuyển động theo con trỏ, tiêu đề và màu lime của V4. Ánh sáng cyan và magenta tập trung ngoài vùng chữ. Người xem chủ động phát video. Tên thành phố lấy từ các trang đã tải. Lịch concert lấy từ catalog, cho phép nhiều suất cùng hình minh họa. Nhóm miễn phí yêu cầu bằng chứng giá bằng 0 ở cả hai đầu khoảng giá.
- **Bản đồ.** Tách ba chế độ kết hợp, danh sách và bản đồ. Toàn màn hình trong trang có phím Escape. Ghim phản hồi khi thẻ được trỏ hoặc nhận tiêu điểm. Trên điện thoại có thể kéo hoặc bấm tay nắm. Chỉ ghim tọa độ địa điểm hợp lệ. Lớp đường phố là tùy chọn riêng. Khi mất mạng, dữ liệu đã tải vẫn đọc được trong phiên.
- **Chi tiết.** Giữ ảnh minh họa có nhãn, đếm ngược, ICS, chia sẻ, bản đồ nhỏ, theo dõi và sự kiện liên quan. Bổ sung bảng hạng vé, lịch bắt đầu và kết thúc theo giờ Việt Nam, thời điểm đọc nguồn. Không gán thời điểm đọc nguồn cho lần kiểm tra tồn vé.
- **Trợ lý.** Có thể so sánh ngay trong lượt trả lời, sao chép nội dung và mở bản đồ hoặc dự toán theo ID. Thẻ sự kiện, nguồn và trạng thái chờ vẫn dùng phản hồi thực. Giá thiếu bằng chứng hiện là chưa xác minh.
- **Theo dõi.** Bổ sung bộ đếm theo dõi và tạm dừng. Lịch cá nhân tách giờ bắt đầu, kết thúc, hoãn, hủy và chưa rõ lịch. Giờ kiểm tra tiếp theo của tác vụ theo dõi không được dùng làm giờ diễn.
- **Ngân sách.** Biểu đồ biểu diễn tỷ trọng các khoản đã biết. Có thể nhập gộp hoặc tách tiền ăn và phát sinh. Nếu phần đã biết vượt trần, giao diện báo mức vượt tối thiểu ngay cả khi chưa thể tính tổng.

## Phạm vi kiểm tra

Playwright kiểm tra tràn ngang trên sáu tuyến ở 320, 375, 390, 768, 1024, 1440 và 1920 px. Các bài riêng kiểm tra thao tác bàn phím, chuyển động giảm, tiết kiệm dữ liệu, lỗi video, vị trí, quyền theo dõi và chuyển ngôn ngữ. Chưa đo Core Web Vitals ngoài thực tế, chưa kiểm thử Safari hoặc thiết bị vật lý. Nên đo LCP của ảnh hero, CLS khi khôi phục danh sách và INP khi chọn cụm ghim trên thiết bị cấu hình thấp trước khi phát hành.
