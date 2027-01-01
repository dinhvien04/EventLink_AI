# Bàn giao RAG V2 · 01/01/2027

[PR #85](https://github.com/dinhvien04/EventLink_AI/pull/85) trên feat/eventlink-ai-rag-v2. Bản Principal đã xem là eee6d8c. Mốc mã sau sửa [c956ed7](https://github.com/dinhvien04/EventLink_AI/commit/c956ed7e2b391fe97f5b3d60b1a29183814200e6). Kiểm tra Actions và Vercel trên SHA mới nhất của PR, kể cả commit tài liệu.

## Thay đổi sau yêu cầu sửa

- f01d50c tái hiện và xử lý ba lỗi P0. OCP có tỉnh tìm ngay. Nếu còn thiếu tỉnh, lưu địa điểm, tối nay, thể loại và giá trước khi hỏi. Gửi xe có tên, nơi và ngày thì tra catalog, giữ câu trả lời chưa xác minh khi thiếu chứng cứ.
- 0bfab9d giữ trạng thái truy vấn, tham chiếu, nhóm và reset. c956ed7 tách context của lượt model khỏi lịch sử riêng của panel. Hỗ trợ chọn số sau khi hỏi lại, tính khoảng tiền vé và đối chiếu ngày của sự kiện.
- 286c657 thêm xếp hạng từ vựng, viết lại câu tiếp và cache hữu hạn. 65a86dd thêm kiểm tra ngoại tuyến bốn định dạng và bộ đo. Chỉ sáu mục công khai có trong ứng dụng. Không dùng hội thoại mẫu làm dữ liệu sự kiện.
- Đã thử migration 0012 trên database development tách biệt, pgvector 1.024 chiều, rollback, quyền đọc và đồng bộ tăng dần. Đã thử BGE-M3 bằng phản hồi tổng hợp, chưa gọi nhà cung cấp thật. Không đổi secrets, feature flags, cron, production hay main.

## Cách kiểm tra lại

Dùng Node 24. Các lệnh và kết quả ở [đánh giá](EVALUATION_REPORT.md). Xem [kiến trúc](RAG_ARCHITECTURE.md), [kiểm định](DATASET_AUDIT.md) và [quy trình nhập, biến môi trường và rollback](IMPORT_PIPELINE.md). Không đưa nguồn riêng vào Git.

Principal cần duyệt lại ba câu P0 và chuỗi chín lượt. Trước khi mở tính năng, xác nhận catalog trên Preview có dữ liệu được phép, kiểm tra quota, độ trễ và chi phí BGE-M3 thật, chấm câu độc lập và kiểm tra nguồn cho từng bài mới. Chủ dữ liệu xử lý hàng chờ riêng. Không sử dụng kết quả tổng hợp để suy ra chất lượng thực tế.
