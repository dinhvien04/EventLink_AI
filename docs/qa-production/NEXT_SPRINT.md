# EventLink AI · Phân công sửa lỗi sau QA ngày 29/12/2026

## Quy ước chung

- Lấy main mới nhất từ https://github.com/dinhvien04/EventLink_AI. Mốc QA là [6c80f7c](https://github.com/dinhvien04/EventLink_AI/commit/6c80f7ccd96629b4ec627d1d9882f53d5b94500d). Tạo nhánh fix riêng từ main. Không lấy nhánh tài liệu này làm base. Kiểm tra thay đổi phát sinh trước khi sửa.
- Làm ngay phần P1 của mình, tái hiện lỗi bằng test trước rồi sửa và chạy lại. Gửi PR vào main sau khi P1 đạt. Không để P2/P3 trì hoãn P1. Đưa phần còn lại vào PR nối tiếp nếu cần.
- Đọc báo cáo ở link của từng mục. Bốn nhánh QA chỉ chứa tài liệu và bằng chứng. Phân biệt lỗi quan sát trên production với lỗi tái hiện bằng fixture và rủi ro trước khi bật tính năng.
- Mỗi agent chỉ sửa phạm vi được giao. Ghi kết quả vào docs/qa-production/FIX_<chữ cái>.md trên nhánh của mình. Nêu commit, file thay đổi, lệnh chạy, số pass/fail/skip, bằng chứng đã che bí mật và phần còn bị chặn. Trả link PR và SHA để Principal gộp. Không tự merge, deploy production, bật cron, đổi env, ghi Neon production hay dùng khóa thật trong test.
- Hợp đồng A/B cho lịch nhập tay không có nguồn xác minh vé hợp lệ dùng VerifyTicketResponse hiện có, HTTP 200 với status UNKNOWN, checkedAt null, warnings gồm TICKET_VERIFICATION_UNAVAILABLE. Không phát sinh yêu cầu mạng ra ngoài hoặc xác nhận giá, vé, chỗ. Giữ lỗi 400 cho tham chiếu sai và tiếp tục chặn URL bị thay thế. Chỉ áp dụng cho bản ghi lịch nhập tay hợp lệ. Không cấp thêm quyền cho nguồn báo chí hoặc nguồn bị thu hồi.
- Các bài chạy chung gồm npm run lint, npm run typecheck, các test liên quan và npm run build. Chạy Playwright cho luồng bị ảnh hưởng. CI đầy đủ vẫn cần đạt. Không bỏ guard hay đổi kỳ vọng test chỉ để xanh.

## Agent A

Nhánh `fix/qa-a-ui` · [Báo cáo A](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-a-frontend/docs/qa-production/AGENT_A_FRONTEND.md)

Phụ trách giao diện và Playwright. Làm song song với B bằng mock hợp đồng chung, không sửa API.

1. A01 và A02. Với vé chưa thể kiểm tra, hướng dẫn mở nguồn được dẫn, không cho retry vô hạn, không gọi báo chí là website bán vé. Phân biệt 400, 429, 503 và UNKNOWN. Khi AI 503, giữ nội dung đã nhập, gợi ý chuyển sang tìm kiếm trực tiếp, không tạo câu trả lời giả.
2. A03–A04. Phân biệt bộ lọc không khớp với chưa có dữ liệu đồng bộ. Có cách xóa lọc. Dịch category, claim, trình bày giờ Việt Nam nhất quán và giữ liên kết nguồn.
3. A05–A07. Đổi ngôn ngữ phải đổi cả lỗi ngày. Cho phép ngày bắt đầu bằng ngày cuối. Sửa nhãn quay về danh mục và Escape đóng menu, trả focus.
4. Test ở 320, 390, 768 và 1440 px, VI/EN. Dùng hai ID trong A01 làm ví dụ, thêm test nguồn vé thực sự hợp lệ vẫn xác minh được. Ghi bằng chứng trước/sau.

## Agent B

Nhánh `fix/qa-b-catalog` · [Báo cáo B](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-b-backend/docs/qa-production/AGENT_B_BACKEND.md) · [Tình huống A01](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-a-frontend/docs/qa-production/AGENT_A_FRONTEND.md)

Phụ trách event-gateway, catalog-search, controller sự kiện, verify và tìm kiếm. D phụ trách assistant.ts và tool constraints. C không thay đổi catalog-search.

1. A01. Tái hiện bằng hai mẫu Bách Thuận và Đồng Nai. Kiểm tra prepareVerification và cách controller chuyển lỗi nguồn thành BAD_REQUEST. Áp dụng hợp đồng A/B ở trên, bảo toàn kiểm tra ID, URL, offer và quyền. Thêm ca chống nhầm nguồn lịch thành nguồn xác minh vé.
2. B1. Khi trang đầu bị loại hết nhưng còn cursor, đọc tiếp có giới hạn trang và thời gian. Nếu hết giới hạn vẫn còn trang thì giữ cursor và báo kết quả chưa đầy đủ. Test 12 nguồn đã thu hồi và mục 13 hợp lệ phải trả đúng mục 13, 0 lượt provider.
3. B3, B4, B6 sau P1. Chuẩn hóa cụm VI/EN và địa danh trùng bộ lọc, không xóa từ trong tên riêng. Gộp request đồng thời cùng khóa và phạm vi quota, dọn sau lỗi và tách hủy. Validate cursor trước khi mở DB. Không đổi Tavily 1.000 trước Exa 2.000, tổng 3.000/tháng. D xử lý B5.

