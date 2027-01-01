# Nhập bản hướng dẫn đã duyệt

## Từ bản làm việc đến bản phát hành

Giữ nguyên sáu bảng nguồn. Xuất XLSX có kiểm soát truy cập và lưu bản sao trước mỗi lần hợp nhất. Xem [quy tắc và thống kê](DATASET_AUDIT.md). Tài liệu riêng, CSV, câu hỏi và ví dụ phải ở ngoài checkout.

1. Kiểm tra nguồn gốc, quyền và phạm vi từng phát biểu. Đánh dấu REVIEW khi thiếu bằng chứng. OUTLINE không đủ nội dung. Không dùng ví dụ, tình huống lỗi, dữ liệu động hay lệnh gọi công cụ làm hướng dẫn.
2. Tạo mục PUB- riêng sau khi biên tập lại và review. Cập nhật [danh mục](../../src/server/rag/guides.json) cùng PR. Đối chiếu ngày, URL, tiêu đề, nội dung, từ khóa, phạm vi và giới hạn đoạn. Không tự động tin nhãn VERIFIED trong bảng.
3. Xuất ba tab CSV UTF-8 giữ nguyên hàng đầu và cột A, đặt tên Knowledge.csv, Glossary.csv và Sources.csv trong cùng thư mục riêng. Chạy lệnh dưới đây từ gốc repo. Script đối chiếu hai chiều mọi PUB với nguồn, trạng thái, loại và nội dung. Nếu khác, dừng nhập và review. Runtime không đọc Drive.

~~~sh
python3 scripts/check-rag-sheet.py "$PRIVATE_CSV_DIR"
node --experimental-strip-types scripts/import-rag.ts
~~~

Lệnh thứ hai chỉ báo số đoạn và trần số yêu cầu trong một lần nhập. Không đọc biến kết nối và không gọi mạng khi chạy không tham số.

## PostgreSQL thử nghiệm

