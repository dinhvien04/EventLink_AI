# Sprint 7 · Chất lượng dữ liệu

Mốc đối chiếu 31/12/2026 lúc 13:30 giờ Việt Nam. [Danh sách bằng chứng cần bổ sung](../../data/sprint7/review.json) chứa từng ID, trạng thái nguồn, tỉnh, loại, tên miền, yêu cầu và cặp nghi trùng. Dùng ID để tra hồ sơ gốc Sprint 5 và Sprint 6.

| Phân loại gốc | Số lịch | Bước tiếp theo |
|---|---:|---|
| HOLD_SOURCE_RIGHTS | 132 | Xác nhận quyền lưu và hiển thị với chủ nguồn |
| HOLD_UNVERIFIED | 32 | Đối chiếu lịch với đơn vị tổ chức và kiểm tra quyền |
| HOLD_MISSING_DATE | 2 | Xin lịch đầy đủ trước khi duyệt |
| READY_IMPORT | 0 | Chưa có phê duyệt mới |

124 quyết định cũ cộng 42 concert tạo thành 166 lịch. Cả 166 cần bằng chứng quyền. Có 4 lịch thiếu giờ chính xác kể cả lịch chỉ có ngày. Không có lịch hết hạn hay URL chính sai cú pháp ở mốc trên. Kiểm tra cú pháp không chứng minh URL còn hoạt động. Các cờ có thể chồng nhau.

Đối chiếu nội bộ và với 69 suất đã phát hành không có MATCH. Hai chiều REVIEW cùng trỏ đến một cặp, s5-c-79-121 và s5-c-79-124. Grindtech và Coatings cùng lịch nhưng khác tên và ký hiệu gian. Kiểm tra chương trình của từng ban tổ chức trước khi quyết định. Giữ cả hai.

## Độ phủ

20 tỉnh thành, 14 tên miền. Theo loại có 112 thể thao, 42 concert, 10 triển lãm và 2 văn hóa. Ưu tiên làm việc với VPF vì một nguồn chiếm 112 lịch. Chi tiết đếm theo tỉnh và nguồn trong JSON.

| Tỉnh thành | Lịch | Tỉnh thành | Lịch |
|---|---:|---|---:|
| Hồ Chí Minh | 39 | Hà Nội | 32 |
| Gia Lai | 9 | Ninh Bình | 9 |
| Hưng Yên | 8 | Khánh Hòa | 8 |
| Lâm Đồng | 8 | Đà Nẵng | 6 |
| Nghệ An | 5 | Thái Nguyên | 5 |
| Tây Ninh | 5 | Đồng Nai | 5 |
| Bắc Ninh | 4 | Cần Thơ | 4 |
| Huế | 4 | Hà Tĩnh | 4 |
| Hải Phòng | 4 | Phú Thọ | 3 |
| Thanh Hóa | 3 | Vĩnh Long | 1 |

## Đối chiếu web có chọn lọc

- s6-d-018 · [VNSO số 189](https://www.vnso.org.vn/vi/dat-ve/H%C3%B2a%20nh%E1%BA%A1c%20%C4%91%E1%BA%B7t%20v%C3%A9%20tr%C6%B0%E1%BB%9Bc%20s%E1%BB%91%20189-13) là đầu mối thay TicketGo. Chỉ mục ghi 27/01/2027, 13:00–15:00. Trang chi tiết tải động, chưa xác định múi giờ và chưa giải quyết mâu thuẫn ngày 27/30. Không sửa giờ UTC.
- s6-d-009 · [Lotus Arena tiếng Việt](https://lotusarena.com/vi/events/139-navai--nha-trang) ghi NAVAI tại Nha Trang lúc 20:00 ngày 10/01/2027. Đây là bản ngôn ngữ khác của cùng đơn vị.
- s6-d-004 · [Trixie](https://trixie.com.vn/thu-sau-15-01-2027-minishow-jimmii-nguyen-E54680237.html) ghi tối thứ Sáu 15/01/2027. Không suy ra giờ bắt đầu từ giờ mở cửa.

Ba đối chiếu này chưa chứng minh quyền tái sử dụng. Chưa kiểm tra trực tuyến từng URL của 166 lịch. Không thay đổi giá, tình trạng vé, nguồn đã duyệt hay manifest Sprint 6.
