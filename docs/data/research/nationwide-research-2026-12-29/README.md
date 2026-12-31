# EventLink AI — Nationwide Event Research Sprint (29/12/2026)

Principal Tech Lead tổ chức 4 agent nghiên cứu dữ liệu song song. Bao phủ đủ 34 tỉnh/thành cấp tỉnh hiện hành (28 tỉnh, 6 thành phố) theo Quyết định 19/2025/QĐ-TTg, không phân theo 63 đơn vị cũ. Mã tỉnh lấy từ [Phụ lục I](https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/7/19ttg.signed.pdf); địa danh cũ chỉ để mở rộng truy vấn.

> Lưu hồ sơ phân công ngày 29/12. [Bảng công việc hiện hành](../../../agents/TASK_BOARD.md) thay thế chỉ dẫn giao việc cũ.

## Phân công

| Agent | Phạm vi | Số tỉnh | Phân vùng | Branch kết quả |
|---|---|---:|---|---|
| A | Đồng bằng Bắc Bộ & Đông Bắc | 9 | [Nhóm A](#agent-a) | `research/agent-a-north-east` |
| B | Tây Bắc, miền núi & Bắc Trung Bộ | 9 | [Nhóm B](#agent-b) | `research/agent-b-north-west` |
| C | Miền Trung & Tây Nguyên | 8 | [Nhóm C](#agent-c) | `research/agent-c-central` |
| D | Đông Nam Bộ & Đồng bằng sông Cửu Long | 8 | [Nhóm D](#agent-d) | `research/agent-d-south` |

- [Quy chuẩn nghiên cứu và format chung](RESEARCH_PROTOCOL.md)
- [Mapping đủ 34 tỉnh, mã chính thức, alias tìm kiếm](province-map.json)

## Cách vận hành lịch sử

1. Mỗi chat nhận đúng một prompt; đọc protocol và mapping trên nhánh `research/nationwide-20261229-dispatch`. Tạo đúng branch kết quả từ nhánh dispatch này, tách biệt hoàn toàn các chat; tránh sửa chung file.
2. Nghiên cứu trong 90 ngày tới (ưu tiên 30 ngày và đặc biệt 14 ngày tới); mục tiêu 5–10 sự kiện có thật/province nếu đủ nguồn, không ép số liệu. Nếu ít nguồn, ghi nhận số lượng thực tế và lý do. Tổng mục tiêu tham khảo 170–340 ứng viên; không cam kết đây đều đủ quyền nhập.
3. Mỗi agent bàn giao `results/agent-X/events.json` và `results/agent-X/HANDOFF.md`. Chỉ PR vào dispatch branch; không tự merge main hoặc triển khai.
4. Principal kiểm tra chéo URL, quyền sử dụng, từng suất, tỉnh/địa điểm, thời gian và dedup toàn quốc. Chỉ batch đủ nguồn/quyền mới chuyển qua importer có kiểm soát, giữ nguyên lịch sử. Không phân nhiệm phát triển code cho các agent nghiên cứu.
5. Pending local implementation (expiration + 12 manually researched records) chưa phải production release; không ghi đè hoặc tự seed. Principal tích hợp sau khi thu nhận các đợt nghiên cứu.

Chỉ nghiên cứu dữ liệu. Không cron, không gọi API dự án tiêu quota, không thay env/Vercel/Neon. Không tự bật host-wide trust. Mọi output cũ đều là ứng viên cho đến khi được review.


## Phạm vi tra cứu gốc

Bốn nhóm dùng chung [quy trình](RESEARCH_PROTOCOL.md). Rà từng tỉnh theo cả tên cũ và mới trước khi mở rộng tại đô thị lớn. Tìm concert, lễ hội, hội chợ, triển lãm, workshop, cộng đồng, thể thao và esports. Đối chiếu từng suất theo thời gian, nơi diễn, nghệ sĩ, ban tổ chức, mã tỉnh, URL và quyền lưu, hiển thị. Giữ READY_REVIEW hoặc HOLD, dùng null hoặc UNKNOWN khi chưa rõ giá hay vé. Không sao chép ảnh, bài viết hoặc thiết lập crawler. Chỉ xét lịch chưa kết thúc.

Từng nhóm kiểm tra JSON, số mã tỉnh, nguồn, ngày và trùng lặp. Bàn giao số lượng theo tỉnh và âm nhạc, quyền, HOLD, lỗi và kết quả kiểm tra. Chi tiết từng bản giao nằm cạnh events.json.

### Agent A

| Mã | Tỉnh/thành hiện hành | Tên cũ để mở rộng tìm kiếm |
|---|---|---|
| 01 | Hà Nội | — |
| 31 | Hải Phòng | Hải Dương |
| 22 | Quảng Ninh | — |
| 24 | Bắc Ninh | Bắc Giang |
| 33 | Hưng Yên | Thái Bình |
| 37 | Ninh Bình | Nam Định, Hà Nam |
| 25 | Phú Thọ | Vĩnh Phúc, Hòa Bình |
| 19 | Thái Nguyên | Bắc Kạn |
| 20 | Lạng Sơn | — |

Ưu tiên: Concert, liveshow, countdown, triển lãm, hoạt động sinh viên, hội chợ và lễ hội; đặc biệt lịch Hà Nội/Hải Phòng/Hạ Long.

[Hồ sơ](results/agent-A/events.json) · [Bàn giao](results/agent-A/HANDOFF.md)

### Agent B

| Mã | Tỉnh/thành hiện hành | Tên cũ để mở rộng tìm kiếm |
|---|---|---|
| 04 | Cao Bằng | — |
| 08 | Tuyên Quang | Hà Giang |
| 15 | Lào Cai | Yên Bái |
| 12 | Lai Châu | — |
| 11 | Điện Biên | — |
| 14 | Sơn La | — |
| 38 | Thanh Hóa | — |
| 40 | Nghệ An | — |
| 42 | Hà Tĩnh | — |

Ưu tiên: Lễ hội vùng cao, văn hóa, chợ phiên có lịch cụ thể, biểu diễn âm nhạc, thể thao, workshop, chương trình du lịch và phố đi bộ; không biến địa điểm du lịch thường trực thành sự kiện.

[Hồ sơ](results/agent-B/events.json) · [Bàn giao](results/agent-B/HANDOFF.md)

### Agent C

| Mã | Tỉnh/thành hiện hành | Tên cũ để mở rộng tìm kiếm |
|---|---|---|
| 44 | Quảng Trị | Quảng Bình |
| 46 | Huế | Thừa Thiên Huế |
| 48 | Đà Nẵng | Quảng Nam |
| 51 | Quảng Ngãi | Kon Tum |
| 52 | Gia Lai | Bình Định |
| 66 | Đắk Lắk | Phú Yên |
| 56 | Khánh Hòa | Ninh Thuận |
| 68 | Lâm Đồng | Đắk Nông, Bình Thuận |

Ưu tiên: Concert, countdown, festival, lễ hội biển và Tây Nguyên, triển lãm, hội chợ, chạy bộ; đặc biệt Huế, Đà Nẵng/Hội An, Quảng Ngãi, Quy Nhơn, Nha Trang, Đà Lạt.

[Hồ sơ](results/agent-C/events.json) · [Bàn giao](results/agent-C/HANDOFF.md)

### Agent D

| Mã | Tỉnh/thành hiện hành | Tên cũ để mở rộng tìm kiếm |
|---|---|---|
| 79 | TP. Hồ Chí Minh | Bình Dương, Bà Rịa - Vũng Tàu |
| 75 | Đồng Nai | Bình Phước |
| 80 | Tây Ninh | Long An |
| 82 | Đồng Tháp | Tiền Giang |
| 86 | Vĩnh Long | Bến Tre, Trà Vinh |
| 92 | Cần Thơ | Hậu Giang, Sóc Trăng |
| 91 | An Giang | Kiên Giang |
| 96 | Cà Mau | Bạc Liêu |

Ưu tiên: Concert/liveshow ở TP.HCM, lễ hội, sự kiện cộng đồng, triển lãm, thể thao, sự kiện du lịch biển/Phú Quốc, hội chợ miền Tây; kiểm tra cả địa danh trước sắp xếp.

[Hồ sơ](results/agent-D/events.json) · [Bàn giao](results/agent-D/HANDOFF.md)