- Dùng database phát triển độc lập có tên bắt đầu bằng eventlink_rag_test_ và hậu tố chữ thường, số hoặc gạch dưới. Kiểm tra project, nhánh và endpoint ngoài tên DB. Chỉ dùng credential riêng có quyền ở DB này.
- Operator chạy [0012](../../migrations/neon/0012_rag.sql) trên PostgreSQL hỗ trợ [pgvector](https://neon.com/docs/extensions/pgvector). Kiểm tra schema public không cấp quyền tạo đối tượng cho client không tin cậy. Tách role nhập có SELECT, INSERT, UPDATE, DELETE trên bảng chỉ mục và role ứng dụng chỉ SELECT bảng này. Cấu hình quota hiện hữu là điều kiện riêng để dùng embedding.
- Đặt EVENTLINK_RAG_IMPORT_URL trong phiên shell kín. Không dùng biến runtime làm dự phòng. CLI kiểm tra tên URL, current_database(), chặn Vercel và NODE_ENV production. Chỉ chạy ở máy phát triển.

~~~sh
node --experimental-strip-types scripts/import-rag.ts --apply
~~~

Mặc định chỉ lập chỉ mục từ khóa. Chỉ bật EVENTLINK_RAG_EMBEDDINGS=1 khi được duyệt chi phí. Cần cấu hình Workers AI hiện có. CLI chặn corpus trên 20 đoạn khi có embedding. Lần đầu tối đa sáu yêu cầu với bản hiện tại. Việc thử lại sau lỗi nhà cung cấp có thể phát sinh lượt mới. Không có giao dịch xuyên dịch vụ.

Mã băm gồm model, tiêu đề, đoạn. Khi chưa có vector hoặc nội dung thay đổi, tạo lại vector nếu có cấu hình. Bỏ vector lỗi thời khi nhập chế độ từ khóa. Gỡ khóa cũ và upsert nguyên tử theo batch. Mỗi DB chỉ phục vụ một bản chỉ mục, không chạy song song hai phiên bản. Không xóa dữ liệu catalog hay nguồn gốc.

## Bật thử và quay lui

Ở development, EVENTLINK_RAG_ENABLED=1 cho phép đọc PostgreSQL bằng WorkspaceDb. Cần thêm EVENTLINK_AI_ENABLED=1 và EVENTLINK_RAG_EMBEDDINGS=1 để yêu cầu embedding khi truy vấn. Không bật trên production trong PR này. Kiểm tra nguồn, lệnh bị từ chối, câu nhiều lượt, quota, timeout và đường dự phòng.

Khi lỗi, tắt hai cờ RAG ở development, thu hồi SELECT trên chỉ mục thử nghiệm và giữ bảng để điều tra. Muốn thu hồi nội dung công khai phải hoàn nguyên cả bản ứng dụng, vì ứng dụng có bản cục bộ. Có thể nhập lại danh mục từ commit đã duyệt. Không gỡ extension dùng chung.

## Kiểm tra nhiều file trước khi duyệt

Dùng Node 24 và npm ci. Giữ file ngoài thư mục Git. JSON là mảng đối tượng, JSONL mỗi dòng một đối tượng. CSV UTF-8 và từng tab XLSX dùng tên cột chuẩn ở dòng đầu. CSV cần Python 3.10 trở lên. XLSX cần thêm openpyxl, đã thử 3.1.5. Trình đọc không tính công thức. File ba tab có tiêu đề trang tính cũ vẫn dùng check-rag-sheet.py ở trên. Ánh xạ bản V2 sang các trường sau trước khi chạy bộ kiểm tra mới.

| Trường | Quy ước |
|---|---|
| id, kind | Khóa duy nhất, nhóm Knowledge, Glossary, Conversation, Function Calling, Error Handling hoặc Sources |
| origin, status, scope | MOCK hoặc REAL, VERIFIED hoặc REVIEW hoặc REJECTED, phạm vi ví dụ STATIC, LIVE hay SOURCE |
| title, text | Bài và thuật ngữ cần cả hai. Các dòng ngoài Sources cần text |
| url, sourceId | Sources cần HTTPS công khai. Bài và thuật ngữ tham chiếu đúng ID nguồn |
| knowledgeId | ID bài hoặc thuật ngữ cho hội thoại tĩnh. Không ép hội thoại thời gian thực dùng nguồn tĩnh |
| tool, args | Mỗi bước một dòng, tham số là object hoặc chuỗi JSON. Tách chuỗi nhiều bước trước khi chạy, giữ ánh xạ ngoài Git |

~~~sh
npm run rag:audit -- "$PRIVATE_DIR/rows.jsonl" "$PRIVATE_DIR/sources.csv"
npm run rag:audit -- "$PRIVATE_DIR/export.xlsx"
npm run rag:audit -- "$PRIVATE_DIR/records.json"
~~~

Chỉ in số liệu gộp. Mã thoát 1 khi không đọc được, 2 khi có dòng bị loại. Tối đa 10.000 dòng mỗi đợt và 16 MB mỗi file. Chuẩn hóa NFC, đối chiếu khóa trước khi phân giải nguồn và bài. So trùng sau khi bỏ dấu, gợi ý gần trùng bằng Dice trên bộ ba ký tự cùng nhóm từ 0,90, xét tối đa 1.200 ký tự đầu cho văn bản dài. Không tự gộp. Thuật toán này khác lần rà TF-IDF trước. URL chỉ kiểm tra cú pháp và địa chỉ công khai, người duyệt phải đọc nội dung và xác nhận quyền sử dụng.

[Trình kiểm tra](../../src/server/rag/audit.ts) dùng Ajv và integratedToolDefinitions, chạy thêm searchArgs với hai hàm tìm kiếm. Tên cũ search_concerts được báo riêng. Không thực thi lệnh, không cấp quyền hay coi schema hợp lệ là xác nhận của người dùng. Chỉ thêm bài đã biên tập và đối chiếu bằng thay đổi dữ liệu trong guides.json sau review. ID ổn định, từ khóa, ngày duyệt, độ tin cậy, URL chính xác và văn bản tĩnh là trách nhiệm biên tập. Chạy kiểm tra, build lại rồi mới đồng bộ chỉ mục development. Công cụ dry-run không tự xuất dữ liệu riêng vào ứng dụng.
