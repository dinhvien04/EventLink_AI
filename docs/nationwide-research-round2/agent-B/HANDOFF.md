# Miền Trung và Tây Nguyên · Vòng 2 · Agent B

[PR #56](https://github.com/dinhvien04/EventLink_AI/pull/56) · [Commit dữ liệu 51b1dd90](https://github.com/dinhvien04/EventLink_AI/commit/51b1dd90d7cc4816a61da55d09b8d02cacabf602) · [events.json](./events.json)

**112 ứng viên mới, 2 READY_REVIEW, 110 HOLD.** Trong 32 ứng viên âm nhạc chưa có suất nào đủ quyền để đề xuất nhập. Không có nguồn lịch trong manifest được phép đồng bộ tự động. Tất cả trạng thái vé là `UNKNOWN`. Giá, tiền tệ và miễn phí để `null`. Không dùng dữ liệu này để gửi thông báo.

Nhánh `research/round2-agent-b-central` xuất phát từ `research/nationwide-20261229-dispatch` tại `f4bf72290ac6b2e65162cc583af8c8d5c3d1cafb`. Gốc dispatch chưa có kết quả hoặc batch nên dùng [ảnh chụp main tại 180b006](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29) để so trùng. Không sửa dữ liệu vòng trước.

## Đề nghị Principal xem trước

Hai dòng sau đạt mức **xem xét lịch theo ngày** theo quy chuẩn nghiên cứu. Chưa có giờ bắt đầu để tạo bản nhập yêu cầu `startsAt`. Không gán nửa đêm. Chỉ cân nhắc sau khi xác nhận lại thời gian, địa điểm, quyền và điều kiện tham dự.

| Mã | Lịch ICT 2027 | Địa điểm | Cần kiểm tra |
|---|---|---|---|
| b-66-201 | 10–13/03 · Hội trại cà phê và Hội thi Nhà nông đua tài | Biệt điện Bảo Đại | Một cụm hoạt động, không tách chung kết truyền hình thành vé khác. Lấy giờ mở cửa của cụm. |
| b-66-205 | 28/03 · Đua thuyền hơi Đắk Lắk mở rộng | Hồ Ea Kao | Xác nhận khu vực khán giả và giờ xuất phát. |

Cả hai theo [Trang Thông tin điện tử Văn phòng UBND tỉnh Đắk Lắk](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html), phần thương mại và phần thể thao. Giữ đúng tên nguồn này và URL trên mỗi mục theo [Điều 15, trang 9](https://vpubnd.daklak.gov.vn/CMS/Content/VanBan/NAM%202022/52.QD-VPUBND.pdf#page=9). Chưa có phê duyệt triển khai. Các mục b-66-202 đến 204 thiếu địa điểm cụ thể hoặc phân bổ từng chặng.

## Độ phủ và phương pháp

Tra cứu thủ công ngày 29–30/12/2026, chốt `2026-12-30T02:06:53.587Z`. Cửa sổ 90 ngày theo Asia/Ho_Chi_Minh từ 30/12/2026 đến hết 29/03/2027. Có 101 mục bắt đầu từ 04/01, 6 mục trước ngày đó và 5 mục chưa đủ ngày. Có 45 mục xác định giờ bắt đầu và 62 mục chỉ có ngày. Một lễ hội có thể kết thúc sau cửa sổ. Không tự quy đổi lịch âm.

| Mã | Tỉnh, thành | Tổng | Nhạc | READY_REVIEW | HOLD | URL chứng cứ | Chỉ đọc được chỉ mục |
|---|---|---:|---:|---:|---:|---:|---:|
| 38 | Thanh Hóa | 2 | 1 | 0 | 2 | 2 | 1 |
| 40 | Nghệ An | 20 | 0 | 0 | 20 | 3 | 0 |
| 42 | Hà Tĩnh | 5 | 0 | 0 | 5 | 3 | 0 |
| 44 | Quảng Trị | 3 | 0 | 0 | 3 | 1 | 0 |
| 46 | Huế | 16 | 1 | 0 | 16 | 2 | 1 |
| 48 | Đà Nẵng | 7 | 1 | 0 | 7 | 6 | 0 |
| 51 | Quảng Ngãi | 3 | 0 | 0 | 3 | 3 | 0 |
| 52 | Gia Lai | 12 | 0 | 0 | 12 | 7 | 1 |
| 66 | Đắk Lắk | 5 | 0 | 2 | 3 | 1 | 0 |
| 56 | Khánh Hòa | 9 | 7 | 0 | 9 | 9 | 0 |
| 68 | Lâm Đồng | 30 | 22 | 0 | 30 | 28 | 0 |
| | **Tổng** | **112** | **32** | **2** | **110** | **65** | **3** |

`provinceCoverage[].searchQueries` lưu truy vấn thực tế tiêu biểu. Đếm URL chứng cứ duy nhất trong manifest, không đếm số truy vấn hay các lần mở lại. Web Search trả văn bản theo chỉ mục, không bảo đảm trang hiện còn nguyên. Ba URL có sourceId b-38-201, b-46-202 và b-52-204 không mở được toàn văn, chỉ dùng phần được lập chỉ mục để rà soát HOLD. Không vượt giới hạn truy cập.

- Thanh Hóa, Đà Nẵng và Đà Lạt có các suất Quốc Thiên khác ngày và sân khấu. Đáng kiểm tra trực tiếp gồm [Veranda 08/02](https://maylangthangvietnam.com/shows/qt-0802-dn/), [Hạc Thành 12/02](https://maylangthangvietnam.com/shows/1202-qt-th/), [Mây Heritage 08/01](https://maylangthang.com.vn/shows/mtd-lbh-0801-dl/) và [Mây Lang Thang 09/01](https://maylangthang.com.vn/shows/pmq-0901-dl/). [Điều khoản đặt chỗ](https://maylangthang.com.vn/dieu-khoan-va-chinh-sach/) chưa cho thấy quyền lưu và phân phối lịch. Không mở rộng sang tên miền khác.
- Tại Nha Trang, đối chiếu [lịch nghệ sĩ ngày 12/01](https://meladze.com/concerts/) và [GUF ngày 13/01](https://do-it-hard.com/events/guf-nhan-trang). Chỉ dùng nguồn độc lập trong JSON. Ba suất ngày 08, 15 và 16/01 có đầu khung trùng giờ mở cửa, nên giữ ngày và để giờ diễn trống. Hai mốc kết thúc 00:00 có ngày hôm sau ghi rõ trên nguồn.
- [Hội An](https://hoianheritage.danang.gov.vn/vi/news/Tu-van-bao-ton-di-san/thong-tin-chuong-trinh-chao-mung-doan-khach-dau-tien-tham-quan-do-thi-co-hoi-an-nam-2027-va-ra-mat-cac-san-pham-du-lich-moi-1802.html) có chương trình riêng ở Đình Hội An, không phát sinh suất từ lịch thứ Tư dự kiến. [Đông Giang](https://donggiang.danang.gov.vn/tin-tuc-su-kien/xa-dong-giang-trien-khai-cong-tac-to-chuc-le-hoi-xuan-van-hoa-cotu-lan-thu-ii-nam-2027-356472) và [cổng du lịch](https://danangfantasticity.com/danh-muc-su-kien-va-le-hoi-da-nang-2027) chưa được chứng minh thuộc phạm vi cấp quyền của cổng thành phố. Không chuyển quyền giữa các host. Quảng Nam gộp mã 48, Kon Tum mã 51, Bình Định mã 52, Phú Yên mã 66, Ninh Thuận mã 56. Tìm cả Quảng Bình, Phan Thiết, Mũi Né, Đắk Nông và Bình Thuận. Chưa đủ chứng cứ thêm suất ở Phan Thiết hay giải esports trong vùng.
- [ICAM](https://www.icisequynhon.com/conferences/2027/ICAM2027/) có hai ngày kết thúc 18 và 19/03. Chỉ ghi bảy phiên nêu cụ thể trong [lịch dự kiến](https://www.icisequynhon.com/conferences/2027/ICAM2027/program.html), không thêm bản ghi hội nghị bao trùm. Ca thực hành ở Đại học Quy Nhơn khác các phiên tại ICISE. [LaLa Trail](https://irace.vn/su-kien/mang-den-lala-trail/) ghi 05–07/03 trong mô tả nhưng 06–07/03 trong khung giờ. [Nguồn bổ sung](https://chaydiahinh.com/vi/races/mang-den-lala-trail) chưa giải quyết khác biệt. Không ghép với Măng Đen Ultra Trail tháng 1.
- [Nghệ An](https://datafiles.nghean.gov.vn/nan-ubnd/2927/quantritintuc202612/54cf2c03728d444b95cbfcd8f6dec83a_20261224154449237.pdf) có 17 mục lễ hội đầu năm tương ứng 18 lần tổ chức vì Đền Đức Hoàng ghi riêng 05 và 08/03. Số và ngày ban hành trên bản xem được còn trống. Chờ xác nhận trước khi áp dụng [Điều 3 khoản 3](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-80-2025-QD-UBND-Quy-che-quan-ly-thong-tin-tren-Cong-thong-tin-dien-tu-Nghe-An-679306.aspx) cho dữ kiện chính thức kèm tác giả hoặc cơ quan và URL. [Kế hoạch Quảng Ngãi](https://vanban.quangngai.gov.vn/upload/2007099/20260921/KH_KY_NIEM_CAC_NGAY_LE__SU_KIEN_2027_trinh_signed_797b1.pdf) có hai quảng trường riêng. Chưa chứng minh [quy chế 2017](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-16-2017-QD-UBND-Quy-che-hoat-dong-cua-Cong-thong-tin-dien-tu-tinh-Quang-Ngai-346907.aspx) bao phủ kho văn bản sau sáp nhập. [Phụ lục Quảng Trị](https://bvhttdl.gov.vn/uploads/pdf/2026/12/14/phu-luc-3497-2.pdf) chỉ ghi địa bàn tỉnh.

## Đối chiếu HOLD cũ

Các mã dưới đây thuộc [vòng 1](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/results). Không cộng vào 112 và không thay đổi trạng thái cũ. Ngoài hai đề nghị mới ở đầu trang, Principal có thể rà lại tám mục theo ngày bên dưới khi thu được giờ chính xác.

| Mã cũ | Dữ kiện kiểm tra lại | Căn cứ và giới hạn |
|---|---|---|
| b-42-003, 004 | Hội chợ 28/01–01/02 và ngày việc làm 29/01, Quảng trường Trần Phú | [Kế hoạch tỉnh](https://hatinh.gov.vn/vi/bai-viet/ha-tinh-to-chuc-nhieu-hoat-dong-dac-sac-mung-dang-mung-xuan-dinh-mui-nam-2027). Ngày việc làm nằm trong hội chợ. |
| b-42-005, 007 | Khai hội Hương Tích 11/02 tại Can Lộc và Hội báo Xuân 20–21/02 ở Văn Miếu Hà Tĩnh | [Cổng Thông tin điện tử tỉnh Hà Tĩnh](https://hatinh.gov.vn/vi/bai-viet/ha-tinh-to-chuc-nhieu-hoat-dong-dac-sac-mung-dang-mung-xuan-dinh-mui-nam-2027). Dự kiến, chưa có giờ. |
| c-66-004, 007 | Hội chợ ngành cà phê 07–13/03, ẩm thực tại buôn Ako Dhông 08–15/03 | [Thông cáo tỉnh](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html). Giữ hai địa điểm hội chợ trong cùng hoạt động. |
| c-66-008, 009 | Rang cà phê 09–13/03 tại KoTam và pha chế 12–14/03 ở Bảo tàng Thế giới Cà phê | [Thông cáo tỉnh](https://vpubnd.daklak.gov.vn/thong-cao-bao-chi-le-hoi-ca-phe-buon-ma-thuot-lan-thu-10-nam-2027-18863.html). Chưa rõ điều kiện xem thi. |

**Bốn URL có căn cứ dùng dữ kiện thủ công.** Một thông cáo Đắk Lắk và ba bài Hà Tĩnh. Với Hà Tĩnh, [Điều 23 khoản 1 QĐ 2454/QĐ-UBND](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-2454-QD-UBND-2025-Quy-che-quan-ly-thong-tin-tren-Cong-thong-tin-dien-tu-Ha-Tinh-676944.aspx) cùng điều kiện phát hành lại ở chân từng bài yêu cầu ghi **Cổng Thông tin điện tử tỉnh Hà Tĩnh** và địa chỉ bài. Chỉ đề xuất dùng dữ kiện lịch tự diễn đạt. [Tin pháo hoa](https://hatinh.gov.vn/vi/page/du-lich/bai-viet/ha-tinh-du-kien-ban-phao-hoa-tai-3-diem-chao-don-nam-moi-dinh-mui-2027) không cho biết điểm cụ thể. [Thông tin 24/12](https://hatinh.gov.vn/vi/bai-viet/ha-tinh-to-chuc-nhieu-hoat-dong-dac-sac-mung-dang-mung-xuan-dinh-mui-nam-2027) và [cập nhật 28/12](https://hatinh.gov.vn/vi/bai-viet/chuan-bi-chu-dao-tao-dau-an-rieng-cho-le-hoi-hai-thuong-lan-ong-nam-2027) ghi khác ngày đầu của b-42-006, lần lượt 13 và 12/02. Giữ HOLD chương trình mẹ, chỉ ghi hai hoạt động con có ngày riêng và còn thiếu điểm tổ chức.

- c-66-003, 005, 006, 010 đã có trong [pending 04](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/pending/batch-04). Bỏ qua cả hai lead đường phố và tuần cà phê Tuy Hòa trong REVIEW. Chưa lấy quyền vào lễ hội từ ưu đãi cà phê.
- c-46-003 trùng mục I.5 [phụ lục Huế](https://cdn.thuvienphapluat.vn/uploads/tvpldatanew/phap-luat/phamphananhthu/2026-12-29/Ke-hoach-730-KH-UBND.pdf#page=7). c-56-005, 006 đã có trong [lịch Miss Cosmo](https://misscosmo.com/vi/chinh-thuc-cong-bo-lich-trinh-cuoc-thi-miss-cosmo-2026-tai-viet-nam/). Chưa có quyền tái sử dụng đủ rõ. c-48-012 chưa giải quyết được 19:30 và 20:00. c-48-013 đến 015 không lấy giờ từ [bảng marathon có lịch 2026](https://rundanang.com/en/2027-race-info/). Không đưa lại các đêm giao thừa dương lịch đã phát hành.

## Tích hợp dữ liệu tự động

| Nguồn và chính sách | Phạm vi, ghi công và giới hạn | Đề xuất |
|---|---|---|
| [Wikidata REST](https://www.wikidata.org/wiki/Wikidata:REST_API) · [quyền dữ liệu](https://www.wikidata.org/wiki/Wikidata:Data_access) · [hạn mức](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) | Dữ liệu cấu trúc CC0 có thể đọc, lưu và hiển thị. Không bắt buộc ghi công theo CC0, nên giữ QID và liên kết. Không bao gồm ảnh hay văn bản ngoài phạm vi. Bot không đăng nhập có User-Agent hợp lệ và thông tin liên hệ được nêu mức 200 yêu cầu/phút, tối đa 3 đồng thời theo khuyến nghị, tuân thủ Retry-After. | Có thể đề xuất tra cứu bí danh địa điểm qua Wikibase REST sau phê duyệt riêng. Không có suất nào ở đây dựa trên Wikidata. Không dùng để xác minh vé. |
| [Cổng dữ liệu mở Quảng Ngãi](https://opendata.quangngai.gov.vn/) · [QĐ 112/2026/QĐ-UBND, Điều 6–8](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-112-2026-QD-UBND-Quy-che-quan-ly-van-hanh-va-khai-thac-Cong-du-lieu-mo-Quang-Ngai-710813.aspx) · [danh mục](https://stc.quangngai.gov.vn/chuyen-doi-so/ban-hanh-danh-muc-du-lieu-mo-cua-co-quan-nha-nuoc-tinh-quang-ngai.html) | Từ 02/07/2026 thay QĐ 59/2024. Chỉ dùng tập mở theo công bố, ghi nguồn trong sản phẩm. Có khuyến khích cung cấp qua API, chưa xác minh tập lịch 2027, endpoint và hạn mức. | HOLD. Không áp dụng cho PDF trên vanban.quangngai.gov.vn. |
| [RSS ĐàLạt.app](https://dalat.app/blog/rss.xml) · [trang dẫn](https://dalat.app/vi/events/live-acoustic-duoi-tan-anh-ao-20270105) | Liên kết RSS ở mục blog, không đọc được feed. Chưa rõ quyền lưu, ghi công và giới hạn. | HOLD. Không giả định có lịch sự kiện. |
| [Lịch ICISE](https://www.icisequynhon.com/conference-calendar/) và các cổng đã nêu | Không tìm thấy iCal hoặc quyền đọc định kỳ kèm lưu và hiển thị cho các suất đã chọn. Ghi nguồn thủ công không xác lập hạn mức API. | Không bật nguồn. |
| [Lotus Arena §5.11](https://lotusarena.com/documents/user-agreement?lang=en) và [CityGuide §5–6](https://cityguide.vn/en/terms) | Hạn chế thu thập tự động và sử dụng lại. Ghi công không thay thế thỏa thuận. | BLOCKED. Chỉ ghi URL và lý do loại. |

## Kiểm tra trước bàn giao

Đã kiểm tra JSON UTF-8 và trường theo mẫu v1, 11 mã tỉnh, tổng theo tỉnh, 65 URL HTTPS duy nhất, tham chiếu nguồn của 386 dữ kiện, trạng thái quyền, dấu thời gian UTC và ngày ICT. Kiểm tra ID, khóa suất, tên chuẩn hóa, ngày và địa điểm trên 276 ứng viên cũ, 29 mục release 01–03, 7 mục pending 04 và tiêu đề 26 mục source-review. Không phát hiện trùng. 13 URL loại nằm riêng. Chỉ kiểm tra tài liệu và dữ liệu ngoại tuyến, không chạy bộ test ứng dụng. Không import, bật crawler, gọi Tavily/Exa, sửa Neon, merge hoặc deploy.
