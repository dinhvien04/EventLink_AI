# Kiểm định dữ liệu AI · 01/01/2027

Đã xuất sáu bảng gốc sang XLSX, sao lưu riêng trước khi chuẩn hóa, không sửa nguồn. Bản làm việc duy nhất trên Drive là **EventLink_AI_MASTER_DATASET_V2**. Không đưa câu hỏi, đáp án mẫu, ID Drive, dữ liệu cá nhân hay file xuất vào Git.

| Nhóm | MASTER có nội dung | Agent | V2 | Đã xác minh | Cần duyệt | Loại |
|---|---:|---:|---:|---:|---:|---:|
| Knowledge | 150 | A 20 | 322 | 2 | 170 | 150 |
| Conversation | 300 | B 200 | 500 | 0 | 500 | 0 |
| Function Calling | 500 | C 50 | 550 | 20 | 530 | 0 |
| Error Handling | 15 | D 50 | 65 | 0 | 65 | 0 |
| Glossary | 475 | E 100 | 530 | 4 | 526 | 0 |
| Sources | 44 | URL trong dòng | 213 | 3 | 210 | 0 |
| Tổng | 1.484 | 420 | 2.180 | 29 | 2.001 | 150 |

V2 giữ 150 dòng khung trống dưới OUTLINE, thêm 169 URL duy nhất ngoài danh sách cũ và sáu mục do nhóm biên tập từ nguồn công khai. 49 tên thuật ngữ trùng được ánh xạ về khóa đầu tiên. Review Queue lưu cả nghĩa thay thế và nguồn để người duyệt so sánh trước khi chọn nghĩa. Không lấy tên trùng làm bằng chứng cùng nghĩa. Không có cặp trùng nguyên văn theo tiêu đề, nội dung và tham số hàm nếu có.

## Kiểm tra liên kết

- Chuẩn Unicode NFC, loại khoảng trắng biên, tuần tự hóa JSON. Bảng ID Mapping có 2.054 dòng. Phân biệt theo nhóm, bảng gốc và dòng. Đã kiểm tra khóa V2 duy nhất và mọi tham chiếu KB, Sources có đích.
- 20 ID A trùng MASTER. Giữ hai không gian ID riêng. 81 bài MASTER và 5 bài A thiếu nguồn. 59 câu B nối vào đúng năm bài A đó. 141 câu B còn lại chưa nối, kể cả câu hỏi cần công cụ trực tiếp. Không gắn đại bài tĩnh.
- 381 thuật ngữ sau gộp thiếu nguồn. Cộng với 86 bài thành 467. Trong 1.202 bài, thuật ngữ và hội thoại đủ nội dung, 594 có liên kết theo loại (49,4%). Có đích không đồng nghĩa được phép công bố.
- 52 dòng chứa search_concerts được đổi sang search_concert_catalog trong tên và JSON liên quan. Giữ tên gốc. Có cả chuỗi nhiều bước. Không mẫu nào trong 52 dòng được dùng trực tiếp. 40 đối tượng hợp schema trong toàn bộ bảng, chỉ xác nhận 20 lệnh đọc theo phạm vi kiểm tra tham số.
- Chuẩn hóa từ đồng nghĩa và tính cosine TF-IDF trên cụm 3–5 ký tự theo từng nhóm. 16 dòng có ứng viên gần trùng từ 0,80. Đây là bước sàng lọc, có thể bỏ sót cách diễn đạt khác. Không tự gộp theo điểm. Chưa xác minh ngữ nghĩa toàn bộ bằng mô hình.

## Điều kiện phát hành

Chỉ dùng sáu mục PUBLIC có tiền tố PUB- đã biên tập độc lập trong [danh mục công khai](../../src/server/rag/guides.json). Hai trang Ticketmaster giải thích khái niệm vé, WHO giải thích an toàn thính giác. Khuyến nghị chọn chỗ là tư vấn chung. Không áp dụng quyền lợi của một hãng cho sự kiện khác. Các mục gốc chưa được cấp quyền xuất bản tự động. Xem [quy trình nhập](IMPORT_PIPELINE.md).
