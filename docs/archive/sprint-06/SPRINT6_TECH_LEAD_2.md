# Sprint 6 · Bàn giao điều phối ngày 31/12/2026

[PR tích hợp #78](https://github.com/dinhvien04/EventLink_AI/pull/78) giữ lịch sử cả bốn nhánh trên main 35c1466. Xem [kiểm thử](SPRINT6_INTEGRATION_REPORT.md) và [trạng thái vận hành](SPRINT6_PRODUCTION_STATUS.md). Phạm vi duyệt gồm 0009, SELECT giới hạn, hai tọa độ đã kiểm tra và chỉ bật bản đồ sau Preview đạt. Không duyệt nhập thêm sự kiện, 0010 hoặc cron.

## Lệnh giao việc tiếp theo

Đây là prompt sẵn dùng, chưa xác nhận agent đã nhận.

- A · APPROVED #76. Từ main sau #78, chạy scripts/smoke-preview.ts với origin chính thức và --production. Kiểm tra riêng mapReady, danh sách khi 503, không có GPS khi mất lớp điểm và freshness. Ghi số trang thực đọc, không tạo phiên riêng tư.
- B · APPROVED #74. Tiếp tục rà 53 lịch thiếu điểm và sân khấu tạm. Tách 10 lịch ODbL khỏi nguồn CC0. Giữ riêng trường đua F1 và sân vận động. Không nhập điểm hoặc dùng tâm tỉnh.
- C · APPROVED #77. Soát hạn login Preview 07:00 ICT 02/01/2027, đề xuất thu hồi cấu hình thử nghiệm. Theo dõi điểm hết hạn và phân biệt 200 rỗng với 503. Không chạy 0010 hoặc cron.
- D · APPROVED #75 cho code và hồ sơ nghiên cứu. BLOCKED phát hành dữ liệu. Xác minh lại VPF MT133, hai lịch văn hóa, giấy phép các nguồn và 42 concert. Chỉ chuyển lịch đủ quyền, còn hiệu lực và phân biệt đúng từng suất. Không gán giá, vé đứng hay trạng thái vé từ tin báo.

PR #14 DUPLICATE đã đóng sau khi xác nhận toàn bộ head nằm trong main. #69, #72 và #73 là bối cảnh trước tích hợp. Kiểm tra #70, #71 theo tiêu chí riêng, không mặc định mọi việc đã xong chỉ vì CI xanh.
