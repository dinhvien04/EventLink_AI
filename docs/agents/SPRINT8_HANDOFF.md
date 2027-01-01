# Sprint 8 · Dữ liệu và tự động hóa

Nhánh `feat/sprint8-data-automation` từ `3b606d7` sau PR #88. Báo cáo theo từng mốc. Không có thao tác trên production.

## 1. Giá và định danh

- Parser dùng chung cho JSON-LD trong HTML và JSON có cấu trúc. Đọc giá nguyên VND có nhóm hàng nghìn, PriceSpecification đơn giản và các hạng Offer lồng có tên. Từ chối giá mâu thuẫn, giá có điều kiện hoặc thiếu bằng chứng. Không suy ra loại chỗ từ GA/VIP, không kế thừa tồn vé từ AggregateOffer.
- Giữ hàm tạo ID và ưu tiên 12 mục cấp trên trước khi mở rộng hạng con. Không mở rộng đồ thị từ xa. Kiểm tra riêng 499.999, 500.000 và 500.001 với trần 499.999.
- 115/115 test events đạt ở mốc này. Dùng fixture tổng hợp. Discovery chỉ có quyền lịch vẫn loại vé. Bản sửa parser không tự điền giá vào 8 suất thiếu giá trên production.

## 2. Đồng bộ tăng dần

- Mở rộng 8 tác vụ hiện có. Luân phiên cụm địa danh giữa concert và sự kiện trong 14 ngày. Khóa theo ngày Việt Nam và shard, lease 120 giây, tối đa 3 worker, 9 lần claim mỗi invocation, 4 lần thử có backoff. Không đổi khóa hoặc migration.
- Cờ mới mặc định tắt. `EVENTLINK_DISCOVERY_DRY_RUN=1` trả kế hoạch sau xác thực, không mở DB. `EVENTLINK_DISCOVERY_RECHECK_ENABLED=1` luân phiên tối đa một URL cũ hơn 24h mỗi shard trong tối đa 512 URL cũ nhất, loại nguồn collector đã đăng ký, bắt buộc có quyền đọc định kỳ riêng. Dùng chung 6 request HTTP mỗi shard, 80 lượt/ngày. Không có cam kết đọc hết nếu nhiều URL bị chặn hoặc quá hạn. Hủy request dừng nhận việc và trả lease về retry trước khi commit, không thu hồi request đang chạy.
- Chỉ ghi hàng chờ 0010, gồm cả hoãn và hủy. Không xuất bản tự động. Số liệu từng invocation gồm lượt đọc, lỗi, ngoài vùng, ngoài thời gian, thiếu chứng cứ, xung đột, thiếu giá và tỷ lệ trùng nội bộ từng shard trên số bản ghi qua lọc. Không tính trùng chéo shard trong tỷ lệ này.
