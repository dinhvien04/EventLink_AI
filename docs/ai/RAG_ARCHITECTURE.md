# Truy xuất hướng dẫn tiếng Việt

[Trợ lý hiện hữu](AI_ARCHITECTURE.md) tiếp tục dùng công cụ cho sự kiện, giá, lịch, nghệ sĩ, địa điểm, tài khoản và trạng thái vé. Khi có sự kiện được chọn, câu tiếp về vé đứng phải kiểm tra bằng chứng và ngân sách của sự kiện. Hỏi thêm khi thiếu vị trí, suất diễn hay đầu vào dự toán. Không xin GPS.

1. [Bộ phân loại](../../src/lib/guide-intent.ts) nhận câu định nghĩa và lời khuyên, chuẩn hóa tiếng Việt có dấu, không dấu và viết tắt. Câu mơ hồ ngoài phạm vi đi theo luồng cũ. Đây là bộ quy tắc có giới hạn.
2. Controller kiểm tra origin, độ dài và cấu trúc. Chỉ dùng nhánh hướng dẫn với tiếng Việt, không có bộ lọc cấu trúc. Không tạo workspace, không gọi công cụ thay đổi trạng thái. Mỗi đoạn trong bản công khai dài tối đa 600 ký tự. Đoạn dài hơn cần biên tập lại.
3. [Chỉ mục](../../src/server/rag/index.ts) dùng PostgreSQL tsvector simple không dấu và pgvector 1.024 chiều. Điểm là độ tin cậy nhân tổng 55% ts_rank_cd chuẩn hóa và 45% cosine dương. Lấy tối đa tám đoạn có từ khóa hoặc cosine từ 0,65. Hiện sáu đoạn đều cùng cấp tin cậy. Quét chính xác phù hợp tập nhỏ. Chưa có số đo cho tập lớn.
4. [Dịch vụ](../../src/server/rag/service.ts) chỉ gửi chủ đề chuẩn hóa từ danh mục cố định tới [BGE-M3](https://developers.cloudflare.com/workers-ai/models/bge-m3/). Không gửi tin nhắn gốc, tọa độ, số đo hay lịch sử. Cache theo chủ đề trong một tiến trình tối đa một giờ. Dùng bộ đếm chung 30 yêu cầu embedding truy vấn mỗi ngày UTC trong workspace_quota. Không tiêu quota tìm web. Hết hạn mức, lỗi nhà cung cấp hoặc vector không hợp lệ thì dùng từ khóa.
5. Kết quả SQL chỉ có thể chọn khóa và SHA-256 của văn bản công khai trong bản build. Không chèn văn bản DB vào prompt, không tải URL do bảng gợi ý. Ghép đoạn và đánh số nguồn xác định, giao diện chỉ chuyển URL đã duyệt thành liên kết. Truy vấn tư vấn lấy một kết quả. So sánh GA và VIP cần cả hai. Khi tắt chỉ mục hoặc DB lỗi, dùng bản công khai cục bộ.

Việc tắt chỉ mục **không thu hồi nội dung đã đóng gói**. Thu hồi phải bỏ mục khỏi danh mục, kiểm tra phụ thuộc rồi phát hành lại. Chỉ mục không chứa dữ liệu riêng tư. Xem [nhập và rollback](IMPORT_PIPELINE.md) và [đánh giá](EVALUATION_REPORT.md).
