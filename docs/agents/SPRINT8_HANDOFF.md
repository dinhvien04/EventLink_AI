# Sprint 8 · Dữ liệu và tự động hóa

Nhánh `feat/sprint8-data-automation` từ `3b606d7` sau PR #88. Báo cáo theo từng mốc. Không có thao tác trên production.

## 1. Giá và định danh

- Parser dùng chung cho JSON-LD trong HTML và JSON có cấu trúc. Đọc giá nguyên VND có nhóm hàng nghìn, PriceSpecification đơn giản và các hạng Offer lồng có tên. Từ chối giá mâu thuẫn, giá có điều kiện hoặc thiếu bằng chứng. Không suy ra loại chỗ từ GA/VIP, không kế thừa tồn vé từ AggregateOffer.
- Giữ hàm tạo ID và ưu tiên 12 mục cấp trên trước khi mở rộng hạng con. Không mở rộng đồ thị từ xa. Kiểm tra riêng 499.999, 500.000 và 500.001 với trần 499.999.
- 115/115 test events đạt ở mốc này. Dùng fixture tổng hợp. Discovery chỉ có quyền lịch vẫn loại vé. Bản sửa parser không tự điền giá vào 8 suất thiếu giá trên production.
