# Duyệt lịch thủ công ngày 30/12/2026

Bốn PR #54–57 giữ nguyên đầu vào để kiểm toán. [Đối chiếu 389 hồ sơ](decisions.csv) theo candidateId với events.json của từng nhóm. Chỉ dùng [nguồn đã duyệt](release/sources.json) và 4 tệp catalog-batch-04 đến 07 trong release. Không nhập lại tệp pending hoặc các bản nghiên cứu. Mọi giờ ở đây theo Việt Nam, payload dùng UTC.

| Đầu vào | Đưa vào lịch | Gộp vào suất khác | Chờ thêm |
|---|---:|---:|---:|
| 23 READY_REVIEW | 20 | 1 | 2 |
| 366 HOLD | 11 | 3 | 352 |
| Tổng vòng 2 | 31 | 4 | 354 |

Thêm 9 suất từ đợt trước. Tổng 40 suất mới, 5 concert. Cộng 29 suất trước thành 69, gồm 18 concert, trước khi tự ẩn các suất hết hạn. Đếm suất riêng, kể cả các cự ly xuất phát khác giờ và các suất xiếc khác buổi.

## Xử lý HOLD

- 72 concert HOLD gồm A 13, B 32 và C 27. Chỉ a-20-509 đủ căn cứ, 20h ngày 30/01/2027 tại thôn Đại An. Trong 71 còn lại, 58 có giờ nhưng thiếu căn cứ sử dụng ít nhất một nguồn, 13 thiếu giờ (12 trong số này cũng thiếu căn cứ sử dụng). Từng lý do chi tiết và mâu thuẫn theo holdReason, notes và sourceIds gốc. Mã trong CSV là các điểm cần giải quyết tối thiểu. Không suy ra quyền từ trang đặt vé, lịch phòng trà hoặc bài tổng hợp.
- [Sổ văn bản Đình Lập](https://dinhlap.langson.gov.vn/cong-ttdt-tinh-lang-son/van-hoa-co-so/ke-hoach-to-chuc-cac-hoat-dong-mung-dang-mung-xuan-dinh-mui-tren-dia-ban-xa-dinh-lap-nam-2027.html) xác định 416/KH-UBND ngày 09/12/2026. Dùng giờ của [kế hoạch](https://dinhlap.langson.gov.vn/upload/105425/20261209/492__Ke_hoach_to_chuc_cac_hoat_dong_mung_dang_mung_xuan_Dinh_Mui_2027__1__eeb16.pdf) cho a-20-509 đến 512, ghi dự kiến. Không lấy số tệp làm số văn bản, không tự suy giờ cho giải chạy. Điểm bắn pháo hoa không phải địa điểm mời khách vào.
- a-11-506 là nghi thức dự kiến 16h theo thông cáo tỉnh. Dù lượn d-11-801 trong khai mạc 20h10, gộp vào a-11-505. a-11-501 đến 504 thay cho hồ sơ chung b-11-004 vòng trước.
- [Bộ VHTTDL](https://bvhttdl.gov.vn/thanh-pho-quang-ninh-to-chuc-chuoi-hoat-dong-quy-mo-lon-chao-nam-moi-2027-va-tet-dinh-mui-20260228171222475.htm) xác nhận đủ tám điểm đón khách 8h ngày 06/02. Dùng nguồn này cho a-22-501 đến 505. Gộp 506 đến 508 vào d-22-801 đến 803 theo nơi và giờ, dù tên khu vực khác nhau. Bài cũng xác nhận Countdown Hạ Long a-22-001 từ 21h35 ngày 31/12 đến 0h05 hôm sau.
- c-92-502 là màn pháo hoa 0h ngày 01/01 sau chương trình 20h ngày 31/12 tại Công viên Sông Hậu (event_308e071f90605748929973e5). Giữ riêng theo giờ và nội dung, dùng lại URL Cần Thơ đã duyệt. Cũng dùng lại nguồn TP.HCM cho ba điểm bắn khác nhau. Không giả định thời lượng nếu nguồn không ghi.
- b-66-201 và 205 thiếu giờ. Chỉ đưa chung kết có giờ cụ thể d-66-802. Ba trận c-79-587 đến 589 chưa phân định sân. Không đưa lịch mâu thuẫn hoặc ngày không có giờ vào lúc 0h.
- [Sao Nhập Ngũ Day 4](https://bvhttdl.gov.vn/mo-rong-trai-nghiem-voi-mo-hinh-festival-concert-quy-mo-lon-20260228171222487.htm) a-01-011 diễn tại SVĐ Mỹ Đình 19h30 ngày 02/01, tách khỏi festival bên ngoài. Duyệt lại [7 lịch đề xuất](../nationwide-research-2026-12-29/pending/batch-04/REVIEW.md) theo chương trình chi tiết, giữ mã và giờ, cập nhật mốc đối chiếu. GOM Show đón khách 19h30, diễn 20h. Hội nghị Robusta không mặc định mở cửa công chúng.

## Phạm vi nguồn

Chỉ lưu và hiển thị thủ công dữ kiện lịch tự diễn đạt, đường dẫn chính xác và ghi công ở evidence.title. Mỗi URL áp dụng riêng. Tất cả nguồn đăng ký ở trạng thái tắt. Không cấp quyền tự động, dùng lại bài/ảnh, xác nhận vé, giá, quyền vào cửa hay tiếp cận. Không thay đổi cron. Bài thứ cấp chỉ làm bằng chứng lịch, không dùng làm liên kết chính thức. Tham chiếu điều kiện từng nguồn trong trường policyUrl và permissionBasis của agent, với các đối chiếu bổ sung dưới đây.

- [Quy chế Lạng Sơn](https://tamthanh.langson.gov.vn/upload/105841/20251209/Quy_che_kem_theo_QD_so_94_cua_UBND_tinh_67706.pdf#page=15) Điều 1, 2, 4, 6 và 20 bao gồm trang thành phần của sở và xã. Ghi nguồn Cổng thông tin điện tử tỉnh Lạng Sơn và cơ quan hoặc tác giả. Tin của Sở dùng vai trò thứ cấp. Lịch của tỉnh và kế hoạch xã dùng cho lịch chính thức.
- [Quy chế Văn phòng UBND Đắk Lắk](https://vpubnd.daklak.gov.vn/CMS/Content/VanBan/NAM%202022/52.QD-VPUBND.pdf#page=9) Điều 15 áp dụng cho thông cáo và đề án 3738. [HanoiGo](https://hanoigo.hanoi.gov.vn/terms?doc=copyright) mục 2 điểm đ và mục 3 áp dụng cho dữ kiện GOM Show.
- Ghi nguồn theo yêu cầu chân trang Cổng Thông tin điện tử tỉnh Điện Biên (lịch của bên tổ chức), Cổng Thông tin điện tử Bộ VHTTDL, Báo Điện tử Chính phủ và Báo và Phát thanh, Truyền hình Cần Thơ (tin thứ cấp). Giữ nguyên URL từng bài, không mở rộng theo tên miền.

Đối chiếu ID, nguồn và khóa suất, địa điểm, giờ và nội dung chương trình với các lô trước. Khi nhập phải đối chiếu đúng commit và sổ nhập, kiểm tra phân trang, lịch hết hạn và trạng thái nguồn sau nhập. Các suất không có giờ kết thúc sẽ ẩn ở ranh giới ngày địa phương theo quy tắc hiện hành.
