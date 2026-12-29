# Agent A — Đồng bằng Bắc Bộ và Đông Bắc

[PR #43](https://github.com/dinhvien04/EventLink_AI/pull/43) · [Commit dữ liệu a609ca56](https://github.com/dinhvien04/EventLink_AI/commit/a609ca560fc5a0616a753fd26536f408de58d94d) · [events.json](./events.json)

Nhánh `research/agent-a-north-east` xuất phát từ `research/nationwide-20261229-dispatch` tại `f4bf72290ac6b2e65162cc583af8c8d5c3d1cafb`. PR nhắm về nhánh phân công.

**65 ứng viên tại 9 tỉnh, gồm 29 suất âm nhạc.** Đề nghị Principal duyệt 6 mục trước ngày 31/12/2026. Cả 6 đều diễn ra hôm đó. Giữ 59 mục HOLD ngoài catalog. Không mục nào được phê duyệt production.

## Phương pháp và phạm vi

Rà thủ công các trang và trích đoạn được lập chỉ mục ngày 29/12/2026. Mốc đối chiếu danh sách nguồn là `2026-12-29T08:44:43.764Z`. Chốt dữ liệu lúc `2026-12-29T08:48:55.841Z`. Đây là mốc rà bằng chứng, không phải giờ truy cập trực tiếp hay kiểm tra tồn vé. Cửa sổ 90 ngày tính từ 29/12/2026 tới mốc 29/03/2027 theo Asia/Ho_Chi_Minh. Giữ hai chương trình đã mở nhưng chưa kết thúc tại Hoàn Kiếm và Hạ Long.

88 truy vấn thực tế nằm trong `provinceCoverage[].searchQueries`. Rà theo địa danh hiện tại và tên cũ, cổng tỉnh và Sở, nhà tổ chức, địa điểm, sàn vé và báo chí. Ví dụ truy vấn đã dùng cho Hà Nội là “Hà Nội Hoàn Kiếm Đông Anh countdown concert đêm nhạc lễ hội Tết dương lịch 31/12/2026 tháng 1/2027”. Có rà cả giáo dục, việc làm và esports nhưng chưa chọn được lịch đủ căn cứ cho ba nhóm này. Không coi đây là danh sách đầy đủ mọi sự kiện trong vùng.

| Mã | Tỉnh/thành | Ứng viên | Nhạc | READY_REVIEW | HOLD | Loại | URL nguồn | Truy vấn |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 01 | Hà Nội | 11 | 8 | 1 | 10 | 1 | 10 | 14 |
| 31 | Hải Phòng | 7 | 4 | 0 | 7 | 1 | 7 | 10 |
| 22 | Quảng Ninh | 7 | 1 | 0 | 7 | 0 | 6 | 10 |
| 24 | Bắc Ninh | 7 | 2 | 0 | 7 | 2 | 6 | 9 |
| 33 | Hưng Yên | 6 | 2 | 2 | 4 | 0 | 5 | 9 |
| 37 | Ninh Bình | 8 | 2 | 0 | 8 | 1 | 4 | 8 |
| 25 | Phú Thọ | 6 | 4 | 3 | 3 | 0 | 4 | 8 |
| 19 | Thái Nguyên | 8 | 4 | 0 | 8 | 1 | 7 | 9 |
| 20 | Lạng Sơn | 5 | 2 | 0 | 5 | 0 | 5 | 11 |
| | **Tổng** | **65** | **29** | **6** | **59** | **6** | **54** | **88** |

Cột “Loại” đếm sáu đầu mối cũ trong `rejected`, không nằm trong 65 ứng viên. Không tỉnh nào thiếu coverage. Số nguồn đếm URL riêng dùng cho ứng viên, kể cả bản đăng lại. Không coi hai trang cùng đăng một tin là hai xác nhận độc lập. Mỗi mã ứng viên và mã nguồn có không gian tên riêng. Đối chiếu qua `sourceIds` và `facts[].sourceId`.

## Sáu ứng viên ưu tiên

Giờ dưới đây là giờ Việt Nam ngày 31/12/2026. Đối chiếu lại lịch, quyền và hạn sử dụng trước khi đưa qua quy trình kiểm duyệt.

| Mã ứng viên | Giờ | Chương trình và điểm diễn | Mã nguồn |
|---|---|---|---|
| a-01-003 | 21:00 | Bản hòa ca chào năm mới, Vườn hoa Lạc Long Quân, Tây Hồ | a-01-001 |
| a-33-003 | 15:30 | Lễ đón bằng công nhận làng nghề, HTX Cây cảnh Bách Thuận | a-33-004 |
| a-33-004 | 19:30 | Đêm hội Sắc xuân Bách Thuận, cùng HTX tại Tân Thuận | a-33-004 |
| a-25-001 | 20:00–22:00 | Nghệ thuật chào năm mới, Quảng trường Hùng Vương, Việt Trì | a-25-001 |
| a-25-002 | 20:00–22:00 | Nghệ thuật chào năm mới, Quảng trường Hồ Chí Minh, Vĩnh Phúc | a-25-001 |
| a-25-003 | 20:00–21:30 | Nghệ thuật chào năm mới, Quảng trường Hòa Bình, Hòa Bình | a-25-001 |

## Quyền sử dụng

Sáu trang dưới đây có điều kiện ghi nguồn khi phát hành lại thông tin ở chân trang. Nhãn `MANUAL_FACTS_ALLOWED` là đề xuất chỉ áp dụng cho dữ kiện tự diễn đạt, lưu và hiển thị thủ công kèm đường dẫn cùng tên nguồn. Principal cần duyệt lại từng URL. Không suy rộng ra nội dung bên thứ ba, toàn bộ tên miền, ảnh, văn bản gốc, API hoặc quyền tự động hóa.

- [a-01-001 · Báo Điện tử Chính phủ](https://thanglong.baochinhphu.vn/ha-noi-to-chuc-chuoi-hoat-dong-chao-don-nam-moi-2027-103261228154431072.htm) — ghi “Báo Điện tử Chính phủ”.
- [a-01-008 · Báo Điện tử Chính phủ](https://thanglong.baochinhphu.vn/ron-rang-cho-phien-vung-cao-vui-don-nam-moi-2027-10326120210480185.htm) — ghi “Báo Điện tử Chính phủ”.
- [a-01-009 · Báo Điện tử Chính phủ](https://thanglong.baochinhphu.vn/tinh-hoa-hoi-tu-ton-vinh-nhung-gia-tri-dac-sac-cua-nghe-thu-cong-truyen-thong-103261103095744305.htm) — ghi “Báo Điện tử Chính phủ”.
- [a-33-001 · Cổng thông tin điện tử tỉnh Hưng Yên](https://hungyen.gov.vn/ubnd-tinh-hop-nghe-bao-cao-cong-tac-chuan-bi-chuong-trinh-countdown-chao-xuan-2027-c288395.html) — ghi “CỔNG THÔNG TIN ĐIỆN TỬ TỈNH HƯNG YÊN”.
- [a-33-004 · Cổng thông tin điện tử xã Tân Thuận, tỉnh Hưng Yên](https://tanthuan.hungyen.gov.vn/san-sang-cho-le-don-bang-cong-nhan-lang-nghe-cay-canh-bach-thuan-va-trien-lam-cay-canh-mung-xuan-din-c2399.html) — ghi “CỔNG THÔNG TIN ĐIỆN TỬ XÃ TÂN THUẬN - TỈNH HƯNG YÊN”.
- [a-25-001 · Cổng Thông tin điện tử Bộ VHTTDL](https://bvhttdl.gov.vn/sac-mau-van-hoa-phu-tho-hoi-tu-trong-chuong-trinh-nghe-thuat-chao-nam-moi-2027-20260228171221805.htm) — ghi “Cổng Thông tin điện tử Bộ VHTTDL”.

48 URL còn lại mang nhãn `HOLD_PERMISSION`. [Hà Nội Go, mục 2 đ](https://hanoigo.hanoi.gov.vn/terms?doc=copyright) phân biệt dữ kiện và tác phẩm. [Điều khoản sử dụng](https://hanoigo.hanoi.gov.vn/terms?doc=terms) hạn chế tự động hóa và tái sử dụng. [Điều khoản TicketGo](https://www.ticketgo.vn/page/chinh-sach-bao-mat-va-cac-dieu-khoan) chưa đủ để xác nhận quyền đưa vào catalog. Ticketbox, iRace và Vticket chỉ dùng đối chiếu. Không suy quyền đại lý từ việc hiển thị vé. Mọi nguồn đều có `automationAllowed=false`.

Giá và tiền tệ để null, mọi vé đều UNKNOWN. Chỉ FLY HIGH có cờ miễn phí từ thông báo của địa điểm. Không suy ra còn chỗ. Khi chỉ có giờ theo trang thứ cấp, đọc kèm trạng thái HOLD. Không dùng giờ 00:00 thay thế giá trị thiếu. Giờ 00:00 của PHOCO được ghi cụ thể trong bảng lịch.

## HOLD cần xử lý theo tỉnh

Các số cuối trong bảng là hậu tố của `candidateId` theo mã tỉnh. Lý do và bằng chứng riêng có trong `holdReason` và `facts`. Xác nhận quyền của mọi nguồn liên quan trước khi xem xét chuyển trạng thái.

| Mã | Hậu tố HOLD | Điểm cần đối chiếu |
|---|---|---|
| 01 | 001–002, 004–011 | Hà Nội Go hiển thị 00:00–23:59 khác phần mô tả tại Hoàn Kiếm, Mỹ Đình, Hà Đông, Sóc Sơn. GOm Show có ba khung giờ. Kiểm tra quyền đêm Beethoven, giờ chợ phiên và trưng bày. Festival Sao Nhập Ngũ và concert có điều kiện riêng. |
| 31 | 001–007 | FLY HIGH mở cửa 19:00, chưa rõ giờ diễn. Countdown Nhà hát mở màn 20:00, truyền hình 22:00. Bốn đêm Việt Tiệp và Sắc Xuân Di sản cần giờ cụ thể. Thành Đông thuộc Hải Dương cũ. |
| 22 | 001–007 | Hạ Long có mốc 21:30 và 21:35, kết thúc 00:00 hoặc 00:05. Lịch tổng hợp còn nêu 30/12. Chưa chốt giờ. Nguồn a-22-004 liệt kê riêng 30, 31/12 và 01/01 cho 3D Mapping. Không nhân số suất theo tòa nhà. Cần lịch khu di sản, OCOP và thông tin tàu. |
| 24 | 001–007 | Đối chiếu Danko với ban tổ chức. Legacy Marathon còn dự kiến. iRace có lịch Expo 19 và 20/03, ca nhạc và ngày chạy tại phường Bắc Giang thuộc Bắc Giang cũ. Cổng tỉnh đề cập phần chính 20–21/03. |
| 33 | 001–002, 005–006 | Hai tên chủ đề tại Phố Hiến trong tin và dự thảo. Chưa có giờ riêng cho không gian trải nghiệm và triển lãm tại Bách Thuận thuộc Thái Bình cũ. Đối chiếu thời lượng chợ hoa Hồng Châu với ngày ghi trong PDF. |
| 37 | 001–008 | PHOCO có hai tên điểm sân khấu trên hồ Kỳ Lân. Sỏi Fest ở Tam Chúc thuộc Hà Nam cũ thiếu giờ. Sáu suất Anh hùng Cờ Lau từ 31/12 đến 03/01 theo bảng thứ cấp. Chưa xác minh lịch gốc, không ngoại suy các tuần còn lại. Đã rà cả Nam Định cũ. |
| 25 | 004–006 | Đêm Tăng Phúc ở Tam Đảo có hai sàn cùng ghi 19:30. Chưa xác minh quyền. Tách đếm ngược Tây Thiên và hoạt động đầu năm. Vĩnh Phúc và Hòa Bình cũ đều dùng mã 25. |
| 19 | 001–008 | Phan Đình Phùng và Đức Xuân chưa rõ sân khấu. Đức Xuân có mốc 20:00 và 21:30. Vạn Xuân và ba điểm Chợ Tết còn dự kiến, gồm cả khu vực Bắc Kạn cũ. Đồng Phúc mới có tên chương trình từ xã, cần xác nhận lịch văn nghệ và thể thao. |
| 20 | 001–005 | Cần xác minh quyền thông tin Sở, lịch khai mạc Hoa Đào và giờ nghi lễ hai đền. Kế hoạch Tân Tri trang 3–4 ghi giờ giao lưu nhưng để riêng kế hoạch địa điểm trồng cây. Chưa đưa Hội xuân chỉ có ngày âm dự kiến vào danh sách. |

## Kiểm tra trước bàn giao

- Python đọc UTF-8, so khóa với mẫu v1, đối chiếu tên và mã trong province-map, tính lại tổng từng tỉnh. Đạt 9/9.
- Kiểm tra 54 URL HTTPS nguồn riêng biệt, dạng URL chính sách và URL loại, đối chiếu 323 dữ kiện. Không có tham chiếu thiếu hoặc nguồn mồ côi. Không kiểm thử HTTP trực tiếp từng URL.
- Kiểm tra ngày đang diễn ra, cửa sổ 90 ngày, thứ tự đầu cuối, UTC đổi về giờ Việt Nam, độ chính xác và null. Không phát hiện lỗi.
- Tính lại khóa theo tỉnh, venue hoặc địa bàn khi thiếu venue, tiêu đề chuẩn hóa, ngày và giờ. 65 mã và 65 khóa riêng. Principal cần so chéo các nhóm.
- Kiểm tra điều kiện READY_REVIEW, lý do HOLD, trạng thái vé và cờ tự động hóa. Không phát hiện lỗi. `git diff --cached --check` đạt với dữ liệu.
- Chỉ tài liệu nghiên cứu. Không chạy build ứng dụng, không ghi cơ sở dữ liệu, không triển khai hoặc bật collector.
