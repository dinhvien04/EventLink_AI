# Đánh giá trợ lý · 01/01/2027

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
