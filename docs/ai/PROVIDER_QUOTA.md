# Ngân sách truy vấn

Trần trong [mã chia sẻ](../../src/server/db/search-quota.ts) tính theo tháng UTC. Đây là giới hạn ứng dụng, không phản ánh số dư hoặc cam kết miễn phí của nhà cung cấp.

| Phân bổ | Lượt tối đa |
|---|---:|
| Tavily trước | 1.000/tháng |
| Exa sau | 2.000/tháng |
| Tự động | 600/tháng |
| Người dùng | 2.400/tháng |
| Toàn hệ thống | 3.000/tháng và 120/ngày |

Hai cách chia dùng chung tổng. Chỉ mở Exa khi xác nhận hết hạn mức Tavily theo chính sách. Lỗi mạng, thiếu khóa hoặc chạm trần ngày không cho phép đổi nhà cung cấp. Kiểm tra [giới hạn mỗi yêu cầu](../../src/server/search/limits.ts) và bucket tại thời điểm xảy ra lỗi. Không đặt lại bộ đếm để thử lại.

Quota inference riêng nằm trong [session](../../src/server/db/session.ts). Dry-run discovery dùng provider giả lập nên không đo được số dư thực.