## Agent C

Nhánh `fix/qa-c-neon` · [Báo cáo C](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-c-database/docs/qa-production/AGENT_C_DATABASE.md)

Dùng agent có GitHub + Neon. Phụ trách kiểm thử DB, sức khỏe catalog và discovery. Production chỉ SELECT. Không thay đổi quyền hoặc schema production.

1. Ưu tiên thời hạn nội dung. Theo mô phỏng 29 bản ghi hiện tại, danh mục về 0 lúc 22:30 ICT ngày 03/01/2027 nếu không bổ sung. Tạo báo cáo chỉ đọc đếm suất đang hiển thị, còn hiệu lực sau 24/72 giờ, suất thiếu end và nguồn có nguy cơ hết lịch. Đối chiếu 10 suất thiếu end, ưu tiên 4 concert qua giao thừa. Không tự thêm giờ kết thúc. Chuẩn bị batch 04 từ hồ sơ có nguồn phù hợp và lịch sau 03/01, đối chiếu toàn bộ batch trước. Ghi ứng viên chưa đủ bằng chứng riêng, không tự import hay sửa batch cũ.
2. Chạy 12 test Neon đang skip trên môi trường cô lập. Đọc từng guard, tên DB và role riêng theo suite. Phân biệt quyền setup/cleanup với runtime hạn chế, không nới guard để chạy. Nếu thiếu quyền ghi rõ ca nào bị chặn và lý do. Kiểm tra rollback, quota tranh chấp, phân tách người dùng và replay.
3. Tách nhịp tạo job khỏi retry trong thử nghiệm. Mô phỏng 8 job mỗi ngày, tối đa 4 lần trong 48 giờ khi lỗi tạm thời, job mới không bị bỏ đói. Kiểm tra health.dead kể cả job hết hạn khi claim. Rà migration 0003–0006 và hai bảng thông báo còn thiếu trên staging. Chỉ đề xuất lịch và migration, không kích hoạt. Các cải tiến kiểm tra dữ liệu đầu vào đưa vào PR riêng.

## Agent D

Nhánh `fix/qa-d-assistant` · [Báo cáo D](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-d-security/docs/qa-production/AGENT_D_SECURITY.md) · [B2 và B5](https://github.com/dinhvien04/EventLink_AI/blob/qa/agent-b-backend/docs/qa-production/AGENT_B_BACKEND.md)

Phụ trách AI, Workers AI adapter, tool constraints và CI. Phần cấu hình Vercel và kết nối thật do Principal kiểm tra. Không cần quyền Vercel để bắt đầu.

1. A02. Kiểm tra modelConfig, controller, DB session và provider. Danh sách tên biến production khi Principal rà thiếu EVENTLINK_AI_ENABLED và CLOUDFLARE_AI_API_TOKEN. Viết kiểm tra cấu hình chỉ báo tên biến thiếu hoặc cấu hình sai, không in token, prompt hay giá trị bí mật. Tách nguyên nhân trong log nội bộ đã lọc, giữ lỗi công khai an toàn. Không mặc định bật AI. Kiểm thử mock thiếu config, provider lỗi, timeout, quota, phản hồi hợp lệ và hai gợi ý Workshop miễn phí / Ngân sách 100k. Không kết luận hết 503 trên production chỉ từ mock.
2. B2. Cưỡng chế constraints có cấu trúc phía server khi gọi search_events và search_concert_catalog. Nếu tool không hỗ trợ một điều kiện, chọn đường truy vấn phù hợp hoặc loại kết quả không chứng minh được. Kiểm tra freeOnly, city, ngân sách, ngày và category. Test VI/EN với vé 0, 50.000 và chưa rõ giá. Khi yêu cầu miễn phí, chỉ trả mục 0 có bằng chứng. Không để lọt ID, thẻ hoặc nội dung tóm tắt trái điều kiện.
3. B5. Khi có CATALOG_PROVIDER_UNAVAILABLE, nói rõ nguồn đang gián đoạn, không kết luận không có sự kiện. Sau P1, tách PR đồng bộ Node 24.x giữa package, CI và Preview, đối chiếu log cùng SHA nếu có quyền. Ghi lại các mục bảo trì còn lại của D, không tự nâng gói.

## Principal

Gộp và kiểm thử lại A+B trước, D sau khi kiểm tra cấu hình, C theo từng phần độc lập. Đối chiếu hai luồng lỗi production trên Preview, kiểm tra bảo toàn dữ liệu, quyền nguồn, quota và kế hoạch bổ sung lịch. Chỉ đổi cấu hình hoặc phát hành khi được giao. Không coi CI xanh là bằng chứng AI hoạt động thật.
