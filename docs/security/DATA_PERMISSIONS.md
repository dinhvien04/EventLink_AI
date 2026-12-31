# Quyền sử dụng dữ liệu

| Cần xác minh | Bằng chứng tối thiểu |
|---|---|
| Lịch | URL cụ thể, thời điểm kiểm chứng, địa điểm và từng suất. Tách đổi lịch, hủy và kết thúc |
| Quyền nguồn | Phạm vi đọc, lưu, hiển thị, tự động hóa, ghi công và thời hạn. Quyền cho một URL không mở rộng ra toàn host |
| Giá và vé | Đúng hạng, tiền tệ, giá, thời gian và tình trạng từ nguồn bán được phép. Thiếu bằng chứng giữ UNKNOWN |
| Tọa độ | Khớp ID, tên, thành phố và lịch. Kiểm tra phương pháp, nguồn, license, độ chính xác, thu hồi và hạn |
| Hình ảnh | Lưu căn cứ cấp phép riêng. Quyền trích dữ kiện lịch không bao gồm poster, video hoặc nội dung bài |

HOLD giữ lại bằng chứng. READY_REVIEW chỉ yêu cầu người khác đối chiếu. READY_IMPORT cần quyết định được xác thực ngoài script. Kiểm tra chính xác commit, payload và quyền trước khi vận hành. Dry-run không cấp phép nhập.

[Quy tắc nguồn](../data/source-review/README.md) · [Điểm địa lý và ODbL](../archive/sprint-06/SPRINT6_VENUE_COORDINATES.md) · [Kiểm duyệt](../../scripts/review-holds.ts)
