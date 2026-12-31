# Batch 04 · Lịch sau ngày 03/01/2027

Đối chiếu thủ công ngày 29/12/2026. Giờ trong bảng theo Việt Nam (UTC+7). Tệp [catalog-batch-04.json](catalog-batch-04.json) dùng UTC, ghép với [sources.json](sources.json) bằng sourceId. Đây là đề xuất ngoài thư mục release. Không có reviewRef, đăng ký nguồn hay quyền chạy tự động.

## 7 READY_REVIEW

| Ngày năm 2027 | Giờ ICT | Suất và địa điểm | Căn cứ |
|---|---|---|---|
| 08/01 | 19:30–21:10 | GOM Show, Nhà hát Khăn Quàng Đỏ, 36 Lý Thái Tổ, Hà Nội | [HanoiGo](https://hanoigo.hanoi.gov.vn/en/event/gom-show) ghi 15:00–22:00 ở đầu trang. Dùng lịch chi tiết gồm đón khách từ 19:30, diễn chính 20:00–21:00, giao lưu đến 21:10. Xác nhận lại trước phát hành. |
| 23/01 | 20:00 dự kiến | Khai mạc Lễ hội Hoa Đào, sân khấu Hùng Vương, Lương Văn Tri | [Nguồn: Cổng thông tin điện tử tỉnh Lạng Sơn](https://langson.gov.vn/bai-viet/lang-son-to-chuc-le-hoi-hoa-ao-va-uong-hoa-xuan-xu-lang-nam-2027), khớp [Sở VHTT](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-to-chuc-le-hoi-hoa-dao-va-duong-hoa-xuan-xu-lang-nam-2027-lan-toa-sac-xuan-quang-ba-ve-dep-hoa-dao-xu-lang.html). Chỉ lấy khai mạc, không gộp đường hoa. |
| 02/02–10/02 | 19:00 dự kiến đến 21:00 ngày cuối | Đường hoa Nguyễn Huệ, TP.HCM | [Báo Điện tử Chính phủ](https://tphcm.baochinhphu.vn/duong-hoa-thanh-pho-tet-dinh-mui-nam-2027-dien-ra-trong-9-ngay-101261221171353972.htm). Mốc đầu là khai mạc, mốc cuối là đóng đường hoa. Không kéo dài đến 10/03 theo hai cổng. Nguồn thứ cấp. |
| 07/03 | 20:00 | Khai mạc Lễ hội Cà phê, Quảng trường 10-3 | [Thông cáo tỉnh](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html), phần khai hội. |
| 08/03 | 08:00 | Hội nghị Robusta, Mường Thanh Luxury Buôn Ma Thuột | Cùng thông cáo, phần thương mại. Chương trình đại biểu, chưa có căn cứ mở cửa công chúng. |
| 08/03 | 20:00 | Robusta Rockfest, Quảng trường 10-3 | Cùng thông cáo, phần văn hóa. Khác địa điểm và giờ với hội nghị buổi sáng. |
| 27/03 | 20:00 | Buôn Ma Thuột Light Fest, Quảng trường 10-3 | Cùng thông cáo, phần văn hóa. Không lấy giờ của lễ tổng kết tháng 4. |

Bốn dòng cuối theo Trang Thông tin điện tử Văn phòng UBND tỉnh Đắk Lắk. Hai concert là GOM Show và Robusta Rockfest. Có 2 giờ kết thúc xác định và 5 giá trị null. Ngày gần nhất là 08/01 nên vẫn thiếu hoạt động diễn ra từ 04 đến 07/01. Có lịch tương lai trong danh mục không đảm bảo có suất mỗi ngày.

### Điều kiện trình duyệt nguồn

- Chỉ lập chỉ mục dữ kiện lịch cùng liên kết và ghi công. Xem [HanoiGo mục 2 điểm đ và mục 3](https://hanoigo.hanoi.gov.vn/terms?doc=copyright), [quy chế cổng tỉnh Lạng Sơn, Điều 20](https://tamthanh.langson.gov.vn/upload/105841/20251209/Quy_che_kem_theo_QD_so_94_cua_UBND_tinh_67706.pdf#page=15), [quy chế Văn phòng UBND tỉnh Đắk Lắk, Điều 15](https://vpubnd.daklak.gov.vn/CMS/Content/VanBan/NAM%202022/52.QD-VPUBND.pdf#page=9) và yêu cầu ghi nguồn ở chân bài Báo Điện tử Chính phủ. Không sao chép bài, ảnh hay xác nhận quyền thu thập định kỳ.
- Principal cần duyệt từng URL và phân loại trước khi phát hành. Sáu suất dùng quy ước lịch công lập của batch 01–02, chỉ cho lịch thủ công. URL báo chí phải đồng thời thuộc danh sách secondary, không được thêm đơn lẻ qua biến môi trường. Trường officialUrl trong hồ sơ báo chí chỉ là khóa so khớp cho importer, phải ẩn khi trả về client.
- Không có giá, hạng vé, liên kết đặt vé, khẳng định còn chỗ, nghệ sĩ hay chứng nhận tiếp cận. Nguồn có thông tin miễn phí vẫn cần xác minh điều kiện riêng. So trùng toàn bộ batch 01–03 theo ID, cặp nguồn và occurrenceKey, giờ UTC cùng tên, tỉnh và địa điểm chuẩn hóa. Một bài có thể chứng minh nhiều suất riêng biệt.
- Trước khi duyệt cần đọc lại lịch, nhất là giờ GOM Show và hai giờ khai mạc dự kiến. Khi cấp quyền cho nguồn mới, cập nhật riêng kiểm thử release và danh sách URL trong báo cáo sức khỏe. Không chạy importer từ thư mục pending.

## 7 HOLD ngoài manifest

| Ứng viên | Dữ kiện đã xem và điều còn thiếu |
|---|---|
| [Predator League](https://predatorleague.acervietnam.com.vn/) | 09–10/01, Nhà thi đấu Phú Thọ, TP.HCM. FAQ ghi đăng ký vé miễn phí, có xác thực email. Chờ lịch chi tiết và quyền sử dụng nguồn. |
| [Gustav Klimt](https://hanoigo.hanoi.gov.vn/event/trien-lam-gustav-klimt) | 45 Tràng Tiền, Hà Nội. Miễn phí, kéo dài đến 14/02 nhưng bắt đầu 12/12. Chưa thấy từng khung giờ sau 03/01, không nhân lịch mẫu. |
| [Còn lại](https://hanoigo.hanoi.gov.vn/event/trien-lam-an-toan-phong-chong-chay-no) | 49 Trần Hưng Đạo, Hà Nội. Lịch miễn phí 19/12–10/01. Slug khác tiêu đề, giờ toàn ngày ở đầu trang không chứng minh giờ từng suất. |
| [Tuần cà phê miễn phí tại Tuy Hòa](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html) | 26/03–02/04. Cần danh sách điểm phục vụ và giờ. Không quy đổi thành vé miễn phí cho lễ hội. |
| [Di sản qua Thanh Âm Đương Đại](https://www.honda.com.vn/tin-tuc/o-to/honda-thanks-day-2027-dan-loi-tuong-lai-xanh-cung-honda-hoa-nhip-van-hoa-thu-do-trai-nghiem-doi-moi-sang-tao-trong-gia-tri-truyen-thong-va-cac-phuong-tien-di-chuyen-ben-vung) | 09/01, 19:00–21:00, Công viên bờ Đông Hoàn Kiếm. Cần xác minh quyền dùng thông cáo Honda. Tránh trùng với chương trình mẹ và địa điểm Công viên Thống Nhất. |
| [Hội chợ thương mại và Hội hoa xuân](https://hello.hochiminhcity.gov.vn/vi/events/0f9c1049-ae86-468b-b088-95894b63ae5e) | Quảng trường Khánh Hội, TP.HCM, 23/01 08:00 đến 04/02 22:00. Chờ căn cứ quyền sử dụng. |
| [Lễ hội đường phố cà phê](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html) | 06/03, 15:00. Thiếu điểm tập trung. Không lấy Quảng trường 10-3 của lễ khai mạc làm điểm xuất phát. |
