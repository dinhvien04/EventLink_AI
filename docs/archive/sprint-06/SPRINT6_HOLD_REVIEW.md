# Đối soát Sprint 6 · 31/12/2026

[124 quyết định](../../data/sprint6/hold.json) nối bằng candidateId với [hồ sơ gốc](../../data/sprint5/events.json). Dùng sourceId để lấy URL, loại nguồn, hạn chế và holdReason gốc. reviewedAt là mốc ghi nhận lần rà này. Giữ nguyên các trường giờ, giá và vé chưa biết. Không cấp quyền lưu, hiển thị, tự động thu thập hay truy cập vé từ tính công khai của lịch.

| Nguồn và cách kiểm tra | Số lịch | HOLD_SOURCE_RIGHTS | HOLD_UNVERIFIED |
|---|---:|---:|---:|
| [VPF VĐQG TB9](https://vpf.vn/wp-content/uploads/2026/12/2026-12-19-Lich-thi-dau-kem-theo-TB-340-Thong-bao-so-9-Giai-VDQG-2026-27.pdf) trang 1–2 | 56 | 55 | 1 |
| [VPF HNQG TB10](https://vpf.vn/wp-content/uploads/2026/12/2026-12-15-TB-334-Thong-bao-so-10-Giai-HNQG-SACOMBANK-2026-27.pdf) trang 3–4 | 56 | 56 | 0 |
| [SECC](https://secc.com.vn/events?page=3&past_event=1) | 10 | 10 | 0 |
| [Chơn Thành](https://chonthanh.dongnai.gov.vn/vi/news/van-hoa-xa-hoi/phuong-chon-thanh-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-nam-2027-1785.html) và [Yên Phong](https://yenphong.thainguyen.gov.vn/tuyen-truyen/yen-phong-trien-khai-cong-tac-chuan-bi-to-chuc-hoi-xuan-dinh-mui-nam-2027-308494) | 2 | 0 | 2 |
| Tổng | 124 | 121 | 3 |

- Đọc trực tiếp ảnh từng trang lịch. So hai đội, sân, mã trận, ngày và giờ theo UTC+7. Mỗi giải có mã 92–147, không gộp theo mã giữa hai giải. Mã 133 VĐQG (s5-c-24-042) có chú thích phụ thuộc lịch châu Á của Công an Hà Nội. Phải xác nhận lại giờ, không tự chuyển sang hoãn. Tám bản ghi HNQG viết tắt Phú Thọ, đề xuất khôi phục tên Xuân Thiện Phú Thọ theo PDF trong proposedTitle. Không đổi ID, không nhân đôi trận.
- SECC ghi các khung 09–17h mỗi ngày và sảnh khớp 10 dòng. Một hội chợ nhiều ngày là một hồ sơ. Cần tái kiểm tra từng đơn vị tổ chức và quyền trước khi công bố. Trang danh sách có thể đổi thứ tự.
- Hai cổng địa phương chỉ đọc được qua chỉ mục. Lịch hoa Chơn Thành 27/01–05/02, lễ khai mạc dự kiến 19h30 không phải giờ bắt đầu đã xác nhận cho hội hoa. Yên Phong tối 12 đến 14/02, chưa có giờ chốt. Cả hai còn thiếu quyền. Trạng thái ưu tiên là chưa xác minh.
- Không có bằng chứng để phân loại DUPLICATE, EXPIRED, CANCELLED, POSTPONED hoặc READY_IMPORT. Các mốc dự kiến có ngày và nơi, không gán 00h. Chưa có nguồn nào trong năm nguồn được xác nhận cho phép sử dụng. Không bảo đảm lịch sẽ không điều chỉnh.

## Đối chiếu và bàn giao

Đã so 665 hồ sơ ở hai vòng nghiên cứu, 76 dòng batch gồm 7 pending và 69 release. SELECT chỉ đọc từ bảng sự kiện nối sổ nhập Neon cho 69 ID duy nhất, khớp 69 release về ID, tên, giờ bắt đầu, thành phố và địa điểm. Đây là lịch từng nhập, khác số lịch còn hiển thị sau lọc hạn. Không lưu bản sao Neon. So tên đã chuẩn hóa và ngày Việt Nam để phát hiện ứng viên trùng, giữ riêng các suất khác giờ, kiểm tra thêm mã trận, tên đội và sân. Tên khác hoàn toàn vẫn cần kiểm tra thủ công.

Agent C nhận [hàng đợi trống](../../data/sprint6/ready-import.json) theo cấu trúc batch release. Dừng trước importer khi items rỗng, không tạo reviewRef giả. Khi có quyền, xác nhận lại lịch, đăng ký nguồn, Principal duyệt commit, tạo manifest riêng có reviewRef, mỗi lô 1–12 dòng. Agent A kiểm tra độc lập. Không nhập file HOLD.
