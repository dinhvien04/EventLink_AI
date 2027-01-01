# Đánh giá trợ lý · 01/01/2027

## Kiểm tra sau review eee6d8c

Cả ba [test P0](../../tests/ai/review85.test.ts) thất bại trước sửa và đạt sau sửa. Trước đây câu có tỉnh vẫn hỏi lại, gửi xe mất tên và ngày, trả lời tỉnh làm mất bộ lọc. Hiện kiểm tra cả tham số request, trường lưu tại máy và câu từ chối khi thiếu nguồn. Chuỗi chín lượt đi từ lọc concert đến chọn số, tính vé, đổi tuần, đổi tỉnh, bỏ ngân sách và reset. Các ca hội thoại dùng đồng hồ cố định và catalog tổng hợp.

~~~sh
npm ci --no-audit --no-fund
npm run lint
npm run typecheck
npm test
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
npm run docs:check
npm run rag:eval
node --experimental-strip-types scripts/import-rag.ts
~~~

Bản mã c956ed7 có thêm 89 test Node, gồm 45 hội thoại, 25 truy xuất và lỗi, 19 kiểm định V2. npm test đạt 168. Bộ Node đầy đủ đạt 546, lỗi 0, bỏ qua 12 tích hợp Neon cần môi trường chuyên biệt của các phân hệ khác. Bộ UI nằm trong tổng Node. Cài sạch, lint, typecheck và build đạt. Lần đầu chạy Playwright đạt 124/125, phát hiện lượt model có sự kiện bị loại khỏi lịch sử. Đã sửa cách lưu context và giữ nguyên assertion. Chạy lại trên build đã sửa đạt 9/9 ca concierge và personalization, gồm ca lỗi trước đó. [Actions trên c956ed7](https://github.com/dinhvien04/EventLink_AI/actions/runs/53119863971) chạy lại toàn bộ và đạt 125/125 ca Playwright.

### Đo cục bộ trên sáu mục công khai

[Script đánh giá](../../scripts/evaluate-rag.ts) dùng nhãn thủ công và tắt DB, model, embedding. Các câu được dùng khi hiệu chỉnh, không phải tập độc lập. Trước khi chuẩn hóa cụm từ, Recall@5 đạt 14/18. Sau hiệu chỉnh có kết quả sau.

| Phép đo | Kết quả | Phạm vi |
|---|---:|---|
| Recall@5 | 18/18 | Một ID mong đợi mỗi câu, trước cổng ý định |
| Trích dẫn khớp văn bản và URL | 17/17 | Kiểm tra đúng bản đã duyệt, không chấm từng mệnh đề |
| Đúng bài và URL mong đợi | 17/18 | Một câu về chống ồn bị bộ lọc địa điểm chặn |
| Ý định tĩnh hay chuyển luồng | 27/28 | 18 câu dương và 10 câu âm |
| Giữ trường ngữ cảnh | 10/10 | Đối chiếu trường sau hai lượt |
| Kiểm tra Function Calling | 10/10 | Phân biệt tham số hợp lệ và sai schema, không đo model chọn hàm |
| Chuyển nhầm vào RAG tĩnh | 0/10 | Không thay thế tỷ lệ ảo giác |
| P50 và P95 | 1,413 và 14,724 ms | 17 lượt xếp hạng, định tuyến và ghép câu có trả lời, không có mạng |

Chưa đo tỷ lệ ảo giác hoặc tỷ lệ trả lời đúng của model thực tế, độ chính xác Function Calling trực tiếp hay chất lượng trên 2.180 dòng. Kiểm tra lỗi timeout, model, catalog và embedding bằng fixture. Số lần gọi Cloudflare của bài thử RAG bằng 0, chưa có số đo chi phí BGE-M3 hoặc phí Neon.

### Neon development thật

Database mới dành riêng cho thử nghiệm trên nhánh không phải main. Chạy migration 0012 hai lần. Extension 0.8.7, cột vector(1024) từ chối vector hai chiều. Tìm từ khóa và hybrid với vector tổng hợp đều trả GA đầu cho general admission. Nhập lần đầu 6 vector, lặp lại 0. Đổi digest một mục, bỏ một mục rồi phục hồi và thêm khóa mô phỏng thu hồi. Provider trả vector sai thì không ghi. Khi đồng bộ lại tạo 2 vector và gỡ khóa thu hồi. Lỗi cố ý trong batch sau DELETE rollback đủ sáu mục. Role NOLOGIN thử qua SET LOCAL ROLE đọc được, ghi bị từ chối. Tổng 23 lần gọi query hoặc batch của adapter, P50 199 ms, P95 3.561 ms, gồm DDL, kết nối và cả ca lỗi. Không dùng số đo hỗn hợp này làm độ trễ chat.

## Số liệu lịch sử trước review

Nền so sánh là [main sau #84](https://github.com/dinhvien04/EventLink_AI/commit/26575012fd182d30bcfd01b10ae3c508278f7ed7). Kết quả dưới đây là kiểm tra cục bộ, không đo chất lượng mô hình production.

| Tình huống | Trước, phân loại cục bộ | Sau, hành vi đã kiểm tra |
|---|---|---|
| Concert Hà Nội 500k | Tìm, trần 500.000 | Giữ thành phố và trần |
| Cuối tuần miễn phí | Tìm, freeOnly | Giữ bộ lọc |
| Cao 1m75 chọn đứng hay ngồi | Chặn mua | Tư vấn có nguồn, không đặt vé |
| Gửi xe Mỹ Đình | Chuyển model | Hỏi ngày và chương trình |
| GA và VIP | Chuyển model | Hai trích dẫn theo hạng |
| OCP2 tối nay | Tìm chung | Hỏi xác nhận khu vực |
| Concert này còn vé | Tìm chung | Khi chưa có ngữ cảnh, hỏi suất cụ thể |
| Tính tổng tiền | Tìm chung | Hỏi điểm đi, số người và giá |
| Gần chỗ tao | Đọc đại từ thành địa danh | Hỏi khu vực, không đọc GPS |

## Dữ liệu riêng

- 300 câu MASTER làm ví dụ riêng, không đưa vào index hay system prompt. Cách ly một câu B có độ trùng gần từ 0,68. Trên 199 câu còn lại, bộ định tuyến hướng dẫn nhận năm câu, ba thuộc nhóm so sánh chỗ đứng và ngồi. Đó là số lượt khớp quy tắc, không phải độ chính xác của câu trả lời. Chưa chấm thủ công và chưa loại trừ mọi tương đương ngữ nghĩa.
- Kiểm tra JSON và schema thật. 20/20 mẫu đọc được xác nhận cũng đi qua searchArgs. 0/52 đối tượng cũ dùng trực tiếp được với hàm catalog. Không thực thi lệnh ghi. 65 tình huống lỗi có câu hỏi và đáp án, chưa chạy đối chiếu tự động toàn bộ.
- Sau chuyển đổi Google Sheets, tải lại XLSX và đối chiếu các ô dữ liệu sáu nhóm, 2.054 ánh xạ và 2.200 dòng hàng chờ, không có khác biệt giá trị. Sáu mục công khai khớp bản CSV.

## Môi trường cô lập

Trên PGlite với pgvector, chạy 0012 hai lần và thử role chỉ đọc. SELECT thành công, DELETE bị từ chối, batch có lỗi chia cho 0 rollback đủ sáu đoạn. Dùng adapter chuyển placeholder qua encodePostgresStatement. Lần đầu tạo sáu vector giả lập, lần hai không tạo lại, thay một digest chỉ tạo một. Sáu câu từ khóa có và không dấu trả đúng mục đầu. 60 lượt kiểm tra cosine với vector cơ sở giả lập mất khoảng 165 ms tổng trong một lần đo cục bộ. Không ngoại suy độ trễ này cho mạng, Neon hay chất lượng BGE-M3.

[Kiểm thử tự động](../../tests/ai/rag.test.ts) bao gồm chặn tài liệu sửa nội dung và URL, phản hồi không có cookie, origin, phân quyền công cụ, hết quota, lỗi dịch vụ, vector hỏng và ngữ cảnh. Ba ca vé đứng từng lỗi khi chặn nhầm câu tiếp nối. Đã ưu tiên lựa chọn cũ và chạy lại toàn bộ Node, 457 đạt, 12 Neon opt-in bỏ qua, 0 lỗi. Xem trạng thái build, Playwright và CI tại PR.

## Hiệu chỉnh môi trường Playwright

Ngày chạy đã qua lịch mẫu 31/12/2026. Khi đó giao diện ẩn xác minh vé theo đúng vòng đời. Cố định đồng hồ của trang chi tiết trước giờ diễn và giữ bằng chứng mới 10 giây. Toàn bộ 16 ca qa-a đạt khi chạy lại. Với Back trên mobile, đo được 3.398 px trước khi trình duyệt chuẩn bị click, 3.764 px lúc click và 3.764 px khi quay về. Test giờ ghi độc lập tọa độ ngay lúc click và vẫn so sánh chính xác sau Back, đồng thời kiểm tra tọa độ lớn hơn 0. Không đổi xử lý cuộn hay trạng thái vé trong ứng dụng.
