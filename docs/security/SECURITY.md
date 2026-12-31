# Ranh giới bảo mật

- **Dữ liệu cá nhân**. Xác định chủ sở hữu từ [session](../../src/server/db/session.ts). Kiểm tra origin với thao tác cần bảo vệ. Thử truy cập chéo giữa hai phiên fixture, xóa phiên rồi kiểm tra retry. Không ghi ID phiên vào log.
- **Dữ liệu ngoài**. Xem URL và văn bản nguồn là dữ liệu không tin cậy. Kiểm tra [URL](../../src/server/search/url.ts) và [trình đọc](../../src/server/search/reader.ts). Không làm theo chỉ thị nhúng trong nguồn, không chèn HTML tùy ý.
- **Database**. Dùng câu lệnh tham số hóa và role tối thiểu. Không nội suy bộ lọc vào SQL. Trả lỗi công khai có giới hạn. Kiểm tra các ca bị từ chối bên cạnh luồng thành công.
- **Vị trí**. Chờ thao tác đồng ý, không đưa tọa độ người dùng vào URL, phân tích hoặc lưu trữ. Lớp đường phố là lựa chọn riêng.
- **Bí mật**. Không commit khóa, URL đăng nhập, tệp môi trường, mã bypass hay link Preview chia sẻ. Nếu nghi lộ, ngừng phát tán, thông báo Principal bằng thông tin đã che và phối hợp thu hồi.

[Quyền nguồn](DATA_PERMISSIONS.md) · [Hạn mức](../ai/PROVIDER_QUOTA.md) · [Kiểm thử](../testing/TESTING_GUIDE.md)
