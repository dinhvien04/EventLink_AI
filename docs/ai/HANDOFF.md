# Bàn giao RAG V2 · 01/01/2027

Nhánh feat/eventlink-ai-rag-v2 dựa trên main 2657501. Mốc mã nguồn [a26d9e5](https://github.com/dinhvien04/EventLink_AI/commit/a26d9e515c5ad4fd4d1ffcc7f1be40a3c1ec24f2). Đọc [kiểm định](DATASET_AUDIT.md), [kiến trúc](RAG_ARCHITECTURE.md), [nhập và rollback](IMPORT_PIPELINE.md), [đánh giá](EVALUATION_REPORT.md).

- Chủ dữ liệu dùng bản V2 trong Drive và bản sao sáu nguồn được giữ riêng. Dashboard tự tính theo các tab. Review Queue là bản chụp khi hợp nhất. Cập nhật hàng chờ khi duyệt, không tự ghi lại vào nguồn.
- Duyệt trước năm bài A ảnh hưởng 59 câu B, 81 bài MASTER và những nghĩa thuật ngữ khác nhau. Đánh giá thủ công 16 cặp gần trùng. Rà quyền theo từng nguồn trước khi đưa thêm đoạn vào mã.
- Nhóm AI cần tách 52 chuỗi hàm cũ thành bước đọc hợp lệ, giữ bộ lọc và xác nhận quyền. Mở rộng kiểm thử độc lập cho 199 câu và 65 tình huống lỗi. Chấm đúng nguồn và đúng ý định riêng biệt.
- Principal kiểm tra CI, Preview và phạm vi bản công khai. Trước khi cân nhắc kích hoạt, cần đo với BGE-M3 thật, môi trường Neon development, role runtime và quota được duyệt. Bộ kiểm thử PGlite dùng vector giả lập. Chưa áp dụng migration hoặc nhập lên production. Không đổi secrets, cron hay cấu hình Vercel.
