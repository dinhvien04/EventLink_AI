# Miền Bắc · Vòng 2 · Agent A

**125 suất mới và 5 suất thay thế HOLD cũ** trong [events.json](events.json). Trong 130 suất, 7 đủ căn cứ để Principal xem xét và 123 giữ HOLD. Có 21 URL bị loại hoặc cần tránh trong `rejected`. Không nhập thẳng vào catalog.

[PR #55](https://github.com/dinhvien04/EventLink_AI/pull/55) · [Các commit](https://github.com/dinhvien04/EventLink_AI/pull/55/commits) · [Bản tạm a3dd084](https://github.com/dinhvien04/EventLink_AI/commit/a3dd0846bccda3bb6ab9017235774aa4912c0755) · Nhánh `research/round2-agent-a-north` từ dispatch `f4bf722`.

## Lô đề nghị duyệt

Ưu tiên hai suất mới từ 04/01 trở đi. Năm suất Điện Biên cần kiểm tra lại ngay trước 02–03/01, thay bản cũ theo ID và loại nếu đã qua giờ. Giờ địa phương UTC+7, năm 2027. Cột cuối mở trực tiếp từng nguồn.

| ID | Ngày giờ | Suất | Địa điểm | Thay HOLD | Nguồn |
|---|---|---|---|---|---|
| a-20-504 | 26/02 20:00 | Xuân Xứ Lạng – Giao lưu nghệ thuật với đoàn Bằng Tường | Sân khấu Không gian văn hóa đường Hùng Vương | Mới | [1](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html) |
| a-20-505 | 02/03 20:00 | Hội thi các câu lạc bộ Lân Sư Rồng Lạng Sơn mở rộng | Sân khấu Không gian văn hóa đường Hùng Vương | Mới | [1](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html) |
| a-11-501 | 02/01 04:30 | Tiền Phong Marathon – Điện Biên Discovery 2026 – 48 km | Quảng trường 7/5 | b-11-004 | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| a-11-502 | 02/01 05:30 | Tiền Phong Marathon – Điện Biên Discovery 2026 – 21 km | Quảng trường 7/5 | b-11-005 | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| a-11-503 | 02/01 06:00 | Tiền Phong Marathon – Điện Biên Discovery 2026 – 10 km | Quảng trường 7/5 | b-11-006 | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| a-11-504 | 02/01 06:30 | Tiền Phong Marathon – Điện Biên Discovery 2026 – 5 km | Quảng trường 7/5 | b-11-007 | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| a-11-505 | 03/01 20:10 | Khai mạc Lễ hội Hoa Anh Đào Điện Biên 2027 | Đảo Đào Hoa, hồ Pá Khoang | b-11-008 | [1](https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530) · [2](https://dienbien.gov.vn/vi/bai-viet/vpub---dien-bien-to-chuc-le-hoi-hoa-anh-dao-nam-2027-tu-ngay-1---41) |

- **Lạng Sơn** · [Bài của Sở](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html) do Nguyễn Thị Vân Anh, Phòng Văn hóa và Gia đình viết. [Quy chế kèm QĐ 94/2025/QĐ-UBND](https://tamthanh.langson.gov.vn/upload/105841/20251209/Quy_che_kem_theo_QD_so_94_cua_UBND_tinh_67706.pdf#page=15) quy định phạm vi trang thành phần tại Điều 1, 2 khoản 2 và 4 khoản 2. Đề nghị Principal kiểm tra phạm vi này khi áp dụng Điều 20 khoản 1 và Điều 6 khoản 3. Nếu chấp nhận, chỉ dùng dữ kiện lịch kèm tên tác giả, cơ quan, cổng tỉnh và liên kết. Sở là nguồn thứ cấp, chưa chốt đơn vị tổ chức nên để trống `organizer` và `officialUrl`. Nếu phạm vi quyền chưa rõ, giữ lại hai suất.
- **Điện Biên** · Chân trang Cổng Thông tin điện tử tỉnh Điện Biên yêu cầu ghi rõ nguồn khi phát hành lại. Giữ tên cổng và liên kết trên từng suất. Đối chiếu [lịch chạy](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon), [kế hoạch lễ hội](https://dienbien.gov.vn/vi/bai-viet/vpub---dien-bien-to-chuc-le-hoi-hoa-anh-dao-nam-2027-tu-ngay-1---41) và [thông cáo](https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530). Tên giải giữ năm 2026 dù lịch chạy là tháng 1/2027. Cự ly đầu tiên là 48 km. UBND tỉnh và Báo Tiền Phong phối hợp tổ chức giải. Lễ khai mạc của tỉnh theo thông cáo mới hơn.
- **Hưng Yên** · [Cổng xã Tân Thuận](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) có yêu cầu ghi nguồn tương tự. Ba hoạt động chưa có giờ mở cụ thể nên vẫn HOLD.
- Trong 68 URL gắn với ứng viên, 5 có căn cứ đề nghị sử dụng dữ kiện thủ công, 63 chờ quyền. Mọi nguồn đều có `automationAllowed=false`. Không suy quyền bán vé, dùng hình, đăng lại bài hay thu thập định kỳ. Giữ nền tảng vé và báo dẫn lại làm đầu mối khi chưa xác nhận quyền. URL bị cấm chỉ lưu cùng lý do loại.

## Phạm vi và phương pháp

Rà ngày 29–30/12/2026, chốt lúc `2026-12-30T02:14:52.449Z`. Giữ các suất giao với cửa sổ 90 ngày đến 29/03/2027, gồm chuỗi đang diễn ra. Có 120 suất bắt đầu từ 04/01. Tra cứu web thủ công, mở bài, lịch, thông cáo và tài liệu quy định khi truy cập được. Đối chiếu nơi, ngày diễn, giờ vào cửa, giờ biểu diễn và đơn vị công bố. 470 mục truy vấn trong `provinceCoverage[].searchQueries` gồm tìm theo tỉnh, Sở, nghệ sĩ, giải chạy, địa điểm, Tết Đinh Mùi, hội chợ, workshop, đại học, esports, miễn phí và điều kiện dùng lại. Không dùng quota tìm kiếm production.

Đã tra cả Hải Dương, Bắc Giang, Thái Bình, Nam Định, Hà Nam, Vĩnh Phúc, Hòa Bình, Bắc Kạn, Hà Giang và Yên Bái theo địa giới cũ. Mã tỉnh theo bản đồ mới. Tra riêng Sa Pa, Mộc Châu, Hạ Long, Đồ Sơn, Tam Đảo và các điểm diễn ở Hà Nội.

**Cách đọc bảng** · Mới không gồm bản thay thế. READY và HOLD tính trên toàn bộ hồ sơ vòng này. Fail là số suất HOLD chỉ đọc được trích đoạn chỉ mục, đã nằm trong cột HOLD. Nguồn là số URL riêng dùng trong manifest. Cột cuối ghi số HOLD vòng trước đã rà.

| Mã | Tỉnh, thành | Mới | Thay | READY | HOLD | Fail | Nguồn | HOLD cũ |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 01 | Hà Nội | 28 | 0 | 0 | 28 | 2 | 25 | 10 |
| 31 | Hải Phòng | 8 | 0 | 0 | 8 | 0 | 6 | 7 |
| 22 | Quảng Ninh | 14 | 0 | 0 | 14 | 1 | 4 | 7 |
| 24 | Bắc Ninh | 4 | 0 | 0 | 4 | 0 | 4 | 7 |
| 33 | Hưng Yên | 3 | 0 | 0 | 3 | 0 | 1 | 4 |
| 37 | Ninh Bình | 30 | 0 | 0 | 30 | 0 | 2 | 8 |
| 25 | Phú Thọ | 4 | 0 | 0 | 4 | 1 | 4 | 3 |
| 19 | Thái Nguyên | 3 | 0 | 0 | 3 | 0 | 3 | 8 |
| 20 | Lạng Sơn | 12 | 0 | 2 | 10 | 0 | 3 | 5 |
| 04 | Cao Bằng | 4 | 0 | 0 | 4 | 0 | 4 | 6 |
| 08 | Tuyên Quang | 6 | 0 | 0 | 6 | 0 | 2 | 6 |
| 15 | Lào Cai | 3 | 0 | 0 | 3 | 0 | 3 | 7 |
| 12 | Lai Châu | 1 | 0 | 0 | 1 | 1 | 1 | 8 |
| 11 | Điện Biên | 2 | 5 | 5 | 2 | 0 | 3 | 12 |
| 14 | Sơn La | 3 | 0 | 0 | 3 | 0 | 3 | 10 |
| | **Tổng** | 125 | 5 | 7 | 123 | 5 | 68 | 108 |

Năm suất cần mở lại trang gốc là a-01-515, a-01-531, a-22-513, a-25-501 và a-12-501. Không dùng trích đoạn để duyệt nhập. 67 suất có giờ, 63 chỉ có ngày. Chỉ 11 suất có giá công bố. Giá chưa rõ để null, chưa xác nhận suất miễn phí và toàn bộ vé giữ UNKNOWN.

## Âm nhạc và các điểm cần xác minh

Có 13 suất concert, 67 văn hóa, 15 triển lãm, 14 cộng đồng, 13 thể thao và 8 giáo dục. Chưa có đầu mối đủ dữ kiện riêng cho esports hoặc tuyển dụng. Cả 13 suất âm nhạc đều HOLD. Ưu tiên liên hệ đơn vị tổ chức của các suất sau để xác nhận quyền và lịch.

| ID | Ngày giờ | Chương trình | Cần bổ sung | Nguồn |
|---|---|---|---|---|
| a-01-512 | 16/01 19:30 | Song Concert Vol.01 | Cần xác nhận quyền và vai trò nguồn. | [1](https://vcbneo.com.vn/Pages/NewsDetail.aspx?ar=2774) |
| a-01-524 | 17/01 20:00 | Lửa tuổi 20 – 30 năm một chặng đường | Cần xác nhận quyền và vai trò nguồn. | [1](https://thanglongshow.net/shows/lua-tuoi-20-23) |
| a-01-522 | 19/01 20:00 | Yuja Wang in Hanoi | Cần xác nhận quyền và vai trò nguồn. | [1](https://www.orchestars.vn/events/yw27) |
| a-01-523 | 20/01 20:00 | Yuja Wang in Hanoi | Cần xác nhận quyền và vai trò nguồn. | [1](https://www.orchestars.vn/events/yw27) |
| a-01-531 | 12/02 20:00 | Xuân Thì – Nguyễn Đình Tuấn Dũng | Chưa xác minh quyền. Chỉ dùng kết quả chỉ mục làm đầu mối, cần BTC xác nhận. | [1](https://ticketbox.vn/hba-nguyen-dinh-tuan-dung-26977) |
| a-01-513 | 06/03 19:30 | Trạm Yêu Concert 6 | Cần xác nhận quyền và vai trò nguồn. | [1](https://festdiary.com/vietnam/su-kien/tram-yeu-concert-6-toa-do-cam-xuc-2027/) |

- Ninh Bình có 30 suất của **một** vở Anh hùng Cờ Lau. 24 suất tháng 1 và 6 suất trong ba đêm 08–10/02. [Lịch vở diễn](https://anhhungcolau.vn/) đối chiếu được 19/01 và ba đêm tháng 2. 23 suất còn lại chỉ dựa trên [lịch Ninh Bình Destination](https://ninhbinhdestination.com/diem-den/anh-hung-co-lau/). Không tự điền các ngày trống hoặc cộng lại các đêm trước 04/01.
- 23 suất khác ở bảy tỉnh có nguồn TRIPMAP. Đây là đầu mối để tìm lịch địa phương, chưa dùng làm căn cứ duyệt.
- Ultra Trail Hà Giang tại Tuyên Quang có hai lịch khác nhau về cự ly. [Nguồn thứ nhất](https://skypaths.vn/products/ultra-trail-ha-giang-2027) liệt kê 100, 75, 55, 25, 12 và 6 km. [Nguồn thứ hai](https://ultratrail.vn/hagiang) có 125 và 42 km. Giữ sáu đầu mối HOLD, không tạo thêm hai lượt từ lịch mâu thuẫn.
- Đối chiếu [kết quả A–D](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/results), [các lô 01–04](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/release) và [hồ sơ nguồn](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/source-review) trên main `180b006`. Nhánh dispatch ban đầu chưa chứa các lô này. Không lấy lại Your Beethoven, Gustav Klimt, Còn lại và Di sản qua Thanh Âm. Honda Thanks Day chỉ giữ ở cấp sự kiện chung.

## Rà soát 108 HOLD cũ

59 mục của A và 49 mục của B. 97 giữ HOLD, 4 đã đưa vào lô 01, 2 đang chờ ở lô 04 và 5 đề nghị nâng lên READY_REVIEW. RELEASE và PENDING chỉ mô tả tình trạng lô trong bảng này. Cột ID rút gọn tiền tố chung của các mục cùng tỉnh. Dấu gạch ngang chỉ trường hợp chưa có liên kết bổ sung, xem nguồn trong hồ sơ cũ. Các liên kết đối chiếu có thể là đầu mối phụ.

| ID cũ | Kết quả | Đối chiếu | Liên kết |
|---|---|---|---|
| a-01-001, 002, 004, 005 | RELEASE | Hồ Gươm, Mỹ Đình, Văn Quán và Sóc Sơn đã có trong batch 01. Dùng giờ Principal đã xử lý, không thêm suất. | [1](https://thanglong.chinhphu.vn/ha-noi-to-chuc-chuoi-hoat-dong-chao-don-nam-moi-2027-103261228154431072.htm) |
| a-01-007 | PENDING | GOM Show trong hồ sơ chờ 04 tách giờ đón khách và giờ diễn. Không tính nâng lại. | — |
| a-01-006 | HOLD | Trang nhà hát xác nhận Beethoven lúc 20:00 ngày 17/01. Còn thiếu quyền sử dụng lịch và đã có trong source-review. | [1](https://www.hoguomopera.vn/chuong-trinh-bieu-dien/hoa-nhac-ky-niem-200-nam-ngay-mat-cua-beethoven-2122) |
| a-01-008, 009 | HOLD | Chợ phiên vùng cao và Tinh hoa hội tụ còn thời hạn tới 03/01 nhưng chưa chốt giờ mở cho từng ngày cuối. Không dùng lịch đầu tháng 12. | [1](https://thanglong.chinhphu.vn/ron-rang-cho-phien-vung-cao-vui-don-nam-moi-2027-10326120210480185.htm) · [2](https://sovhttdl.hanoi.gov.vn/nghe-qua-pho-dua-tinh-hoa-lang-nghe-vao-khong-gian-sang-tao-thu-do/) |
| a-01-010, 011 | HOLD | Festival và concert Sao nhập ngũ diễn ra tại Mỹ Đình. Cần giờ riêng của từng chương trình. Khung đăng ký nhận vé không phải giờ diễn. | [1](https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm) · [2](https://bvhttdl.gov.vn/dang-ky-nhan-ve-chuong-trinh-dai-nhac-hoi-sao-nhap-ngu-day-4-20260228171222188.htm) |
| a-31-001 | HOLD | Dragon Ocean nêu 19:00 khai màn, hồ sơ trước ghi giờ vào. Chưa cấp quyền hiển thị, chưa gắn miễn phí cho dịch vụ kèm theo. | [1](https://dragonoceandoson.vn/tin-tuc/tin-du-an/chinh-thuc-kich-hoat-dai-tiec-am-thanh-anh-sang-countdown-2027--fly-high-ben-bien-doi-rong) · [2](https://dragonoceandoson.vn/tin-tuc/tin-du-an/countdown-flyhigh-2027-hoa-nhip-phao-hoa-ben-bien-doi-rong) |
| a-31-002 | HOLD | Không có thông báo mới vừa xác nhận giờ vừa cho phép lưu lịch đêm Nhà hát thành phố. Không lấy lịch Đồ Sơn thay thế. | — |
| a-31-003, 004, 005, 006 | HOLD | Cung Việt Tiệp có lịch tối 13–16/01. Chưa có giờ cho từng tiết mục và quyền. Không thay bằng ngày mở chợ hoặc địa điểm đợt 2. | [1](https://baophapluat.vn/hai-phong-cho-tet-cong-doan-nam-2027-dien-ra-ngay-13-16-1.html) |
| a-31-007 | HOLD | Sắc Xuân Di sản tại 11 Hồng Quang. Không tìm thấy lịch giờ và điều kiện sử dụng từ chính bảo tàng. | — |
| a-22-001 | HOLD | Vẫn có chênh lệch giờ kết thúc trong hồ sơ gốc. Tài liệu báo chí nêu 21:35–00:05. Chưa có quyết định gốc kèm quyền rõ để xử lý chênh lệch. | [1](https://vtv.vn/quang-ninh-san-sang-cho-mua-le-hoi-chao-nam-moi-2027-100261217161816638.htm) |
| a-22-002, 003, 004, 005, 006 | HOLD | Đối chiếu đợt di sản, ba buổi mapping và OCOP năm mới. Chưa đủ lịch theo điểm và quyền. Hội chợ OCOP Xuân cuối tháng 1 là đợt khác. | [1](https://vtv.vn/quang-ninh-san-sang-cho-mua-le-hoi-chao-nam-moi-2027-100261217161816638.htm) · [2](https://bvhttdl.gov.vn/thanh-pho-quang-ninh-to-chuc-chuoi-hoat-dong-quy-mo-lon-chao-nam-moi-2027-va-tet-dinh-mui-20260228171222475.htm) |
| a-22-007 | HOLD | Chưa xác định được một du thuyền, đơn vị vận hành và giờ rời cảng cho suất cụ thể. Không nhân theo số tàu. | — |
| a-24-001 | HOLD | Có thông tin truyền thông về Light Up tại Bắc Ninh. Chưa có quyền hoặc thông báo trực tiếp đủ điều kiện từ Danko. Không nhầm với Fire Up tại Tuyên Quang. | [1](https://suckhoedoisong.vn/danko-riverside-bac-ninh-thap-sang-dem-giao-thua-voi-dai-tiec-am-nhac-chao-2027-169261225175243407.htm) |
| a-24-002, 003 | HOLD | Trang Legacy nêu ngày chạy 10/01. Cần lịch chính thức riêng của expo 09/01, các lượt xuất phát và quyền lưu cả hai. | [1](https://legacymarathon.com/) |
| a-24-004, 005, 006, 007 | HOLD | Không dùng điều lệ có hạn chế sao lưu. Hai ngày expo, đêm nghệ thuật và ngày chạy chưa có nguồn thay thế đủ quyền. Xem rejected. | — |
| a-33-001, 002 | HOLD | Tin ngày 29/12 cập nhật chủ đề và giờ dự kiến 21:00–00:15, khu trưng bày 27/12–02/01 khác mốc đầu cũ. Cổng ghi lại từ Báo Hưng Yên, cần kiểm tra quyền gốc và chốt lịch. | [1](https://hungyen.gov.vn/hung-yen-to-chuc-ban-phao-hoa-tam-cao-tai-chuong-trinh-countdown-chao-xuan-2027-c288564.html) · [2](https://hungyen.gov.vn/ubnd-tinh-hop-nghe-bao-cao-cong-tac-chuan-bi-chuong-trinh-countdown-chao-xuan-2027-c288395.html) |
| a-33-005 | HOLD | Xã nêu khoảng tổng 31/12–09/01, chưa có giờ tham quan. Ba hoạt động có ngày riêng không trùng lễ khai mạc hay trưng bày. | [1](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) |
| a-33-006 | HOLD | Chợ Dầu mở từ 08/01 và kết thúc 15:00 ngày 05/02. Thiếu giờ đầu và điều kiện dùng lại PDF. | [1](https://hongchau.hungyen.gov.vn/uploads/files/qlvb/2026/12/KH-UBND%20ph%C6%B0%E1%BB%9Dng.pdf) |
| a-37-001, 002 | HOLD | PHOCO và Sỏi Fest là hai chương trình khác nhau. Chưa xác nhận quyền và lịch gốc từng đêm. Không dùng lịch của sân khấu nước thay thế. | [1](https://dulichninhbinh.com.vn/index.php/item/3912) · [2](https://trangangolfandresort.com/pho-co-hoa-lu-tet-duong-lich-2027-ban-phao-hoa-choi-gi/) |
| a-37-003, 004, 005, 006, 007, 008 | HOLD | Trang vở diễn có 31/12 và hai suất mỗi tối 01–02/01. Suất 03/01 còn dựa vào lịch thứ cấp. Quyền chưa rõ cho cả sáu. Chỉ thêm ngày từ 04/01 trở đi. | [1](https://anhhungcolau.vn/) · [2](https://ninhbinhdestination.com/diem-den/anh-hung-co-lau/) |
| a-25-004 | HOLD | Chillpark Tam Đảo, Tăng Phúc. Chỉ có đầu mối vé. Chưa xác nhận quyền BTC hoặc đại lý. | [1](https://ticketbox.vn/chillpark-tam-dao-dung-cho-anh-nua-tang-phuc-26934) |
| a-25-005, 006 | HOLD | Thông bạch trên Drukpa có chương trình hai ngày ở Tây Thiên. Chưa thấy điều kiện dùng lại. Không coi phần chuyển năm là một suất thứ ba. | [1](https://drukpavietnam.org/thong-bach-phap-hoi-cau-don-nam-moi-2027-0) |
| a-19-001, 002, 003 | HOLD | Chưa có thay thế đủ quyền chốt địa điểm cho cả ba điểm cầu. Vạn Xuân dự kiến, Đức Xuân còn chênh giờ. | — |
| a-19-004, 005, 006 | HOLD | Rà ba đợt Chợ Tết Công đoàn. Các địa điểm vẫn mang tính dự kiến và chưa có giờ mở từng đợt. | [1](https://congdoanvietnam.vn/cham-lo-doan-vien/hon-20-ti-dong-cham-lo-tet-cho-nguoi-lao-dong-o-thai-nguyen-49840.tld) |
| a-19-007, 008 | HOLD | Đồng Phúc chưa có tài liệu thay thế đủ giờ, nơi và quyền cho countdown và giải bóng chuyền. | — |
| a-20-001 | HOLD | Hai tin cùng Sở nêu 20:00 và 20:30 cho đêm 31/12. Không chọn một giờ khi chưa có đính chính. | [1](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/lang-son-se-to-chuc-chuong-trinh-nghe-thuat-lang-son-chao-nam-moi-2027-ket-hop-man-ban-phao-hoa-chao-nam-moi.html) · [2](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html) |
| a-20-002 | PENDING | Khai mạc Hoa Đào 23/01 lúc 20:00 đã ở batch chờ 04. Không lặp hay cộng vào số nâng hạng. | [1](https://langson.gov.vn/bai-viet/lang-son-to-chuc-le-hoi-hoa-ao-va-uong-hoa-xuan-xu-lang-nam-2027) |
| a-20-003 | HOLD | Kỳ Cùng – Tả Phủ có khung 27/02–04/03, thiếu giờ riêng của nghi thức. Tách các chương trình có tên, nơi và giờ riêng. | [1](https://sovhtt.langson.gov.vn/tin-tuc-su-kien/tin-hoat-dong/tinh-lang-son-soi-noi-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-va-le-hoi-den-ky-cung-den-ta-phu-nam-2027.html) |
| a-20-004, 005 | HOLD | Bản Tân Tri nêu giao lưu ngày 04/02 từ 20:00, trồng cây 12/02 chờ kế hoạch cụ thể. Chưa xác thực bản ký và điểm trồng cây. | [1](https://tantri.langson.gov.vn/upload/105810/20261216/KH_to_chuc_cac_hoat_dong_mung_Dang__mung_Xuan_nam_2027_0a4a7.pdf) |
| b-04-001, 002, 003, 004, 005, 006 | HOLD | Đền Vua Lê, chùa Đống Lân, Đà Quận, Dẻ Đoóng, chùa Phố Cũ và Tranh đầu pháo. Chưa thấy lịch Đinh Mùi của địa phương thay lịch quy đổi. Không nhân kỳ cũ. | — |
| b-08-001, 002, 003, 004 | HOLD | Đối chiếu khu sản phẩm, đêm nhạc, pháo hoa tại Quảng trường 26/3 và đón khách Lũng Cú. Chưa có căn cứ lưu thông tin từ nguồn địa phương. Loại bài tổng duyệt 2025. | [1](https://dangcongsan.vn/tuyenquang/tin-tuc-hoat-dong/tinh-tuyen-quang-to-chuc-chuong-trinh-nghe-thuat-chao-nam-moi-2027-tai-quang-truong-26-3.html) |
| b-08-005, 006 | HOLD | Danko nêu mở màn 20:00. Chưa xác nhận điều kiện dùng dữ kiện cho nhạc hội và pháo hoa. | [1](https://www.dankogroup.com.vn/vi/tin-tuc-su-kien/danko-countdown-fire-up-2027-dai-nhac-hoi-va-phao-hoa-chao-nam-moi-tai-tuyen-quang.html) |
| b-15-001, 002, 003 | HOLD | Chưa chốt ba địa điểm độc lập cho Điểm hẹn bản sắc Lào Cai. Không nhân từ bài tổng hợp theo vùng. | — |
| b-15-004, 005, 006, 007 | HOLD | Bộ dẫn nguồn khác cho đêm Sân Quần và đón khách. Chưa đủ quyền gốc. Pháo hoa và chợ Sắc Mây cần lịch chính thức riêng, không suy từ giờ countdown. | [1](https://bvhttdl.gov.vn/lao-cai-to-chuc-chuoi-su-kien-le-hoi-kich-cau-du-lich-cuoi-nam-20260228171220958.htm) |
| b-12-001, 002, 003, 004, 005, 006 | HOLD | Chợ Dào San, Sin Suối Hồ và San Thàng có mô tả nếp họp chợ, chưa có xác nhận sáu phiên đầu tháng 1. Không lặp tự động. | [1](https://dulich.laichau.gov.vn/vi/blog/details/sac-mau-van-hoa-cho-phien-lai-chau-91) · [2](https://laichau.gov.vn/tin-tuc-su-kien/chuyen-de/lai-chau-dat-nuoc-va-nguoi/mua-xuan-di-cho-phien-sin-suoi-ho.html) |
| b-12-007 | HOLD | Xã đề xuất ngày 12/01 tại Sin Chải cho cấp tỉnh, trong khi bản cũ ghi sân Gầu Tào trước 12/01. Điểm cấp xã 15/01 tại U Ní Chải được giữ riêng. | [1](https://xadaosan.laichau.gov.vn/tin-tuc-su-kien/ubnd-xa-dao-san-hop-ban-cong-tac-chuan-bi-chuong-trinh-xuan-bien-phong-am-long-dan-ban-nam-2027.html) · [2](https://xadaosan.laichau.gov.vn/tin-tuc-su-kien/khao-sat-dia-diem-to-chuc-chuong-trinh-xuan-bien-phong-am-long-dan-ban-nam-2027-tai-xa-dao-san.html) |
| b-12-008 | HOLD | Cúng rừng bản Cò Ký chỉ có tháng dự kiến. Không gán ngày. | [1](https://tripmap.vn/festival-le_hoi_cung_rung_xa_dao_san-18dc3fbe-xa_dao_san.html) |
| b-11-001, 002, 003 | HOLD | Tỉnh xác nhận điểm chạy, countdown và lễ thượng cờ nhưng chưa xác nhận đủ giờ từ nguồn được phép. Khu OCOP Mường Thanh không phải không gian văn hóa ở Đảo Đào Hoa. | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| b-11-004, 005, 006, 007 | READY_REVIEW | Thay theo thứ tự bằng a-11-501 đến 504. Có đủ giờ xuất phát từng cự ly và điểm chung trong bản tin đơn vị đồng tổ chức. | [1](https://dienbien.gov.vn/vi/bai-viet/vpub---lan-toa-hinh-anh-dien-bien-qua-giai-tien-phong-marathon) |
| b-11-008 | READY_REVIEW | Thay bằng a-11-505. Phương án 07/12 bị thay bởi kế hoạch 16/12 và thông cáo 21/12. Không dùng ngày 01/01 hoặc dự kiến 09/01. | [1](https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530) · [2](https://dienbien.gov.vn/vi/bai-viet/vpub---dien-bien-to-chuc-le-hoi-hoa-anh-dao-nam-2027-tu-ngay-1---41) |
| b-11-009, 010, 011 | HOLD | Cosplay có mốc bắt đầu 31/12 và 01/01 khác nhau. Sakura 02/01, kayak 02–03/01 chưa có giờ. | [1](https://dienbien.gov.vn/vi/bai-viet/thong-cao-bao-chi-le-hoi-hoa-anh-dao-tinh-dien-bien-nam-2027-054531530) · [2](https://dienbien.gov.vn/vi/bai-viet/vpub---dien-bien-to-chuc-le-hoi-hoa-anh-dao-nam-2027-tu-ngay-1---41) |
| b-11-012 | HOLD | VACC xác nhận trực tiếp ngày 08/01 tại Cao đẳng Điện Biên, chưa có giờ và quyền tái sử dụng. | [1](https://vacc.org.vn/vacc-2027-workshop-call-for-contributions-deadline-23-november-2026/) |
| b-14-001, 002 | HOLD | Hoa hậu Bò sữa tại Thảo Nguyên 02–03/01 và Hẹn ước mùa hoa 15–16/01 chưa có quyền và giờ cụ thể. | [1](https://vtv.vn/hoa-hau-bo-sua-moc-chau-lan-thu-19-hen-gap-mua-le-hoi-tren-cao-nguyen-dip-dau-nam-2027-100261225122036983.htm) · [2](https://lehoivietnam.com.vn/vi/su-kien/8257-e8257-moc-chau-hen-uoc-mua-hoa-2027) |
| b-14-003, 004, 005, 006, 007, 008, 009, 010 | HOLD | Không gộp các lượt chạy 70, 50, 21, 10 và 5 km. Topas hạn chế sử dụng tên và hình nhận diện, chưa có cơ sở đăng lại. Giờ xe đưa đón không phải giờ xuất phát. | [1](https://vietnamtrailseries.com/trail-marathon/21km-trail-run/) · [2](https://vietnamtrailseries.com/vi/trail-marathon/10km-trail-run/) · [3](https://vietnamtrailseries.com/vi/trail-marathon/70km-ultra-trail/) · [4](https://vietnamtrailseries.com/copyright-and-intellectual-property/) |

## Kiểm tra trước bàn giao

- Đọc lại JSON UTF-8, kiểm tra 15 mã tỉnh và tên tương ứng với province-map, namespace ID, liên kết facts → sourceIds → sources, URL HTTPS, thời điểm kiểm tra và tổng theo tỉnh.
- Kiểm tra độ chính xác ngày, thứ tự đầu–cuối, quy đổi UTC về UTC+7, giá, trạng thái vé, lý do HOLD và căn cứ quyền của bảy suất đề xuất.
- Kiểm tra ID và occurrenceKey trong 130 hàng, đối chiếu khóa với 276 hàng vòng trước và 36 mục của ba lô phát hành cùng lô chờ 04. So thêm tiêu đề và địa điểm chuẩn hóa, ngày và giờ. Bốn lượt chạy khớp khóa nội dung của HOLD cũ. Suất khai mạc có ngày giờ mới thay bản thiếu giờ. Cả năm có ID cũ trong notes, chỉ giữ một bản khi hợp nhất.
- Đếm lại từng ID trong bảng rà soát, không lặp và không bỏ sót HOLD thuộc 15 tỉnh. Chưa kiểm tra vé trực tiếp, chưa cấp quyền production, không chạy nhập liệu, cron hay triển khai.
