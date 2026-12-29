# Agent B · Tây Bắc, miền núi và Bắc Trung Bộ

[PR #42](https://github.com/dinhvien04/EventLink_AI/pull/42) · [Commit dữ liệu 4c42b562](https://github.com/dinhvien04/EventLink_AI/commit/4c42b562fcb893b7a778f8c4036b6f893086f769) · [events.json](./events.json)

**Chưa có bản ghi đủ điều kiện đưa vào catalog.** Cả 72 ứng viên đều HOLD vì chưa xác nhận đủ quyền lưu và hiển thị. Không có nguồn nào được phép đồng bộ tự động. Không dùng để gửi thông báo mở bán.

## Phạm vi và số liệu

Chốt rà soát lúc 2026-12-29T08:48:00.350Z (UTC). Cửa sổ 90 ngày theo giờ Việt Nam từ 29/12/2026 đến hết 28/03/2027. Có đợt bắt đầu trước cửa sổ và vẫn diễn ra. Cần lọc lại các suất sắp hết hạn trước khi xử lý.

| Mã | Tỉnh | READY_REVIEW | HOLD | Concert trong HOLD | Loại | URL đã ghi |
|---|---|---:|---:|---:|---:|---:|
| 04 | Cao Bằng | 0 | 6 | 0 | 2 | 9 |
| 08 | Tuyên Quang | 0 | 6 | 2 | 0 | 2 |
| 15 | Lào Cai | 0 | 7 | 1 | 2 | 6 |
| 12 | Lai Châu | 0 | 8 | 0 | 1 | 7 |
| 11 | Điện Biên | 0 | 12 | 1 | 0 | 5 |
| 14 | Sơn La | 0 | 10 | 0 | 0 | 7 |
| 38 | Thanh Hóa | 0 | 7 | 1 | 2 | 10 |
| 40 | Nghệ An | 0 | 9 | 1 | 1 | 3 |
| 42 | Hà Tĩnh | 0 | 7 | 1 | 0 | 4 |
| | **Tổng** | **0** | **72** | **7** | **8** | **53** |

- Xem 90 truy vấn theo tỉnh tại `provinceCoverage[].searchQueries`, gồm cổng tỉnh/Sở, nhà tổ chức, địa điểm, tên cũ và tìm kiếm mở. Đếm URL bằng chứng riêng biệt (45) cộng URL loại (8), không tính mọi kết quả tìm kiếm hoặc trang chính sách. Cột loại tính theo URL, không tính số chương trình.
- Rà thủ công trang công khai và chỉ mục. Có 9 URL chỉ đối chiếu được đoạn lập chỉ mục, đánh dấu trong `limitations`. Không xem tin đăng lại là xác nhận độc lập. Chưa có lịch esports đủ căn cứ. Chưa đạt tỷ lệ âm nhạc mong muốn, không tính mọi hoạt động văn hóa là concert.
- 28 mục có giờ, 38 chỉ có ngày bắt đầu, 6 chưa chốt ngày. Giờ Việt Nam chuyển sang UTC, giữ nguyên ngày địa phương. Không gán giờ cho lịch cả ngày. Giá, tiền tệ và miễn phí để null, tình trạng vé UNKNOWN.

## Đêm nhạc cần kiểm tra trước

Ngày 31/12/2026, giờ Việt Nam. Liên kết dẫn đến nguồn để Principal rà soát.

| Giờ | Chương trình | Nơi diễn |
|---|---|---|
| 20:00 | [Bản hòa ca đoàn kết và khát vọng vươn xa](https://dangcongsan.vn/tuyenquang/tin-tuc-hoat-dong/tinh-tuyen-quang-to-chuc-chuong-trinh-nghe-thuat-chao-nam-moi-2027-tai-quang-truong-26-3.html) | Quảng trường 26/3, Hà Giang 1 |
| 20:00 | [Danko Countdown – Fire Up 2027](https://dankogroup.com.vn/vi/tin-tuc-su-kien/danko-countdown-fire-up-2027-dai-nhac-hoi-va-phao-hoa-chao-nam-moi-tai-tuyen-quang.html) | Danko Center, Minh Xuân |
| 20:00 | [Countdown Sa Pa](https://bvhttdl.gov.vn/lao-cai-to-chuc-chuoi-su-kien-le-hoi-kich-cau-du-lich-cuoi-nam-20260228171220958.htm) | Sân Quần |
| 21:00 | [Hào khí Nghệ An](https://datafiles.nghean.gov.vn/nan-ubnd/7093/steeringdocument/247925a87c50472a9231e71a1b0a43c0_20261211085639152.pdf) | Quảng trường Hồ Chí Minh và Tượng đài Bác Hồ, Trường Vinh |
| 22:00 | [Countdown Điện Biên Discovery](https://tienphong.vn/dem-countdown-keo-phao-va-le-hoi-ocop-cho-don-runner-tai-tien-phong-marathon-dien-bien-post1902435.tpo) | Quảng trường 7/5 |
| Buổi tối | [Hello 2027](https://tripmap.vn/show-hello_thanh_hoa_bung_sang_tuong_lai-822ac335-phuong_hac_thanh.html) | Quảng trường Lam Sơn, Hạc Thành |

Mục thứ bảy là Thành Sen, chưa chốt ngày. Danh sách nghệ sĩ Danko theo công bố dự án. Không dùng danh sách dự kiến cho Nghệ An.

## Điểm cần đối chiếu

- **Điện Biên** · [Dự thảo 07/12](https://svhttdl.dienbien.gov.vn/portal/pages/2026-12-07/Khao-sat-chuan-bi-cac-dieu-kien-to-chuc-Le-hoi-Hoa1.aspx) nêu khai mạc 01/01 và [thông cáo 21/12](https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530) nêu 20:10 ngày 03/01. Chưa gán ngày khai mạc. Các hoạt động riêng theo thông cáo. Giải Điện Biên Discovery mang tên mùa 2026 nhưng thi ngày 02/01/2027. Bốn giờ xuất phát là bốn suất.
- **Hà Tĩnh** · [Cổng tỉnh](https://hatinh.gov.vn/vi/bai-viet/ha-tinh-to-chuc-nhieu-hoat-dong-dac-sac-mung-dang-mung-xuan-dinh-mui-nam-2027) ghi 30/12 cho Thành Sen, [bài báo](https://doisongthethao.vn/thoi-su/dia-phuong/ha-tinh-ban-phao-hoa-nam-moi-2027/) ghi 31/12. Lễ hội Hải Thượng Lãn Ông bắt đầu 13/02 theo tin 24/12, 12/02 theo [tin 28/12](https://hatinh.gov.vn/vi/bai-viet/chuan-bi-chu-dao-tao-dau-an-rieng-cho-le-hoi-hai-thuong-lan-ong-nam-2027), cùng kết thúc 20/02. Hoành Sơn có hai phương án 18 hoặc 19/01.
- **Lai Châu** · [Xã Dào San](https://xadaosan.laichau.gov.vn/tin-tuc-su-kien/khao-sat-dia-diem-to-chuc-chuong-trinh-xuan-bien-phong-am-long-dan-ban-nam-2027-tai-xa-dao-san.html) ghi trước 12/01, [lịch tổng hợp](https://tripmap.vn/seasonal_festival-chuong_trinh_xuan_bien_phong_am_long_dan_ban-9c45c533-xa_dao_san.html) hiển thị 12/01. Bản Cò Ký chỉ có tháng 2. Sáu phiên chợ có ngày ghi riêng, không lặp theo tuần ngoài lịch đã tìm thấy.
- **Tên cũ và trùng suất** · Hà Giang thuộc mã 08, Yên Bái thuộc 15. Gộp Viên Minh và Đà Quận. Giữ riêng ba phường có cùng tên chương trình, chờ địa chỉ cụ thể. Sa Pa chưa có bằng chứng về sân khấu thứ hai. Tách tám đợt chạy Mộc Châu theo cự ly và giờ, sáu đêm thực cảnh tại Vinh theo ngày. Các lịch âm ở Cao Bằng và Thanh Hóa cần thông báo địa phương.

## Chính sách nguồn

Không xác nhận được nguồn nào đủ điều kiện MANUAL_FACTS_ALLOWED hoặc SCHEDULED_API_ALLOWED. Không có ba nguồn đủ quyền để đề xuất. Mọi bản ghi nguồn đều HOLD_PERMISSION, automationAllowed=false. Những URL bị chặn chỉ nằm ở danh sách loại kèm lý do.

- [Tripmap, mục 18–19](https://tripmap.vn/terms) yêu cầu có quyền phù hợp cho việc sử dụng vượt phạm vi thông thường. [Lễ Hội Việt Nam, mục 2](https://lehoivietnam.com.vn/vi/ban-quyen) và [điều khoản, mục 3](https://lehoivietnam.com.vn/vi/dieu-khoan) mô tả lịch tra cứu và quyền của bên thứ ba. Chưa có căn cứ đưa lịch vào EventLink.
- [Điều khoản VTM](https://vietnamtrailseries.com/vi/trail-marathon/vtm-terms-and-conditions/) điều chỉnh việc tham gia giải. [Đời sống & Thể thao, mục 1](https://doisongthethao.vn/dieu-khoan-su-dung/) yêu cầu ghi nguồn và dẫn liên kết. Chân trang [Bộ VHTTDL](https://bvhttdl.gov.vn/lao-cai-to-chuc-chuoi-su-kien-le-hoi-kich-cau-du-lich-cuoi-nam-20260228171220958.htm), [Điện Biên](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) và [Hà Tĩnh](https://hatinh.gov.vn/vi/bai-viet/ha-tinh-to-chuc-nhieu-hoat-dong-dac-sac-mung-dang-mung-xuan-dinh-mui-nam-2027) có yêu cầu ghi nguồn khi phát hành lại. Các điều kiện này chưa làm rõ quyền lập và hiển thị kho dữ liệu.
- [Visit Cao Bằng, mục 3](https://visitcaobang.org/vi/dieu-khoan-su-dung) yêu cầu xin phép dùng nội dung. [FestDiary](https://festdiary.com/vi/terms/) giới hạn mục đích cá nhân. Loại các URL có hạn chế sử dụng hoặc yêu cầu đồng ý bằng văn bản. Nguồn còn lại không có căn cứ đủ rõ trong phạm vi đã kiểm tra. Các liên kết chính sách trong JSON chỉ ghi nơi kiểm tra.
- Ưu tiên xác nhận phạm vi sử dụng với nguồn trực tiếp như Topas, VACC và đơn vị ban hành kế hoạch Nghệ An. Cần xác nhận lại lịch, địa điểm, đối tượng tham dự và quyền trước khi xét duyệt. Không tự động kích hoạt nguồn.

## Kiểm tra bàn giao

Đã đọc lại JSON từ commit dữ liệu trên GitHub. Kiểm tra bằng JavaScript đạt cho JSON, schema và trường chính, 9 mã và tên tỉnh theo province-map, số liệu từng tỉnh, ID và URL duy nhất, tham chiếu hai chiều giữa sự kiện và nguồn, facts, thời gian UTC so với ngày địa phương, phạm vi ngày, thứ tự đầu/cuối, khóa suất và tổ hợp tên chuẩn hóa + tỉnh + nơi + ngày + giờ. Không có nguồn mồ côi hay khóa trùng. Không xác minh vé trực tiếp.

Nhánh `research/agent-b-north-west` từ `research/nationwide-20261229-dispatch` tại `f4bf72290ac6b2e65162cc583af8c8d5c3d1cafb`. Phạm vi chỉ gồm hai tệp tài liệu. Không chạy test ứng dụng, gọi API production, nhập dữ liệu, đổi cấu hình hoặc triển khai.
