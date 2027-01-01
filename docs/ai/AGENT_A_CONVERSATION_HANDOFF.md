# Hội thoại tự nhiên · Bàn giao Agent A

Nhánh `fix/ai-natural-conversation` dựa trên `main` sau PR #85 tại `9fc5a7d2bd6c7da71bb41d5181f6813859caa93a`. Không thay đổi schema, quota, secrets, dịch vụ tìm kiếm hay hợp đồng HTTP công khai.

## Lỗi và cách khắc phục

Hai test đầu tiên trong [natural-conversation.test.ts](../../tests/ai/natural-conversation.test.ts) đều thất bại trên bản gốc. Câu chào đi vào bước đặt quota. Khi Workers AI trả văn bản, bộ phân tích bỏ phần content. Prompt xem mọi lượt không dùng công cụ là yêu cầu làm rõ. Trình kết xuất chỉ có báo cáo công cụ, nên một lần gọi thất bại dẫn đến thông báo lỗi chung, còn lượt chỉ có chữ lại hỏi địa điểm và ngân sách.

[Điều hướng hội thoại](../../src/server/ai/conversation/route.ts) dùng chung giữa giao diện và runAssistant. Bộ phân tích này dùng lại normalizeWords, parseTurn, guideIntent và rewriteGuide. Các bộ lọc, khả năng nối tiếp lựa chọn sự kiện và xác minh công cụ vẫn do hệ thống hiện có xử lý.

| Ý định | Cách xử lý |
| --- | --- |
| GREETING, CAPABILITIES | Đáp trực tiếp trên thiết bị. Không cần API, công cụ hoặc lượt suy luận. |
| GENERAL_CONVERSATION, FOLLOW_UP | Xử lý xã giao và lựa chọn đứng/ngồi tại chỗ. Giữ ngữ cảnh danh sách cũ, không gửi lượt riêng tư lên model. Hội thoại mở phù hợp được dùng một lượt model không có công cụ. |
| EVENT_ADVICE, KNOWLEDGE | Tư vấn chung hoặc dùng kho kiến thức đã duyệt. Thuật ngữ và lời khuyên không chứng minh quyền lợi của một suất cụ thể. |
| EVENT_SEARCH, EVENT_DETAIL, TICKET_STATUS, BUDGET | Tra cứu hoặc tính toán qua luồng sẵn có. Thiếu thông tin thì hỏi theo mục đích. Không lấy văn bản model làm kết quả tra cứu. |
| CLARIFICATION, UNSUPPORTED | Hỏi phần còn thiếu, từ chối tiết lộ thông tin hoặc mua hộ. Đề xuất theo dõi vẫn cần xác nhận. |

## Hợp đồng và ranh giới tin cậy

- ModelTurn thêm trường nội bộ tùy chọn `content?: string`. Khi có tool_calls, chỉ giữ kế hoạch gọi công cụ. Bỏ phản hồi quá dài, trống, sai định dạng, bị cắt hoặc bị lọc.
- [Bộ kiểm tra văn bản](../../src/server/ai/conversation/prose.ts) chỉ chấp nhận toàn bộ lượt khớp các cụm từ hội thoại có thể kết hợp theo ngôn ngữ. Cách này giới hạn cách diễn đạt. Khi model đi ngoài phạm vi, dùng câu hỏi an toàn, không thử lại. Chưa đo tỷ lệ rơi vào phương án dự phòng trên Workers AI thật.
- Công cụ đọc trang chỉ nhận URL có trong câu người dùng hiện tại. Các kiểm tra quyền đọc, robots và SSRF của dịch vụ gốc vẫn có hiệu lực. Tình trạng và giá vé so sánh dùng quy tắc thời hạn, loại bằng chứng và nguồn đã có. Không tự tạo dữ liệu khi mất kết nối.
- Giao diện chỉ tạo liên kết hướng dẫn cho URL đã duyệt thuộc phạm vi STATIC. Chỉ hiện khối nguồn riêng khi có bằng chứng cấu trúc hoặc thẻ sự kiện. Trả lời xã giao không mang nhãn xác minh.

## Điểm tích hợp còn lại cho Agent B

Giao diện xử lý lời chào trước khi gọi concierge. runAssistant cũng trả ngay trước khi đặt quota. **Client gọi thẳng POST /api/assistant vẫn phụ thuộc khởi tạo cấu hình model, database và phiên** vì controller thực hiện các bước này trước runAssistant. File controller.ts nằm ngoài phạm vi Agent A.

Để cùng xử lý được lời chào khi API mất database, đặt đoạn sau trong controller ngay sau guardOrigin và parseAssistant, trước khi phân loại hướng dẫn và lấy cấu hình. Dùng hai hàm xuất từ `./conversation/route.ts`.

~~~ts
const direct = localConversation(input.message, input.locale, input.history.at(-2)?.content)
if (direct) return success(plainReply(direct.answer))
~~~

Khi tích hợp, kiểm tra POST câu chào với cả hai factory ném lỗi. Kỳ vọng HTTP 200, không tạo cookie, không gọi factory. Giữ kiểm tra origin, giới hạn kích thước, xác thực history và quota cho các lượt có suy luận.

## Xác minh

- Node 24 và mock, 80/80 test hội thoại. Toàn bộ Node gồm 673 ca, 661 đạt và 12 ca cần Neon riêng được bỏ qua.
- Chromium local tại 390 × 844 với AI tắt, tám lượt. Câu chào production, “Ê alo”, “ban lam duoc gi”, câu tiếp nối thích đứng và cảm ơn không gọi API. Hai câu hướng dẫn dùng đúng hai yêu cầu, có trích dẫn và không có cảnh báo nguồn trống. Trò chuyện mở khi cấu hình AI tắt trả thông báo gián đoạn và câu hỏi dự phòng.
- Kết quả lint, build và toàn bộ Playwright được ghi trong Checks của PR. Không dùng API key thật và chưa kiểm thử production.

~~~sh
npm run docs:check
npm run lint
npm run typecheck
node --experimental-strip-types --test tests/ai/natural-conversation.test.ts
node --experimental-strip-types --test tests/ai/*.test.ts tests/workspace/*.test.ts tests/events/*.test.ts tests/search/*.test.ts tests/ui/*.test.ts
npm run build
npm run test:e2e
~~~
