# Agent D · Đông Nam Bộ và Đồng bằng sông Cửu Long

Đợt rà ngày 29/12/2026 có **64 bản ghi, 14 thuộc nhóm concert, 5 READY_REVIEW và 59 HOLD**. Có 48 URL bằng chứng, 258 dữ kiện và 16 URL loại riêng. Số bản ghi tính theo suất, điểm tổ chức hoặc chuỗi chưa có giờ chi tiết. Các phần trong cùng một lễ hội có thể dùng chung khán giả.

- [Manifest nghiên cứu](events.json) được chốt lúc `2026-12-29T09:08:41.516Z` theo UTC. Cửa sổ 90 ngày dùng giờ Việt Nam. Mỗi nguồn có thời điểm đối chiếu riêng.
- [Commit dữ liệu](https://github.com/dinhvien04/EventLink_AI/commit/474198a503016b18d75d165adaf4c77492a744bf) xuất phát từ `f4bf72290ac6b2e65162cc583af8c8d5c3d1cafb`. [Đối chiếu nhánh PR](https://github.com/dinhvien04/EventLink_AI/compare/research/nationwide-20261229-dispatch...research/agent-d-south).
- Nhánh `research/agent-d-south` gửi vào `research/nationwide-20261229-dispatch`. Chỉ dành cho Principal duyệt thủ công. Chưa nhập catalog, chạy cron, bật crawler hay thay đổi Neon.

## Độ phủ

Trong `provinceCoverage.searchQueries` có 25 truy vấn đối chiếu cuối, gồm cổng tỉnh, nhà tổ chức hoặc địa điểm và tìm kiếm theo tên cũ. Cột nguồn đếm URL trong manifest có liên kết với ít nhất một bản ghi, kể cả trang chỉ đọc được qua chỉ mục. Cột lỗi đếm lỗi kiểm tra dữ liệu. Các trường thiếu được ghi ở HOLD.

| Mã | Tỉnh, thành | Tổng | Concert | READY_REVIEW | HOLD | Lỗi | Nguồn |
|---|---|---:|---:|---:|---:|---:|---:|
| 79 | TP. Hồ Chí Minh | 12 | 7 | 1 | 11 | 0 | 13 |
| 75 | Đồng Nai | 8 | 1 | 3 | 5 | 0 | 6 |
| 80 | Tây Ninh | 9 | 1 | 0 | 9 | 0 | 6 |
| 82 | Đồng Tháp | 6 | 0 | 0 | 6 | 0 | 6 |
| 86 | Vĩnh Long | 6 | 0 | 0 | 6 | 0 | 2 |
| 92 | Cần Thơ | 11 | 1 | 1 | 10 | 0 | 8 |
| 91 | An Giang | 6 | 4 | 0 | 6 | 0 | 5 |
| 96 | Cà Mau | 6 | 0 | 0 | 6 | 0 | 2 |
| | **Tổng** | **64** | **14** | **5** | **59** | **0** | **48** |

## Năm suất cần Principal duyệt

Các mốc sau đều theo giờ Việt Nam. Đối chiếu lại khả năng diễn ra trước khi xét đưa vào catalog. Trạng thái READY_REVIEW chỉ thể hiện dữ kiện đủ để xét và có căn cứ đề xuất dùng thủ công. Chưa có phê duyệt production.

| Mã ứng viên | Ngày và giờ | Chương trình | Nơi diễn | Nguồn |
|---|---|---|---|---|
| d-92-002 | 2026-12-30 21:00 (UTC+7) | Nhạc nước và trình diễn drone – Lễ hội Văn hóa Sông nước Cần Thơ | Khu vực cầu đi bộ Ninh Kiều, Cần Thơ | [Báo điện tử Cần Thơ](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) |
| d-75-001 | 2026-12-31 17:00 (UTC+7) | Không gian ẩm thực và vui chơi Countdown Đồng Nai 2027 | Đại lộ trung tâm SwanBay, Đồng Nai | [Báo Điện tử Chính phủ](https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm) |
| d-79-002 | 2026-12-31 19:30 (UTC+7) | Nghệ thuật ngoài trời chào năm 2027 | Công viên Trung tâm Thành phố mới, TP. Hồ Chí Minh | [Báo Điện tử Chính phủ](https://tphcm.baochinhphu.vn/to-chuc-chuoi-hoat-dong-don-chao-tet-duong-lich-nam-2027-101261204151550234.htm) |
| d-75-002 | 2026-12-31 20:30 (UTC+7) | Đồng Nai – Kiến tạo tương lai, nghệ thuật chào mừng | Khu đô thị SwanBay, Đồng Nai | [Báo Điện tử Chính phủ](https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm) |
| d-75-003 | 2026-12-31 22:00 (UTC+7) | Đồng Nai – Kiến tạo tương lai, đại nhạc hội Countdown 2027 | Khu đô thị SwanBay, Đồng Nai | [Báo Điện tử Chính phủ](https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm) |

Ba dòng SwanBay thuộc cùng một chương trình. Khi trình bày cho người dùng, nhóm khu ẩm thực, phần chào mừng và đại nhạc hội dưới một đêm. Mốc 19h là giờ đón khách. Mỹ Linh, Đức Tuấn và nhạc trưởng Lê Ha My được nêu trong chương trình chung.

## Ưu tiên xác minh concert và xử lý HOLD

Trong 59 bản ghi chờ, 54 có ít nhất một nguồn chưa rõ quyền. Năm mục còn lại thiếu giờ hoặc gặp xung đột lịch. Xem từng `holdReason` và `facts` theo `candidateId`. Các mã trong bảng dưới đây là mã ứng viên.

| Địa bàn tìm kiếm | Việc cần xác nhận tiếp |
|---|---|
| 79 · Bình Dương, Bà Rịa - Vũng Tàu | Giữ chuỗi Nguyễn Huệ đến 31/12. Kiểm tra đêm Khơi sóng bình minh qua giao thừa, Tố My 3/1, Bến Thành 8–9/1, Quang Hùng MasterD 9/1 và Kim Tiểu Long 10/1. Ticketbox và TicketGo chưa được xác nhận ủy quyền. PTIT chỉ đọc được qua chỉ mục và đã hết hạn đăng ký. |
| 75 · Bình Phước | Điều lệ Bà Rá ghi 1–4/1, Cục ghi 1–3/1. Chỉ giữ thi đấu 6h30 ngày 3/1 ở HOLD. DOWA gửi thư mời hội viên. Hội hoa Phước Bình có hai điểm. |
| 80 · Long An | Hai bài The Heritage ghi 24/12 và 26/12, cùng kết thúc 31/12. Để trống ngày bắt đầu d-80-005. Tách Chợ Lá trên đỉnh và countdown chân núi. Không dùng giờ truyền hình làm giờ sân khấu hay giá cáp treo làm giá vé. |
| 82 · Tiền Giang, Mỹ Tho, Sa Đéc | Giải Ấp Bắc mang tên năm 2027 nhưng tổ chức ngày 31/12/2026. Trang cơ quan thường trực chỉ đọc qua chỉ mục. Lễ khai mạc khác điểm xuất phát. Hai kế hoạch d-82-004 và d-82-005 chưa có ngày nên chưa xác nhận thuộc cửa sổ. Kiểm tra ngày và xã của lễ Rạch Gầm với di tích. |
| 86 · Bến Tre, Trà Vinh | Chờ địa chỉ hai xã tổ chức Tết Quân – Dân, giờ triển lãm sách và thông báo chốt ba điểm giao thừa. |
| 92 · Hậu Giang, Sóc Trăng | Khai mạc 30/12 có hai mốc 19h và 20h. Suất nhạc nước sau đó có lịch riêng. Countdown 31/12 cần xác nhận nghệ sĩ. Tin 10/12 ghi mapping 31/12 và 1/1, tin 22/12 và phân luồng mới ủng hộ 1–2/1. Giữ bốn suất theo lịch mới ở HOLD. Chờ giờ bốn giải đua. |
| 91 · Kiên Giang, Phú Quốc | Ba đêm Sun Bavaria dùng lịch riêng. KSUKE diễn sau nửa đêm trong chương trình 31/12. Portal Party diễn ở Grand World. Chưa rõ quyền và giờ ở Rạch Giá, Long Xuyên. |
| 96 · Bạc Liêu | Kiểm tra lại lịch từng quảng trường. Hai buổi tư vấn tháng 3 chưa có cơ sở tiếp đón. Loại OCOP Tắc Sậy vì chưa xác nhận còn diễn ra. |

## Căn cứ sử dụng nguồn

10 URL có điều kiện ghi nguồn khi phát hành lại thông tin ở chân trang. Nhãn `MANUAL_FACTS_ALLOWED` là đề xuất giới hạn ở dữ kiện ngắn tự viết, kèm đúng tên nguồn và đường dẫn bài. Principal cần kiểm tra phạm vi lưu và hiển thị trước khi dùng. Giữ vai trò báo chí là `secondary`. Không áp dụng cho ảnh, bài viết, nguồn dẫn lại hay quyền API. Ba ví dụ có liên kết đến chính trang chứa điều kiện như sau.

- [Báo Điện tử Chính phủ](https://baochinhphu.vn/dong-nai-chao-nam-moi-2027-voi-dai-tiec-am-nhac-anh-sang-va-cong-nghe-102261228102831161.htm) · d-75-001. Ghi tên “Báo Điện tử Chính phủ” khi dùng dữ kiện.
- [Cổng Thông tin điện tử Đồng Tháp](https://dongthap.gov.vn/vi/web/cong-thong-tin-dtp/tin-tuc/chi-tiet?id=12794073) · d-82-005. Ghi tên “Cổng Thông tin điện tử Đồng Tháp” khi dùng dữ kiện.
- [Báo điện tử Cần Thơ](https://baocantho.com.vn/chuoi-hoat-dong-le-hoi-van-hoa-song-nuoc-va-chao-nam-moi-2027-gop-phan-quang-ba-tp-can-tho-nang-dong-a225294.html) · d-92-001. Ghi tên “Báo điện tử Cần Thơ” khi dùng dữ kiện.

38 URL còn lại ở `HOLD_PERMISSION`. Cổng An Giang cho phép một nhóm trang UBND địa phương trích dẫn. Chưa có căn cứ mở rộng quyền đó cho EventLink. Loại phòng ngừa các trang Sun World do [điều khoản kênh vé](https://sunworld.vn/general-policy) hạn chế dùng lại thông tin và liên kết. Xem `rejected` để tránh dùng lại nguồn bị chặn. Mọi nguồn đều có `automationAllowed=false`.

Không kiểm tra tồn vé trực tiếp. Cả 64 bản ghi giữ `ticketStatus=UNKNOWN` và giá trống. Chỉ hai chung kết Predator League có `freeAdmission=true` theo FAQ của Acer về vé đăng ký miễn phí.

## Kiểm tra bàn giao

- Đọc lại JSON UTF-8 bằng Python, đối chiếu 8 mã và tên với nhóm D trong [province-map.json](../../province-map.json). Tổng theo tỉnh và theo trạng thái khớp.
- Kiểm tra khóa suất theo tỉnh, địa điểm, tiêu đề chuẩn hóa, ngày và giờ địa phương. Không trùng. Tất cả 258 dữ kiện trỏ về nguồn trong cùng bản ghi và có thời điểm khớp.
- Kiểm tra URL HTTPS, tách nguồn đã loại, so quyền với trạng thái duyệt. Không bản ghi sẵn sàng nào dựa vào nguồn HOLD_PERMISSION.
- Kiểm tra UTC với `Asia/Ho_Chi_Minh`, thứ tự bắt đầu và kết thúc, cửa sổ 90 ngày và chuỗi đang diễn ra. Có 31 giờ bắt đầu chính xác, 30 ngày chưa rõ giờ và 3 ngày bắt đầu chưa xác định. Không tự gán 0h.
- Chỉ kiểm tra manifest nghiên cứu. Bước duyệt cuối, khử trùng giữa các nhóm và quyết định nhập thuộc Principal.
