# EventLink AI — Nationwide Event Research Sprint (29/12/2026)

Principal Tech Lead tổ chức 4 agent nghiên cứu dữ liệu song song. Bao phủ đủ 34 tỉnh/thành cấp tỉnh hiện hành (28 tỉnh, 6 thành phố) theo Quyết định 19/2025/QĐ-TTg, không phân theo 63 đơn vị cũ. Mã tỉnh lấy từ [Phụ lục I](https://datafiles.chinhphu.vn/cpp/files/vbpq/2025/7/19ttg.signed.pdf); địa danh cũ chỉ để mở rộng truy vấn.

## Phân công

| Agent | Phạm vi | Số tỉnh | Prompt | Branch kết quả |
|---|---|---:|---|---|
| A | Đồng bằng Bắc Bộ & Đông Bắc | 9 | [AGENT_A.md](AGENT_A.md) | `research/agent-a-north-east` |
| B | Tây Bắc, miền núi & Bắc Trung Bộ | 9 | [AGENT_B.md](AGENT_B.md) | `research/agent-b-north-west` |
| C | Miền Trung & Tây Nguyên | 8 | [AGENT_C.md](AGENT_C.md) | `research/agent-c-central` |
| D | Đông Nam Bộ & Đồng bằng sông Cửu Long | 8 | [AGENT_D.md](AGENT_D.md) | `research/agent-d-south` |

- [Quy chuẩn nghiên cứu và format chung](RESEARCH_PROTOCOL.md)
- [Mapping đủ 34 tỉnh, mã chính thức, alias tìm kiếm](province-map.json)

## Cách vận hành

1. Mỗi chat nhận đúng một prompt; đọc protocol và mapping trên nhánh `research/nationwide-20261229-dispatch`. Tạo đúng branch kết quả từ nhánh dispatch này, tách biệt hoàn toàn các chat; tránh sửa chung file.
2. Nghiên cứu trong 90 ngày tới (ưu tiên 30 ngày và đặc biệt 14 ngày tới); mục tiêu 5–10 sự kiện có thật/province nếu đủ nguồn, không ép số liệu. Nếu ít nguồn, ghi nhận số lượng thực tế và lý do. Tổng mục tiêu tham khảo 170–340 ứng viên; không cam kết đây đều đủ quyền nhập.
3. Mỗi agent bàn giao `results/agent-X/events.json` và `results/agent-X/HANDOFF.md`. Chỉ PR vào dispatch branch; không tự merge main hoặc triển khai.
4. Principal kiểm tra chéo URL, quyền sử dụng, từng suất, tỉnh/địa điểm, thời gian và dedup toàn quốc. Chỉ batch đủ nguồn/quyền mới chuyển qua importer có kiểm soát, giữ nguyên lịch sử. Không phân nhiệm phát triển code cho các agent nghiên cứu.
5. Pending local implementation (expiration + 12 manually researched records) chưa phải production release; không ghi đè hoặc tự seed. Principal tích hợp sau khi thu nhận các đợt nghiên cứu.

Chỉ nghiên cứu dữ liệu. Không cron, không gọi API dự án tiêu quota, không thay env/Vercel/Neon. Không tự bật host-wide trust. Mọi output cũ đều là ứng viên cho đến khi được review.
