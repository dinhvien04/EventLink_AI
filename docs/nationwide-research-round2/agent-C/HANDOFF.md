# Miền Nam · Round 2 · Agent C

[PR #57](https://github.com/dinhvien04/EventLink_AI/pull/57) vào `research/nationwide-20261229-dispatch` từ `research/round2-agent-c-south`. [Manifest](events.json) tại [015625d6](https://github.com/dinhvien04/EventLink_AI/commit/015625d61dfb448e98ffeed478a1121020a8bdb9). Chốt kiểm tra lúc `2026-12-30T02:10:29.340Z`, theo cửa sổ 30/12/2026–29/03/2027, giờ Việt Nam.

**136 ứng viên mới, 3 READY_REVIEW và 133 HOLD.** Có 104 lịch bắt đầu từ 04/01/2027, tất cả còn HOLD. 27 dòng thuộc nhóm concert, trong đó 20 từ 04/01, tính cả fan meeting và lễ trao giải. Đơn vị đếm là suất, địa điểm hoặc chuỗi chưa tách được lịch. Không cộng 59 HOLD cũ, 7 URL BLOCKED và 2 URL đã quá hạn.

## Đề xuất lô kế tiếp

Chỉ trình 3 suất trong giới hạn 12. Principal cần xác nhận lại lịch, quyền ghi nguồn và quan hệ với sân khấu countdown trước khi nhập. Cả ba cùng khung **00:00–00:15 ngày 01/01/2027** (17:00–17:15 UTC ngày 31/12/2026). Nếu đã kết thúc khi duyệt, bỏ cả ba. Nếu chỉ nhập từ 04/01, đợt này chưa có dòng đạt.

| Candidate | Điểm bắn theo [Báo Điện tử Chính phủ](https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm) | Địa danh |
|---|---|---|
| c-79-549 | Đầu hầm sông Sài Gòn | Phường An Khánh |
| c-79-550 | Trung tâm Thành phố mới Bình Dương | Phường Bình Dương |
| c-79-551 | Quảng trường tháp Tam Thắng | Phường Vũng Tàu |

Ba điểm trên vẫn xuất hiện trong tin cập nhật lên tám điểm của [HTV](https://htv.vn/newzgraphic-8-diem-ban-phao-hoa-tet-duong-lich-2027-tai-tp-ho-chi-minh-222261229102448852.htm) và [Thanh Niên](https://thanhnien.vn/tphcm-ban-phao-hoa-tai-8-diem-don-nam-moi-2027-185261227114016699.htm). Không mở rộng quyền của nguồn cũ sang năm điểm khác. Tách hoạt động bắn pháo hoa khỏi sân khấu Bình Dương lúc 19:30 và Khơi sóng bình minh. Tại Cần Thơ, c-92-502 gắn với chính countdown đã nhập nên giữ HOLD để tránh tạo thẻ con trùng.

## Phạm vi và cách đọc

Đã dùng Web Search, mở URL chi tiết hoặc xem bản được lập chỉ mục. Xem 60 truy vấn trong `provinceCoverage[].searchQueries`, thời điểm UTC và giới hạn ở `sources[].checkedAt/limitations`. Ví dụ `site:hcmcmarathon.com 2027 race fees registration price 2027`. Các nguồn c-75-502, c-75-503 và c-80-503 còn phụ thuộc kết quả lập chỉ mục. Không xác nhận trực tiếp được mọi trang.

| Mã | Tỉnh/thành | Từ 04/01 | READY_REVIEW | HOLD | BLOCKED | Quá hạn | URL dùng | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---|
| 79 | TP. Hồ Chí Minh | 71 | 3 | 92 | 4 | 1 | 70 | Gồm Bình Dương và Bà Rịa – Vũng Tàu. So lịch sân khấu với từng suất. |
| 75 | Đồng Nai | 4 | 0 | 5 | 0 | 0 | 3 | Rà Biên Hòa và Bình Phước. Giữ riêng kế hoạch cấp xã. |
| 80 | Tây Ninh | 15 | 0 | 15 | 0 | 0 | 4 | Gồm Long An. Các điểm pháo hoa mới ở mức dự kiến. |
| 82 | Đồng Tháp | 3 | 0 | 3 | 0 | 0 | 2 | Rà Mỹ Tho, Tiền Giang, Sa Đéc và Cao Lãnh. |
| 86 | Vĩnh Long | 4 | 0 | 4 | 0 | 0 | 3 | Rà Bến Tre, Trà Vinh và Vĩnh Long. Không cộng lệ phí thi vào giá vé. |
| 92 | Cần Thơ | 1 | 0 | 5 | 2 | 0 | 5 | Rà Sóc Trăng và Hậu Giang. Loại hai trang giới hạn quyền. |
| 91 | An Giang | 1 | 0 | 4 | 1 | 1 | 3 | Tìm theo Kiên Giang, Hà Tiên, Phú Quốc và Châu Đốc. |
| 96 | Cà Mau | 5 | 0 | 5 | 0 | 0 | 1 | Phân biệt Tân Thành, An Xuyên và Bạc Liêu. |
| | **Tổng** | **104** | **3** | **133** | **7** | **2** | **88** | URL tính duy nhất toàn vùng. |

Mã theo tỉnh hiện hành. Tìm cả Long An, Bình Dương, Vũng Tàu, Biên Hòa, Bến Tre, Sóc Trăng, Kiên Giang, Phú Quốc và Bạc Liêu. Một URL lịch liên tỉnh chỉ có một sourceId theo nơi ghi nhận đầu tiên. Đọc mã tỉnh từ candidate. Nguồn VFF và lịch tư vấn tuyển sinh có thể được tham chiếu nhiều nơi. Candidate và source là hai không gian ID riêng.

## Âm nhạc cần xác minh trước

Đây là danh sách để hỏi lại lịch và quyền, toàn bộ HOLD. Chưa có hạng vé concert đủ bằng chứng từ ban tổ chức. Các trang tổng hợp hoặc bán vé chỉ giúp tìm đầu mối.

| Candidate | Chương trình và nguồn | Ngày giờ ICT 2027 | Địa điểm | Nơi công bố |
|---|---|---|---|---|
| c-79-512 | [Tri ân đời](https://phongtrakhongten.vn/etn/tri-an-doi/) | 07/01 20:00–23:30 | Phòng trà Không Tên, 112 Lê Thánh Tôn | Phòng trà Không Tên |
| c-79-511 | [Gió đêm qua đường](https://phongtrakhongten.vn/etn/gio-dem-qua-duong/) | 08/01 20:00–22:00 | Phòng trà Không Tên, 112 Lê Thánh Tôn | Phòng trà Không Tên |
| c-79-572 | [New Mall Vibe All – Concert of the New Vibe](https://aeonmall-tanphuceladon.com.vn/su-kien/new-mall-vibe-all.html) | 09/01 (chưa có giờ) | Bãi xe K, AEON MALL Tân Phú Celadon, 30 Tân Thắng | AEON MALL Tân Phú Celadon |
| c-79-566 | [Fan meeting Hội Làng HaHa](https://concertcheck.vn/concert/fan-meeting-hoi-lang-haha-tp-ho-chi-minh) | 09/01 19:00 | Nhà thi đấu Tân Bình | ConcertCheck |
| c-79-567 | [Face to Face](https://concertcheck.vn/concert/face-to-face-dan-music) | 10/01 20:30 | Đan Music | ConcertCheck |
| c-79-571 | [Park Si Woo Fan Meeting Asia Tour](https://taomeoticket.com/show/2026-27-park-siwoo-fan-meeting-asia-tour-in-ho-chi-minh) | 16/01 (chưa có giờ) | Nhà thi đấu Nguyễn Du | Táo Mèo Ticket |
| c-79-573 | [Lễ trao giải Làn Sóng Xanh lần thứ 29](https://voh.com.vn/nhac/lan-song-xanh-lan-thu-29-cong-bo-chu-de-the-he-doc-ban-an-dinh-ngay-trao-giai-684569.html) | 20/01 (chưa có giờ) | Nhà hát Hòa Bình | VOH |
| c-79-568 | [L’Amour Nights – Jun’s Utopia II](https://concertcheck.vn/concert/lamour-nights-juns-utopia-ii) | 13/02 20:00 | Sân khấu C30 Hòa Bình | ConcertCheck |

AEON MALL công bố Thanh Duy, Phương Ly, Pháp Kiều và Isaac. Ưu tiên xin quyền và xác nhận giờ cho đêm 09/01. Với Park Si Woo, 12:00 ngày 02/01 chỉ là mốc bán vé do bên thứ ba nêu, chưa được BTC xác nhận. Không gán vào giờ diễn hay thiết lập nhắc mở bán.

## Giá, đăng ký và miễn phí

Có **6 sự kiện có giá công bố** từ trang đơn vị tổ chức, gồm bốn chương trình có giá trực tiếp và hai trang gói Victoria cần xác nhận điều kiện lưu trú. Đây là giá dự tiệc hoặc gói, chưa xác nhận vé lẻ cho hai gói. Ba trang chỉ cho một mức, giữ `priceMax=null`. Có **4 công bố miễn phí**, trong đó HawaExpo có điều kiện. Cả 10 dòng đều HOLD. Toàn bộ 136 suất giữ `ticketStatus=UNKNOWN`.

| Candidate | Ngày | Trang chính thức | Bằng chứng và giới hạn |
|---|---|---|---|
| c-79-572 | 2027-01-09 | [New Mall Vibe All – Concert of the New Vibe](https://aeonmall-tanphuceladon.com.vn/su-kien/new-mall-vibe-all.html) | AEON MALL thông báo mở cửa miễn phí cho khách hàng tại sự kiện ngày 09/01. |
| c-79-578 | 2027-03-03 | [HawaExpo 2027](https://www.hawaexpo.com/buyer-registration/) | Khách mua hàng thương mại đăng ký trước nhận thẻ điện tử miễn phí. Không suy ra mở cửa đại trà. |
| c-79-581 | 2027-01-17 | [Học bổng và lộ trình vào RMIT 2027](https://www.rmit.edu.vn/vi/events/infosessions/ug) | RMIT ghi FREE cho buổi giới thiệu học bổng, tách khỏi ưu đãi phí xét hồ sơ. |
| c-79-582 | 2027-01-17 | [Hội thảo dự bị đại học RMIT](https://www.rmit.edu.vn/vi/su-kien/hoi-thao-thong-tin/du-bi-dai-hoc) | RMIT ghi FREE cho hội thảo dự bị đại học. |
| c-79-586 | 2026-12-31 | [Countdown Buffet Party Long Hải](https://palacelonghairesort.vn/events/countdown-buffet-party-dai-tiec-ben-bien-don-nam-moi-chi-559-000-dong-khach/) | Niêm yết 559.000 VND/khách. Không công bố trần. |
| c-92-505 | 2026-12-31 | [Gala đón năm mới tại Victoria Cần Thơ](https://www.victoriahotels.asia/vi/victoria-can-tho-resort/special-offers/tiec-don-nam-moi-2027/) | Trẻ 5–11 tuổi 2.185.000, người lớn 2.735.000 VND. |
| c-91-501 | 2026-12-31 | [The Grand Tide – Gala đón năm mới](https://wyndhamgrand-phuquoc.com/offers/festive-season-2026-at-wyndham-grand-phu-quoc-2/) | Trẻ em 2.950.000, người lớn 4.500.000 VND. |
| c-91-502 | 2027-01-06 | [Orthodox Christmas tại Nautilus Garden](https://wyndhamgrand-phuquoc.com/offers/festive-season-2026-at-wyndham-grand-phu-quoc-2/) | Trẻ em 1.050.000, người lớn 1.500.000 VND. |
| c-91-504 | 2026-12-31 | [Gala đón năm mới tại Victoria Núi Sam](https://www.victoriahotels.asia/vi/victoria-nui-sam-lodge/special-offers/tiec-don-nam-moi-2027-2/) | Trang gói sự kiện ghi 2.060.000 VND/khách. Cần xác nhận điều kiện lưu trú và hạng khác. |
| c-91-505 | 2026-12-31 | [Đêm giao thừa Victoria Châu Đốc](https://www.victoriahotels.asia/vi/victoria-chau-doc-hotel/special-offers/don-nam-moi-cung-victoria-chau-doc-hotel/) | Trang gói sự kiện ghi 2.414.000 VND/khách. Cần xác nhận điều kiện lưu trú và hạng khác. |

[Đăng ký HawaExpo](https://www.hawaexpo.com/register/) áp dụng cho khách thương mại. [Điều khoản HawaExpo](https://www.hawaexpo.com/terms-privacy-policy/) và [điều khoản Palace](https://palacelonghairesort.vn/dieu-khoan-chung/) chưa cho căn cứ tái sử dụng trong danh mục. Eximbank HCMC Marathon công bố mở đăng ký lúc 15:00 ngày 23/06/2026 cho [21 km](https://hcmcmarathon.com/21km/) và [10 km](https://hcmcmarathon.com/10km/). Không lấy phí ảnh, lệ phí thi V-SAT hoặc ưu đãi xe đưa đón làm giá vào cửa.

## Quyền sử dụng

**7/88 URL** có căn cứ đề xuất `MANUAL_FACTS_ALLOWED` theo yêu cầu ghi nguồn ở chân trang. **13 ứng viên** chỉ dùng các URL này. Trong đó 10 vẫn HOLD do thiếu giờ, địa điểm, lịch chi tiết hoặc cần kiểm tra trùng. 81 URL còn lại là `HOLD_PERMISSION`. Chỉ đề xuất tự diễn đạt tên, lịch, nơi và hiển thị ghi công kèm liên kết sau khi Principal duyệt. Chưa có phê duyệt xuất bản, dùng lại bài, ảnh, dữ liệu vé hoặc thu thập tự động. Tất cả `automationAllowed=false`.

| Trang có điều kiện ghi nguồn | Ghi công | Candidate chỉ dùng nguồn có căn cứ thủ công |
|---|---|---|
| [c-79-531](https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm) | Báo Điện tử Chính phủ | c-79-549, c-79-550, c-79-551, c-79-552, c-79-553 |
| [c-79-532](https://tphcm.baochinhphu.vn/lien-doan-lao-dong-thanh-pho-danh-gan-400-ty-dong-cham-lo-tet-cho-nguoi-lao-dong-101261022182509534.htm) | Báo Điện tử Chính phủ | c-79-554, c-79-555 |
| [c-79-533](https://tphcm.baochinhphu.vn/chap-thuan-to-chuc-hoi-hoa-xuan-phu-my-hung-xuan-dinh-mui-2027-101261206203138369.htm) | Báo Điện tử Chính phủ | c-79-556 |
| [c-79-568](https://vff.org.vn/cong-bo-va-boc-tham-xep-lich-thi-dau-vong-loai-thanh-nien-sinh-vien-thaco-cup-2027/) | vff.org.vn | c-82-502, c-82-503 |
| [c-92-501](https://beta2.baocantho.com.vn/nhieu-hoat-dong-trinh-dien-dac-sac-dip-le-hoi-van-hoa-song-nuoc-can-tho-va-chao-nam-moi-2027-a225069.html) | Báo và Phát thanh, Truyền hình Cần Thơ | c-92-502, c-92-503 |
| [c-92-502](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) | Báo và Phát thanh, Truyền hình Cần Thơ | c-92-502 |
| [c-92-503](https://baocantho.com.vn/hoi-cho-thuong-mai-tp-can-tho-nam-2026-diem-hen-mua-sam-giua-mua-le-hoi-song-nuoc-a225392.html) | Báo và Phát thanh, Truyền hình Cần Thơ | c-92-504 |

Các hàng có thể chung ứng viên. Ba lịch TP.HCM của VFF còn dùng thêm nguồn chưa rõ quyền. Bảy URL BLOCKED chỉ nằm trong `rejected` cùng lý do. Bản nháp đầu có bốn mục đã gỡ sau khi kiểm tra điều khoản Caravelle và Pullman. Chỉ sử dụng bản HEAD để duyệt.

## Rà lại 59 HOLD vòng trước

Đối chiếu [64 hồ sơ miền Nam](https://github.com/dinhvien04/EventLink_AI/blob/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/results/agent-D/events.json) với [quyết định batch 03](https://github.com/dinhvien04/EventLink_AI/blob/180b0066d40d71af17cc81e22398cffa234b1051/docs/nationwide-research-2026-12-29/release/PRINCIPAL_REVIEW_AGENT_D.md). Năm dòng HOLD đã được xử lý trong ba suất, 54 dòng chưa đề xuất nâng trạng thái. Không sửa lại hồ sơ cũ. Mã rút gọn bên dưới cùng tiền tố `d-`. Việc rà gồm so hồ sơ, kiểm tra release và tra lại nguồn khả dụng. Có URL trả lỗi hoặc bị hạn chế, không xác nhận lại được mọi chi tiết vé.

| Mã cũ | Số HOLD | Kết quả và bước kiểm tra tiếp |
|---|---:|---|
| 79-001, 003–012 | 11 | Countdown Nguyễn Huệ cần đối chiếu Tiger Remix. Giữ riêng Khơi sóng bình minh. Tố My, Xa Mùa Yêu Đầu, Trịnh Thăng Bình – Neko Lê, Bản Tâm và Kim Tiểu Long chưa đủ quyền hoặc bằng chứng hạng vé. Trang PTIT chưa đọc lại được. [CCIFV](https://www.ccifv.org/en/events/upcoming/event-details/event/hcmc-breakfast-talk-cfvg-aligner-ses-equipes-en-2027-transformer-la-strategie-en-action-collective.html) ghi 07/01, 08:30–10:00, hội viên miễn phí, khách khác 250.000 đồng. [Acer](https://predatorleague.acervietnam.com.vn/) có đăng ký miễn phí cho Predator League 09–10/01, cần xác nhận lịch trận và quyền. Không cộng các giá và ưu đãi cũ. |
| 75-004–008 | 5 | Bà Rá, giỗ Tổ ngành gỗ, hai mốc hội hoa Phước Bình và chợ hoa Phước Sơn chưa đủ thông tin mới để duyệt. Không thêm lại các phần của SwanBay. |
| 80-001–009 | 9 | Hai Chợ Lá có đồ ăn miễn phí, chưa xác nhận vé vào hoặc cáp treo. Countdown và pháo hoa Dương lịch núi Bà Đen vẫn giữ riêng. [The Heritage](https://the-heritage.vn/dai-tiec-phao-hoa-the-heritage-tay-ninh-bung-no-hoi-cho-cuoi-nam-tu-26-12-31-12-2026/) công bố vào cửa miễn phí nhưng ngày đầu hội chợ 24/12 và 26/12 chưa thống nhất, chưa rõ quyền cho hội chợ và pháo hoa. Hai sân khấu Long An, Tô Quyền mới có khung phát sóng. Không nhân bản cả Hội xuân. |
| 82-001–006 | 6 | Nguồn ba giai đoạn giải Ấp Bắc gặp lỗi. Đường hoa và chương trình nghệ thuật chưa đủ lịch. Rạch Gầm – Xoài Mút còn là đầu mối lịch. |
| 86-001–006 | 6 | Tết Quân – Dân Hòa Bình, An Hiệp, Hội Báo Xuân và ba sân khấu giao thừa chưa đủ giờ hoặc quyền. |
| 92-001, 003–011 | 10 | Khai mạc 30/12 còn mốc 19:00 và 20:00, đối chiếu [bài trước](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) và [bản tin mới](https://baocantho.com.vn/cho-don-dem-khai-hoi-ruc-ro-sac-mau-van-hoa-song-nuoc-can-tho-a225667.html). 003–007 đã vào batch 03 dưới dạng countdown và hai đêm nghệ thuật kèm 3D ngày 01–02/01. Không thêm suất 3D ngày 31/12. Thuyền buồm, SUP, thuyền mô hình và ghe Ngo còn thiếu giờ. |
| 91-001–006 | 6 | [Sun World](https://sunworld.vn/en/hon-thom/travel-news/fireworks-every-night-a-countdown-like-never-before-on-phu-quoc-41008) củng cố lịch Phú Quốc 31/12–02/01, chưa chốt giờ từng đêm. Giữ Portal Party cùng hai sân khấu Rạch Giá và Long Xuyên chờ quyền. |
| 96-001–006 | 6 | Hai chương trình và hai điểm pháo hoa 31/12 khác đợt Tết âm lịch. Tư vấn tuyển sinh tại Trần Văn Thời và Bạc Liêu ngày 20–21/03 còn thiếu địa chỉ, giờ. |

## Xử lý trùng và bất đồng

- Bốn cặp cùng giờ với hồ sơ cũ nhưng khác nơi diễn và tên gồm Giá như anh là em / Trịnh Thăng Bình – Neko Lê, Gió đêm qua đường / Xa Mùa Yêu Đầu, Giấc mơ có thật / Khơi sóng bình minh và Người Vợ Ma / Kim Tiểu Long. Giữ riêng. VIFA EXPO cũng có hai địa điểm WTC EXPO và SKY EXPO.
- Hồng Vân có hai sân khấu ở C30 và Điện Biên Phủ. Đình Cõi Âm ngày 03 và 24/01 có lịch 19:30 nhưng trang đặt vé hiển thị 12:00–15:00. Số Đỏ ngày 10/02 từng hiện 16:30 rồi 16:15. Để trống giờ của ba suất, không tự quy đổi.
- RMIT có hai trang riêng cho hai chủ đề lúc 08:00–12:00 ngày 17/01. Xác minh có chung phiên đăng ký trước khi tách thẻ. HawaExpo 03–06/03 có mốc đóng ngày cuối 15:00 và khung chung SECC tới 17:00, chưa chốt giờ kết thúc.
- Tây Ninh có 13 địa phương theo kế hoạch đêm 05/02. Mười hai điểm chưa chốt địa chỉ, cần kiểm tra cả khả năng qua ngày 06/02. Điểm thứ 14 là đêm khai hội 09/02 tại núi Bà Đen. Tất cả HOLD. Không dùng giờ truyền hình hoặc giờ sân khấu thay giờ bắn.

## Kiểm tra đã chạy

- Đọc lại JSON từ GitHub ở commit manifest nêu trên, khớp nguyên văn bản đã kiểm tra. Đạt 1.637 phép kiểm tra JavaScript cho schema, mã và số lượng theo bản đồ 8 tỉnh, ID, liên kết nguồn của từng fact, URL HTTPS, quyền, giá, miễn phí, lịch và khóa suất. Không phát hiện sourceId bị thiếu hoặc occurrenceKey lặp.
- Đối chiếu 276 ứng viên vòng trước và 36 dòng batch 01–04 (29 đã phát hành, 7 đang xét) trên [main tại 180b0066](https://github.com/dinhvien04/EventLink_AI/tree/180b0066d40d71af17cc81e22398cffa234b1051). So tên và địa điểm chuẩn hóa bỏ dấu, tỉnh, ngày và giờ địa phương. Không trùng khóa chuẩn hóa. Rà tên trong [danh sách nguồn cũ](https://github.com/dinhvien04/EventLink_AI/blob/180b0066d40d71af17cc81e22398cffa234b1051/docs/source-review/vietnam-2026-12-29.json). Vẫn cần người duyệt các quan hệ chương trình và suất con nói trên.
- Kiểm tra ISO UTC với ngày ICT, thứ tự bắt đầu và kết thúc, cửa sổ 90 ngày. Ngày chưa có giờ giữ date_only, không tự thêm nửa đêm. Mốc đóng cửa từng ngày hay giới hạn đường chạy không mặc nhiên là giờ kết thúc sự kiện.
- Chỉ bàn giao tài liệu nghiên cứu. Không đặt vé, chạy crawler, gọi Tavily/Exa production, ghi Neon, deploy hay merge.
