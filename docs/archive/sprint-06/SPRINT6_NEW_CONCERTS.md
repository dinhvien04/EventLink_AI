# Ứng viên concert tại Việt Nam · 01/01–30/06/2027

[42 hồ sơ mới](../../data/sprint6/concerts.json) để thẩm định. **Không có lịch nào được duyệt nhập hoặc công bố.** Thời điểm rà chung ở reviewedAt. localStartDate theo Việt Nam, startsAt và endsAt theo UTC, null nếu chưa biết. Giờ trên nguồn thứ cấp là mốc cần kiểm tra, không phải cam kết của ban tổ chức. Không gán giá, vé miễn phí, còn chỗ hay tọa độ.

| Phạm vi | Số ứng viên |
|---|---:|
| Hà Nội | 20 |
| TP.HCM | 9 |
| Đà Lạt | 4 |
| Nha Trang | 3 |
| Đà Nẵng, Hải Phòng, Cần Thơ, Nghệ An, Ninh Bình, Bến Tre (Vĩnh Long) | 1 mỗi nơi |
| Tháng 1 / 2 / 3 / 4 / 5 / 6 | 29 / 8 / 4 / 0 / 1 / 0 |

Chưa tìm được lịch mới đủ thông tin để thêm tại Quảng Ninh, Huế và Quảng Ngãi trong lần rà này. Không đưa đêm countdown bắt đầu 31/12/2026 sang tháng 1. Không khẳng định phủ hết thị trường. Nguồn gồm 14 lịch địa điểm, một chương trình từ trang của đơn vị tổ chức và 27 đầu mối thứ cấp. Trường sourceType ở đây mô tả vai trò trong nghiên cứu, không dùng để cấp quyền ở API.

## Thứ tự xử lý

1. **11 HOLD_SOURCE_RIGHTS**. Rà quyền với [Trixie](https://trixie.com.vn/thu-sau-08-01-2027-minishow-thanh-duy-E39125074.html), [Lululola](https://lululolashow.com/), [Lotus Arena](https://lotusarena.com/en/events/139-navai--nha-trang) và [Cantho Crescendo](https://canthocrescendo.com/). Xác nhận lại ngày và giờ sau khi có quyền.
2. **2 HOLD_MISSING_DATE**. Ngày đã biết nhưng chưa đủ thời điểm. s6-d-004 ghi buổi tối. s6-d-026 cần giờ riêng của chương trình âm nhạc thay vì giờ mở lễ hội.
3. **29 HOLD_UNVERIFIED**. Trong đó s6-d-008 và 010 theo trang gốc Lotus, chỉ mục có kết quả lệch một ngày. s6-d-013 ghi 05:00, không tự đổi giờ. s6-d-018 có hai mốc 27 và 30/01 cho cùng hoà nhạc VNSO 189, giữ một đầu mối. Các lịch còn lại cần xác nhận độc lập hoặc có giờ dự kiến. Tất cả vẫn thiếu quyền.

## Quyền sử dụng

Chỉ giữ thông tin đối chiếu, không đưa vào crawler hoặc giao diện. [Điều khoản ConcertCheck](https://concertcheck.vn/dieu-khoan) cấm tự động thu thập. Không dùng trang danh sách làm nguồn đồng bộ. [Eventflo](https://eventflo.io/terms-and-conditions) giới hạn tái sử dụng. [Bandsintown](https://help.artists.bandsintown.com/en/articles/7053475-what-is-the-bandsintown-api) yêu cầu nền tảng nhiều nghệ sĩ xin phép riêng. [Thỏa thuận Lotus](https://lotusarena.com/en/legal/user-agreement) đề cập giao dịch vé, không lấy làm bằng chứng cấp phép đăng lại lịch. Không thấy căn cứ cho phép ứng dụng tự động thu thập hoặc hiển thị các đầu mối khác. Cần có nguồn độc lập được phép hoặc phê duyệt cụ thể trước khi tạo lô mới.

## Đối chiếu nhiều nguồn

So tên, ngày, giờ, nghệ sĩ, địa điểm ở hai vòng cũ, pending, release, 124 hồ sơ Sprint 5 và nội bộ lô. So thêm theo địa điểm cùng ngày, từ khóa trùng và cùng thành phố cùng giờ. Giữ riêng Vũ Cát Tường ở Lululola và Hoàng Hải ở Mây Lang Thang, Starlight II ở Âu Cơ và Sao Nhập Ngũ tại Mỹ Đình. Ngày 16/01 ở Hà Nội có hai suất 20h ở SOL 8 và Cung Thiếu nhi. Liên kết bổ sung trong alsoChecked chỉ dùng đối chiếu, không chắc là nguồn độc lập. Khi ngày, giờ hoặc tên thay đổi cần rà lại trước khi nhập. Không coi 42 là số đã có trên website.
